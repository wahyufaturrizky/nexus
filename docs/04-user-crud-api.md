# 04 · User CRUD API

Goal: a full REST API for users, with validation, transactions, pagination, optimistic locking, and consistent error responses. No security yet. That comes in chapter 05.

## Layering (who does what)

```
HTTP JSON ─▶ Controller        : HTTP only. Parse/validate input, choose status code. NO business logic.
              │ DTO (record)
              ▼
            Service            : business rules + @Transactional boundary
              │ Entity
              ▼
            Repository         : data access
```

🧠 **Why DTOs instead of returning entities?**
1. **Security**: an entity would serialize `passwordHash`.
2. **Stability**: renaming a DB column shouldn't break the API contract.
3. **Mass assignment**: binding JSON straight into an entity lets a client set `status`, `roles` or `id` that it shouldn't control.
4. Lazy-loading surprises during JSON serialization.

## 1. Password hashing dependency

We need BCrypt now, but not the full security starter yet (that would lock every endpoint). Add to `pom.xml`:

```xml
<!-- Just the crypto module. Replaced by spring-boot-starter-security in chapter 05 -->
<dependency>
    <groupId>org.springframework.security</groupId>
    <artifactId>spring-security-crypto</artifactId>
</dependency>
```

`config/AppConfig.java`

```java
package com.example.identity.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;

@Configuration
public class AppConfig {

    /**
     * Delegating encoder stores "{bcrypt}$2a$10$..." – the prefix lets you migrate to
     * a stronger algorithm (argon2) later without breaking existing passwords.
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /** Inject Clock instead of calling Instant.now() → time becomes testable. */
    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}
```

🧠 **Why BCrypt?** It's slow on purpose (cost factor) and salted per password. SHA-256/MD5 are fast, so attackers can brute-force billions per second. Never encrypt passwords (encryption is reversible). **Hash** them.

## 2. Exceptions & global error handling

`common/exception/ResourceNotFoundException.java`

```java
package com.example.identity.common.exception;

public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String resource, Object id) {
        super(resource + " not found: " + id);
    }
}
```

`common/exception/ConflictException.java`

```java
package com.example.identity.common.exception;

public class ConflictException extends RuntimeException {
    public ConflictException(String message) { super(message); }
}
```

`common/exception/BadRequestException.java`

```java
package com.example.identity.common.exception;

public class BadRequestException extends RuntimeException {
    public BadRequestException(String message) { super(message); }
}
```

`common/exception/GlobalExceptionHandler.java`

```java
package com.example.identity.common.exception;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Converts exceptions into RFC 9457 "Problem Details" JSON:
 * { "type": "...", "title": "...", "status": 404, "detail": "...", "instance": "/api/v1/users/..." }
 *
 * Extending ResponseEntityExceptionHandler gives correct statuses for Spring MVC's own
 * exceptions (405 method not allowed, 415 media type, malformed JSON, 404 no route...).
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    ProblemDetail handleNotFound(ResourceNotFoundException ex) {
        return problem(HttpStatus.NOT_FOUND, "Resource not found", ex.getMessage());
    }

    @ExceptionHandler(ConflictException.class)
    ProblemDetail handleConflict(ConflictException ex) {
        return problem(HttpStatus.CONFLICT, "Conflict", ex.getMessage());
    }

    @ExceptionHandler(BadRequestException.class)
    ProblemDetail handleBadRequest(BadRequestException ex) {
        return problem(HttpStatus.BAD_REQUEST, "Bad request", ex.getMessage());
    }

    @ExceptionHandler(OptimisticLockingFailureException.class)
    ProblemDetail handleOptimisticLock(OptimisticLockingFailureException ex) {
        return problem(HttpStatus.CONFLICT, "Concurrent modification",
                "The resource was modified by someone else. Reload and try again.");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail handleIntegrity(DataIntegrityViolationException ex) {
        // Don't leak SQL / constraint details to the client; log them instead.
        log.warn("Data integrity violation: {}", ex.getMostSpecificCause().getMessage());
        return problem(HttpStatus.CONFLICT, "Data conflict", "The request conflicts with existing data.");
    }

    /** Last resort: never expose stack traces. Log with full detail, return a generic message. */
    @ExceptionHandler(Exception.class)
    ProblemDetail handleUnexpected(Exception ex) {
        log.error("Unexpected error", ex);
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "Internal error", "An unexpected error occurred.");
    }

    /** @Valid failures on @RequestBody → 400 with a field → message map. */
    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        ex.getBindingResult().getFieldErrors()
                .forEach(fe -> errors.putIfAbsent(fe.getField(), fe.getDefaultMessage()));
        ProblemDetail pd = problem(HttpStatus.BAD_REQUEST, "Validation failed", "One or more fields are invalid.");
        pd.setProperty("errors", errors);
        return ResponseEntity.badRequest().body(pd);
    }

    static ProblemDetail problem(HttpStatus status, String title, String detail) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(status, detail);
        pd.setTitle(title);
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }
}
```

