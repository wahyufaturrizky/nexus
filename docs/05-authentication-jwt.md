# 05 · Authentication with JWT

Goal: users log in with username + password and get a short-lived **access token (JWT)** plus a long-lived **refresh token**. Every API call is authenticated with `Authorization: Bearer <accessToken>`.

## 0. How it fits together

```
LOGIN
 Postman ──POST /auth/login {username,password}──▶ AuthController
                                                      │
                     AuthenticationManager ◀──────────┘
                        └─ DaoAuthenticationProvider
                             ├─ UserDetailsService.loadUserByUsername()  → DB (user+roles+permissions)
                             ├─ checks: enabled? locked?
                             └─ PasswordEncoder.matches(raw, bcryptHash)
                     success → JwtService.generateAccessToken()   (signed, 15 min, stateless)
                             → RefreshTokenService.issue()         (random, 7 days, stored HASHED in DB)
 ◀── { accessToken, refreshToken, expiresIn }

EVERY OTHER REQUEST
 Postman ──GET /users  Authorization: Bearer eyJ...──▶ Security filter chain
     JwtAuthenticationFilter: verify signature + expiry → put Authentication in SecurityContext
     AuthorizationFilter:     is this URL allowed for this user?  (chapter 06)
     → Controller → @PreAuthorize check (chapter 06) → Service
```

### Anatomy of a JWT

`xxxxx.yyyyy.zzzzz` = **Base64Url(header) . Base64Url(payload) . signature**

```json
// header                   // payload (claims)
{ "alg": "HS512" }          { "jti": "6f1c...", "iss": "identity-service", "sub": "<user-uuid>",
                              "username": "alice", "authorities": ["ROLE_MANAGER","USER_READ"],
                              "iat": 1733300000, "exp": 1733300900 }
```

🧠 **Key points**
- The payload is **encoded, not encrypted**. Anyone can read it (paste one into jwt.io). **Never put secrets or personal data in it.**
- The **signature** proves the server issued it and nobody changed it. Edit one character of the payload and verification fails.
- **Stateless**: the server doesn't look up a session. That scales horizontally, which is good for microservices. The downside is that you **can't revoke a JWT** before it expires. Hence the short access TTL plus a revocable refresh token.

### Why two tokens?

| | Access token (JWT) | Refresh token (opaque) |
|---|---|---|
| Lifetime | 15 min | 7 days |
| Sent on | every API call | only `/auth/refresh` |
| Stored server-side? | No (stateless) | Yes (hash), so it **can be revoked** |
| If stolen | usable until it expires (≤15 min) | rotation + reuse detection kills the whole session |

**Rotation**: every refresh returns a *new* refresh token and revokes the old one. If an old (already-used) refresh token shows up again, someone has a copy. We then revoke the **entire token family** (that login session), which logs out both the attacker and the user.

## 1. Dependencies

In `pom.xml`:
1. **Remove** the `spring-security-crypto` dependency from chapter 04 (the starter includes it).
2. **Uncomment** the "Security + JWT" block from chapter 01.

```bash
./mvnw -q dependency:resolve && echo OK
```

⚠️ Starting the app now makes **every endpoint return 401**. Spring Security secures everything by default. That's expected. We configure it below.

## 2. Configuration

Add to `application.yml`:

```yaml
app:
  security:
    jwt:
      issuer: identity-service
      secret: ${JWT_SECRET}            # base64, at least 32 bytes (256 bits); 64 bytes → HS512
      access-token-ttl: 15m
      refresh-token-ttl: 7d
    lockout:
      max-attempts: 5
      duration: 15m
```

Add to `application-local.yml` (local dev only, **never** real values):

```yaml
app:
  security:
    jwt:
      # generate your own: openssl rand -base64 64
      secret: ZGV2LW9ubHktc2VjcmV0LWNoYW5nZS1tZS1pbi1ldmVyeS1yZWFsLWVudmlyb25tZW50LTAxMjM0NTY3ODlhYmNkZWY=
  bootstrap:
    admin:
      username: admin
      email: admin@example.com
      password: ${ADMIN_PASSWORD:Admin@Passw0rd!}

logging:
  level:
    org.springframework.security: debug    # see the filter chain for every request while learning
```

Type-safe config classes in `security/`:

`security/JwtProperties.java`

