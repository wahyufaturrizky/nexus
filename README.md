<p><img src="apps/web/public/favicon.svg" alt="" height="44"></p>

# Nexus Identity

**Sign-in, users and permissions, with a trail of who did what.**

[![Checks](https://github.com/wahyufaturrizky/nexus/actions/workflows/checks.yml/badge.svg)](https://github.com/wahyufaturrizky/nexus/actions/workflows/checks.yml)

An identity service and its admin app. People register, sign in and manage their profile. Staff find users, assign roles and unlock accounts, and every important action lands in an audit log.

**Live demo:** https://nxus-dev.vercel.app. Choose a demo account, no password needed. The first visit after a quiet period takes longer while the API starts. The demo is public, so do not register with real data.

Java 21 · Spring Boot 3.5 · PostgreSQL 16 · Flyway · React 19 · TypeScript · Tailwind CSS 4 · Three.js

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React app<br/>dashboard, users, audit log, profile"]
  end
  subgraph API["Spring Boot, one deployable"]
    filter["security<br/>JWT, rate limit, lockout"]
    auth["auth<br/>sign-in, token rotation"]
    user["user<br/>accounts, roles"]
    audit["audit<br/>who did what"]
  end
  UI -->|"REST + JWT"| filter --> auth & user & audit
  auth & user -->|"same transaction"| audit
  auth & user & audit --> DB[("PostgreSQL")]
```

## How a stolen refresh token is caught

Access tokens live for 15 minutes. Refresh tokens live for 7 days, work once, and are stored only as a hash.

```mermaid
sequenceDiagram
  actor U as User
  actor T as Thief
  participant A as Identity API
  participant D as PostgreSQL

  U->>A: Sign in
  A->>D: Save hash of token 1
  A-->>U: Access token + token 1
  Note over T: Copies token 1
  U->>A: Refresh with token 1
  A->>D: Revoke token 1, save hash of token 2
  A-->>U: New access token + token 2
  T->>A: Refresh with token 1
  A->>D: Already used: revoke the whole session, write to the audit log
  A-->>T: 401
  Note over U,A: Token 2 no longer works either. The user signs in again.
```

## What happens when things go wrong

| Situation | Result | Where |
| --- | --- | --- |
| Somebody guesses passwords | Account locked for 15 minutes after five failures, and logins are limited per address | `LoginAttemptService`, `LoginRateLimitFilter` |
| A refresh token is used twice | The whole session is revoked | `RefreshTokenService.rotate` |
| Two admins edit the same user | The later save is refused, so nothing is overwritten | `version` on `User` |
| A non-admin tries to make someone an admin | Refused | `AuthorizationRules` |
| An admin tries to delete their own account | Refused | `UserController` |
| A deleted username is needed again | It can be reused, because uniqueness covers active users only | Partial unique index in `V1` |
| A change is rolled back | Its audit entry is rolled back with it | `AuditService` |
| Production starts without its secrets | It refuses to start, instead of using development values | `application-prod.yml` |

## Roles

| Role | View users | Update and unlock | Create, delete, assign roles | Read audit log |
| --- | --- | --- | --- | --- |
| `ADMIN` | Yes | Yes | Yes | Yes |
| `MANAGER` | Yes | Yes | No | Yes |
| `HELPDESK` | Yes | Yes | No | No |
| `USER` | Own profile only | No | No | No |

The app hides what a role cannot do. The API enforces it.

## Run it locally

You need Java 21, Node.js 22.22 or later, and Docker. Ports 3000, 5432 and 8080 must be free.

```bash
cd services/backend && docker compose up -d --wait && ./mvnw spring-boot:run
```

```bash
cd apps/web && npm install && npm run dev
```

| Open | For |
| --- | --- |
| http://localhost:3000 | The app. Choose a demo account to sign in. |
| http://localhost:8080/swagger-ui.html | API documentation |

Demo accounts are view only. To try the admin features, start the API with your own admin password (12 or more characters, mixed case, a digit and a symbol). It creates a user called `admin` on the first start:

```bash
cd services/backend && ADMIN_PASSWORD='choose-your-own' ./mvnw spring-boot:run
```

The JWT key in `application-local.yml` is for local development only. The `prod` profile never loads it.

## Demo accounts

A public demo of a user management system is an easy target, so there is no shared password to publish.

| Rule | Enforced in |
| --- | --- |
| Sign-in takes one click, and only works for three listed sample people | `DemoAccounts` |
| Their passwords are random and thrown away, so nobody can use or guess them | `DemoAccounts` |
| They can look but not change anything, including their own password | `UserPrincipal`, `SecurityConfig` |
| They see sample people only, never real accounts or visitors' IP addresses | `UserService`, `AuditController` |
| They are off unless `APP_DEMO_ENABLED` is `true` | `application.yml` |

## Tests

```bash
cd services/backend && ./mvnw test
```

Unit, security and full sign-in flow tests. Docker must be running, because the database tests use a real PostgreSQL container. GitHub Actions runs them on every push, along with the web type check and build.

## Deploy

Vercel serves the web app at `/` and runs the API as a container at `/api`, with PostgreSQL on Neon. Steps and limits: [docs/12-deploy-vercel-neon.md](docs/12-deploy-vercel-neon.md).

## Repository

| Folder | Contents |
| --- | --- |
| [`apps/web`](apps/web) | React app |
| [`services/backend`](services/backend) | Spring Boot API and database migrations |
| [`docs`](docs/README.md) | Step-by-step guide to building the service, and a Postman collection |

## Known limits

- The login rate limit is counted per running instance. Account lockout is stored in the database.
- Registration is open to anyone and does not verify the email address.
- JWTs use a shared secret. Several services verifying tokens would need a public key instead.