## 3. Custom validation: strong password

`common/validation/StrongPassword.java`

```java
package com.example.identity.common.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

import java.lang.annotation.*;

@Documented
@Constraint(validatedBy = StrongPasswordValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
public @interface StrongPassword {
    String message() default
            "must be 12-72 chars with upper, lower, digit and special character";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
```

`common/validation/StrongPasswordValidator.java`

```java
package com.example.identity.common.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class StrongPasswordValidator implements ConstraintValidator<StrongPassword, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null) return false;
        return value.length() >= 12
                && value.length() <= 72                       // BCrypt ignores bytes after 72
                && value.chars().anyMatch(Character::isUpperCase)
                && value.chars().anyMatch(Character::isLowerCase)
                && value.chars().anyMatch(Character::isDigit)
                && value.chars().anyMatch(c -> !Character.isLetterOrDigit(c));
    }
}
```

## 4. DTOs (Java records)

`common/PageResponse.java`

```java
package com.example.identity.common;

import org.springframework.data.domain.Page;

import java.util.List;

public record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages) {
    public static <T> PageResponse<T> from(Page<T> p) {
        return new PageResponse<>(p.getContent(), p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages());
    }
}
```

`user/dto/CreateUserRequest.java`

```java
package com.example.identity.user.dto;

import com.example.identity.common.validation.StrongPassword;
import jakarta.validation.constraints.*;

import java.util.Set;

public record CreateUserRequest(
        @NotBlank @Size(min = 3, max = 50)
        @Pattern(regexp = "^[a-zA-Z0-9._-]+$", message = "only letters, digits, dot, underscore, hyphen")
        String username,

        @NotBlank @Email @Size(max = 255)
        String email,

        @StrongPassword
        String password,

        @NotBlank @Size(max = 150)
        String fullName,

        Set<@NotBlank String> roles      // optional; defaults to USER
) {}
```

`user/dto/UpdateUserRequest.java`

```java
package com.example.identity.user.dto;

import com.example.identity.user.UserStatus;
import jakarta.validation.constraints.*;

public record UpdateUserRequest(
        @NotBlank @Email @Size(max = 255) String email,
        @NotBlank @Size(max = 150)        String fullName,
        @NotNull                          UserStatus status,
        @NotNull                          Long version   // the version the client last read
) {}
```

`user/dto/AssignRolesRequest.java`

```java
package com.example.identity.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.Set;

public record AssignRolesRequest(@NotEmpty Set<@NotBlank String> roles) {}
```

`user/dto/UserResponse.java`

```java
package com.example.identity.user.dto;

import com.example.identity.role.Role;
import com.example.identity.user.User;
import com.example.identity.user.UserStatus;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

public record UserResponse(
        UUID id,
        String username,
        String email,
        String fullName,
        UserStatus status,
        boolean locked,
        Set<String> roles,
        Instant lastLoginAt,
        Instant createdAt,
        String createdBy,
        Instant updatedAt,
        String updatedBy,
        Long version
) {
    public static UserResponse from(User u, Instant now) {
        return new UserResponse(
                u.getId(), u.getUsername(), u.getEmail(), u.getFullName(), u.getStatus(),
                u.isLocked(now),
                u.getRoles().stream().map(Role::getName).collect(Collectors.toCollection(java.util.TreeSet::new)),
                u.getLastLoginAt(), u.getCreatedAt(), u.getCreatedBy(), u.getUpdatedAt(), u.getUpdatedBy(),
                u.getVersion());
    }
}
```

## 5. Service

`user/UserService.java`

