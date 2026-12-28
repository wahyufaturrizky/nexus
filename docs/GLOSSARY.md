# Glossary: Java Backend Terms Explained for a Front-End Developer

Every tool and term used in this tutorial, explained with **what it is**, **a front-end/Node.js comparison**, and **a one-liner you can say in an interview**.

> Keep this file open in a second tab while you do the chapters.

---

## 0. The big picture first

What happens when Postman calls `GET /api/v1/users`:

```
Postman (like your browser / axios)
   │  HTTP request
   ▼
Tomcat ......................... the web server inside your app (like Node's http server)
   ▼
Spring Security filters ........ like Express middleware: checks the JWT, decides 401/403
   ▼
DispatcherServlet .............. Spring's router: finds the right controller method
   ▼
@RestController ................ your route handler (like an Express route / Next.js API route)
   ▼
@Service ....................... business logic, @Transactional
   ▼
Spring Data JPA repository ..... "userRepository.findAll()" (like Prisma's prisma.user.findMany())
   ▼
JPA → Hibernate ................ ORM: turns Java objects ⇄ SQL rows
   ▼
HikariCP ....................... connection pool: hands out an already-open DB connection
   ▼
JDBC + PostgreSQL JDBC driver .. the low-level "send SQL over the network" layer (like the `pg` npm package)
   ▼
PostgreSQL ..................... the database
```

The response goes back up the same way. **Jackson** turns your Java object into JSON at the controller.

### Rosetta stone: front-end/Node ⇄ Java/Spring

| You know (JS/Node world) | Java/Spring equivalent |
|---|---|
| Node.js runtime | **JVM** |
| npm / yarn / pnpm | **Maven** (or Gradle) |
| `package.json` | **`pom.xml`** |
| `node_modules` (downloaded deps) | `~/.m2/repository` |
| npm registry | **Maven Central** |
| `npx` pinned tool version | **Maven Wrapper** (`./mvnw`) |
| Express / NestJS / Fastify | **Spring Boot** (Spring MVC) |
| Express middleware | **Servlet Filter** / Spring Security filter chain |
| NestJS dependency injection (`@Injectable`) | **Spring IoC / DI** (`@Service`, `@Component`) |
| NestJS decorators | Java **annotations** (`@GetMapping`, `@Valid`) |
| `.env` / `process.env` | `application.yml` + environment variables |
| `.env.development` / `.env.production` | **Spring profiles** (`application-local.yml`, `application-prod.yml`) |
| Prisma / TypeORM / Sequelize | **JPA + Hibernate** (+ Spring Data JPA) |
| `pg` (node-postgres) | **JDBC + PostgreSQL driver** |
| `new Pool()` from `pg` | **HikariCP** |
| Prisma Migrate / Knex migrations | **Flyway** |
| Zod / Yup / class-validator | **Bean Validation** (`@NotBlank`, `@Email`) |
| `JSON.stringify` / `JSON.parse` | **Jackson** |
| TypeScript `interface`/`type` for API payloads | **DTO** (we use Java `record`s) |
| Jest / Vitest | **JUnit 5** |
| `jest.fn()` / `vi.mock()` | **Mockito** |
| `expect(x).toBe(y)` | **AssertJ** `assertThat(x).isEqualTo(y)` |
| Supertest | **MockMvc** |
| Passport.js / NextAuth | **Spring Security** |
| `jsonwebtoken` npm package | **jjwt** |
| `bcrypt` npm package | `BCryptPasswordEncoder` |
| `cors` npm middleware | Spring `CorsConfigurationSource` |
| Swagger UI / `swagger-jsdoc` | **springdoc-openapi** |
| `console.log` / winston / pino | **SLF4J + Logback** (`log.info(...)`) |
| `/health` endpoint you write yourself | **Spring Boot Actuator** |
| `useContext` / global store for "current user" | **SecurityContextHolder** |

---

## 1. Java platform & build

