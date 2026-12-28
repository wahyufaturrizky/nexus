# 08 · Testing with Postman & SQL

Goal: exercise every feature end-to-end from Postman, then look **inside the database** to understand what each API call really did, including query plans, indexes and locks.

## Part A · Postman

### 1. Import the collection

1. Postman → **Import** → select `docs/postman/identity-service.postman_collection.json`.
2. Click the collection → **Variables** tab. Check `baseUrl` = `http://localhost:8080` and the admin credentials match your `application-local.yml`.
3. Collection → **Authorization** tab: the default is `Bearer {{adminToken}}`. Requests that need another identity override it (`userToken`, `managerToken`, or *No Auth*).

### 2. How the collection works

```
0. Health
1. Auth (admin)            login → saves adminToken + adminRefreshToken; 401 cases
2. Users CRUD (admin)      creates maria<suffix> (MANAGER) and bob<suffix> (USER), list/search/get/update, 409 on stale version
3. Validation & errors     400 / 404 / 409 problem+json responses
4. Authorization (RBAC)    logs in as maria and bob, checks the permission matrix (200/403)
5. Token lifecycle         refresh rotation, reuse detection, password change revokes sessions, logout
6. Audit & cleanup         audit log, soft delete
```

Each request has a **Tests** script, e.g. after login:

```javascript
pm.test('status is 200', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.collectionVariables.set('adminToken', b.accessToken);   // later requests use {{adminToken}}
```

A pre-request script on "Create manager" generates a random `suffix`, so you can re-run the whole collection without "username already taken".

### 3. Run it

