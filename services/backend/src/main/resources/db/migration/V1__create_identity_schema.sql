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