**JVM (Java Virtual Machine)**: The program that runs compiled Java code (`.class` files / `.jar`). Java compiles to *bytecode*, and the JVM runs that bytecode on any OS.
*Comparison:* like the Node.js runtime running your JS.
*Interview:* "Java compiles to bytecode that the JVM runs. The JIT compiler optimises hot code at runtime, and the garbage collector manages memory."

**JDK vs JRE**: **JDK** (Java Development Kit) = compiler (`javac`) + tools + runtime, which you need for development. **JRE** (Java Runtime Environment) = just enough to *run* Java. That's why our Dockerfile builds with a JDK image but runs on a smaller JRE image.

**LTS (Long-Term Support)**: Java versions supported for many years: 8, 11, 17, **21**, 25. Enterprises only use LTS versions.

**Maven**: Build tool + dependency manager. It downloads libraries, compiles, runs tests, and packages a `.jar`.
*Comparison:* npm + webpack/vite build in one tool.
Common commands: `./mvnw spring-boot:run` (like `npm run dev`), `./mvnw test` (like `npm test`), `./mvnw package` (like `npm run build`).

**`pom.xml` (Project Object Model)**: Maven's config file listing dependencies, Java version and plugins. *Comparison:* `package.json`.

**groupId / artifactId / version**: How a library is identified, e.g. `org.postgresql : postgresql : 42.7.4`. *Comparison:* an npm package name + version, with groupId acting like an npm scope (`@company/...`).

**Dependency `scope`**: `compile` (default, like `dependencies`), `test` (like `devDependencies` used only in tests), `runtime` (needed only when running, not when compiling, e.g. the DB driver), `optional`.

**Maven Wrapper (`mvnw`)**: A script committed to the repo that downloads the exact Maven version the project expects, so everyone and the CI server use the same one.

**JAR (Java ARchive)**: A zip of compiled classes. Spring Boot builds a **"fat JAR"** containing your code + all dependencies + Tomcat, which you run with `java -jar app.jar`. *Comparison:* your built `dist/` folder bundled together with `node_modules` into one file.

**Annotation (`@Something`)**: Metadata on classes/methods/fields that frameworks read to add behaviour. *Comparison:* TypeScript/NestJS decorators.

**Record (`record UserResponse(...)`)**: A short immutable data class (Java 16+). The compiler generates constructor, getters, `equals`, `hashCode`, `toString`. *Comparison:* a readonly TypeScript type, but it's a real class.

**Lombok**: A library that generates boilerplate (getters, setters, constructors) at compile time from annotations like `@Getter`, `@RequiredArgsConstructor`, `@Slf4j`. Not part of Java itself.

**Jakarta EE (`jakarta.*`) vs `javax.*`**: The standard Java enterprise APIs (Persistence, Validation, Servlet). They were renamed from `javax.*` to `jakarta.*`. Spring Boot 3+ uses **`jakarta.*`**. If an old tutorial imports `javax.persistence`, it's outdated.

---

## 2. Spring

**Spring Framework**: The core Java framework for building applications. It provides dependency injection, web MVC, transactions, security integration, and more.

**Spring Boot**: Spring Framework with **opinionated defaults**: auto-configuration, embedded web server, starters, Actuator. You write almost no config.
*Comparison:* Spring Framework is like React, and Spring Boot is like Next.js (batteries included, conventions over config).
*Interview:* "Spring Boot auto-configures beans based on what's on the classpath, so adding the JPA starter plus a Postgres driver gives me a DataSource, connection pool, EntityManager and transaction manager with zero code."

**Starter (`spring-boot-starter-xxx`)**: A dependency bundle for one feature. `spring-boot-starter-web` = Spring MVC + Tomcat + Jackson. *Comparison:* a meta-package that installs several npm packages at once.

**Auto-configuration**: Boot looks at your classpath and properties and creates beans for you, *unless you define your own*. That's why defining our own `UserDetailsService` replaced the default one.

**Bean**: An object created and managed by Spring (one shared instance by default = *singleton*). Your `@Service`, `@Repository` and `@RestController` classes become beans.

