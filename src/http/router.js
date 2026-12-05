import { DomainError } from "../domain/errors.js";

// Match method and path patterns such as /events/:eventId to handlers.
export class Router {
  #routes = [];

  // Add one route and return this router so routes can be chained.
  add(method, path, handler) {
    if (typeof method !== "string" || !/^[A-Za-z]+$/.test(method)
      || typeof path !== "string" || !path.startsWith("/")
      || typeof handler !== "function") {
      throw new DomainError("VALIDATION", "A route needs a method, absolute path, and handler.");
    }

    const normalizedMethod = method.toUpperCase();
    const segments = path.split("/").filter(Boolean);
    if (segments.some((segment) => segment.startsWith(":") && segment.length === 1)) {
      throw new DomainError("VALIDATION", "Route parameter names cannot be empty.");
    }
    if (this.#routes.some((route) => route.method === normalizedMethod && route.path === path)) {
      throw new DomainError("VALIDATION", "Route " + normalizedMethod + " " + path + " already exists.");
    }

    this.#routes.push({ method: normalizedMethod, path, segments, handler });
    return this;
  }

  // Return a matching handler and its decoded path parameters, or null.
  match(method, pathname) {
    if (typeof method !== "string" || typeof pathname !== "string") return null;
    const requestedMethod = method.toUpperCase();
    const requestedSegments = pathname.split("/").filter(Boolean);

    for (const route of this.#routes) {
      if (route.method !== requestedMethod || route.segments.length !== requestedSegments.length) {
        continue;
      }

      const params = {};
      let matches = true;
      for (let index = 0; index < route.segments.length; index += 1) {
        const expected = route.segments[index];
        const actual = requestedSegments[index];

        if (expected.startsWith(":")) {
          const parameterName = expected.slice(1);
          try {
            params[parameterName] = decodeURIComponent(actual);
          } catch {
            matches = false;
            break;
          }
          if (params[parameterName] === "") {
            matches = false;
            break;
          }
        } else if (expected !== actual) {
          matches = false;
          break;
        }
      }

      if (matches) return { handler: route.handler, params };
    }
    return null;
  }
}
