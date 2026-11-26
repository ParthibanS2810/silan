// Shared error types for every SILAN tool. Kept in their own module so
// taskTools.js and githubTools.js can both use them without a circular import.
export class ToolValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ToolValidationError';
    this.code = 'VALIDATION_ERROR';
    this.status = 400;
  }
}

export class ToolNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ToolNotFoundError';
    this.code = 'NOT_FOUND';
    this.status = 404;
  }
}
