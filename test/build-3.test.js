import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DomainError } from "../src/domain/errors.js";
import {
  BOOKING_STATES,
  BOOKING_TRANSITIONS,
  assertTransition,
  canTransition,
} from "../src/domain/bookingStateMachine.js";
import { loadConfig } from "../src/config.js";
import { createApp } from "../src/http/app.js";
import { Router } from "../src/http/router.js";

// Check an operation fails with a particular domain error code.
function assertDomainCode(code, operation) {
  assert.throws(operation, (error) => error instanceof DomainError && error.code === code);
}

// Listen on a free local port and close the server after its test finishes.
async function listenForTest(t, server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return server.address().port;
}

// Make one real HTTP request and decode JSON responses for assertions.
function request(port, method, path, body, contentType = "application/json") {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { "Content-Type": contentType };
    const clientRequest = http.request({
      hostname: "127.0.0.1",
      port,
      path,
      method,
      headers,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let parsedBody = text;
        try {
          parsedBody = JSON.parse(text);
        } catch {
          // Static HTML remains a string for the caller.
        }
        resolve({
          statusCode: response.statusCode,
          headers: response.headers,
          body: parsedBody,
          text,
        });
      });
    });
    clientRequest.on("error", reject);
    if (body !== undefined) clientRequest.write(body);
    clientRequest.end();
  });
}

test("booking state machine permits every documented move", () => {
  const allowedMoves = Object.entries(BOOKING_TRANSITIONS)
    .flatMap(([from, destinations]) => destinations.map((to) => [from, to]));

  assert.equal(allowedMoves.length, 5);
  for (const [from, to] of allowedMoves) {
    assert.equal(canTransition(from, to), true);
    assert.equal(assertTransition(from, to), true);
  }
});

test("booking state machine rejects every undocumented move and all final-state exits", () => {
  for (const from of BOOKING_STATES) {
    for (const to of BOOKING_STATES) {
      if (BOOKING_TRANSITIONS[from].includes(to)) continue;
      assert.equal(canTransition(from, to), false, from + " -> " + to);
      assertDomainCode("INVALID_TRANSITION", () => assertTransition(from, to));
    }
  }
  assert.equal(canTransition("unknown", "pending"), false);
  assertDomainCode("INVALID_TRANSITION", () => assertTransition("unknown", "pending"));
});

test("PORT defaults to 3000 and accepts a valid configured port", () => {
  assert.deepEqual(loadConfig({}), { port: 3000 });
  assert.deepEqual(loadConfig({ PORT: "4100" }), { port: 4100 });
});

test("PORT rejects non-decimal values and numbers outside the port range", () => {
  for (const PORT of ["3e3", "abc", "0", "65536"]) {
    assertDomainCode("VALIDATION", () => loadConfig({ PORT }));
  }
});

test("router matches a method and path parameters", () => {
  const handler = () => ({ status: 200, body: { ok: true } });
  const router = new Router();
  router.add("get", "/events/:eventId/bookings/:reference", handler);

  const match = router.match("GET", "/events/event%201/bookings/ET%2DABCD");
  assert.equal(match.handler, handler);
  assert.deepEqual(match.params, { eventId: "event 1", reference: "ET-ABCD" });
  assert.equal(router.match("POST", "/events/event%201/bookings/ET%2DABCD"), null);
  assert.equal(router.match("GET", "/events/event-1"), null);
});

test("router rejects malformed and duplicate route definitions", () => {
  const router = new Router();
  const handler = () => null;
  assertDomainCode("VALIDATION", () => router.add("GET", "health", handler));
  assertDomainCode("VALIDATION", () => router.add("GET", "/events/:", handler));
  router.add("GET", "/health", handler);
  assertDomainCode("VALIDATION", () => router.add("get", "/health", handler));
});

test("a real HTTP request to GET /health returns the health JSON", async (t) => {
  const server = createApp();
  const port = await listenForTest(t, server);
  const response = await request(port, "GET", "/health");

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
  assert.deepEqual(response.body, { status: "ok" });
});

test("unknown API paths return a JSON 404 error shape", async (t) => {
  const port = await listenForTest(t, createApp());
  const response = await request(port, "GET", "/api/not-found");

  assert.equal(response.statusCode, 404);
  assert.deepEqual(Object.keys(response.body), ["error"]);
  assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
  assert.equal(response.body.error.code, "NOT_FOUND");
});

test("malformed JSON returns a JSON 400 error shape", async (t) => {
  const router = new Router();
  router.add("POST", "/api/echo", ({ body }) => ({ status: 200, body }));
  const port = await listenForTest(t, createApp({ router }));
  const response = await request(port, "POST", "/api/echo", "{\"broken\":", "application/json");

  assert.equal(response.statusCode, 400);
  assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
  assert.equal(response.body.error.code, "INVALID_JSON");
});

test("unexpected server errors do not reveal messages or stack traces", async (t) => {
  const router = new Router();
  router.add("GET", "/api/fail", () => {
    throw new Error("private implementation detail");
  });
  const port = await listenForTest(t, createApp({ router }));
  const response = await request(port, "GET", "/api/fail");

  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, {
    error: { code: "INTERNAL_ERROR", message: "Internal server error." },
  });
  assert.equal(response.text.includes("private implementation detail"), false);
});

test("static server serves files and blocks encoded path traversal", async (t) => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), "ticketing-build-3-"));
  const publicDir = join(temporaryRoot, "public");
  await mkdir(publicDir);
  await writeFile(join(publicDir, "index.html"), "<h1>safe</h1>");
  await writeFile(join(temporaryRoot, "secret.txt"), "private");
  const server = createApp({ publicDir });
  const port = await listenForTest(t, server);
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));

  const home = await request(port, "GET", "/");
  assert.equal(home.statusCode, 200);
  assert.equal(home.headers["content-type"], "text/html; charset=utf-8");
  assert.equal(home.text, "<h1>safe</h1>");

  const escaped = await request(port, "GET", "/%2e%2e%2fsecret.txt");
  assert.equal(escaped.statusCode, 403);
  assert.equal(escaped.body.error.code, "FORBIDDEN");
  assert.equal(escaped.text.includes("private"), false);
});

test("HEAD serves static headers without a response body", async (t) => {
  const port = await listenForTest(t, createApp());
  const response = await request(port, "HEAD", "/");

  assert.equal(response.statusCode, 200);
  assert.match(response.headers["content-type"], /text\/html/);
  assert.equal(response.text, "");
});

test("public index page loads the event discovery screen", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /Discover events/);
  assert.match(html, /\/js\/pages\/home\.js/);
});
