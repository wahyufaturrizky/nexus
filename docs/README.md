# Identity Service: Learn Spring Boot + SQL by Building Enterprise Auth

A hands-on tutorial. By the end you will have built, run and tested an **identity service** (user management + authentication + authorization) like the ones used inside large enterprise and government organisations.

## What you will build

```
                 ┌───────────────────────────────────────────────┐
  Postman  ───▶  │  identity-service (Spring Boot 3.5, Java 21)  │
  (HTTP/JSON)    │                                               │
                 │  Security filter chain                        │
                 │    └─ JwtAuthenticationFilter (Bearer token)  │
                 │  Controllers  (/api/v1/auth, /api/v1/users)   │
                 │  Services     (business rules, @Transactional)│
                 │  Repositories (Spring Data JPA / Hibernate)   │
                 └──────────────────────┬────────────────────────┘
                                        │ JDBC (HikariCP pool)
                                        ▼
                         PostgreSQL 16 (Docker), schema by Flyway
```

Features:

| Area | What you get |
|---|---|
| User CRUD | Create, read (paginated + search), update, soft delete, with optimistic locking |
| Authentication | Login with username/password (BCrypt), **JWT access token** (15 min), **refresh token** (7 days, rotated, stored hashed in DB) |
| Session control | Logout, logout from all devices, refresh-token **reuse detection** |
| Authorization | **RBAC**: Users → Roles → Permissions; URL rules + method security (`@PreAuthorize`) + ownership checks ("users can read themselves") |
| Account safety | Password policy, account lockout after 5 failed logins, disabled accounts |
| Enterprise extras | Audit trail table, RFC 9457 error responses, validation, correlation ID logging, Swagger UI, Actuator health |
| Testing | Postman collection (auto-saves tokens), SQL inspection, JUnit + Testcontainers integration tests |

## The chapters (do them in order)

| # | Chapter | You learn |
|---|---|---|
| 00 | [Prerequisites & setup](00-prerequisites-setup.md) | JDK, Maven, Docker, Postgres, Postman |
| 01 | [Project bootstrap](01-project-bootstrap.md) | Maven `pom.xml`, project layout, `application.yml`, profiles, first run |
| 02 | [Database schema with Flyway](02-database-schema-flyway.md) | SQL DDL, constraints, indexes, migrations, seed data |
| 03 | [Entities & repositories](03-entities-repositories.md) | JPA mapping, relationships, auditing, soft delete, N+1 and `@EntityGraph` |
| 04 | [User CRUD API](04-user-crud-api.md) | DTOs, validation, service layer, transactions, controllers, error handling |
| 05 | [Authentication with JWT](05-authentication-jwt.md) | Spring Security filter chain, BCrypt, JWT, refresh-token rotation, lockout |
| 06 | [Authorization (RBAC)](06-authorization-rbac.md) | Roles vs permissions, `@PreAuthorize`, ownership rules, 401 vs 403 |
| 07 | [Enterprise hardening](07-enterprise-hardening.md) | Audit log, correlation IDs, CORS, Swagger, Actuator, secrets, rate limiting |
| 08 | [Testing with Postman & SQL](08-testing-postman-sql.md) | End-to-end scenarios, inspecting the DB, `EXPLAIN ANALYZE` |
| 09 | [Automated tests](09-automated-tests.md) | Unit tests (Mockito), slice tests, Testcontainers integration tests |
| 10 | [From one service to microservices](10-microservices-next-steps.md) | API gateway, service-to-service auth, Kafka, Keycloak, Docker/K8s |
| 12 | [Deploy to Vercel + Neon](12-deploy-vercel-neon.md) | Container backend, static frontend, managed Postgres |

A ready-made Postman collection is in [`postman/`](postman/).

📖 **New to Java backend terms?** (JPA, Hibernate, JDBC, HikariCP, Maven, beans...) Keep the [**Glossary**](GLOSSARY.md) open while you work. Every tool is explained with a front-end/Node.js comparison and a one-line interview explanation.

## How to use this tutorial

1. **Type the code yourself.** Don't copy-paste whole files. Typing it is how the annotations and patterns stick.
2. Every chapter ends with a **✅ Checkpoint**. Don't move on until it passes.
3. Read each **🧠 Why** box. Those are the things interviewers ask about.
4. **💬 Interview angle** boxes give you sentences you can reuse when you explain your design.
5. If something breaks, read the *whole* stack trace from the bottom "Caused by:" upward. This is a senior skill in itself.

Suggested pace for a one-week runway:

| Day | Chapters |
|---|---|
| 1 | 00, 01, 02 |
| 2 | 03, 04 |
| 3 | 05 |
| 4 | 06, 07 |
| 5 | 08, 09 |
| 6 | 10, 12 |
| 7 | Rebuild the login flow from memory, rest |

Final project folder (created in chapter 01, next to `docs/`):

```
nexus/
├── docs/                      ← this tutorial
└── services/
    └── backend/               ← your code (identity-service), run all commands from here
        ├── docker-compose.yml
        ├── mvnw
        ├── pom.xml
        └── src/main/java/com/example/identity/...
```
