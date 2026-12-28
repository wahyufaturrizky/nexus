# 02 · Database Schema with Flyway

Goal: design the identity schema in **plain SQL**, version it with Flyway, and understand each design choice.

## 1. The data model

```
┌──────────────┐      ┌──────────────┐      ┌──────────────┐      ┌───────────────────┐      ┌──────────────┐
│    users     │──<   │  user_roles  │   >──│    roles     │──<   │ role_permissions  │   >──│ permissions  │
│ id (UUID) PK │      │ user_id  FK  │      │ id PK        │      │ role_id       FK  │      │ id PK        │
│ username     │      │ role_id  FK  │      │ name UNIQUE  │      │ permission_id FK  │      │ name UNIQUE  │
│ email        │      └──────────────┘      └──────────────┘      └───────────────────┘      └──────────────┘
│ password_hash│
│ status       │──<  refresh_tokens (id, user_id FK, token_hash UNIQUE, family_id, expires_at, revoked_at)
│ ...          │
└──────────────┘     audit_logs (append-only: who did what, when, to what, from where)
```

- A **user** has many **roles** and a role belongs to many users: many-to-many, so we use a **junction table** `user_roles`.
- A **role** bundles many **permissions**: `role_permissions`.
- Code checks **permissions** (`USER_DELETE`), not roles (`ADMIN`). Then you can give a new role "HELPDESK" the permission `USER_UPDATE` without changing any Java code. Chapter 06 goes deeper.

## 2. Migration V1: the schema

Flyway file naming: `V<version>__<description>.sql` (**two** underscores).

`src/main/resources/db/migration/V1__create_identity_schema.sql`

```sql
-- =====================================================================
-- Roles & permissions (RBAC)
-- =====================================================================
CREATE TABLE roles (
    id          BIGSERIAL    PRIMARY KEY,
    name        VARCHAR(50)  NOT NULL,
    description VARCHAR(255),
    CONSTRAINT uk_roles_name UNIQUE (name)
);

CREATE TABLE permissions (
    id          BIGSERIAL    PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    CONSTRAINT uk_permissions_name UNIQUE (name)
);

CREATE TABLE role_permissions (
    role_id       BIGINT NOT NULL,
    permission_id BIGINT NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    CONSTRAINT fk_rp_role       FOREIGN KEY (role_id)       REFERENCES roles (id)       ON DELETE CASCADE,
    CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE
);

-- =====================================================================
-- Users
-- =====================================================================
CREATE TABLE users (
    id                    UUID         PRIMARY KEY,
    username              VARCHAR(50)  NOT NULL,
    email                 VARCHAR(255) NOT NULL,
    password_hash         VARCHAR(100) NOT NULL,
    full_name             VARCHAR(150) NOT NULL,
    status                VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
    failed_login_attempts INT          NOT NULL DEFAULT 0,
    locked_until          TIMESTAMPTZ,
    password_changed_at   TIMESTAMPTZ,
    last_login_at         TIMESTAMPTZ,
    deleted_at            TIMESTAMPTZ,                 -- soft delete marker
    version               BIGINT       NOT NULL DEFAULT 0,  -- optimistic locking
    created_at            TIMESTAMPTZ  NOT NULL,
    created_by            VARCHAR(100),
    updated_at            TIMESTAMPTZ  NOT NULL,
    updated_by            VARCHAR(100),
    CONSTRAINT ck_users_status CHECK (status IN ('ACTIVE', 'DISABLED'))
);

-- Uniqueness only among NON-deleted users (partial unique index).
-- A soft-deleted "alice" doesn't block creating a new "alice".
CREATE UNIQUE INDEX ux_users_username_active ON users (username) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_users_email_active    ON users (email)    WHERE deleted_at IS NULL;

CREATE TABLE user_roles (
    user_id UUID   NOT NULL,
    role_id BIGINT NOT NULL,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles (id)
);
-- The PK index (user_id, role_id) serves "roles of a user".
-- This one serves "users having a role":
CREATE INDEX ix_user_roles_role ON user_roles (role_id);

-- =====================================================================
-- Refresh tokens (we store only a SHA-256 HASH, never the raw token)
-- =====================================================================
CREATE TABLE refresh_tokens (
    id          UUID         PRIMARY KEY,
    user_id     UUID         NOT NULL,
    token_hash  VARCHAR(64)  NOT NULL,
    family_id   UUID         NOT NULL,   -- all tokens from one login share a family
    expires_at  TIMESTAMPTZ  NOT NULL,
    revoked_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_ip  VARCHAR(45),             -- 45 = max length of an IPv6 string
    user_agent  VARCHAR(255),
    CONSTRAINT uk_refresh_tokens_hash UNIQUE (token_hash),
    CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_refresh_tokens_user   ON refresh_tokens (user_id);
CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);

-- =====================================================================
-- Audit trail (append-only)
-- =====================================================================
CREATE TABLE audit_logs (
    id           BIGSERIAL    PRIMARY KEY,
    occurred_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    actor        VARCHAR(100) NOT NULL,     -- username or 'anonymous' / 'system'
    action       VARCHAR(50)  NOT NULL,     -- LOGIN_SUCCESS, USER_CREATED ...
    target_type  VARCHAR(50),
    target_id    VARCHAR(100),
    ip_address   VARCHAR(45),
    details      TEXT
);
CREATE INDEX ix_audit_logs_occurred_at ON audit_logs (occurred_at DESC);
CREATE INDEX ix_audit_logs_actor       ON audit_logs (actor);
```

