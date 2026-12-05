// One error type keeps domain failures easy for a person and a program to read.
export class DomainError extends Error {
  // Attach a stable code so callers can respond to a known kind of failure.
  constructor(code, message) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}
