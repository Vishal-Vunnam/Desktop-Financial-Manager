export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
    public readonly isOperational = true,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class PlaidDomainError extends AppError {}
export class AuthError extends AppError {}
export class ValidationError extends AppError {}
export class NotFoundError extends AppError {}
export class EncryptionError extends AppError {}

export const isAppError = (error: unknown): error is AppError => error instanceof AppError;
