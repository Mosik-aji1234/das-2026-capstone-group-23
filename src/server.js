import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createApp } from "./http/app.js";
import { loadConfig } from "./config.js";

// Start the server using the validated PORT setting.
export function startServer(config = loadConfig()) {
  const server = createApp();
  server.listen(config.port, () => {
    console.log("Event ticketing server listening on port " + config.port);
  });
  return server;
}

// Start automatically only when this file is run directly by Node.
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? resolve(process.argv[1]) : "";
if (currentFile === invokedFile) startServer();
