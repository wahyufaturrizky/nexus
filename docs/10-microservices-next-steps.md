# 10 · From One Service to Microservices

You've built one well-structured service. This chapter shows how it fits into a **microservices landscape**: what changes, what patterns appear, and how to package and deploy it. Do the hands-on parts (Dockerfile, compose) and **read** the rest well enough to discuss it.

## 1. The target picture

```
                     ┌──────────────────────────── Kubernetes / OpenShift ───────────────────────────┐
 Web / Mobile ──TLS──▶ API Gateway (Spring Cloud Gateway / Kong / Apigee)                            │
                     │   • validates JWT (signature via JWKS)   • rate limits   • routing   • CORS   │
                     │        │                    │                        │                       │
                     │        ▼                    ▼                        ▼                       │
                     │  identity-service     member-service          notification-service           │
                     │  (this tutorial)      (resource server)       (Kafka consumer)               │
                     │   │ issues RS256 JWT    │ verifies JWT           ▲                           │
                     │   │ /.well-known/jwks   │ with public key        │                           │
                     │   ▼                     ▼                        │                           │
                     │  identity DB          member DB        ── Kafka topic: identity.user-events ──┘
                     └───────────────────────────────────────────────────────────────────────────────┘
       Observability: OpenTelemetry traces → Tempo/Jaeger · metrics → Prometheus/Grafana · logs → ELK/Splunk
```

Rules of thumb:
- **Database per service.** No service reads another service's tables. Share data through APIs or events.
- Split by **business capability / bounded context** (identity, membership, contributions, payments, notifications), not by technical layer.
- **Don't start with microservices** for a small team. A well-modularised monolith (package-by-feature, like ours) is easier, and you can extract services later. Interviewers like hearing this nuance.

## 2. Tokens across services: HS512 → RS256 + JWKS

With HMAC every verifying service needs the **secret**, which means it could also **forge** tokens. With RSA/EC:
- identity-service signs with a **private key** (kept in a vault),
- publishes the **public key** at `/.well-known/jwks.json`,
- every other service verifies with the public key and can't forge anything.

**Downstream service** (e.g. `member-service`) uses Spring's built-in resource server, with **no custom JWT filter needed**:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-oauth2-resource-server</artifactId>
</dependency>
```

```yaml
spring:
  security:
    oauth2:
      resourceserver:
        jwt:
          jwk-set-uri: http://identity-service:8080/.well-known/jwks.json
```

```java
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
        .csrf(AbstractHttpConfigurer::disable)
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(a -> a.anyRequest().authenticated())
        .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(authoritiesFromClaim())))
        .build();
}

/** Our tokens carry an "authorities" claim → map it 1:1 to Spring authorities (no SCOPE_ prefix). */
private JwtAuthenticationConverter authoritiesFromClaim() {
    var granted = new JwtGrantedAuthoritiesConverter();
    granted.setAuthoritiesClaimName("authorities");
    granted.setAuthorityPrefix("");
    var converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(granted);
    return converter;
}
```

`@PreAuthorize("hasAuthority('MEMBER_READ')")` then works the same way as in chapter 06.

🏋️ **Stretch exercise**: switch `JwtService` to RS256. Generate a key pair (`KeyPairGenerator.getInstance("RSA")`, 2048+ bits; in real life load it from a keystore or vault), sign with the private key, add a `kid` header, and expose a JWKS endpoint (jjwt 0.12 has a `Jwks` builder). Then delete the custom filter and use `oauth2ResourceServer` in the identity service too.

### Build vs buy: Keycloak

In most enterprises you **don't hand-write** the identity provider. You run **Keycloak**, Microsoft Entra ID (Azure AD), Okta, Ping or ForgeRock, which speak **OAuth 2.1 / OpenID Connect**, and your services are just resource servers. Try it:

```bash
docker run -p 8180:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
  quay.io/keycloak/keycloak:latest start-dev
