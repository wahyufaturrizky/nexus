# Nexus · Identity web client

A React + Vite client for the identity-service in `services/backend`, with a reactive Three.js backdrop.

## Run

```bash
cp .env.example .env     # optional
npm install
npm run dev              # http://localhost:3000, proxies /api to localhost:8080
```

Start the backend first (`services/backend`). Port 3000 matches its default CORS origin.
For a deployed API set `VITE_API_URL` (e.g. `https://api.example.com`) and add the web origin to `app.cors.allowed-origins`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with HMR |
| `npm run build` | Typecheck + production build to `dist/` |
| `npm run typecheck` | TypeScript only |

## Stack

React 19, React Router 8, TanStack Query, axios, react-hook-form + zod, Tailwind CSS v4,
Motion (UI animation), three.js via @react-three/fiber + drei (3D scene, lazy-loaded).

## How it is put together

```
src/
  fx/store.ts        event bus: UI → 3D scene (pulse, focus, warp, mood). No React re-renders.
  fx/Scene.tsx       starfield tunnel, synth grid, fresnel energy core (custom GLSL)
  lib/api.ts         axios client, single-flight token refresh, ProblemDetail → ApiError
  lib/tokens.ts      token storage (syncs across tabs), JWT claim decoding
  app/auth.tsx       auth context: login/logout, current user, can(permission)
  components/ui/     Button, Field, Dialog, Toast, TiltCard, Segmented, Select, …
  components/layout/ shells, route guards, animated page transitions
  pages/             Login, Register, Dashboard, Users, Audit log, Profile, 404
```

**Interactions that reach the 3D scene**

- Focusing a field speeds up the starfield and brightens the core.
- Typing and button clicks send energy pulses (the core swells, the stars flare).
- Route changes trigger a warp (FOV kick + hyperspace burst) and a scan-line wipe.
- Success and error toasts tint the whole scene lime or rose.
- The camera follows the pointer for parallax.

The UI respects `prefers-reduced-motion`: Motion skips transform animations and the scene slows down.

**Permissions.** Navigation and actions are gated on JWT authorities (`USER_READ`, `USER_CREATE`, `USER_UPDATE`,
`USER_DELETE`, `USER_ROLE_ASSIGN`, `AUDIT_READ`). The server still enforces every rule; the client only hides what you can't use.
