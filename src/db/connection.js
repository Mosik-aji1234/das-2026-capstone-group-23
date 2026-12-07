import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const PROJECT_ROOT = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const SCHEMA_PATH = fileURLToPath(new URL("./schema.sql", import.meta.url));
export const DEFAULT_DATABASE_PATH = resolve(PROJECT_ROOT, "data", "events.sqlite");

// Open the SQLite database, apply the schema, and enable safe foreign-key checks.
export function openDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  if (typeof databasePath !== "string" || databasePath.trim() === "") {
    throw new TypeError("A database file path is required.");
  }
  if (databasePath !== ":memory:") mkdirSync(dirname(resolve(databasePath)), { recursive: true });

  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec("PRAGMA busy_timeout = 5000;");
  database.exec(readFileSync(SCHEMA_PATH, "utf8"));
  migrateUsers(database);
  return database;
}

// Add the Build 7 account columns when opening a database created in Build 5.
function migrateUsers(database) {
  const columns = new Set(database.prepare("PRAGMA table_info(users)").all().map((row) => row.name));
  if (!columns.has("email")) database.exec("ALTER TABLE users ADD COLUMN email TEXT;");
  if (!columns.has("password_hash")) database.exec("ALTER TABLE users ADD COLUMN password_hash TEXT;");
  if (!columns.has("role")) {
    database.exec("ALTER TABLE users ADD COLUMN role TEXT CHECK (role IN ('attendee', 'organizer', 'staff'));");
  }
  database.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);");
}