```

💬 **Interview angle:** "I built the JWT flow by hand to understand the internals: hashing, signing, rotation, reuse detection. In production I'd prefer a proven IdP such as Keycloak or Entra ID with OIDC, MFA and federation (AD/LDAP), and keep services as stateless resource servers."

OAuth2 flows to know:

| Flow | Used for |
|---|---|
| **Authorization Code + PKCE** | Browser and mobile apps (users) |
| **Client Credentials** | Service-to-service, batch jobs (no user) |
| Refresh Token | Getting new access tokens |
| ~~Password grant~~, ~~Implicit~~ | Deprecated; don't propose them |

## 3. Events with Kafka + the Outbox pattern

When a user is created, the notification service should send a welcome email. Naive approach:

```java
userRepository.save(user);
kafkaTemplate.send("identity.user-events", event);   // ❌ what if the DB commit fails after this? or Kafka is down?
```

That's the **dual-write problem**: the DB and Kafka can't share one transaction. The fix is the **Transactional Outbox**:

```sql
CREATE TABLE outbox_events (
    id            UUID PRIMARY KEY,
    aggregate_id  VARCHAR(100) NOT NULL,
    event_type    VARCHAR(100) NOT NULL,     -- USER_CREATED
    payload       JSONB        NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    published_at  TIMESTAMPTZ
);
```

1. In the **same DB transaction** as the user insert, insert a row into `outbox_events`.
2. A relay publishes unpublished rows to Kafka: a scheduled poller (`SELECT ... FOR UPDATE SKIP LOCKED`) or **Debezium CDC** reading the DB log.
3. Consumers must be **idempotent** (store processed event IDs), because delivery is *at-least-once*.

## 4. Resilience patterns (Resilience4j)

| Pattern | Problem it solves |
|---|---|
| **Timeout** | A slow dependency would hold your threads forever |
| **Retry** (with backoff + jitter) | Transient failures. Only for idempotent operations! |
| **Circuit breaker** | Stop calling a failing service, fail fast, recover automatically (closed → open → half-open) |
| **Bulkhead** | Isolate thread pools so one slow dependency can't starve everything |
| **Rate limiter** | Protect yourself and downstreams |
| **Fallback** | Degrade gracefully (cached data, "try later") |

Distributed transactions: avoid 2PC. Use a **Saga**, a sequence of local transactions with **compensating actions**. *Choreography* uses events; *orchestration* uses a central coordinator.

## 5. Package it: Dockerfile (hands-on)

`services/backend/Dockerfile`

```dockerfile
# ---- build stage ----
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /workspace
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -q dependency:go-offline          # cached layer: re-runs only when pom.xml changes
COPY src src
RUN ./mvnw -q package -DskipTests

# ---- runtime stage: JRE only, non-root ----
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S app -G app
USER app
WORKDIR /app
COPY --from=build /workspace/target/identity-service-*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
```

`.dockerignore`

```
target/
.idea/
*.iml
```

Extend `services/backend/docker-compose.yml` with the app:

```yaml
  identity-service:
    build: .
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - "8080:8080"
    environment:
      SPRING_PROFILES_ACTIVE: docker
      DB_URL: jdbc:postgresql://postgres:5432/identity      # service name, not localhost!
      DB_USERNAME: identity
      DB_PASSWORD: identity
      JWT_SECRET: ${JWT_SECRET}                              # export JWT_SECRET=$(openssl rand -base64 64)
      APP_BOOTSTRAP_ADMIN_USERNAME: admin
      APP_BOOTSTRAP_ADMIN_EMAIL: admin@example.com
      APP_BOOTSTRAP_ADMIN_PASSWORD: ${ADMIN_PASSWORD}
```

```bash
export JWT_SECRET=$(openssl rand -base64 64) ADMIN_PASSWORD='Admin@Passw0rd!'
docker compose up --build
```

🧠 `APP_BOOTSTRAP_ADMIN_USERNAME` → `app.bootstrap.admin.username`. That's Spring Boot's **relaxed binding** from env vars. It's how the same JAR is configured differently in DEV/SIT/UAT/PROD.

## 6. Kubernetes / OpenShift essentials

```yaml
# excerpt of a Deployment
spec:
  replicas: 3
  template:
    spec:
      containers:
        - name: identity-service
          image: registry.example.com/identity-service:1.4.2
          ports: [{ containerPort: 8080 }]
          env:
            - name: JWT_SECRET
              valueFrom: { secretKeyRef: { name: identity-secrets, key: jwt-secret } }
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits:   { memory: 768Mi }
          readinessProbe: { httpGet: { path: /actuator/health/readiness, port: 8080 } }
          livenessProbe:  { httpGet: { path: /actuator/health/liveness,  port: 8080 } }
```

- **Readiness** fails → the pod gets no traffic (e.g. DB not reachable yet). **Liveness** fails → the pod is restarted. Don't put DB checks in liveness, or a DB blip restarts every pod.
- 3 replicas → remember the scheduled job (ShedLock) and the in-memory rate limiter (Redis) from chapter 07.
- Graceful shutdown + `preStop` sleep gives zero-downtime rolling updates.

## 7. Typical enterprise CI/CD pipeline

```
git push → build & unit tests → integration tests (Testcontainers) → SonarQube (quality gate, coverage)
        → dependency scan (OWASP DC / Snyk) → build image → image scan (Trivy) → push to registry
        → deploy DEV → SIT → UAT (business sign-off) → PROD (change request / CAB approval, often blue-green or canary)
```

Regulated organisations add **change management** (CAB approvals), **segregation of duties** (developers can't deploy to PROD themselves), and evidence for audits. Mentioning this shows enterprise maturity.

Next: [12 · Deploy to Vercel + Neon](12-deploy-vercel-neon.md)