```java
package com.example.identity.security;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

@Validated
@ConfigurationProperties(prefix = "app.security.jwt")
public record JwtProperties(
        @NotBlank String issuer,
        @NotBlank String secret,
        @NotNull Duration accessTokenTtl,
        @NotNull Duration refreshTokenTtl) {}
```

`security/LockoutProperties.java`

```java
package com.example.identity.security;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

@Validated
@ConfigurationProperties(prefix = "app.security.lockout")
public record LockoutProperties(@Min(1) int maxAttempts, @NotNull Duration duration) {}
```

`security/BootstrapAdminProperties.java`

```java
package com.example.identity.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.bootstrap.admin")
public record BootstrapAdminProperties(String username, String email, String password) {}
```

🧠 `@Validated` makes the app **fail at startup** if `JWT_SECRET` is missing. Failing fast beats failing at the first login in production.

## 3. Principals: who is logged in

Two classes, used at two different moments:

`security/UserPrincipal.java` is used **at login** by Spring's `DaoAuthenticationProvider`:

```java
package com.example.identity.security;

import com.example.identity.user.User;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.time.Instant;
import java.util.*;

@Getter
public class UserPrincipal implements UserDetails {

    private final UUID id;
    private final String username;
    private final String password;
    private final Set<GrantedAuthority> authorities;
    private final boolean enabled;
    private final boolean accountNonLocked;

    private UserPrincipal(UUID id, String username, String password, Set<GrantedAuthority> authorities,
                          boolean enabled, boolean accountNonLocked) {
        this.id = id;
        this.username = username;
        this.password = password;
        this.authorities = authorities;
        this.enabled = enabled;
        this.accountNonLocked = accountNonLocked;
    }

    /** Roles become "ROLE_ADMIN"; permissions stay as-is ("USER_DELETE"). */
    public static UserPrincipal from(User user, Instant now) {
        Set<GrantedAuthority> authorities = new TreeSet<>(Comparator.comparing(GrantedAuthority::getAuthority));
        user.getRoles().forEach(role -> {
            authorities.add(new SimpleGrantedAuthority("ROLE_" + role.getName()));
            role.getPermissions().forEach(p -> authorities.add(new SimpleGrantedAuthority(p.getName())));
        });
        return new UserPrincipal(user.getId(), user.getUsername(), user.getPasswordHash(),
                Collections.unmodifiableSet(authorities), user.isEnabled(), !user.isLocked(now));
    }

    @Override public Collection<? extends GrantedAuthority> getAuthorities() { return authorities; }
    @Override public boolean isAccountNonLocked() { return accountNonLocked; }
    @Override public boolean isEnabled() { return enabled; }
}
```

`security/AuthenticatedUser.java` is used **on every request** after the JWT is verified. It's built from token claims, with **no DB call**:

```java
package com.example.identity.security;

import java.security.Principal;
import java.util.UUID;

public record AuthenticatedUser(UUID id, String username) implements Principal {
    @Override
    public String getName() { return username; }
}
```

`security/AppUserDetailsService.java`

```java
package com.example.identity.security;

import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AppUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;
    private final Clock clock;

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) {
        return userRepository.findWithRolesByUsername(username.trim().toLowerCase(Locale.ROOT))
                .map(u -> UserPrincipal.from(u, clock.instant()))
                // Spring converts this into a generic BadCredentialsException, so the
                // client can't tell "no such user" from "wrong password" (prevents user enumeration)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
    }
}
```

## 4. JWT service

`security/JwtService.java`

```java
package com.example.identity.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Service
public class JwtService {

    private final JwtProperties props;
    private final SecretKey key;
    private final Clock clock;

    public JwtService(JwtProperties props, Clock clock) {
        byte[] secretBytes = Decoders.BASE64.decode(props.secret());
        if (secretBytes.length < 32) {
            throw new IllegalStateException("JWT secret must be at least 256 bits (32 bytes)");
        }
        this.props = props;
        this.key = Keys.hmacShaKeyFor(secretBytes);
        this.clock = clock;
    }

    public String generateAccessToken(UserPrincipal user) {
        Instant now = clock.instant();
        return Jwts.builder()
                .id(UUID.randomUUID().toString())          // jti: unique token id (useful for denylists)
                .issuer(props.issuer())
                .subject(user.getId().toString())
                .claim("username", user.getUsername())
                .claim("authorities", user.getAuthorities().stream().map(GrantedAuthority::getAuthority).toList())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(props.accessTokenTtl())))
                .signWith(key)                              // HS256/384/512 chosen from key length
                .compact();
    }

    /** Verifies signature, expiry and issuer. Throws JwtException if anything is wrong. */
    public Claims parse(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .requireIssuer(props.issuer())
                .clockSkewSeconds(30)                       // tolerate small clock drift between servers
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public long accessTokenTtlSeconds() {
        return props.accessTokenTtl().toSeconds();
    }
}
```

