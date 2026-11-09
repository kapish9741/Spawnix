import type { Request, Response, NextFunction } from "express";
import { sendSuccess, sendCreated, AuthenticationError } from "@repo/backend-common";
import { env } from "../../config/env";
import { authService } from "./auth.service";

const REFRESH_COOKIE_NAME = "spawnix_refresh_token";

function setRefreshCookie(res: Response, refreshToken: string) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: env.JWT_REFRESH_EXPIRATION_SECONDS * 1000,
    path: "/api/v1/auth",
  });
}

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await authService.register(req.body);
      if (session.tokens.refreshToken) {
        setRefreshCookie(res, session.tokens.refreshToken);
      }
      return sendCreated(
        res,
        {
          user: session.user,
          accessToken: session.tokens.accessToken,
          expiresIn: session.tokens.expiresIn,
          refreshToken: session.tokens.refreshToken,
        },
        "User registered successfully"
      );
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await authService.login(req.body);
      if (session.tokens.refreshToken) {
        setRefreshCookie(res, session.tokens.refreshToken);
      }
      return sendSuccess(
        res,
        {
          user: session.user,
          accessToken: session.tokens.accessToken,
          expiresIn: session.tokens.expiresIn,
          refreshToken: session.tokens.refreshToken,
        },
        "Logged in successfully"
      );
    } catch (error) {
      next(error);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const tokenFromCookie: string | undefined = req.cookies?.[REFRESH_COOKIE_NAME];
      const tokenFromBody: string | undefined = req.body?.refreshToken;
      // The body token is what the client currently holds, so it wins; the cookie is only a
      // fallback. A leftover cookie (valid or not) from a previous account must never take
      // precedence, or refresh would silently switch the session to that account.
      const candidates = [tokenFromBody, tokenFromCookie].filter(
        (t, i, all): t is string => typeof t === "string" && t.length > 0 && all.indexOf(t) === i
      );

      if (candidates.length === 0) {
        throw new AuthenticationError("Refresh token required");
      }

      let tokens: Awaited<ReturnType<typeof authService.refresh>> | null = null;
      let lastError: unknown;
      for (const candidate of candidates) {
        try {
          tokens = await authService.refresh(candidate);
          break;
        } catch (err) {
          lastError = err;
        }
      }
      if (!tokens) throw lastError;
      if (tokens.refreshToken) {
        setRefreshCookie(res, tokens.refreshToken);
      }

      return sendSuccess(
        res,
        {
          accessToken: tokens.accessToken,
          expiresIn: tokens.expiresIn,
          refreshToken: tokens.refreshToken,
        },
        "Token refreshed successfully"
      );
    } catch (error) {
      next(error);
    }
  }

  async logout(_req: Request, res: Response, next: NextFunction) {
    try {
      res.clearCookie(REFRESH_COOKIE_NAME, {
        path: "/api/v1/auth",
      });
      return sendSuccess(res, { loggedOut: true }, "Logged out successfully");
    } catch (error) {
      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const user = await authService.getCurrentUser(req.user.sub);
      return sendSuccess(res, user, "Fetched current user successfully");
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