```java
package com.example.identity.user;

import com.example.identity.common.PageResponse;
import com.example.identity.common.exception.BadRequestException;
import com.example.identity.common.exception.ConflictException;
import com.example.identity.common.exception.ResourceNotFoundException;
import com.example.identity.role.Role;
import com.example.identity.role.RoleRepository;
import com.example.identity.user.dto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor                 // constructor injection for all final fields
@Transactional(readOnly = true)          // default for the class; writes override below
public class UserService {

    private static final Set<String> SORTABLE = Set.of("createdAt", "username", "email", "fullName", "status");
    private static final String DEFAULT_ROLE = "USER";

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    // ------------------------------------------------------------------ queries

    public PageResponse<UserResponse> search(String keyword, UserStatus status, Pageable pageable) {
        Instant now = clock.instant();
        return PageResponse.from(
                userRepository.findAll(UserSpecifications.search(keyword, status), safeSort(pageable))
                        .map(u -> UserResponse.from(u, now)));
    }

    public UserResponse getById(UUID id) {
        return UserResponse.from(findOrThrow(id), clock.instant());
    }

    // ------------------------------------------------------------------ commands

    @Transactional
    public UserResponse create(CreateUserRequest req) {
        String username = normalize(req.username());
        String email = normalize(req.email());

        if (userRepository.existsByUsername(username)) throw new ConflictException("Username already taken");
        if (userRepository.existsByEmail(email))       throw new ConflictException("Email already registered");

        User user = new User();
        user.setUsername(username);
        user.setEmail(email);
        user.setFullName(req.fullName().trim());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setPasswordChangedAt(clock.instant());
        user.setRoles(resolveRoles(req.roles()));

        return UserResponse.from(userRepository.save(user), clock.instant());
    }

    @Transactional
    public UserResponse update(UUID id, UpdateUserRequest req) {
        User user = findOrThrow(id);

        if (!Objects.equals(user.getVersion(), req.version())) {
            throw new ConflictException("User was modified by someone else (expected version "
                    + req.version() + ", current " + user.getVersion() + "). Reload and retry.");
        }

        String email = normalize(req.email());
        if (!email.equals(user.getEmail()) && userRepository.existsByEmail(email)) {
            throw new ConflictException("Email already registered");
        }

        user.setEmail(email);
        user.setFullName(req.fullName().trim());
        user.setStatus(req.status());
        // No save() call needed: dirty checking flushes the UPDATE at commit.
        // saveAndFlush only so the response shows the incremented version.
        return UserResponse.from(userRepository.saveAndFlush(user), clock.instant());
    }

    @Transactional
    public UserResponse assignRoles(UUID id, AssignRolesRequest req) {
        User user = findOrThrow(id);
        user.setRoles(resolveRoles(req.roles()));
        return UserResponse.from(userRepository.saveAndFlush(user), clock.instant());
    }

    @Transactional
    public void unlock(UUID id) {
        User user = findOrThrow(id);
        user.setLockedUntil(null);
        user.setFailedLoginAttempts(0);
    }

    @Transactional
    public void delete(UUID id) {
        findOrThrow(id).softDelete(clock.instant());
    }

    // ------------------------------------------------------------------ helpers

    private User findOrThrow(UUID id) {
        return userRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("User", id));
    }

    private Set<Role> resolveRoles(Set<String> requested) {
        Set<String> names = (requested == null || requested.isEmpty())
                ? Set.of(DEFAULT_ROLE)
                : requested.stream().map(s -> s.trim().toUpperCase(Locale.ROOT)).collect(Collectors.toSet());

        List<Role> found = roleRepository.findByNameIn(names);
        if (found.size() != names.size()) {
            Set<String> foundNames = found.stream().map(Role::getName).collect(Collectors.toSet());
            Set<String> unknown = new TreeSet<>(names);
            unknown.removeAll(foundNames);
            throw new BadRequestException("Unknown role(s): " + unknown);
        }
        return new HashSet<>(found);
    }

    /** Only allow sorting on whitelisted properties (prevents sorting by passwordHash etc.). */
    private Pageable safeSort(Pageable p) {
        for (Sort.Order o : p.getSort()) {
            if (!SORTABLE.contains(o.getProperty())) {
                throw new BadRequestException("Cannot sort by '" + o.getProperty() + "'. Allowed: " + SORTABLE);
            }
        }
        Sort sort = p.getSort().isSorted() ? p.getSort() : Sort.by(Sort.Direction.DESC, "createdAt");
        return PageRequest.of(p.getPageNumber(), p.getPageSize(), sort);
    }

    private static String normalize(String s) {
        return s.trim().toLowerCase(Locale.ROOT);
    }
}
```

### 🧠 `@Transactional`: what interviewers probe

| Question | Answer |
|---|---|
| How does it work? | Spring wraps the bean in a **proxy**. The proxy opens the transaction, calls your method, commits, or **rolls back on a RuntimeException** (checked exceptions do *not* roll back by default). |
| Self-invocation pitfall | `this.otherMethod()` inside the same class **bypasses the proxy**, so that method's `@Transactional` settings are ignored. Move it to another bean. |
| `readOnly = true`? | Hibernate skips dirty checking (faster), and some drivers/routers send it to a read replica. |
| Propagation | `REQUIRED` (default: join or create), `REQUIRES_NEW` (suspend outer, new independent tx, used for audit logs in ch.07), `MANDATORY`, `NOT_SUPPORTED`... |
| Isolation | Postgres/Oracle default is **READ COMMITTED**. Know dirty read / non-repeatable read / phantom read. |
| Private methods? | Not proxied. `@Transactional` on a private method does nothing. |