🧠 **HS512 vs RS256.** HMAC (HS*) uses **one shared secret**: anyone who can verify tokens can also *create* them. That's fine for a single service. With many microservices, use **RS256/ES256**: the identity service signs with a **private key**, and other services verify with the **public key**, usually published at a JWKS endpoint (`/.well-known/jwks.json`). Expect this question.

## 5. The JWT filter

`security/JwtAuthenticationFilter.java`

```java
package com.example.identity.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/**
 * NOT a @Component on purpose: Spring Boot auto-registers every Filter bean in the
 * servlet container, so it would ALSO run outside the security chain. We create it
 * manually inside SecurityConfig instead.
 */
@Slf4j
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String JWT_ERROR_ATTRIBUTE = "jwt_error";
    private static final String BEARER = "Bearer ";

    private final JwtService jwtService;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER)) {
            chain.doFilter(request, response);          // anonymous; later rules decide if that's OK
            return;
        }

        try {
            Claims claims = jwtService.parse(header.substring(BEARER.length()));

            var principal = new AuthenticatedUser(
                    UUID.fromString(claims.getSubject()),
                    claims.get("username", String.class));

            List<?> rawAuthorities = claims.get("authorities", List.class);
            var authorities = rawAuthorities.stream()
                    .map(Object::toString)
                    .map(SimpleGrantedAuthority::new)
                    .toList();

            var authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null, authorities);
            authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));

            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(authentication);
            SecurityContextHolder.setContext(context);

        } catch (ExpiredJwtException e) {
            request.setAttribute(JWT_ERROR_ATTRIBUTE, "Access token expired");
        } catch (JwtException | IllegalArgumentException e) {
            log.debug("Rejected JWT: {}", e.getMessage());
            request.setAttribute(JWT_ERROR_ATTRIBUTE, "Invalid access token");
        }

        chain.doFilter(request, response);
    }
}
```

🧠 **SecurityContextHolder** stores the `Authentication` in a **ThreadLocal**. That's the default strategy, and it works because one servlet request = one thread. Spring clears it at the end of the request. If you start `@Async` work or your own threads, the context is not propagated automatically, so use `DelegatingSecurityContextExecutor`.

## 6. JSON 401/403 responses from the security layer

Errors raised *inside the filter chain* never reach `@RestControllerAdvice` (they happen before the DispatcherServlet), so we need handlers there too.

`security/SecurityProblemWriter.java`

```java
package com.example.identity.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.time.Instant;

@Component
@RequiredArgsConstructor
public class SecurityProblemWriter {

    private final ObjectMapper objectMapper;

    public void write(HttpServletRequest req, HttpServletResponse res, HttpStatus status, String title, String detail)
            throws IOException {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(status, detail);
        pd.setTitle(title);
        pd.setInstance(URI.create(req.getRequestURI()));
        pd.setProperty("timestamp", Instant.now());
        res.setStatus(status.value());
        res.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        objectMapper.writeValue(res.getOutputStream(), pd);
    }
}
```

`security/RestAuthenticationEntryPoint.java` → **401** ("who are you?")

```java
package com.example.identity.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

import java.io.IOException;

@Component
@RequiredArgsConstructor
public class RestAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final SecurityProblemWriter writer;

    @Override
    public void commence(HttpServletRequest req, HttpServletResponse res, AuthenticationException ex)
            throws IOException {
        Object jwtError = req.getAttribute(JwtAuthenticationFilter.JWT_ERROR_ATTRIBUTE);
        String detail = jwtError != null ? jwtError.toString() : "Authentication is required to access this resource.";
        res.setHeader("WWW-Authenticate", "Bearer");
        writer.write(req, res, HttpStatus.UNAUTHORIZED, "Unauthorized", detail);
    }
}
```

`security/RestAccessDeniedHandler.java` → **403** ("I know who you are, but no")