### 🧠 Why each choice

| Choice | Reason |
|---|---|
| `UUID` for users | IDs are **not guessable/enumerable** (`/users/1`, `/users/2`...), they can be generated by the app before insert, and they're safe to merge across services/databases. Trade-off: 16 bytes vs 8 and random insert order in B-tree indexes (UUIDv7 fixes that). |
| `BIGSERIAL` for roles/permissions | Small, internal lookup tables. Numeric keys are fine. |
| Named constraints (`uk_…`, `fk_…`, `ck_…`) | Error messages and migrations become readable. The DB enforces integrity even if a bug slips past Java validation. |
| `TIMESTAMPTZ` | Stores an absolute instant. Always store **UTC**, convert at the UI. |
| `CHECK (status IN …)` | Defence in depth: invalid status is impossible even from a manual SQL update. |
| Partial unique index | Soft delete + uniqueness. (Oracle has no partial index; there you use a function-based unique index such as `CASE WHEN deleted_at IS NULL THEN username END`.) |
| `version` column | **Optimistic locking**: two admins editing the same user at once. The second save fails instead of silently overwriting the first. |
| `ON DELETE CASCADE` on junction tables | Deleting a role cleans up its mappings automatically. |
| Hash refresh tokens | If the DB leaks, the attacker can't use the stored values (same idea as password hashing). |
| Index on every FK used in lookups | Postgres does **not** auto-index foreign keys (unlike PKs and UNIQUE). Unindexed FKs cause slow joins and lock escalation on parent deletes. |

## 3. Migration V2: seed roles & permissions

`src/main/resources/db/migration/V2__seed_roles_and_permissions.sql`

```sql
INSERT INTO roles (name, description) VALUES
    ('ADMIN',   'Full administrative access'),
    ('MANAGER', 'Can view and update users, read audit logs'),
    ('USER',    'Regular user: self-service only');

INSERT INTO permissions (name, description) VALUES
    ('USER_READ',   'View any user'),
    ('USER_CREATE', 'Create users'),
    ('USER_UPDATE', 'Update any user, unlock accounts'),
    ('USER_DELETE', 'Delete users'),
    ('USER_ROLE_ASSIGN', 'Assign roles to users'),
    ('AUDIT_READ',  'Read audit logs');

-- ADMIN gets every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.name = 'ADMIN';

-- MANAGER gets a subset
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('USER_READ', 'USER_UPDATE', 'AUDIT_READ')
WHERE r.name = 'MANAGER';

-- USER gets no admin permissions (self-service is handled by ownership rules)
```

> The first **admin user** is *not* seeded in SQL. A password hash committed to git is a security finding. In chapter 05 we create the admin at startup from environment variables.

## 4. Run the migrations

```bash
./mvnw spring-boot:run
```

Log:

```
Migrating schema "public" to version "1 - create identity schema"
Migrating schema "public" to version "2 - seed roles and permissions"
Successfully applied 2 migrations
```

Stop the app (Ctrl+C) and explore with SQL:

```bash
psql "postgresql://identity:identity@localhost:5432/identity"
```

```sql
\dt                                   -- list tables
\d users                              -- describe table, indexes, constraints
SELECT * FROM flyway_schema_history;  -- Flyway's own bookkeeping

-- Which permissions does each role have? (practice JOIN + GROUP BY)
SELECT r.name AS role, string_agg(p.name, ', ' ORDER BY p.name) AS permissions
FROM roles r
LEFT JOIN role_permissions rp ON rp.role_id = r.id
LEFT JOIN permissions p       ON p.id = rp.permission_id
GROUP BY r.name
ORDER BY r.name;
```

Expected:

```
  role   |                              permissions
---------+------------------------------------------------------------------------
 ADMIN   | AUDIT_READ, USER_CREATE, USER_DELETE, USER_READ, USER_ROLE_ASSIGN, USER_UPDATE
 MANAGER | AUDIT_READ, USER_READ, USER_UPDATE
 USER    |
```

🧠 **Why `LEFT JOIN`?** With an `INNER JOIN` the `USER` role (no permissions) would vanish from the result. This is a classic interview SQL question.

## 5. Flyway rules (memorise these)

1. **Never edit a migration that has already run** in any shared environment. Flyway stores a checksum, so editing a file makes startup fail with `Validate failed: Migration checksum mismatch`. Write a new `V3__...` instead.
2. Migrations run **in order, once**, inside a transaction (Postgres supports transactional DDL; **Oracle and MySQL don't**, so a failed Oracle migration can leave half-applied DDL behind).
3. Locally you may reset everything: `docker compose down -v && docker compose up -d`.
4. For big tables in production, prefer **expand/contract**: add the new column (nullable) → backfill → switch the code → drop the old column in a later release. That gives zero-downtime deployments.

## 🏋️ Exercises

1. Write a query that counts users per role (it returns 0s for now, which is fine).
2. Try to violate the check constraint:
   `INSERT INTO users (id, username, email, password_hash, full_name, status, created_at, updated_at) VALUES (gen_random_uuid(), 'x','x@x.com','x','X','BANNED', now(), now());`
   Read the error message and see how the constraint name appears in it.

## ✅ Checkpoint

- `flyway_schema_history` has 2 successful rows
- The role/permission query returns the table above

Next: [03 · Entities & repositories](03-entities-repositories.md)
