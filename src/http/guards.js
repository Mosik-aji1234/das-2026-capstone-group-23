import { DomainError } from "../domain/errors.js";
import { verifyToken } from "../lib/token.js";

// Authenticate a request and confirm that the token role still matches its account.
export async function requireUser(request, repository, tokenSecret) {
  const authorization = request.headers.authorization;
  const match = typeof authorization === "string"
    ? authorization.match(/^Bearer ([A-Za-z0-9._-]+)$/i)
    : null;
  if (!match) {
    throw new DomainError("UNAUTHENTICATED", "A valid, unexpired bearer token is required.");
  }
  const claims = verifyToken(match[1], tokenSecret);
  const account = await repository.getUserById(claims.userId);
  if (!account || account.role !== claims.role) {
    throw new DomainError("UNAUTHENTICATED", "A valid, unexpired bearer token is required.");
  }
  return { id: account.id, email: account.email, role: account.role };
}

// Stop an authenticated account from calling a route reserved for other roles.
export function requireRole(user, ...allowedRoles) {
  if (!user || !allowedRoles.includes(user.role)) {
    throw new DomainError("FORBIDDEN", "Your account role cannot use this action.");
  }
  return user;
}
