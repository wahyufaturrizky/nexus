# 07 · Enterprise Hardening

Goal: add what separates a tutorial app from a system an auditor, security team or operations team would accept: **audit trail, traceable logs, API docs, CORS, rate limiting, housekeeping, health/metrics, secrets handling**.

## 1. Audit trail

Regulated organisations (finance, pension funds, government) must answer *"who did what, when, from where?"* for years afterwards.

`audit/AuditAction.java`

```java
package com.example.identity.audit;

public enum AuditAction {
    LOGIN_SUCCESS, LOGIN_FAILURE, LOGIN_BLOCKED, LOGOUT, LOGOUT_ALL,
    TOKEN_REUSE_DETECTED,
    USER_CREATED, USER_UPDATED, USER_DELETED, USER_UNLOCKED, ROLES_CHANGED, PASSWORD_CHANGED
}
```

`audit/AuditLog.java`

```java
package com.example.identity.audit;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "audit_logs")
@Getter @Setter @NoArgsConstructor
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(nullable = false, length = 100)
    private String actor;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    private AuditAction action;

    @Column(name = "target_type", length = 50)
    private String targetType;

    @Column(name = "target_id", length = 100)
    private String targetId;

    @Column(name = "ip_address", length = 45)
    private String ipAddress;

    @Column(columnDefinition = "text")
    private String details;
}
```

`audit/AuditLogRepository.java`

```java
package com.example.identity.audit;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface AuditLogRepository extends JpaRepository<AuditLog, Long>, JpaSpecificationExecutor<AuditLog> {}
```

`audit/AuditService.java`

```java
package com.example.identity.audit;

import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Clock;

@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository repository;
    private final Clock clock;

    /**
     * Propagation REQUIRED (default) on purpose:
     *  - called inside a business transaction → audit row commits/rolls back TOGETHER with the change
     *    (no "USER_CREATED" entry for a user that was never created)
     *  - called outside a transaction (failed login) → gets its own transaction and commits.
     * REQUIRES_NEW would record even rolled-back actions, but costs a 2nd DB connection per call.
     *
     * @param actor null = take the current authenticated user
     */
    @Transactional
    public void record(String actor, AuditAction action, String targetType, Object targetId, String details) {
        AuditLog log = new AuditLog();
        log.setOccurredAt(clock.instant());
        log.setActor(actor != null ? actor : currentActor());
        log.setAction(action);
        log.setTargetType(targetType);
        log.setTargetId(targetId == null ? null : targetId.toString());
        log.setIpAddress(currentIp());
        log.setDetails(details);
        repository.save(log);
    }

    private static String currentActor() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a == null || !a.isAuthenticated() || a instanceof AnonymousAuthenticationToken) return "anonymous";
        return a.getName();
    }

    private static String currentIp() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes sra
                ? sra.getRequest().getRemoteAddr() : null;
    }
}
```

### Wire it in

`AuthService.login`: inject `AuditService auditService` and replace the try/catch:

```java
        try {
            auth = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(username, req.password()));
        } catch (BadCredentialsException e) {
            loginAttemptService.onFailure(username);
            auditService.record(username, AuditAction.LOGIN_FAILURE, "USER", null, "bad credentials");
            throw e;
        } catch (LockedException | DisabledException e) {
            auditService.record(username, AuditAction.LOGIN_BLOCKED, "USER", null, e.getClass().getSimpleName());
            throw e;
        }
        UserPrincipal principal = (UserPrincipal) auth.getPrincipal();
        loginAttemptService.onSuccess(principal.getId());
        auditService.record(username, AuditAction.LOGIN_SUCCESS, "USER", principal.getId(), null);
```

`RefreshTokenService.rotate`, inside the reuse branch before `throw`:

```java
            auditService.record("system", AuditAction.TOKEN_REUSE_DETECTED, "USER", current.getUserId(),
                    "family=" + current.getFamilyId());
```