```java
package com.example.identity.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;

@Component
@RequiredArgsConstructor
public class RestAccessDeniedHandler implements AccessDeniedHandler {

    private final SecurityProblemWriter writer;

    @Override
    public void handle(HttpServletRequest req, HttpServletResponse res, AccessDeniedException ex)
            throws IOException {
        writer.write(req, res, HttpStatus.FORBIDDEN, "Forbidden", "You do not have permission to perform this action.");
    }
}
```

## 7. Security configuration

`security/SecurityConfig.java`

```java
package com.example.identity.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity            // enables @PreAuthorize (chapter 06)
public class SecurityConfig {

    private static final String[] PUBLIC_ENDPOINTS = {
            "/api/v1/auth/login",
            "/api/v1/auth/refresh",
            "/api/v1/auth/logout",
            "/api/v1/auth/register",
            "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html",
            "/actuator/health/**", "/actuator/info",
            "/error"
    };

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   JwtService jwtService,
                                                   RestAuthenticationEntryPoint entryPoint,
                                                   RestAccessDeniedHandler accessDeniedHandler) throws Exception {
        http
            // CSRF protects cookie-based sessions. We use Authorization headers, not cookies → safe to disable.
            .csrf(AbstractHttpConfigurer::disable)
            .cors(Customizer.withDefaults())                       // configured in chapter 07
            .httpBasic(AbstractHttpConfigurer::disable)
            .formLogin(AbstractHttpConfigurer::disable)
            .logout(AbstractHttpConfigurer::disable)
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(e -> e
                    .authenticationEntryPoint(entryPoint)
                    .accessDeniedHandler(accessDeniedHandler))
            .authorizeHttpRequests(auth -> auth
                    .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()   // CORS preflight
                    .requestMatchers(PUBLIC_ENDPOINTS).permitAll()
                    .anyRequest().authenticated())                            // deny-by-default
            .addFilterBefore(new JwtAuthenticationFilter(jwtService), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    /** Exposes Boot's AuthenticationManager (DaoAuthenticationProvider + our UserDetailsService + PasswordEncoder). */
    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
```

🧠 **Why `STATELESS`?** No `HttpSession`, no `JSESSIONID` cookie. Each request carries its own credentials, so any instance behind a load balancer can serve it with no sticky sessions.

## 8. Refresh tokens

`auth/RefreshToken.java`

```java
package com.example.identity.auth;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "refresh_tokens")
@Getter @Setter @NoArgsConstructor
public class RefreshToken {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Column(name = "family_id", nullable = false)
    private UUID familyId;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "created_ip", length = 45)
    private String createdIp;

    @Column(name = "user_agent")
    private String userAgent;
}
```

`auth/RefreshTokenRepository.java`

```java
package com.example.identity.auth;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    /** SELECT ... FOR UPDATE: two parallel refreshes with the same token are serialised. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<RefreshToken> findByTokenHash(String tokenHash);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.familyId = :familyId and t.revokedAt is null")
    int revokeFamily(@Param("familyId") UUID familyId, @Param("now") Instant now);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.userId = :userId and t.revokedAt is null")
    int revokeAllForUser(@Param("userId") UUID userId, @Param("now") Instant now);

    @Modifying
    @Query("delete from RefreshToken t where t.expiresAt < :cutoff")
    int deleteExpiredBefore(@Param("cutoff") Instant cutoff);
}
```

`auth/ClientInfo.java`

```java
package com.example.identity.auth;

import jakarta.servlet.http.HttpServletRequest;

public record ClientInfo(String ip, String userAgent) {
    public static ClientInfo from(HttpServletRequest req) {
        String ua = req.getHeader("User-Agent");
        return new ClientInfo(req.getRemoteAddr(), ua == null ? null : ua.substring(0, Math.min(ua.length(), 255)));
    }
}
```

`auth/InvalidTokenException.java`

```java
package com.example.identity.auth;

public class InvalidTokenException extends RuntimeException {
    public InvalidTokenException(String message) { super(message); }
}
```

`auth/RefreshTokenService.java`

