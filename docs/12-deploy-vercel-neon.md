# 12 · Deploy to Vercel + Neon

One Vercel project serves both parts on one domain (see `vercel.json`):

| Path | Service | Runs as |
|---|---|---|
| `/api/*` | `services/backend` | Spring Boot in a container (`Dockerfile`, profile `prod`) |
| everything else | `apps/web` | static Vite build |

The browser sees one origin, so `VITE_API_URL` stays empty and CORS needs no setup.
Vercel Services and the Container Runtime are both in beta.

## First deployment

Run everything from the repository root.

```bash
vercel login
neon login --profile nexus
vercel link
./scripts/set-vercel-env.sh
vercel --prod
```

- Create `.env.deploy` in the repository root first (git ignores it). It names the production database:

  ```
  NEON_PROFILE=nexus
  NEON_PROJECT=your-project-id
  NEON_BRANCH=your-branch-id
  ```

  The `nexus` profile keeps this Neon login separate from your default one.
- `vercel link`: choose your team and create a new project called `nexus`.
- `set-vercel-env.sh` asks for the first admin's email and password, then stores the database
  credentials, a new JWT secret and the admin account as production secrets.
- Flyway creates the tables on the first start. The first request is slow because of that.

## Check it

```bash
curl -i https://YOUR-DOMAIN/api/v1/auth/me   # 401 = backend is up and answering
vercel logs https://YOUR-DOMAIN              # startup errors
neon cs BRANCH_ID --project-id PROJECT_ID --profile nexus --psql   # look at the tables
```

After the first login, change the admin password and remove `APP_BOOTSTRAP_ADMIN_PASSWORD` from Vercel.

## Environment variables

| Name | Purpose |
|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Neon **direct** endpoint, JDBC format. Not the pooled one: Flyway needs session locks |
| `JWT_SECRET` | base64, 64 bytes |
| `APP_BOOTSTRAP_ADMIN_USERNAME` / `_EMAIL` / `_PASSWORD` | first admin, created only if missing |
| `APP_DEMO_ENABLED` | `true` shows the one-click demo accounts. They are read-only and see sample people only. Set `false` for real use |
| `CORS_ALLOWED_ORIGINS` | optional, only if another origin calls the API |

They are set for production only, so preview deployments have a frontend but no working API.
Give previews their own Neon branch before enabling them there.

## Limits to know about

- The backend stops after about 5 idle minutes. The next request waits for Spring Boot and Neon to start.
- `RefreshTokenCleanupJob` (03:00) only runs if an instance happens to be awake.
- The login rate limit is counted per instance, not globally. Account lockout is in the database, so it still works.
