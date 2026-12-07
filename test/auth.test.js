import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApplication } from "../src/server.js";
import { MemoryRepository } from "../src/repositories/memory.js";
import { SqliteRepository } from "../src/repositories/sqlite.js";
import { signToken } from "../src/lib/token.js";

const TEST_SECRET = "build-7-auth-tests-secret-value-at-least-32-bytes";
const TEST_TICKET_SECRET = "build-9-auth-test-ticket-secret-at-least-32-bytes";

// Start the real auth API on an unused port and close its server after the test.
async function startApi(t, repository = new MemoryRepository()) {
  const server = createApplication({ repository, tokenSecret: TEST_SECRET, ticketTokenSecret: TEST_TICKET_SECRET });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return { port: server.address().port, repository };
}

// Send a JSON request to the real HTTP server and parse its response body.
function request(port, method, path, { body, token } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const outgoing = http.request({ hostname: "127.0.0.1", port, method, path, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null });
      });
    });
    outgoing.on("error", reject);
    if (body !== undefined) outgoing.write(JSON.stringify(body));
    outgoing.end();
  });
}

// Return the public signup payload used throughout this auth test.
function signupDetails(email = "person@example.test", role = "attendee") {
  return { email, password: "secure-test-password", role };
}

// Check that an API error has the expected stable shape and code.
function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, "string");
}

test("signup hashes passwords, prevents duplicate emails, and login errors are uniform", async (t) => {
  const { port, repository } = await startApi(t);
  const created = await request(port, "POST", "/api/auth/signup", {
    body: signupDetails("Person@Example.test"),
  });
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.body.user).sort(), ["email", "id", "role"]);
  assert.equal(created.body.user.email, "person@example.test");
  assert.equal(created.body.user.role, "attendee");
  assert.equal(Object.hasOwn(created.body, "password"), false);
  assert.equal(Object.hasOwn(created.body.user, "passwordHash"), false);
  const saved = await repository.getUserByEmail("person@example.test");
  assert.notEqual(saved.passwordHash, "secure-test-password");
  assert.match(saved.passwordHash, /^scrypt\$/);

  assertError(await request(port, "POST", "/api/auth/signup", {
    body: signupDetails("person@example.test"),
  }), 409, "EMAIL_TAKEN");
  assertError(await request(port, "POST", "/api/auth/signup", {
    body: { ...signupDetails("short@example.test"), password: "short" },
  }), 400, "VALIDATION");

  const loggedIn = await request(port, "POST", "/api/auth/login", {
    body: { email: "PERSON@example.test", password: "secure-test-password" },
  });
  assert.equal(loggedIn.status, 200);
  assert.equal(loggedIn.body.user.id, created.body.user.id);
  assert.equal(typeof loggedIn.body.token, "string");

  const wrongPassword = await request(port, "POST", "/api/auth/login", {
    body: { email: "person@example.test", password: "incorrect-password" },
  });
  const unknownEmail = await request(port, "POST", "/api/auth/login", {
    body: { email: "missing@example.test", password: "incorrect-password" },
  });
  assertError(wrongPassword, 401, "INVALID_CREDENTIALS");
  assertError(unknownEmail, 401, "INVALID_CREDENTIALS");
  assert.equal(wrongPassword.body.error.message, unknownEmail.body.error.message);

  const current = await request(port, "GET", "/api/auth/me", { token: loggedIn.body.token });
  assert.equal(current.body.user.email, "person@example.test");
  assert.equal(Object.hasOwn(current.body.user, "passwordHash"), false);
});

test("protected routes reject missing, edited, expired, and non-HS256 tokens", async (t) => {
  const { port } = await startApi(t);
  const signup = await request(port, "POST", "/api/auth/signup", {
    body: signupDetails(),
  });
  const { user, token } = signup.body;
  assertError(await request(port, "GET", "/api/auth/me"), 401, "UNAUTHENTICATED");

  const [tokenHeader, tokenPayload, signature] = token.split(".");
  const editedSignature = (signature.startsWith("A") ? "B" : "A") + signature.slice(1);
  const edited = tokenHeader + "." + tokenPayload + "." + editedSignature;
  assertError(await request(port, "GET", "/api/auth/me", { token: edited }), 401, "UNAUTHENTICATED");

  const expired = signToken(user, TEST_SECRET, { expiresInSeconds: -1 });
  assertError(await request(port, "GET", "/api/auth/me", { token: expired }), 401, "UNAUTHENTICATED");

  const [header, payload, originalSignature] = token.split(".");
  const wrongAlgorithm = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  assert.notEqual(header, wrongAlgorithm);
  assertError(await request(port, "GET", "/api/auth/me", {
    token: wrongAlgorithm + "." + payload + "." + originalSignature,
  }), 401, "UNAUTHENTICATED");
});

test("server rejects a valid attendee token on an organizer-only route", async (t) => {
  const { port } = await startApi(t);
  const attendee = await request(port, "POST", "/api/auth/signup", {
    body: signupDetails("attendee@example.test", "attendee"),
  });
  const response = await request(port, "GET", "/api/organizer/events", {
    token: attendee.body.token,
  });
  assertError(response, 403, "FORBIDDEN");
});

// Run a server with the supplied repository on an unused port.
async function launchApi(repository) {
  const server = createApplication({ repository, tokenSecret: TEST_SECRET, ticketTokenSecret: TEST_TICKET_SECRET });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { server, port: server.address().port };
}

// Stop an API server and let its repository close the database connection.
async function stopApi(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test("SQLite migrates Build 5 users and keeps Build 7 accounts across server restart", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ticketing-auth-migration-"));
  const databasePath = join(folder, "older.sqlite");
  let server;

  try {
    const oldDatabase = new DatabaseSync(databasePath);
    oldDatabase.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO users (id) VALUES ('legacy-user');
    `);
    oldDatabase.close();

    const first = await launchApi(new SqliteRepository(databasePath));
    server = first.server;
    const created = await request(first.port, "POST", "/api/auth/signup", {
      body: signupDetails("persisted@example.test", "organizer"),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.user.role, "organizer");
    await stopApi(server);
    server = undefined;

    const second = await launchApi(new SqliteRepository(databasePath));
    server = second.server;
    const loggedIn = await request(second.port, "POST", "/api/auth/login", {
      body: { email: "persisted@example.test", password: "secure-test-password" },
    });
    assert.equal(loggedIn.status, 200);
    assert.equal(loggedIn.body.user.role, "organizer");
    assert.equal((await request(second.port, "GET", "/api/auth/me", {
      token: loggedIn.body.token,
    })).body.user.id, created.body.user.id);
  } finally {
    if (server?.listening) await stopApi(server);
    rmSync(folder, { recursive: true, force: true });
  }
});