- **Whole suite**: right-click collection → **Run collection** → keep the order → **Run**. Every test should be green.
- **One by one**: click through the requests in order and read each response. Do this the first time.
- **From the terminal / CI** (Newman, Postman's CLI runner):

```bash
npx newman run ../../docs/postman/identity-service.postman_collection.json
```

⚠️ The login rate limiter (10/min/IP, chapter 07) can trip if you run the suite several times within a minute. Wait 60 s.

### 4. Things to try by hand

| Experiment | Expected |
|---|---|
| Copy `adminToken` into https://jwt.io | You can read every claim. **That's why no secrets go in a JWT.** |
| Change one character in the token's payload and call `/auth/me` | 401 "Invalid access token" (signature mismatch) |
| Set `access-token-ttl: 1m`, restart, wait 70 s, call `/auth/me` | 401 "Access token expired" → call `/auth/refresh` |
| Send `X-Correlation-Id: demo-12345678` | Same value in the response header and in the app log |
| Wrong password 5× for maria, then correct | "Account locked" → admin calls `POST /users/{mariaId}/unlock` → login works |
| Disable maria (`PUT` with `"status":"DISABLED"`), then use her refresh token | 401 (all her refresh tokens were revoked on disable); her login → 401 "Account disabled" |
| …but call `GET /users` with maria's **access** token right after disabling | Still 200 until it expires. That's the stateless-JWT trade-off from chapter 05 |

## Part B · SQL: see what really happened

Connect:

```bash
psql "postgresql://identity:identity@localhost:5432/identity"
```

### 5. After running the collection

```sql
-- Users, including soft-deleted ones (Hibernate hides them, SQL doesn't)
SELECT username, status, deleted_at IS NOT NULL AS deleted, version, created_by, updated_by
FROM users ORDER BY created_at;

-- Login sessions: one family per login; rotation chain inside a family
SELECT u.username, rt.family_id, rt.created_at, rt.revoked_at, rt.expires_at
FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
ORDER BY u.username, rt.family_id, rt.created_at;

-- Active sessions per user
SELECT u.username, count(*) AS active_refresh_tokens
FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
WHERE rt.revoked_at IS NULL AND rt.expires_at > now()
GROUP BY u.username;

-- Security timeline
SELECT occurred_at, actor, action, target_id, ip_address, details
FROM audit_logs ORDER BY id DESC LIMIT 30;

-- Failed logins per actor in the last hour (what a SOC analyst would run)
SELECT actor, count(*) FROM audit_logs
WHERE action = 'LOGIN_FAILURE' AND occurred_at > now() - interval '1 hour'
GROUP BY actor ORDER BY 2 DESC;

-- HikariCP's connections as seen by Postgres
SELECT pid, application_name, state, left(query, 60) AS query
FROM pg_stat_activity WHERE datname = 'identity';
```

### 6. Performance lab: indexes and EXPLAIN

Insert 100,000 fake users:

```sql
INSERT INTO users (id, username, email, password_hash, full_name, status,
                   created_at, created_by, updated_at, updated_by)
SELECT gen_random_uuid(),
       'loaduser' || g,
       'loaduser' || g || '@example.com',
       '{bcrypt}not-a-real-hash',                -- these accounts can never log in
       'Load Test User ' || g,
       CASE WHEN g % 10 = 0 THEN 'DISABLED' ELSE 'ACTIVE' END,
       now() - (g || ' minutes')::interval, 'seed',
       now(), 'seed'
FROM generate_series(1, 100000) AS g;

ANALYZE users;     -- refresh planner statistics
```

**Query 1: login lookup** (what `findWithRolesByUsername` does):

```sql
EXPLAIN ANALYZE
SELECT * FROM users WHERE username = 'loaduser77777' AND deleted_at IS NULL;
```

Look for `Index Scan using ux_users_username_active`. The partial unique index from chapter 02 does double duty. Execution time is well under 1 ms.

**Query 2: the default list page** (`ORDER BY created_at DESC LIMIT 20`):

```sql
EXPLAIN ANALYZE
SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 20;
```

You'll likely see `Seq Scan` + `Sort` (top-N heapsort) over all 100k rows. Fix it with a migration:

`src/main/resources/db/migration/V4__users_list_indexes.sql`

```sql
CREATE INDEX ix_users_created_at_active ON users (created_at DESC) WHERE deleted_at IS NULL;

-- For "contains" search (LIKE '%ali%'), a normal B-tree index can't help.
-- Trigram GIN indexes can:
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX ix_users_username_trgm ON users USING gin (lower(username) gin_trgm_ops);
CREATE INDEX ix_users_email_trgm    ON users USING gin (lower(email)    gin_trgm_ops);
```

Restart the app (Flyway applies V4), then re-run Query 2. It becomes an `Index Scan` reading only ~20 rows.

**Query 3: search** (what `UserSpecifications` generates):

```sql
EXPLAIN ANALYZE
SELECT * FROM users
WHERE deleted_at IS NULL AND lower(username) LIKE '%user4242%';
```

Compare before and after V4: `Seq Scan` → `Bitmap Index Scan on ix_users_username_trgm`.

🧠 **Reading EXPLAIN**: read from the innermost/bottom node upward. Check: scan type (Seq / Index / Index Only / Bitmap), `rows=` estimated vs actual (a big mismatch means stale stats, so run `ANALYZE`), and where the time goes.

🧠 **Deep pagination**: `OFFSET 90000 LIMIT 20` still reads and discards 90,000 rows. For infinite scroll or exports use **keyset pagination**: `WHERE created_at < :lastSeen ORDER BY created_at DESC LIMIT 20`.

Check the API with the bigger data set: `GET /api/v1/users?q=loaduser42&size=5`, and look at the SQL Hibernate prints in the console (one `select`, one batched `roles` select, one `count`).

Clean up afterwards:

```sql
DELETE FROM users WHERE created_by = 'seed';
```

### 7. Concurrency lab: locks with two terminals

Open **two** psql sessions, A and B.

**Optimistic locking** (what `@Version` does):

```sql
-- pick a user
SELECT id, version FROM users WHERE username = 'admin';

-- A:
UPDATE users SET full_name = 'Edited by A', version = version + 1
WHERE username = 'admin' AND version = 0;      -- use the version you saw → UPDATE 1
-- B (same stale version):
UPDATE users SET full_name = 'Edited by B', version = version + 1
WHERE username = 'admin' AND version = 0;      -- UPDATE 0 → Hibernate turns this into OptimisticLockException
```

**Pessimistic locking** (what `findByTokenHash` with `PESSIMISTIC_WRITE` does):

```sql
-- A:
BEGIN;
SELECT id FROM refresh_tokens ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
-- B:
BEGIN;
SELECT id FROM refresh_tokens ORDER BY created_at DESC LIMIT 1 FOR UPDATE;   -- ⏳ blocks...
-- A:
COMMIT;            -- B continues immediately
-- B:
COMMIT;
```

That's why two simultaneous `/auth/refresh` calls with the same token can't both succeed.

**Read Committed** (Postgres/Oracle default isolation):

```sql
-- A:
BEGIN;
SELECT full_name FROM users WHERE username = 'admin';     -- value X
-- B (autocommit):
UPDATE users SET full_name = 'Changed' WHERE username = 'admin';
-- A:
SELECT full_name FROM users WHERE username = 'admin';     -- now 'Changed' → "non-repeatable read"
COMMIT;
```

Repeat with `BEGIN ISOLATION LEVEL REPEATABLE READ;` in A. The second select still shows X.

| Use | Optimistic (`@Version`) | Pessimistic (`FOR UPDATE`) |
|---|---|---|
| Conflicts | rare | frequent / must not happen |
| Cost | none until conflict; loser retries | holds row locks; risk of waits/deadlocks |
| Example | editing a user profile | consuming a one-time token, debiting a balance |

## ✅ Checkpoint

- The Postman collection runs fully green
- You can explain each row in `refresh_tokens` for one family
- You saw a `Seq Scan` turn into an `Index Scan` after V4
- You reproduced a blocking `FOR UPDATE` and a 0-row optimistic update

Next: [09 · Automated tests](09-automated-tests.md)
