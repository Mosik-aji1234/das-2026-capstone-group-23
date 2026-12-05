import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createApp } from "./http/app.js";
import { createApiRouter } from "./http/routes.js";
import { loadConfig } from "./config.js";
import { MemoryRepository } from "./repositories/memory.js";
import { charge } from "./lib/mockPaymentGateway.js";

// Assemble the API with replaceable in-memory storage and mock payments.
export function createApplication(dependencies = {}) {
  const repository = dependencies.repository ?? new MemoryRepository();
  const paymentGateway = dependencies.paymentGateway ?? { charge };
  const router = createApiRouter({ repository, paymentGateway });
  return createApp({ router, publicDir: dependencies.publicDir });
}

// Start the server using validated configuration and the default dependencies.
export function startServer(config = loadConfig()) {
  const server = createApplication();
  server.listen(config.port, () => {
    console.log("Event ticketing server listening on port " + config.port);
  });
  return server;
}

// Start automatically only when this file is run directly by Node.
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? resolve(process.argv[1]) : "";
if (currentFile === invokedFile) startServer();