**IoC container / ApplicationContext**: The "box" holding all beans. Spring creates them, wires them together, and destroys them on shutdown. **IoC** = Inversion of Control: the framework creates your objects, not you.

**DI (Dependency Injection)**: Instead of `new UserRepository()`, you declare it in the constructor and Spring passes it in. That makes testing easy, because you can pass a mock.
*Comparison:* NestJS constructor injection, or React Context providing a dependency.

**Stereotype annotations**:
| Annotation | Meaning |
|---|---|
| `@Component` | Generic bean |
| `@Service` | Business logic bean |
| `@Repository` | Data access bean (also translates DB exceptions) |
| `@RestController` | HTTP handler; return values become JSON |
| `@Configuration` + `@Bean` | A class with factory methods that create beans manually |

**`@RestControllerAdvice`**: A global exception handler for all controllers. *Comparison:* a global error-handling middleware in Express (`app.use((err, req, res, next) => ...)`), or a React Error Boundary for the whole API.

**`application.yml`**: The app's configuration file (DB URL, ports, JWT settings). `${DB_URL:default}` reads an environment variable with a fallback. *Comparison:* `.env` + `process.env.DB_URL ?? 'default'`.

**Profile**: A named set of config (`local`, `test`, `prod`). `application-local.yml` is loaded only when the `local` profile is active. *Comparison:* `.env.development` vs `.env.production`.

**`@ConfigurationProperties`**: Binds a block of YAML (e.g. `app.security.jwt.*`) into a typed Java object. *Comparison:* parsing env vars with a Zod schema into a typed config object.

**Embedded Tomcat**: The web server (HTTP listener) packaged *inside* your app. You don't install a server separately. *Comparison:* Node's built-in `http` server that Express runs on.

**Servlet**: The Java standard for handling HTTP requests. Tomcat is a "servlet container". You rarely touch servlets directly.

**DispatcherServlet**: Spring MVC's front controller. It receives every request and routes it to the right `@GetMapping`/`@PostMapping` method. *Comparison:* Express's router.

**Jackson**: The JSON library. It converts Java objects ⇄ JSON automatically in controllers. *Comparison:* `JSON.stringify`/`JSON.parse` but type-aware.

**Bean Validation (Jakarta Validation / Hibernate Validator)**: Annotations like `@NotBlank`, `@Email`, `@Size` on DTOs, triggered by `@Valid`. **Hibernate Validator** is the implementation. Despite the name, it has *nothing to do with the database*. *Comparison:* Zod / class-validator.

**AOP (Aspect-Oriented Programming) & proxy**: Spring wraps your bean in a **proxy** object that runs extra code before/after your method. That's how `@Transactional` (open/commit transaction), `@PreAuthorize` (check permission) and `@Cacheable` work. *Comparison:* a higher-order function / wrapper around your function, like `withAuth(handler)`.
*Gotcha:* calling another method in the *same* class (`this.foo()`) skips the proxy, so the annotation is ignored.

**`@Transactional`**: Runs the method inside a DB transaction: commit if it succeeds, rollback on a RuntimeException.

**Actuator**: Built-in operational endpoints: `/actuator/health`, `/actuator/metrics`, `/actuator/info`. Kubernetes uses health to know whether the app is alive and ready.

**`@Scheduled`**: Run a method on a timer/cron. *Comparison:* `node-cron` / `setInterval`.

---

## 3. Database layer (the confusing part, made clear)

Think of it as **layers**, from lowest to highest:

