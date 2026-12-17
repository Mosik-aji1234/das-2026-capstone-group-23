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
  migrateBuild8(database);
  migrateBuild9(database);
  migrateBuild10(database);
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

// Rebuild Build 7 bookings to allow refunded status and add expiry metadata.
function migrateBuild8(database) {
  const definition = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'").get()?.sql ?? "";
  const columns = new Set(database.prepare("PRAGMA table_info(bookings)").all().map((row) => row.name));
  if (!definition.includes("refunded") || !columns.has("created_at")) {
    database.exec("PRAGMA foreign_keys = OFF;");
    database.exec("BEGIN IMMEDIATE;");
    try {
      database.exec(`
        CREATE TABLE bookings_build8 (
          id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE,
          event_id TEXT NOT NULL REFERENCES events(id),
          tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
          user_id TEXT NOT NULL REFERENCES users(id), attendee_name TEXT NOT NULL,
          quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
          total_kobo INTEGER NOT NULL CHECK (total_kobo >= 0),
          status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded')),
          payment_transaction_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          expired_at TEXT, refund_kobo INTEGER NOT NULL DEFAULT 0 CHECK (refund_kobo >= 0)
        );
      `);
      const createdAt = columns.has("created_at") ? "created_at" : "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
      const expiredAt = columns.has("expired_at") ? "expired_at" : "NULL";
      const refundKobo = columns.has("refund_kobo") ? "refund_kobo" : "0";
      database.exec(`
        INSERT INTO bookings_build8 (
          id, reference, event_id, tier_id, user_id, attendee_name, quantity,
          total_kobo, status, payment_transaction_id, created_at, expired_at, refund_kobo
        ) SELECT id, reference, event_id, tier_id, user_id, attendee_name, quantity,
          total_kobo, status, payment_transaction_id, ${createdAt}, ${expiredAt}, ${refundKobo}
          FROM bookings;
        DROP TABLE bookings;
        ALTER TABLE bookings_build8 RENAME TO bookings;
      `);
      database.exec("COMMIT;");
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    } finally {
      database.exec("PRAGMA foreign_keys = ON;");
    }
  }
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_bookings_tier_id ON bookings(tier_id);
    CREATE TABLE IF NOT EXISTS waitlist_entries (
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
      tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity = 1),
      status TEXT NOT NULL CHECK (status IN ('waiting', 'offered', 'accepted', 'expired')),
      created_at TEXT NOT NULL, offered_at TEXT, expires_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_waitlist_tier_status
      ON waitlist_entries(tier_id, status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_one_active_entry
      ON waitlist_entries(tier_id, user_id) WHERE status IN ('waiting', 'offered');
  `);
}

// Add the checked-in state and first-scan timestamp while preserving existing tickets.
function migrateBuild9(database) {
  const definition = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'").get()?.sql ?? "";
  const columns = new Set(database.prepare("PRAGMA table_info(bookings)").all().map((row) => row.name));
  if (!definition.includes("'checked_in'") || !columns.has("checked_in_at")) {
    database.exec("PRAGMA foreign_keys = OFF;");
    database.exec("BEGIN IMMEDIATE;");
    try {
      database.exec(`
        CREATE TABLE bookings_build9 (
          id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE,
          event_id TEXT NOT NULL REFERENCES events(id),
          tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
          user_id TEXT NOT NULL REFERENCES users(id), attendee_name TEXT NOT NULL,
          quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
          total_kobo INTEGER NOT NULL CHECK (total_kobo >= 0),
          status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'checked_in')),
          payment_transaction_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          expired_at TEXT, refund_kobo INTEGER NOT NULL DEFAULT 0 CHECK (refund_kobo >= 0),
          checked_in_at TEXT
        );
      `);
      const checkedInAt = columns.has("checked_in_at") ? "checked_in_at" : "NULL";
      database.exec(`
        INSERT INTO bookings_build9 (
          id, reference, event_id, tier_id, user_id, attendee_name, quantity,
          total_kobo, status, payment_transaction_id, created_at, expired_at,
          refund_kobo, checked_in_at
        ) SELECT id, reference, event_id, tier_id, user_id, attendee_name, quantity,
          total_kobo, status, payment_transaction_id, created_at, expired_at,
          refund_kobo, ${checkedInAt} FROM bookings;
        DROP TABLE bookings;
        ALTER TABLE bookings_build9 RENAME TO bookings;
      `);
      database.exec("COMMIT;");
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    } finally {
      database.exec("PRAGMA foreign_keys = ON;");
    }
  }
  database.exec("CREATE INDEX IF NOT EXISTS idx_bookings_tier_id ON bookings(tier_id);");
}

// Record when a booking's mock payment succeeded.
function migrateBuild10(database) {
  const columns = new Set(database.prepare("PRAGMA table_info(bookings)").all().map((row) => row.name));
  if (!columns.has("paid_at")) database.exec("ALTER TABLE bookings ADD COLUMN paid_at TEXT;");
  if (!columns.has("payment_attempts")) {
    database.exec("ALTER TABLE bookings ADD COLUMN payment_attempts INTEGER NOT NULL DEFAULT 0 CHECK (payment_attempts BETWEEN 0 AND 3);");
  }
}
