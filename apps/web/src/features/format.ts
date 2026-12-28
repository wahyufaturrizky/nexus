import { format, formatDistanceToNowStrict } from "date-fns";

export const ago = (iso?: string | null) => (iso ? `${formatDistanceToNowStrict(new Date(iso))} ago` : "never");
export const stamp = (iso?: string | null) => (iso ? format(new Date(iso), "dd MMM yyyy, HH:mm") : "—");
export const actionLabel = (a: string) => a.toLowerCase().replace(/_/g, " ");

export const ACTION_TONE: Record<string, string> = {
  LOGIN_SUCCESS: "#a3e635",
  LOGIN_FAILURE: "#fb7185",
  LOGIN_BLOCKED: "#fb7185",
  TOKEN_REUSE_DETECTED: "#f97316",
  USER_DELETED: "#f472b6",
  LOGOUT: "#8b93ad",
  LOGOUT_ALL: "#8b93ad",
};
export const toneFor = (a: string) => ACTION_TONE[a] ?? "#22d3ee";
