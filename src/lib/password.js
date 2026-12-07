import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;

// Derive the password hash from a fresh random salt and store its parameters.
export async function hashPassword(password) {
  if (typeof password !== "string") throw new TypeError("Password must be text.");
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LENGTH, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
  });
  return ["scrypt", COST, BLOCK_SIZE, PARALLELIZATION,
    salt.toString("base64url"), derived.toString("base64url")].join("$");
}

// Verify a submitted password using the saved salt and a constant-time comparison.
export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  const [algorithm, costText, blockText, parallelText, saltText, hashText, extra] = storedHash.split("$");
  if (algorithm !== "scrypt" || !costText || !blockText || !parallelText
    || !saltText || !hashText || extra !== undefined) return false;

  const cost = Number(costText);
  const blockSize = Number(blockText);
  const parallelization = Number(parallelText);
  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(hashText, "base64url");
  if (cost !== COST || blockSize !== BLOCK_SIZE || parallelization !== PARALLELIZATION
    || salt.length !== 16 || expected.length !== KEY_LENGTH) return false;

  const actual = await scrypt(password, salt, expected.length, {
    N: cost,
    r: blockSize,
    p: parallelization,
  });
  return timingSafeEqual(actual, expected);
}