```
 ┌───────────────────────────────────────────────┐
 │ Spring Data JPA   "interface UserRepository"  │  ← you write only an interface
 ├───────────────────────────────────────────────┤
 │ JPA               the STANDARD (rules / API)  │  ← @Entity, @Id, EntityManager
 ├───────────────────────────────────────────────┤
 │ Hibernate         the IMPLEMENTATION of JPA   │  ← generates SQL, caching, lazy loading
 ├───────────────────────────────────────────────┤
 │ HikariCP          connection POOL             │  ← reuses open connections
 ├───────────────────────────────────────────────┤
 │ JDBC              the STANDARD low-level API  │  ← Connection, PreparedStatement, ResultSet
 ├───────────────────────────────────────────────┤
 │ PostgreSQL JDBC driver  the IMPLEMENTATION    │  ← speaks Postgres's network protocol
 └───────────────────────────────────────────────┘
                     ▼
                PostgreSQL server
```

**SQL**: The language for querying relational databases (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `JOIN`).

**PostgreSQL ("Postgres")**: The open-source relational database we use. Alternatives you'll hear about: **Oracle** (very common in banks/government), MySQL, SQL Server, DB2.

**psql**: Postgres's command-line client for typing SQL directly. *Comparison:* a REPL for the database. GUI alternatives: DBeaver, pgAdmin.

**JDBC (Java Database Connectivity)**: The **standard Java API** for talking to *any* relational database: open a connection, send SQL, read rows. Low level and verbose.
*Comparison:* the raw `pg` npm client: `client.query('SELECT ...', [params])`.
*Interview:* "JDBC is the low-level standard API every Java DB tool is built on. JPA/Hibernate generate SQL and execute it through JDBC."

**JDBC driver**: A library that *implements* JDBC for one specific database (`org.postgresql:postgresql` for Postgres, `ojdbc` for Oracle). Switch databases by swapping the driver and the URL `jdbc:postgresql://...`.

**DataSource**: The object your app asks for DB connections. In Spring Boot, the DataSource *is* the HikariCP pool.

**Connection pool / HikariCP**: Opening a DB connection is slow (network + authentication, maybe ~20-100 ms). A **pool** opens a few connections at startup and **lends** them to requests, which return them when done. **HikariCP** is the fastest, most popular pool, and Spring Boot's default.
*Comparison:* `const pool = new Pool({ max: 10 })` in node-postgres.
*Analogy:* a taxi stand: instead of buying a car for every trip, you borrow one of 10 waiting taxis and bring it back.
Settings we used: `maximum-pool-size: 10` (max simultaneous DB connections), `connection-timeout: 5000` (wait max 5 s for a free connection, then error).
*Interview:* "HikariCP keeps a pool of open JDBC connections so requests don't pay connection setup cost. Pool size must match what the database can handle. More app instances × pool size = total DB connections."

**ORM (Object-Relational Mapping)**: Maps database **tables ⇄ classes** and **rows ⇄ objects**, so you work with `user.getEmail()` instead of `resultSet.getString("email")`. *Comparison:* Prisma, TypeORM, Sequelize.

**JPA (Jakarta Persistence API)**: The **standard/specification** for ORMs in Java. It defines annotations (`@Entity`, `@Table`, `@Id`, `@ManyToMany`) and the `EntityManager` API, but it's only rules, not working code.
*Comparison:* JPA is like a TypeScript **interface**, and Hibernate is the **class that implements it**.
*Interview:* "JPA is the specification and Hibernate is the implementation. I code against JPA annotations, so the code isn't locked to Hibernate."

**Hibernate (Hibernate ORM)**: The most widely used **implementation of JPA**. It generates SQL, tracks changes to objects, lazy-loads relationships, and caches. When you see `org.hibernate.SQL` logs, that's Hibernate printing the SQL it generated.

**Spring Data JPA**: A layer *on top of* JPA that writes repository code for you. You declare `interface UserRepository extends JpaRepository<User, UUID>` with methods like `findByUsername(...)`, and Spring generates the implementation from the method name.
*Comparison:* Prisma Client's ready-made `findMany`/`findUnique`, but generated from method names.

**Entity (`@Entity`)**: A Java class mapped to a table (`User` ⇄ `users`). Each instance = one row.

**Repository**: The data-access interface for one entity (`UserRepository`). Common methods: `save`, `findById`, `findAll`, `delete`.

