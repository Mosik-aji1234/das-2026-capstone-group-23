import { DomainError } from "../domain/errors.js";
import { requireUser } from "../http/guards.js";
import { getCurrentUser, login, signup } from "../services/authService.js";

// Register the public signup/login routes and protected current-user route.
export function registerAuthRoutes(router, { repository, tokenSecret, loginLimiter }) {
  if (!router || !repository || typeof tokenSecret !== "string") {
    throw new DomainError("VALIDATION", "Auth routes need a router, repository, and token secret.");
  }

  router.add("POST", "/api/auth/signup", async ({ body }) => ({
    status: 201,
    body: await signup(repository, tokenSecret, body),
  }));

  router.add("POST", "/api/auth/login", async ({ body, request }) => {
    loginLimiter?.(request);
    return { status: 200, body: await login(repository, tokenSecret, body) };
  });

  router.add("GET", "/api/auth/me", async ({ request }) => {
    const user = await requireUser(request, repository, tokenSecret);
    return { status: 200, body: { user: await getCurrentUser(repository, user.id) } };
  });

  return router;
}
