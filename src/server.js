import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createApp } from "./http/app.js";
import { createApiRouter } from "./http/routes.js";
import { loadConfig } from "./config.js";
import { SqliteRepository } from "./repositories/sqlite.js";
import { charge, refund } from "./lib/mockPaymentGateway.js";
import { runMaintenance } from "./jobs/maintenance.js";

// Assemble the API with replaceable storage and mock payments.
export function createApplication(dependencies = {}) {
  const repository = dependencies.repository ?? new SqliteRepository();
  const paymentGateway = { charge, refund, ...(dependencies.paymentGateway ?? {}) };
  const tokenSecret = dependencies.tokenSecret ?? process.env.AUTH_TOKEN_SECRET;
  const ticketTokenSecret = dependencies.ticketTokenSecret ?? process.env.TICKET_TOKEN_SECRET;
  const router = createApiRouter({
    repository, paymentGateway, tokenSecret, ticketTokenSecret, clock: dependencies.clock,
  });
  const server = createApp({ router, publicDir: dependencies.publicDir });
  server.repository = repository;
  if (typeof repository.close === "function") {
    server.once("close", () => repository.close());
  }
  return server;
}

// Start the server using validated configuration and the default dependencies.
export function startServer(config = loadConfig()) {
  const server = createApplication();
  const repository = server.repository;
  const maintenanceTimer = setInterval(() => {
    if (repository) runMaintenance(repository).catch((error) => {
      console.error("Ticket maintenance failed:", error?.code ?? "unexpected error");
    });
  }, 30 * 1000);
  maintenanceTimer.unref();
  server.once("close", () => clearInterval(maintenanceTimer));
  server.listen(config.port, () => {
    console.log("Event ticketing server listening on port " + config.port);
  });
  return server;
}

// Start automatically only when this file is run directly by Node.
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? resolve(process.argv[1]) : "";
if (currentFile === invokedFile) startServer();
