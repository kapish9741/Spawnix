import type { Request, Response, NextFunction } from "express";
import { ZodError, ZodSchema } from "zod";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";
import type { ApiResponse, Role, UserProfile } from "@repo/common";

/* -------------------------------------------------------------------------- */
/*                                Typed Errors                                */
/* -------------------------------------------------------------------------- */

export class AppError extends Error {
  public readonly isOperational = true;

  constructor(
    public readonly message: string,
    public readonly statusCode = 500,
    public readonly code = "INTERNAL_SERVER_ERROR",
    public readonly details?: unknown
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: unknown) {
    super(message, 400, "VALIDATION_ERROR", details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required", details?: unknown) {
    super(message, 401, "AUTHENTICATION_ERROR", details);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "Insufficient permissions", details?: unknown) {
    super(message, 403, "AUTHORIZATION_ERROR", details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found", details?: unknown) {
    super(message, 404, "NOT_FOUND", details);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists", details?: unknown) {
    super(message, 409, "CONFLICT", details);
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests", details?: unknown) {
    super(message, 429, "RATE_LIMIT_EXCEEDED", details);
  }
}

/* -------------------------------------------------------------------------- */
/*                             Response Helpers                               */
/* -------------------------------------------------------------------------- */

export function sendSuccess<T>(
  res: Response<ApiResponse<T>>,
  data: T,
  message?: string,
  statusCode = 200
) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendCreated<T>(
  res: Response<ApiResponse<T>>,
  data: T,
  message?: string
) {
  return sendSuccess(res, data, message, 201);
}

/* -------------------------------------------------------------------------- */
/*                           Centralized Error Handler                        */
/* -------------------------------------------------------------------------- */

export function requestLogger(req: Request, _res: Response, next: NextFunction) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl || req.url}`);
  next();
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response<ApiResponse>,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: err.issues.map((e) => ({
          path: e.path.join("."),
          message: e.message,
        })),
      },
    });
  }

  console.error("Unhandled Error:", err);

  const isProd = process.env.NODE_ENV === "production";
  const errorMessage = isProd
    ? "An unexpected internal server error occurred"
    : err instanceof Error
      ? err.message
      : "Unknown internal error";

  return res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: errorMessage,
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                          Zod Request Validators                            */
/* -------------------------------------------------------------------------- */

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query) as unknown as Request["query"];
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function validateParams<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.params = schema.parse(req.params) as unknown as Request["params"];
      next();
    } catch (error) {
      next(error);
    }
  };
}

/* -------------------------------------------------------------------------- */
/*                              Password Hashing                              */
/* -------------------------------------------------------------------------- */

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/* -------------------------------------------------------------------------- */
/*                                JWT Helpers                                 */
/* -------------------------------------------------------------------------- */

export interface TokenClaims extends JWTPayload {
  sub: string;
  email: string;
  username: string;
  role: Role;
}

export async function signJwt(
  claims: TokenClaims,
  secret: string,
  expiresInSeconds: number,
  issuer: string,
  audience: string
): Promise<string> {
  const secretKey = new TextEncoder().encode(secret);
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer(issuer)
    .setAudience(audience)
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresInSeconds)
    .sign(secretKey);
}

export async function verifyJwt(
  token: string,
  secret: string,
  issuer: string,
  audience: string
): Promise<TokenClaims> {
  const secretKey = new TextEncoder().encode(secret);
  const { payload } = await jwtVerify<TokenClaims>(token, secretKey, {
    issuer,
    audience,
    algorithms: ["HS256"],
  });
  return payload;
}

/* -------------------------------------------------------------------------- */
/*                             Auth Middlewares                               */
/* -------------------------------------------------------------------------- */

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenClaims;
    }
  }
}

export function createAuthMiddleware(options: {
  secret: string;
  issuer: string;
  audience: string;
}) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return next(new AuthenticationError("Missing or invalid Bearer token"));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AuthenticationError("Token not provided"));
    }

    try {
      const claims = await verifyJwt(token, options.secret, options.issuer, options.audience);
      req.user = claims;
      next();
    } catch {
      next(new AuthenticationError("Invalid or expired authentication token"));
    }
  };
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AuthenticationError("Authentication required"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AuthorizationError(`Requires one of: ${allowedRoles.join(", ")}`));
    }

    next();
  };
}