`UserService`: add one line at the end of each command, for example:

```java
        // create()
        User saved = userRepository.save(user);
        auditService.record(null, AuditAction.USER_CREATED, "USER", saved.getId(), "roles=" + req.roles());
        return UserResponse.from(saved, clock.instant());

        // delete()
        auditService.record(null, AuditAction.USER_DELETED, "USER", id, null);

        // assignRoles()
        auditService.record(null, AuditAction.ROLES_CHANGED, "USER", id, "roles=" + req.roles());
```

…and similarly `USER_UPDATED`, `USER_UNLOCKED`, `PASSWORD_CHANGED`. `AuthController.logout/logoutAll` → `LOGOUT`/`LOGOUT_ALL`.

⚠️ **Never write passwords, tokens or full personal data into `details`.**

### Query endpoint

`audit/AuditController.java`

```java
package com.example.identity.audit;

import com.example.identity.common.PageResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.web.PageableDefault;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1/audit-logs")
@RequiredArgsConstructor
public class AuditController {

    private final AuditLogRepository repository;

    public record AuditLogResponse(Long id, Instant occurredAt, String actor, AuditAction action,
                                   String targetType, String targetId, String ipAddress, String details) {
        static AuditLogResponse from(AuditLog a) {
            return new AuditLogResponse(a.getId(), a.getOccurredAt(), a.getActor(), a.getAction(),
                    a.getTargetType(), a.getTargetId(), a.getIpAddress(), a.getDetails());
        }
    }

    @GetMapping
    @PreAuthorize("hasAuthority('AUDIT_READ')")
    public PageResponse<AuditLogResponse> search(
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) AuditAction action,
            @PageableDefault(size = 50, sort = "occurredAt", direction = Sort.Direction.DESC) Pageable pageable) {

        Specification<AuditLog> spec = (root, q, cb) -> cb.conjunction();
        if (actor != null)  spec = spec.and((root, q, cb) -> cb.equal(root.get("actor"), actor));
        if (action != null) spec = spec.and((root, q, cb) -> cb.equal(root.get("action"), action));

        return PageResponse.from(repository.findAll(spec, pageable).map(AuditLogResponse::from));
    }
}
```

💬 **Interview angle:** "Audit is append-only: no update/delete endpoints. In production I'd also restrict DB grants so the app user can only `INSERT`/`SELECT` on `audit_logs`, ship the events to a SIEM (Splunk/ELK) via Kafka, and partition the table by month for retention."

## 2. Correlation ID in every log line

When a request goes through gateway → service A → service B, you need one ID to `grep` across all logs.

`common/web/CorrelationIdFilter.java`

```java
package com.example.identity.common.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)      // before the security chain, so even 401s are traceable
public class CorrelationIdFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Correlation-Id";
    private static final String MDC_KEY = "correlationId";
    private static final Pattern SAFE = Pattern.compile("^[A-Za-z0-9-]{8,64}$");   // prevents log injection

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String incoming = req.getHeader(HEADER);
        String id = (incoming != null && SAFE.matcher(incoming).matches()) ? incoming : UUID.randomUUID().toString();
        MDC.put(MDC_KEY, id);
        res.setHeader(HEADER, id);
        try {
            chain.doFilter(req, res);
        } finally {
            MDC.remove(MDC_KEY);            // threads are pooled, so always clean up ThreadLocals
        }
    }
}
```

`application.yml`:

```yaml
logging:
  pattern:
    correlation: "[%X{correlationId:-}] "
```

Every log line now contains `[3f1c...]`. In production you'd use **Micrometer Tracing + OpenTelemetry** (W3C `traceparent` header, `traceId`/`spanId`), which does this across services automatically. This filter shows you the mechanism.

For machine-readable logs (ELK/Splunk), Spring Boot 3.4+ has built-in structured logging:

```yaml
logging:
  structured:
    format:
      console: ecs        # JSON in Elastic Common Schema; MDC keys included
```

(Use it in a `prod` profile; plain text is easier to read locally.)

## 3. CORS (when a browser frontend calls the API)

`config/CorsConfig.java`

```java
package com.example.identity.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.time.Duration;
import java.util.List;

@Configuration
public class CorsConfig {

    @Bean
    public CorsConfigurationSource corsConfigurationSource(
            @Value("${app.cors.allowed-origins:http://localhost:3000}") List<String> allowedOrigins) {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOrigins(allowedOrigins);                         // explicit list, never "*" with credentials
        cfg.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        cfg.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Correlation-Id"));
        cfg.setExposedHeaders(List.of("Location", "X-Correlation-Id"));
        cfg.setMaxAge(Duration.ofHours(1));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cfg);
        return source;
    }
}
```

`.cors(Customizer.withDefaults())` in `SecurityConfig` picks up this bean automatically.

🧠 CORS is a **browser** protection. Postman and curl ignore it, so "it works in Postman but not in the browser" is almost always CORS.

## 4. Swagger / OpenAPI

`config/OpenApiConfig.java`

```java
package com.example.identity.config;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import org.springframework.context.annotation.Configuration;

@Configuration
@OpenAPIDefinition(
        info = @Info(title = "Identity Service API", version = "v1",
                description = "User management, authentication (JWT) and RBAC authorization"),
        security = @SecurityRequirement(name = "bearerAuth"))
@SecurityScheme(name = "bearerAuth", type = SecuritySchemeType.HTTP, scheme = "bearer", bearerFormat = "JWT")
public class OpenApiConfig {}
```

Open http://localhost:8080/swagger-ui.html → log in via `/auth/login` → click **Authorize** → paste the access token.

In production, turn it off or protect it:

```yaml
springdoc:
  api-docs:
    enabled: false
  swagger-ui:
    enabled: false
```

💬 "Contract-first": many enterprise teams write the OpenAPI YAML *first*, review it with consumers, then generate controllers/clients with `openapi-generator`. Here we did code-first.

## 5. Brute-force protection: rate limiting the login endpoint

Account lockout protects **one account**. An attacker spraying one common password across **many accounts** (password spraying) needs **per-IP rate limiting**.

Best place in production: **API gateway / WAF** (Kong, Apigee, AWS WAF, F5, Spring Cloud Gateway + Redis). For learning, here is a minimal in-memory fixed-window limiter:

`security/LoginRateLimitFilter.java`

```java
package com.example.identity.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Max N login attempts per IP per minute. In-memory → per instance only;
 * with several instances use Redis (Bucket4j/Resilience4j) or do it at the gateway.
 */
@RequiredArgsConstructor
public class LoginRateLimitFilter extends OncePerRequestFilter {

    private final int limitPerMinute;
    private final SecurityProblemWriter writer;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    private record Window(long minute, AtomicInteger count) {}

    @Override
    protected boolean shouldNotFilter(HttpServletRequest req) {
        return !("POST".equals(req.getMethod()) && "/api/v1/auth/login".equals(req.getRequestURI()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        long minute = clock.millis() / 60_000;
        Window w = windows.compute(req.getRemoteAddr(), (ip, old) ->
                (old == null || old.minute() != minute) ? new Window(minute, new AtomicInteger()) : old);

        if (w.count().incrementAndGet() > limitPerMinute) {
            res.setHeader("Retry-After", "60");
            writer.write(req, res, HttpStatus.TOO_MANY_REQUESTS, "Too many requests",
                    "Too many login attempts. Try again in a minute.");
            return;
        }
        chain.doFilter(req, res);
    }
}
```

Register it in `SecurityConfig`. Add these parameters to the `securityFilterChain` method:
`SecurityProblemWriter writer, Clock clock, @Value("${app.security.login-rate-limit-per-minute:10}") int loginLimit`

