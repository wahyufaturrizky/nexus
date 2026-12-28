-- Demo accounts: one-click sign-in without a password, read-only, and limited to each other's data.
ALTER TABLE users ADD COLUMN demo BOOLEAN NOT NULL DEFAULT FALSE;