```java
package com.example.identity.auth;

import com.example.identity.security.JwtProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RefreshTokenService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository repository;
    private final JwtProperties props;
    private final Clock clock;

    public record Rotation(UUID userId, String newRefreshToken) {}

    @Transactional
    public String issue(UUID userId, UUID familyId, ClientInfo client) {
        String raw = randomToken();
        Instant now = clock.instant();

        RefreshToken token = new RefreshToken();
        token.setUserId(userId);
        token.setFamilyId(familyId);
        token.setTokenHash(sha256(raw));
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(props.refreshTokenTtl()));
        token.setCreatedIp(client.ip());
        token.setUserAgent(client.userAgent());
        repository.save(token);

        return raw;                       // the raw value is returned ONCE and never stored
    }

    /**
     * noRollbackFor: when we detect reuse we revoke the family AND throw.
     * Without this, the exception would roll back the revocation. Classic @Transactional trap.
     */
    @Transactional(noRollbackFor = InvalidTokenException.class)
    public Rotation rotate(String rawToken, ClientInfo client) {
        RefreshToken current = repository.findByTokenHash(sha256(rawToken))
                .orElseThrow(() -> new InvalidTokenException("Invalid refresh token"));
        Instant now = clock.instant();

        if (current.getRevokedAt() != null) {
            int revoked = repository.revokeFamily(current.getFamilyId(), now);
            log.warn("SECURITY: refresh token reuse detected user={} family={} revokedTokens={}",
                    current.getUserId(), current.getFamilyId(), revoked);
            throw new InvalidTokenException("Refresh token was already used. Session revoked, please log in again.");
        }
        if (current.getExpiresAt().isBefore(now)) {
            throw new InvalidTokenException("Refresh token expired. Please log in again.");
        }

        current.setRevokedAt(now);
        String next = issue(current.getUserId(), current.getFamilyId(), client);
        return new Rotation(current.getUserId(), next);
    }

    @Transactional
    public void revoke(String rawToken) {
        repository.findByTokenHash(sha256(rawToken))
                .filter(t -> t.getRevokedAt() == null)
                .ifPresent(t -> t.setRevokedAt(clock.instant()));
    }

    @Transactional
    public void revokeAllForUser(UUID userId) {
        repository.revokeAllForUser(userId, clock.instant());
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];                          // 256 bits of entropy
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
```

🧠 **Why SHA-256 here but BCrypt for passwords?** Passwords have **low entropy** (humans choose them), so a slow hash is needed to resist brute force. Refresh tokens are **256 random bits**, impossible to brute force, so a fast hash is enough. We also need to **look the token up by its hash**, which BCrypt's random salt makes impossible.

## 9. Login attempts & lockout

Add to `UserRepository`:

```java
    Optional<User> findByUsername(String username);

    // Atomic SQL updates: no read-modify-write race when many failed logins arrive at once.
    @Modifying
    @Query("""
           update User u set u.failedLoginAttempts = u.failedLoginAttempts + 1
           where u.username = :username and u.deletedAt is null
           """)
    int incrementFailedAttempts(@Param("username") String username);

    @Modifying
    @Query("""
           update User u set u.lockedUntil = :until, u.failedLoginAttempts = 0
           where u.username = :username and u.failedLoginAttempts >= :max and u.deletedAt is null
           """)
    int lockIfThresholdReached(@Param("username") String username, @Param("max") int max,
                               @Param("until") Instant until);

    @Modifying
    @Query("""
           update User u set u.failedLoginAttempts = 0, u.lockedUntil = null, u.lastLoginAt = :now
           where u.id = :id
           """)
    int recordSuccessfulLogin(@Param("id") UUID id, @Param("now") Instant now);
```

(imports: `org.springframework.data.jpa.repository.Modifying`, `Query`, `org.springframework.data.repository.query.Param`, `java.time.Instant`)

`security/LoginAttemptService.java`

```java
package com.example.identity.security;

import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class LoginAttemptService {

    private final UserRepository userRepository;
    private final LockoutProperties lockout;
    private final Clock clock;

    @Transactional
    public void onFailure(String username) {
        userRepository.incrementFailedAttempts(username);
        Instant until = clock.instant().plus(lockout.duration());
        if (userRepository.lockIfThresholdReached(username, lockout.maxAttempts(), until) > 0) {
            log.warn("SECURITY: account '{}' locked until {}", username, until);
        }
    }

    @Transactional
    public void onSuccess(UUID userId) {
        userRepository.recordSuccessfulLogin(userId, clock.instant());
    }
}
```

## 10. Auth DTOs

`auth/dto/LoginRequest.java`

```java
package com.example.identity.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LoginRequest(@NotBlank @Size(max = 255) String username,
                           @NotBlank @Size(max = 128) String password) {
    @Override public String toString() { return "LoginRequest[username=" + username + ", password=***]"; }
}
```