```java
            .addFilterBefore(new LoginRateLimitFilter(loginLimit, writer, clock), UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(new JwtAuthenticationFilter(jwtService), UsernamePasswordAuthenticationFilter.class);
```

(Exercise: the `windows` map grows forever. Add a scheduled cleanup, or replace it with a Caffeine cache that expires entries.)

⚠️ Behind a load balancer `getRemoteAddr()` is the LB's IP. Set `server.forward-headers-strategy: native` (or `framework`) so Spring reads `X-Forwarded-For`, and **only** trust that header from your own proxies.

## 6. Housekeeping job: purge expired refresh tokens

Add `@EnableScheduling` to `IdentityServiceApplication`, then:

`auth/RefreshTokenCleanupJob.java`

```java
package com.example.identity.auth;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;

@Slf4j
@Component
@RequiredArgsConstructor
public class RefreshTokenCleanupJob {

    private final RefreshTokenRepository repository;
    private final Clock clock;

    @Scheduled(cron = "0 0 3 * * *", zone = "Asia/Kuala_Lumpur")    // every day at 03:00 MYT
    @Transactional
    public void purge() {
        // keep 30 days of history for investigations
        int deleted = repository.deleteExpiredBefore(clock.instant().minus(Duration.ofDays(30)));
        log.info("Purged {} expired refresh tokens", deleted);
    }
}
```

🧠 With **3 instances** this job runs **3 times**. Use **ShedLock** (a DB lock table) or Quartz in cluster mode, or run it as a Kubernetes CronJob. That's a common senior question.

## 7. Actuator, metrics, operations

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,prometheus
  endpoint:
    health:
      show-details: when-authorized     # DB status etc. only for authenticated users with...
      roles: ADMIN                       # ...this role
      probes:
        enabled: true

server:
  shutdown: graceful                     # finish in-flight requests on SIGTERM
spring:
  lifecycle:
    timeout-per-shutdown-phase: 20s
  threads:
    virtual:
      enabled: true                      # Java 21 virtual threads for Tomcat request handling
```

For Prometheus, add `io.micrometer:micrometer-registry-prometheus` (version managed by Boot) and scrape `/actuator/prometheus`. Useful metrics: `http_server_requests_seconds` (latency per endpoint and status), `hikaricp_connections_active`, `jvm_memory_used_bytes`.

## 8. Security headers (free with Spring Security)

```bash
curl -sI localhost:8080/api/v1/auth/me | grep -iE 'x-content|x-frame|cache|strict'
```

You'll see `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cache-Control: no-cache, no-store`. `Strict-Transport-Security` appears only over HTTPS. TLS is usually terminated at the load balancer/ingress.

## 9. Secrets & configuration checklist

- [ ] No secrets in git. `JWT_SECRET`, `DB_PASSWORD`, `ADMIN_PASSWORD` come from env vars, Vault, or K8s Secrets.
- [ ] Different JWT secret per environment, rotatable (support 2 keys during rotation using the `kid` header).
- [ ] DB user for the app has **no DDL rights** in prod. Flyway runs with a separate migration user.
- [ ] `server.error.include-stacktrace: never` (done).
- [ ] Swagger disabled/protected in prod.
- [ ] Dependency scanning in CI (OWASP Dependency-Check, Snyk, Trivy) and SAST (SonarQube).
- [ ] Log review: no passwords, tokens, or full IC numbers (MyKad) in logs. Mask PII.

## ✅ Checkpoint

- Login success/failure, user changes and token reuse appear in `SELECT * FROM audit_logs ORDER BY id DESC;`
- `GET /api/v1/audit-logs` works for admin/maria, 403 for bob
- Every response has `X-Correlation-Id`; log lines show it
- 11th login attempt within a minute → 429
- Swagger UI works with the **Authorize** button

Next: [08 · Testing with Postman & SQL](08-testing-postman-sql.md)
