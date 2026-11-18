import crypto from "node:crypto";
import { jwtVerify, type JWTPayload } from "jose";
import { config } from "./config.js";
import type { AuthUser, Role } from "./types.js";

const secret = new TextEncoder().encode(config.JWT_SECRET);

interface Claims extends JWTPayload {
  sub: string;
  username?: string;
  role?: string;
  roles?: string[];
}

export async function authenticate(token: string): Promise<AuthUser> {
  if (!token || token.length > 8192) throw new Error("Invalid token");

  const { payload } = await jwtVerify<Claims>(token, secret, {
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    algorithms: ["HS256"]
  });

  if (!payload.sub) throw new Error("Token subject missing");

  const allowedRoles: Role[] = ["user", "creator", "moderator", "admin"];
  const directRole = typeof payload.role === "string" ? [payload.role.toLowerCase()] : [];
  const listRoles = Array.isArray(payload.roles) ? payload.roles.map(r => String(r).toLowerCase()) : [];
  const combined = [...directRole, ...listRoles];

  const roles = combined.filter((r): r is Role => allowedRoles.includes(r as Role));

  return {
    id: payload.sub,
    username: typeof payload.username === "string" ? payload.username : payload.sub,
    roles: roles.length ? roles : ["user"],
    isGuest: false
  };
}

export function createGuest(): AuthUser {
  return {
    id: `guest:${crypto.randomUUID()}`,
    username: "guest",
    roles: [],
    isGuest: true
  };
}
