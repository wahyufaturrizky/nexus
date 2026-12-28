import axios, { AxiosError, type AxiosRequestConfig } from "axios";
import { tokenStore } from "./tokens";
import type { AuditAction, AuditLog, DemoAccount, Page, Problem, TokenResponse, User, UserStatus } from "./types";

export const http = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ""}/api/v1`,
  headers: { "Content-Type": "application/json" },
  timeout: 45_000, // the API scales to zero in production, so the first call may wait for a cold start
});

http.interceptors.request.use((config) => {
  const tokens = tokenStore.get();
  if (tokens && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  }
  config.headers["X-Correlation-Id"] = crypto.randomUUID();
  return config;
});

// Single-flight refresh: concurrent 401s wait on the same refresh call.
// The backend rotates refresh tokens and treats reuse as theft, so never refresh twice in parallel.
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const current = tokenStore.get();
  if (!current) return null;
  try {
    const { data } = await axios.post<TokenResponse>(
      `${http.defaults.baseURL}/auth/refresh`,
      { refreshToken: current.refreshToken },
    );
    tokenStore.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return data.accessToken;
  } catch {
    tokenStore.set(null);
    return null;
  }
}

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as (AxiosRequestConfig & { _retried?: boolean }) | undefined;
  const isAuthCall = original?.url?.startsWith("/auth/") && !original.url.startsWith("/auth/me");
  if (error.response?.status === 401 && original && !original._retried && !isAuthCall && tokenStore.get()) {
    original._retried = true;
    refreshing ??= refreshAccessToken().finally(() => (refreshing = null));
    const token = await refreshing;
    if (token) {
      original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
      return http(original);
    }
  }
  return Promise.reject(error);
});

export class ApiError extends Error {
  status: number;
  fieldErrors: Record<string, string>;
  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (axios.isAxiosError(err)) {
    if (!err.response) return new ApiError(0, "Cannot reach the server. Is the backend running?");
    const p = (err.response.data ?? {}) as Problem;
    return new ApiError(err.response.status, p.detail ?? p.title ?? err.message, p.errors ?? {});
  }
  return new ApiError(0, err instanceof Error ? err.message : "Something went wrong");
}

const unwrap = async <T>(p: Promise<{ data: T }>): Promise<T> => {
  try {
    return (await p).data;
  } catch (e) {
    throw toApiError(e);
  }
};

export interface UserQuery {
  q?: string;
  status?: UserStatus;
  page?: number;
  size?: number;
}
export interface AuditQuery {
  actor?: string;
  action?: AuditAction;
  page?: number;
  size?: number;
}

const clean = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;

export const api = {
  login: (username: string, password: string) =>
    unwrap(http.post<TokenResponse>("/auth/login", { username, password })),
  demoAccounts: () => unwrap(http.get<DemoAccount[]>("/auth/demo/accounts")),
  demoLogin: (username: string) =>
    unwrap(http.post<TokenResponse>(`/auth/demo/${encodeURIComponent(username)}`)),
  register: (body: { username: string; email: string; password: string; fullName: string }) =>
    unwrap(http.post<User>("/auth/register", body)),
  logout: (refreshToken: string) => unwrap(http.post<void>("/auth/logout", { refreshToken })),
  logoutAll: () => unwrap(http.post<void>("/auth/logout-all")),
  me: () => unwrap(http.get<User>("/auth/me")),
  changePassword: (currentPassword: string, newPassword: string) =>
    unwrap(http.post<void>("/auth/me/password", { currentPassword, newPassword })),

  users: (q: UserQuery) =>
    unwrap(http.get<Page<User>>("/users", { params: { ...clean(q), sort: "createdAt,desc" } })),
  createUser: (body: { username: string; email: string; password: string; fullName: string; roles?: string[] }) =>
    unwrap(http.post<User>("/users", body)),
  updateUser: (id: string, body: { email: string; fullName: string; status: UserStatus; version: number }) =>
    unwrap(http.put<User>(`/users/${id}`, body)),
  assignRoles: (id: string, roles: string[]) => unwrap(http.put<User>(`/users/${id}/roles`, { roles })),
  unlockUser: (id: string) => unwrap(http.post<void>(`/users/${id}/unlock`)),
  deleteUser: (id: string) => unwrap(http.delete<void>(`/users/${id}`)),

  auditLogs: (q: AuditQuery) => unwrap(http.get<Page<AuditLog>>("/audit-logs", { params: clean(q) })),
};
