export const APP_NAME = "SpawniX";

export type Role = "user" | "creator" | "moderator" | "admin";
export type UserRole = Role;

export type StreamStatus =
  | "OFFLINE"
  | "STARTING"
  | "LIVE"
  | "ENDING"
  | "ENDED"
  | "ERROR";

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: Role;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  createdAt?: Date | string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

export interface AuthSession {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: string | ApiErrorDetail;
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface DomainEvent<T = unknown> {
  id: string;
  type: string;
  version: number;
  timestamp: string;
  actorId?: string;
  data: T;
}

export function formatUserDisplayName(name?: string | null): string {
  return name && name.trim() ? name.trim() : "Anonymous User";
}