`auth/dto/RefreshRequest.java`

```java
package com.example.identity.auth.dto;

import jakarta.validation.constraints.NotBlank;

public record RefreshRequest(@NotBlank String refreshToken) {
    @Override public String toString() { return "RefreshRequest[***]"; }
}
```

`auth/dto/TokenResponse.java`

```java
package com.example.identity.auth.dto;

public record TokenResponse(String accessToken, String refreshToken, String tokenType, long expiresIn) {
    public static TokenResponse bearer(String access, String refresh, long expiresIn) {
        return new TokenResponse(access, refresh, "Bearer", expiresIn);
    }
}
```

`auth/dto/RegisterRequest.java`

```java
package com.example.identity.auth.dto;

import com.example.identity.common.validation.StrongPassword;
import jakarta.validation.constraints.*;

public record RegisterRequest(
        @NotBlank @Size(min = 3, max = 50) @Pattern(regexp = "^[a-zA-Z0-9._-]+$") String username,
        @NotBlank @Email @Size(max = 255) String email,
        @StrongPassword String password,
        @NotBlank @Size(max = 150) String fullName) {}
```

`auth/dto/ChangePasswordRequest.java`

```java
package com.example.identity.auth.dto;

import com.example.identity.common.validation.StrongPassword;
import jakarta.validation.constraints.NotBlank;

public record ChangePasswordRequest(@NotBlank String currentPassword, @StrongPassword String newPassword) {}
```

🧠 Overriding `toString()` keeps passwords and tokens out of logs, even if someone logs the request object. Leaked credentials in logs are a very common audit finding.

## 11. AuthService

`auth/AuthService.java`

```java
package com.example.identity.auth;

import com.example.identity.auth.dto.LoginRequest;
import com.example.identity.auth.dto.TokenResponse;
import com.example.identity.security.JwtService;
import com.example.identity.security.LoginAttemptService;
import com.example.identity.security.UserPrincipal;
import com.example.identity.user.User;
import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final LoginAttemptService loginAttemptService;
    private final UserRepository userRepository;
    private final Clock clock;

    /** Deliberately NOT @Transactional: failed-attempt counting must commit even though login fails. */
    public TokenResponse login(LoginRequest req, ClientInfo client) {
        String username = req.username().trim().toLowerCase(Locale.ROOT);
        Authentication auth;
        try {
            auth = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(username, req.password()));
        } catch (BadCredentialsException e) {
            loginAttemptService.onFailure(username);
            throw e;
        }
        UserPrincipal principal = (UserPrincipal) auth.getPrincipal();
        loginAttemptService.onSuccess(principal.getId());

        String refresh = refreshTokenService.issue(principal.getId(), UUID.randomUUID(), client); // new family
        return TokenResponse.bearer(jwtService.generateAccessToken(principal), refresh, jwtService.accessTokenTtlSeconds());
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public TokenResponse refresh(String rawRefreshToken, ClientInfo client) {
        RefreshTokenService.Rotation rotation = refreshTokenService.rotate(rawRefreshToken, client);

        // Reload user: roles/permissions may have changed, or the account may be disabled/locked/deleted.
        User user = userRepository.findWithRolesById(rotation.userId())
                .orElseThrow(() -> new InvalidTokenException("User no longer exists"));
        UserPrincipal principal = UserPrincipal.from(user, clock.instant());
        if (!principal.isEnabled() || !principal.isAccountNonLocked()) {
            refreshTokenService.revokeAllForUser(user.getId());
            throw new InvalidTokenException("Account is disabled or locked");
        }
        return TokenResponse.bearer(jwtService.generateAccessToken(principal), rotation.newRefreshToken(),
                jwtService.accessTokenTtlSeconds());
    }

    public void logout(String rawRefreshToken) {
        refreshTokenService.revoke(rawRefreshToken);
    }

    public void logoutAll(UUID userId) {
        refreshTokenService.revokeAllForUser(userId);
    }
}
```

## 12. UserService additions (password change, revoke on delete/disable)

Inject `RefreshTokenService` into `UserService` (add a `private final RefreshTokenService refreshTokenService;` field), then add or replace these methods:

