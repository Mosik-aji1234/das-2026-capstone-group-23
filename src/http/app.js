import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import {
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { DomainError } from "../domain/errors.js";
import { Router } from "./router.js";
import { applySecurityHeaders } from "./securityHeaders.js";

const DEFAULT_PUBLIC_DIR = resolve(fileURLToPath(new URL("../../public/", import.meta.url)));
const MIME_TYPES = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
});

// Write every JSON response with one consistent content type and encoding.
function sendJson(response, statusCode, body) {
  if (response.destroyed || response.writableEnded) return;
  const text = JSON.stringify(body === undefined ? null : body);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(text);
}

// Convert an application error into the public error shape without a stack.
function sendError(response, error) {
  if (error instanceof DomainError) {
    const statusCode = {
      BAD_PATH: 400,
      AUTHENTICATION_REQUIRED: 401,
      EMAIL_TAKEN: 409,
      FORBIDDEN: 403,
      INVALID_JSON: 400,
      INVALID_CREDENTIALS: 401,
      INVALID: 400,
      ALREADY_ON_WAITLIST: 409,
      BOOKING_EXPIRED: 409,
      EVENT_STARTED: 409,
      METHOD_NOT_ALLOWED: 405,
      NOT_FOUND: 404,
      NOT_SOLD_OUT: 409,
      OFFER_EXPIRED: 409,
      PAYMENT_ATTEMPTS_EXHAUSTED: 409,
      WRONG_EVENT: 409,
      DUPLICATE_SCAN: 409,
      RATE_LIMITED: 429,
      PAYMENT_DECLINED: 402,
      CONFLICT: 409,
      INVALID_STATE: 409,
      INVALID_TRANSITION: 409,
      SOLD_OUT: 409,
      UNAUTHENTICATED: 401,
    }[error.code] ?? 400;
    sendJson(response, statusCode, {
      error: { code: error.code, message: error.message },
    });
    return;
  }

  sendJson(response, 500, {
    error: { code: "INTERNAL_ERROR", message: "Internal server error." },
  });
}

// Parse JSON request bodies and translate malformed JSON into a safe 400 error.
async function readJsonBody(request) {
  const contentType = request.headers["content-type"] ?? "";
  if (!/application\/json/i.test(contentType)) return undefined;
  if (request.method === "GET" || request.method === "HEAD") return undefined;

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return undefined;

  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError("INVALID_JSON", "Request body must contain valid JSON.");
  }
}

// Check that a resolved file remains inside the chosen public directory.
function isInsideDirectory(directory, target) {
  const pathFromDirectory = relative(directory, target);
  return pathFromDirectory === ""
    || (!isAbsolute(pathFromDirectory)
      && pathFromDirectory !== ".."
      && !pathFromDirectory.startsWith(".." + sep));
}

// Serve one static file while preventing traversal and symlink escapes.
async function serveStatic(request, response, publicDir, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    throw new DomainError("METHOD_NOT_ALLOWED", "Static files support GET and HEAD.");
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    throw new DomainError("BAD_PATH", "The requested path is not valid.");
  }
  if (decodedPath.includes("\0")) {
    throw new DomainError("BAD_PATH", "The requested path is not valid.");
  }

  const fileName = decodedPath === "/"
    ? "index.html"
    : decodedPath.replace(/^[/\\]+/, "");
  const publicRoot = resolve(publicDir);
  const candidate = resolve(publicRoot, fileName);
  if (!isInsideDirectory(publicRoot, candidate)) {
    throw new DomainError("FORBIDDEN", "The requested file is outside the public directory.");
  }

  let realRoot;
  let realFile;
  try {
    realRoot = await realpath(publicRoot);
    realFile = await realpath(candidate);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      throw new DomainError("NOT_FOUND", "The requested file was not found.");
    }
    throw error;
  }
  if (!isInsideDirectory(realRoot, realFile)) {
    throw new DomainError("FORBIDDEN", "The requested file is outside the public directory.");
  }

  const fileInfo = await stat(realFile);
  if (!fileInfo.isFile()) {
    throw new DomainError("NOT_FOUND", "The requested file was not found.");
  }

  const contentType = MIME_TYPES[extname(realFile).toLowerCase()] ?? "application/octet-stream";
  response.writeHead(200, {
    "Content-Length": fileInfo.size,
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const stream = createReadStream(realFile);
  stream.on("error", () => {
    if (response.headersSent) response.destroy();
    else sendError(response, new Error("Static file could not be read."));
  });
  stream.pipe(response);
}

// Make the small default router used by the Build 3 server skeleton.
export function createDefaultRouter() {
  return new Router().add("GET", "/health", () => ({
    status: 200,
    body: { status: "ok" },
  }));
}

// Create an HTTP server with API routing, JSON errors, and safe static files.
export function createApp(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new DomainError("VALIDATION", "Server options must be an object.");
  }
  const router = options.router ?? createDefaultRouter();
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  if (!(router instanceof Router) || typeof publicDir !== "string") {
    throw new DomainError("VALIDATION", "A Router and public directory path are required.");
  }

  return createServer(async (request, response) => {
    applySecurityHeaders(response);
    try {
      const url = new URL(request.url, "http://localhost");
      const body = await readJsonBody(request);
      const match = router.match(request.method, url.pathname);

      if (match) {
        const result = await match.handler({
          body,
          params: match.params,
          request,
          url,
        });
        const statusCode = Number.isInteger(result?.status) ? result.status : 200;
        const responseBody = result && Object.hasOwn(result, "body") ? result.body : result;
        sendJson(response, statusCode, responseBody);
        return;
      }

      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        sendError(response, new DomainError("NOT_FOUND", "API route not found."));
        return;
      }
      await serveStatic(request, response, publicDir, url.pathname);
    } catch (error) {
      sendError(response, error);
    }
  });
}
