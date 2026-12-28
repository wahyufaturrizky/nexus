// Token storage with a tiny subscribe API so React can react to sign-in / sign-out
// (including from other tabs via the storage event).

const KEY = "nexus.tokens";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface JwtClaims {
  sub: string;
  username: string;
  authorities: string[];
  exp: number;
}

type Listener = () => void;
const listeners = new Set<Listener>();

let cache: Tokens | null = read();

function read(): Tokens | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function emit() {
  listeners.forEach((l) => l());
}

window.addEventListener("storage", (e) => {
  if (e.key === KEY) {
    cache = read();
    emit();
  }
});

export const tokenStore = {
  get: () => cache,
  set(tokens: Tokens | null) {
    cache = tokens;
    if (tokens) localStorage.setItem(KEY, JSON.stringify(tokens));
    else localStorage.removeItem(KEY);
    emit();
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Decodes (does not verify) the access token payload: the server is the authority. */
export function decodeJwt(token: string): JwtClaims | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(payload)
        .split("")
        .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join(""),
    );
    return JSON.parse(json) as JwtClaims;
  } catch {
    return null;
  }
}