```java
    @Transactional
    public void changePassword(UUID userId, ChangePasswordRequest req) {
        User user = findOrThrow(userId);
        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw new BadRequestException("Current password is incorrect");
        }
        if (passwordEncoder.matches(req.newPassword(), user.getPasswordHash())) {
            throw new BadRequestException("New password must differ from the current password");
        }
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setPasswordChangedAt(clock.instant());
        refreshTokenService.revokeAllForUser(userId);   // force re-login on every device
    }

    @Transactional
    public void delete(UUID id) {
        findOrThrow(id).softDelete(clock.instant());
        refreshTokenService.revokeAllForUser(id);
    }
```

And in `update(...)`, after setting the status:

```java
        if (req.status() == UserStatus.DISABLED) {
            refreshTokenService.revokeAllForUser(id);
        }
```

(import `com.example.identity.auth.RefreshTokenService` and `com.example.identity.auth.dto.ChangePasswordRequest`)

## 13. AuthController

`auth/AuthController.java`

```java
package com.example.identity.auth;

import com.example.identity.auth.dto.*;
import com.example.identity.security.AuthenticatedUser;
import com.example.identity.user.UserService;
import com.example.identity.user.dto.CreateUserRequest;
import com.example.identity.user.dto.UserResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final UserService userService;

    @PostMapping("/login")
    public TokenResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        return authService.login(req, ClientInfo.from(http));
    }

    @PostMapping("/refresh")
    public TokenResponse refresh(@Valid @RequestBody RefreshRequest req, HttpServletRequest http) {
        return authService.refresh(req.refreshToken(), ClientInfo.from(http));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@Valid @RequestBody RefreshRequest req) {
        authService.logout(req.refreshToken());
    }

    @PostMapping("/logout-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logoutAll(@AuthenticationPrincipal AuthenticatedUser me) {
        authService.logoutAll(me.id());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse register(@Valid @RequestBody RegisterRequest req) {
        // Self-registration always gets the default USER role, never what the client asks for.
        return userService.create(new CreateUserRequest(req.username(), req.email(), req.password(), req.fullName(), null));
    }

    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal AuthenticatedUser me) {
        return userService.getById(me.id());
    }

    @PostMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@AuthenticationPrincipal AuthenticatedUser me,
                               @Valid @RequestBody ChangePasswordRequest req) {
        userService.changePassword(me.id(), req);
    }
}
```

## 14. Map auth exceptions in `GlobalExceptionHandler`

Exceptions thrown **inside controllers/services** (login failures, `@PreAuthorize` denials) *do* reach `@RestControllerAdvice`. Our catch-all `Exception` handler would turn them into **500**, so add these:

```java
    @ExceptionHandler(org.springframework.security.authentication.BadCredentialsException.class)
    ProblemDetail handleBadCredentials(Exception ex) {
        return problem(HttpStatus.UNAUTHORIZED, "Unauthorized", "Invalid username or password.");
    }

    @ExceptionHandler(org.springframework.security.authentication.LockedException.class)
    ProblemDetail handleLocked(Exception ex) {
        return problem(HttpStatus.UNAUTHORIZED, "Account locked",
                "Account is temporarily locked due to too many failed attempts. Try again later.");
    }

    @ExceptionHandler(org.springframework.security.authentication.DisabledException.class)
    ProblemDetail handleDisabled(Exception ex) {
        return problem(HttpStatus.UNAUTHORIZED, "Account disabled", "This account is disabled.");
    }

    @ExceptionHandler(com.example.identity.auth.InvalidTokenException.class)
    ProblemDetail handleInvalidToken(Exception ex) {
        return problem(HttpStatus.UNAUTHORIZED, "Invalid token", ex.getMessage());
    }

    @ExceptionHandler(org.springframework.security.core.AuthenticationException.class)
    ProblemDetail handleAuthentication(Exception ex) {
        return problem(HttpStatus.UNAUTHORIZED, "Unauthorized", "Authentication failed.");
    }

    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    ProblemDetail handleAccessDenied(Exception ex) {
        return problem(HttpStatus.FORBIDDEN, "Forbidden", "You do not have permission to perform this action.");
    }
```

## 15. Real auditor + bootstrap admin

Replace the bean in `config/JpaConfig.java`:

```java
    @Bean
    public AuditorAware<String> auditorAware() {
        return () -> Optional.ofNullable(SecurityContextHolder.getContext().getAuthentication())
                .filter(Authentication::isAuthenticated)
                .filter(a -> !(a instanceof AnonymousAuthenticationToken))
                .map(Authentication::getName)
                .or(() -> Optional.of("system"));
    }
```