**JPQL**: SQL-like query language that uses **entity and field names** instead of table/column names: `select u from User u where u.username = :name`. Hibernate translates it to real SQL.

**Specification**: Builds a `WHERE` clause dynamically from optional filters in a type-safe way. *Comparison:* conditionally building a Prisma `where: {...}` object.

**Persistence context / EntityManager**: Hibernate's "workspace" during a transaction. It remembers every entity it loaded.

**Dirty checking**: At commit, Hibernate compares loaded entities with their original state and automatically runs `UPDATE` for anything you changed, so no `save()` call is needed. *Comparison:* like a reactive store (Vue/MobX) noticing changes and syncing them.

**Lazy vs Eager loading**: **Lazy** loads related data (a user's roles) only when you first access it. **Eager** loads it immediately with the parent.

**N+1 problem**: 1 query for the list + 1 extra query *per item* for its relation = slow. *Comparison:* the same issue as fetching a list in React and then firing one API call per row.

**`@Version` / optimistic locking**: A version number on each row. An update succeeds only if the version hasn't changed since you read it, which prevents two people silently overwriting each other. *Comparison:* like an ETag / `If-Match` check.

**Pessimistic locking (`SELECT ... FOR UPDATE`)**: Lock the row so others wait until you finish.

**Transaction & ACID**: A group of DB operations that all succeed or all fail. **A**tomic, **C**onsistent, **I**solated, **D**urable.

**Flyway**: **Database migration** tool. Versioned SQL files (`V1__create.sql`, `V2__seed.sql`) are applied in order, once, and tracked in the `flyway_schema_history` table. *Comparison:* Prisma Migrate / Knex migrations. (Liquibase is the main alternative.)

**DDL vs DML**: **DDL** (Data Definition Language) changes structure: `CREATE TABLE`, `ALTER`, `DROP`. **DML** (Data Manipulation Language) changes data: `INSERT`, `UPDATE`, `DELETE`.

**Index**: A lookup structure that makes searches fast (like a book's index) at the cost of slower writes and extra storage. **B-tree** = default type; **GIN + pg_trgm** = for `LIKE '%text%'` search.

**`EXPLAIN ANALYZE`**: Shows *how* the DB executed a query (which index, how many rows, how long). *Comparison:* the Chrome DevTools Performance tab for SQL.

**Soft delete**: Mark a row as deleted (`deleted_at`) instead of removing it, which keeps history for audit.

---

## 4. Security

**Spring Security**: The framework that handles authentication + authorization through a chain of filters. *Comparison:* Passport.js + auth middleware, but far more complete.

**Filter / Filter chain**: Code that runs **before** your controller for every request, in order. *Comparison:* Express middleware `app.use(...)`, or an axios interceptor on the server side.

**Authentication (AuthN)**: *Who are you?* Failure = **401 Unauthorized**.
**Authorization (AuthZ)**: *Are you allowed?* Failure = **403 Forbidden**.

**Principal**: The object representing the logged-in user in Spring Security. Ours are `UserPrincipal` (at login) and `AuthenticatedUser` (from the JWT).

**SecurityContextHolder**: Where Spring stores "who is the current user" for the current request (in a **ThreadLocal**, a per-thread variable). *Comparison:* `req.user` in Express, or a React Context for the current user.

**GrantedAuthority / Role / Permission**: An **authority** is any string the user "has". Roles are authorities prefixed with `ROLE_` (`ROLE_ADMIN`). Permissions are finer grained (`USER_DELETE`).

**UserDetails / UserDetailsService**: Spring's interface for "a user as Security needs it" (username, password hash, authorities, enabled/locked) and the service that loads it from your DB.

**AuthenticationManager / DaoAuthenticationProvider**: The component that verifies username + password: it loads the user via `UserDetailsService` and compares the password with `PasswordEncoder`.

**PasswordEncoder / BCrypt**: **BCrypt** is a slow, salted one-way **hash** for passwords. You can't reverse it, only check `matches(raw, hash)`. *Comparison:* the `bcrypt` npm package.

**JWT (JSON Web Token)**: A signed token `header.payload.signature` containing claims (user id, roles, expiry). The server verifies the signature without a DB lookup. **The payload is readable by anyone. It is signed, not encrypted.** *Comparison:* the same JWT you've stored in the browser and sent in `Authorization` headers from the front end.

**jjwt**: The Java library we use to create/verify JWTs. *Comparison:* the `jsonwebtoken` npm package.

**Access token vs Refresh token**: Access = short-lived (15 min), sent on every request. Refresh = long-lived (7 days), used only to get a new access token. You've likely implemented the front-end side of this ("on 401, call /refresh and retry").

**Bearer token**: The header format `Authorization: Bearer <token>`. "Bearer" means whoever holds the token gets access.

**HS512 / RS256**: JWT signing algorithms. **HS** = one shared secret (sign + verify with the same key). **RS** = private key signs, public key verifies (better for microservices).

**JWKS**: A public URL (`/.well-known/jwks.json`) that publishes the public keys used to verify JWTs.

**OAuth 2 / OpenID Connect (OIDC)**: Industry standards for delegated login ("Login with Google") and identity tokens. **Keycloak** is an open-source identity server implementing them.

**CSRF**: An attack where another site makes the browser send *cookies* to your API. Not relevant when using Bearer headers, which is why we disabled it.

**CORS**: A **browser** rule controlling which front-end origins may call the API. You've seen the CORS errors from the front-end side. This is where the backend fixes them.

**RBAC (Role-Based Access Control)**: Permissions are granted through roles.

**`@PreAuthorize` + SpEL**: Annotation that checks a permission expression before a method runs, e.g. `hasAuthority('USER_READ')`. **SpEL** (Spring Expression Language) is the mini-language inside the quotes.

**Rate limiting**: Limits requests per IP/user per time window. Returns **429 Too Many Requests**.

---

## 5. API & documentation

**REST**: API style using HTTP methods (`GET/POST/PUT/DELETE`) on resources (`/users/{id}`) with standard status codes.

**DTO (Data Transfer Object)**: A class shaped for the API request/response, separate from the DB entity, so we never leak `passwordHash`. *Comparison:* the TypeScript type for your API payload.

**ProblemDetail (RFC 9457)**: A standard JSON error format: `{ "type", "title", "status", "detail", "instance" }`. Front ends can handle every error the same way.

**OpenAPI / Swagger / springdoc**: **OpenAPI** = the spec format describing your API. **Swagger UI** = the web page to explore/try it. **springdoc-openapi** = the library that generates both from your Spring code.

**Postman / Newman**: Postman = GUI API client. Newman = Postman's CLI runner (for CI).

---

## 6. Testing

| Term | What it is | Front-end comparison |
|---|---|---|
| **JUnit 5** | Test framework (`@Test`) | Jest / Vitest |
| **Mockito** | Mocks dependencies (`when(...).thenReturn(...)`) | `jest.fn()`, `vi.mock()` |
| **AssertJ** | Readable assertions | `expect(...)` |
| **MockMvc** | Calls your controllers via fake HTTP without a real server | Supertest |
| **`@WebMvcTest`** | Starts only the web layer (controllers + security) | Testing a component with mocked API |
| **`@DataJpaTest`** | Starts only the JPA layer (repositories + DB) | Testing only your data hooks |
| **`@SpringBootTest`** | Starts the whole app | Full integration / e2e |
| **Testcontainers** | Starts a real PostgreSQL in Docker for tests, then removes it | Like MSW, but a *real* database instead of a fake |
| **`@MockitoBean`** | Replace a Spring bean with a mock in a test | Mocking a context provider |

---

## 7. Logging, operations & infrastructure

**SLF4J + Logback**: SLF4J is the logging *API* (`log.info(...)`), and Logback is the implementation that writes the output. `@Slf4j` (Lombok) creates the `log` field. *Comparison:* winston/pino.

**MDC (Mapped Diagnostic Context)**: Per-request key/values automatically added to every log line (our `correlationId`).

**Correlation ID**: One ID per request, passed through all services and logs, so you can trace one request end to end.

**Micrometer / Prometheus / Grafana**: Micrometer collects metrics in the app, Prometheus stores them, Grafana draws dashboards.

**Docker / Docker Compose**: Docker runs apps in containers. Compose starts several containers together (our Postgres) from `docker-compose.yml`.

**Kubernetes (K8s) / OpenShift**: Run and scale containers across servers. OpenShift is Red Hat's enterprise Kubernetes, common in government and banking.

**Liveness / Readiness probe**: Kubernetes health checks. *Liveness* = "is it stuck? restart it". *Readiness* = "can it take traffic yet?"

**Kafka**: A distributed event log / message broker. Services publish events ("UserCreated") and others consume them asynchronously. *Comparison:* a durable, server-side event bus.

**Outbox pattern**: Save the event in a DB table in the same transaction as the data, then publish it to Kafka afterwards, so you never lose or fake events.

**API Gateway**: The single entry point in front of all microservices: routing, auth checks, rate limits. (Spring Cloud Gateway, Kong, Apigee.)

**Resilience4j**: A library for circuit breakers, retries and timeouts when calling other services.

**CI/CD**: Automated pipeline: build → test → scan → deploy (Jenkins, GitLab CI, GitHub Actions).

**SonarQube**: Static code analysis (bugs, code smells, coverage). Often a quality gate in enterprise CI.

---

## 8. Names people commonly mix up

| These... | ...are different because |
|---|---|
| **JPA** vs **Hibernate** | Specification (rules) vs implementation (actual code) |
| **JPA** vs **Spring Data JPA** | Standard ORM API vs Spring's auto-generated repositories on top of it |
| **JPA/Hibernate** vs **JDBC** | High-level objects vs low-level SQL calls. Hibernate *uses* JDBC underneath |
| **JDBC** vs **HikariCP** | The API to talk to the DB vs the pool that reuses JDBC connections |
| **Hibernate ORM** vs **Hibernate Validator** | Database mapping vs `@NotBlank`-style validation. Same brand, unrelated jobs |
| **Spring** vs **Spring Boot** | The framework vs the framework + auto-config + embedded server |
| **Spring MVC** vs **Spring WebFlux** | Classic blocking (what we use) vs reactive/non-blocking |
| **JDK** vs **JRE** vs **JVM** | Dev kit vs runtime package vs the engine that executes bytecode |
| **`javax.*`** vs **`jakarta.*`** | Old vs new package names of the same Java standards (Boot 3 = jakarta) |
| **Authentication** vs **Authorization** | Who you are (401) vs what you may do (403) |
| **Role** vs **Permission** vs **Authority** | Job function vs single capability vs Spring's generic word for both |
| **Hashing** vs **Encryption** vs **Encoding** | One-way (passwords) vs reversible with a key vs just a format change (Base64, like JWT payload) |
| **Maven** vs **Gradle** | Two build tools doing the same job (XML vs Groovy/Kotlin script) |
| **Flyway** vs **Liquibase** | Two migration tools (plain SQL files vs XML/YAML/SQL changelogs) |

---

## 9. The 30-second explanation of our stack (memorise this)

> "It's a **Spring Boot** REST API running on an embedded **Tomcat**. Requests pass through the **Spring Security filter chain**, where my JWT filter authenticates the user. **Controllers** take **DTOs** validated with **Bean Validation**, and **services** hold the business logic inside **`@Transactional`** boundaries. Data access uses **Spring Data JPA** repositories. **JPA** is the standard and **Hibernate** is the implementation that generates SQL. Hibernate runs it through **JDBC**, using connections borrowed from the **HikariCP** pool, against **PostgreSQL**, whose schema is versioned by **Flyway**. **Jackson** turns responses into JSON, and errors follow the **RFC 9457 ProblemDetail** format."
