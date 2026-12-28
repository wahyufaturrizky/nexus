// Mirrors the identity-service DTOs (services/backend/.../dto).

export type UserStatus = "ACTIVE" | "DISABLED";

export const ROLES = ["ADMIN", "MANAGER", "HELPDESK", "USER"] as const;
export type RoleName = (typeof ROLES)[number];

export type Permission =
  | "USER_READ"
  | "USER_CREATE"
  | "USER_UPDATE"
  | "USER_DELETE"
  | "USER_ROLE_ASSIGN"
  | "AUDIT_READ";

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  status: UserStatus;
  locked: boolean;
  roles: string[];
  lastLoginAt: string | null;
  createdAt: string;
  createdBy: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  version: number;
}

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** Sample person that visitors can sign in as. The API lists none when demo mode is off. */
export interface DemoAccount {
  username: string;
  fullName: string;
  description: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

export const AUDIT_ACTIONS = [
  "LOGIN_SUCCESS",
  "LOGIN_FAILURE",
  "LOGIN_BLOCKED",
  "LOGOUT",
  "LOGOUT_ALL",
  "TOKEN_REUSE_DETECTED",
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DELETED",
  "USER_UNLOCKED",
  "ROLES_CHANGED",
  "PASSWORD_CHANGED",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLog {
  id: number;
  occurredAt: string;
  actor: string;
  action: AuditAction;
  targetType: string | null;
  targetId: string | null;
  ipAddress: string | null;
  details: string | null;
}

/** RFC 7807 ProblemDetail as produced by GlobalExceptionHandler. */
export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string>;
}