(imports: `org.springframework.security.core.Authentication`, `org.springframework.security.core.context.SecurityContextHolder`, `org.springframework.security.authentication.AnonymousAuthenticationToken`)

`security/AdminBootstrap.java`

```java
package com.example.identity.security;

import com.example.identity.user.UserRepository;
import com.example.identity.user.UserService;
import com.example.identity.user.dto.CreateUserRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Set;

/** Creates the first ADMIN from configuration (env vars) if it doesn't exist yet. */
@Slf4j
@Component
@RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {

    private final BootstrapAdminProperties props;
    private final UserRepository userRepository;
    private final UserService userService;

    @Override
    public void run(ApplicationArguments args) {
        if (props.username() == null || props.password() == null || props.email() == null) {
            log.info("No bootstrap admin configured, skipping");
            return;
        }
        if (userRepository.existsByUsername(props.username().toLowerCase(Locale.ROOT))) {
            return;
        }
        userService.create(new CreateUserRequest(props.username(), props.email(), props.password(),
                "System Administrator", Set.of("ADMIN")));
        log.warn("Bootstrap admin '{}' created. Change its password immediately.", props.username());
    }
}
```

## 16. Run & test with curl

```bash
./mvnw spring-boot:run
# log: Bootstrap admin 'admin' created...
```

```bash
# 1. No token → 401
curl -i localhost:8080/api/v1/users

# 2. Login
curl -s -X POST localhost:8080/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"Admin@Passw0rd!"}' | tee /tmp/tokens.json | jq
ACCESS=$(jq -r .accessToken /tmp/tokens.json); REFRESH=$(jq -r .refreshToken /tmp/tokens.json)

# 3. Use the token
curl -s localhost:8080/api/v1/auth/me -H "Authorization: Bearer $ACCESS" | jq
curl -s localhost:8080/api/v1/users  -H "Authorization: Bearer $ACCESS" | jq

# 4. Decode the JWT payload (it's just base64, not encrypted!)
echo $ACCESS | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null; echo

# 5. Refresh (rotation): you get a NEW refresh token
curl -s -X POST localhost:8080/api/v1/auth/refresh -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}" | jq

# 6. Reuse the OLD refresh token → 401 "already used", whole family revoked
curl -s -X POST localhost:8080/api/v1/auth/refresh -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}" | jq
```

Lockout test: log in with a wrong password 5 times, then once with the right password. You'll get "Account locked". Unlock it in SQL (or with the unlock API after chapter 06):

```sql
SELECT username, failed_login_attempts, locked_until FROM users;
UPDATE users SET locked_until = NULL WHERE username = 'admin';
SELECT family_id, left(token_hash, 12) hash, expires_at, revoked_at FROM refresh_tokens ORDER BY created_at;
```

## 🧠 Spring Security filter chain (draw this in the interview)

With `logging.level.org.springframework.security: debug` the log shows the chain for each request:

```
DisableEncodeUrlFilter → WebAsyncManagerIntegrationFilter → SecurityContextHolderFilter
→ HeaderWriterFilter → CorsFilter → JwtAuthenticationFilter (ours)
→ RequestCacheAwareFilter → SecurityContextHolderAwareRequestFilter → AnonymousAuthenticationFilter
→ SessionManagementFilter → ExceptionTranslationFilter → AuthorizationFilter → DispatcherServlet → Controller
```

- `DelegatingFilterProxy` (servlet filter) → `FilterChainProxy` → picks the matching `SecurityFilterChain`.
- `ExceptionTranslationFilter` turns `AuthenticationException` into the **entry point (401)** and `AccessDeniedException` into the **access denied handler (403)**.
- `AuthorizationFilter` applies the `authorizeHttpRequests` rules.

## ✅ Checkpoint

- No token → 401 JSON; garbage token → 401 "Invalid access token"
- Login → access + refresh tokens; `/auth/me` works with the access token
- Refresh rotates; reusing an old refresh token → 401 and all tokens of that family revoked in DB
- 5 wrong passwords → locked
- `created_by` on new users is now the admin's username, not `system`

Known limitation (say it in the interview): a disabled user's **access token keeps working until it expires** (≤15 min). Mitigations: shorter TTL, check `passwordChangedAt`/status in the filter (with a cache), or a Redis **denylist of `jti`s**.

Next: [06 · Authorization (RBAC)](06-authorization-rbac.md)