💬 **Interview angle:** "The check-then-insert for duplicate usernames has a race condition. Two requests can both pass `existsByUsername`. The **unique index** in the database is the real guarantee, and my global handler maps `DataIntegrityViolationException` to 409."

## 6. Controller

`user/UserController.java`

```java
package com.example.identity.user;

import com.example.identity.common.PageResponse;
import com.example.identity.user.dto.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;

    @GetMapping
    public PageResponse<UserResponse> search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) UserStatus status,
            @PageableDefault(size = 20) Pageable pageable) {
        return userService.search(q, status, pageable);
    }

    @GetMapping("/{id}")
    public UserResponse get(@PathVariable UUID id) {
        return userService.getById(id);
    }

    @PostMapping
    public ResponseEntity<UserResponse> create(@Valid @RequestBody CreateUserRequest req) {
        UserResponse created = userService.create(req);
        var location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(created.id()).toUri();
        return ResponseEntity.created(location).body(created);       // 201 + Location header
    }

    @PutMapping("/{id}")
    public UserResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateUserRequest req) {
        return userService.update(id, req);
    }

    @PutMapping("/{id}/roles")
    public UserResponse assignRoles(@PathVariable UUID id, @Valid @RequestBody AssignRolesRequest req) {
        return userService.assignRoles(id, req);
    }

    @PostMapping("/{id}/unlock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlock(@PathVariable UUID id) {
        userService.unlock(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        userService.delete(id);
    }
}
```

Cap the page size in `application.yml`:

```yaml
spring:
  data:
    web:
      pageable:
        max-page-size: 100
```

### REST conventions used

| Operation | Method & path | Success |
|---|---|---|
| List/search | `GET /api/v1/users?q=ali&status=ACTIVE&page=0&size=20&sort=username,asc` | 200 |
| Read | `GET /api/v1/users/{id}` | 200 / 404 |
| Create | `POST /api/v1/users` | **201** + `Location` |
| Update | `PUT /api/v1/users/{id}` | 200 / 409 if stale version |
| Delete | `DELETE /api/v1/users/{id}` | **204** |
| Action | `POST /api/v1/users/{id}/unlock` | 204 |

`/v1/` = **API versioning** in the URL, so breaking changes go to `/v2` while old clients keep working.

## 7. Try it (curl; Postman comes in chapter 08)

```bash
./mvnw spring-boot:run
```

```bash
# Create
curl -s -X POST localhost:8080/api/v1/users -H 'Content-Type: application/json' -d '{
  "username": "alice", "email": "alice@example.com",
  "password": "Str0ng!Passw0rd", "fullName": "Alice Tan", "roles": ["MANAGER"]
}' | jq

# Validation error (weak password, bad email)
curl -s -X POST localhost:8080/api/v1/users -H 'Content-Type: application/json' -d '{
  "username": "b", "email": "nope", "password": "123", "fullName": ""
}' | jq

# List with search + sort
curl -s 'localhost:8080/api/v1/users?q=ali&sort=username,asc' | jq

# Update (use the id + version from the create response)
curl -s -X PUT localhost:8080/api/v1/users/<ID> -H 'Content-Type: application/json' -d '{
  "email": "alice.tan@example.com", "fullName": "Alice Tan", "status": "ACTIVE", "version": 0
}' | jq

# Send the SAME request again with "version": 0 → 409 Conflict (stale version)

# Delete (soft)
curl -i -X DELETE localhost:8080/api/v1/users/<ID>
```

Check in SQL what the soft delete actually did:

```sql
SELECT username, status, deleted_at, version, created_by, updated_at FROM users;
```

Watch the app console. With the `local` profile you see every SQL statement and its bound parameters. Notice the `update users set ... where id=? and version=?`. That's optimistic locking at work.

## ✅ Checkpoint

- Create → 201 with `Location` header; password is **not** in the response
- Weak password → 400 with an `errors` map
- Duplicate username → 409
- Stale `version` on update → 409
- Delete → 204, row still in DB with `deleted_at` set, `GET` now → 404
- `sort=passwordHash` → 400

Next: [05 · Authentication with JWT](05-authentication-jwt.md)
