import { DomainError } from "./domain/errors.js";

const DEFAULT_PORT = 3000;

// Read and validate the listening port without loading .env files or packages.
export function loadConfig(environment = process.env) {
  if (!environment || typeof environment !== "object") {
    throw new DomainError("VALIDATION", "Configuration must be an environment object.");
  }

  const rawPort = environment.PORT;
  const portText = rawPort === undefined ? "" : String(rawPort).trim();
  if (portText !== "" && !/^\d+$/.test(portText)) {
    throw new DomainError("VALIDATION", "PORT must contain decimal digits only.");
  }
  const port = rawPort === undefined || String(rawPort).trim() === ""
    ? DEFAULT_PORT
    : Number(rawPort);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new DomainError("VALIDATION", "PORT must be a whole number from 1 to 65535.");
  }

  return { port };
}
