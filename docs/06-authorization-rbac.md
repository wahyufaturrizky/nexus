# 06 · Authorization (RBAC)

Goal: decide **what** an authenticated user may do, using roles, permissions and ownership rules.

## 0. Concepts

| Term | Meaning |
|---|---|
| **Authentication** (AuthN) | *Who are you?* → failure = **401 Unauthorized** |
| **Authorization** (AuthZ) | *Are you allowed?* → failure = **403 Forbidden** |
| **Role** | A job function: `ADMIN`, `MANAGER`, `USER`. Spring stores it as authority `ROLE_ADMIN`. |
| **Permission** | A single capability: `USER_DELETE`. |
| **RBAC** | Role-Based Access Control: permissions come from roles. |
| **ABAC** | Attribute-Based: decisions use attributes ("may edit users **in the same branch**", "only during office hours"). Our ownership rule is a small taste of ABAC. |
| **Least privilege** | Give each user only what they need. Deny by default. |

`hasRole('ADMIN')` is the same as `hasAuthority('ROLE_ADMIN')`. Spring adds the prefix for you.

⚠️ Never start a **permission** name with `ROLE_`. Spring would treat it as a role (`hasRole('ASSIGN')` would match a permission named `ROLE_ASSIGN`). That's why ours is called `USER_ROLE_ASSIGN`.

🧠 **Why check permissions, not roles, in code?** If code says `hasRole('ADMIN')` and the business later wants "HELPDESK can unlock accounts", you must change and redeploy code. If code says `hasAuthority('USER_UPDATE')`, you just grant that permission to HELPDESK with a SQL migration.

## 1. Three layers of authorization

```
Layer 1  URL rules (SecurityConfig)         coarse: "everything under /actuator/** except health needs ADMIN"
Layer 2  Method security (@PreAuthorize)    per operation: "DELETE user needs USER_DELETE"
Layer 3  Domain rules (bean / service)      per object: "you may read YOUR OWN profile", "only ADMIN may grant ADMIN"
```

Defence in depth: if one layer is misconfigured, another still protects you.

## 2. Layer 1: URL rules

Update `authorizeHttpRequests` in `SecurityConfig`:

```java
            .authorizeHttpRequests(auth -> auth
                    .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                    .requestMatchers(PUBLIC_ENDPOINTS).permitAll()
                    .requestMatchers("/actuator/**").hasRole("ADMIN")          // other actuator endpoints
                    .requestMatchers("/api/v1/audit-logs/**").hasAuthority("AUDIT_READ")
                    .anyRequest().authenticated())
```

⚠️ Order matters: the **first matching rule wins**. `PUBLIC_ENDPOINTS` (containing `/actuator/health/**`) is listed before `/actuator/**`.

## 3. Layer 3 helper: an authorization bean

`security/AuthorizationRules.java`

```java
package com.example.identity.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Locale;
import java.util.UUID;

/** Referenced from SpEL as @authz.  Keeps complex rules testable Java instead of long SpEL strings. */
@Component("authz")
public class AuthorizationRules {

    public boolean isSelf(Authentication auth, UUID userId) {
        return auth != null
                && auth.getPrincipal() instanceof AuthenticatedUser me
                && me.id().equals(userId);
    }

    /** Prevents privilege escalation: only an ADMIN may grant the ADMIN role. */
    public boolean canAssignRoles(Authentication auth, Collection<String> roles) {
        if (roles == null || roles.isEmpty()) return true;
        boolean grantingAdmin = roles.stream().anyMatch(r -> r.trim().toUpperCase(Locale.ROOT).equals("ADMIN"));
        return !grantingAdmin || hasAuthority(auth, "ROLE_ADMIN");
    }

    private boolean hasAuthority(Authentication auth, String authority) {
        return auth != null && auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(authority::equals);
    }
}
```

## 4. Layer 2: method security on the controller

`@EnableMethodSecurity` is already on `SecurityConfig`. Annotate `UserController`:

```java
import org.springframework.security.access.prepost.PreAuthorize;

    @GetMapping
    @PreAuthorize("hasAuthority('USER_READ')")
    public PageResponse<UserResponse> search(...) { ... }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('USER_READ') or @authz.isSelf(authentication, #id)")
    public UserResponse get(@PathVariable UUID id) { ... }

    @PostMapping
    @PreAuthorize("hasAuthority('USER_CREATE') and @authz.canAssignRoles(authentication, #req.roles())")
    public ResponseEntity<UserResponse> create(@Valid @RequestBody CreateUserRequest req) { ... }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('USER_UPDATE')")
    public UserResponse update(...) { ... }

    @PutMapping("/{id}/roles")
    @PreAuthorize("hasAuthority('USER_ROLE_ASSIGN') and @authz.canAssignRoles(authentication, #req.roles())")
    public UserResponse assignRoles(...) { ... }

    @PostMapping("/{id}/unlock")
    @PreAuthorize("hasAuthority('USER_UPDATE')")
    public void unlock(...) { ... }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('USER_DELETE') and !@authz.isSelf(authentication, #id)")   // can't delete yourself
    public void delete(...) { ... }
```

🧠 **How `@PreAuthorize` works.** `@EnableMethodSecurity` wraps the bean in an **AOP proxy** (just like `@Transactional`). Before the method runs, the SpEL expression is evaluated with `authentication`, method arguments (`#id`, `#req`) and beans (`@authz`). If it's false, `AccessDeniedException` → our handler → **403**.
- `#id` works because Spring Boot compiles with `-parameters`, which keeps parameter names.
- The same **self-invocation** caveat applies as for `@Transactional`.
- Other annotations: `@PostAuthorize` (check the *returned* object, e.g. `returnObject.ownerId == authentication.principal.id`), `@PreFilter`/`@PostFilter` (filter collections), `@Secured`, `@RolesAllowed` (JSR-250, roles only).

💬 **Where to put `@PreAuthorize`, controller or service?** On the **service** it protects every caller (controllers, schedulers, message listeners). On the **controller** it's next to the API contract and easy to review. In practice many teams do controller-level rules plus service-level invariants for the critical operations. Pick one and say why.

## 5. Add a new role without touching Java

`src/main/resources/db/migration/V3__add_helpdesk_role.sql`

```sql
INSERT INTO roles (name, description) VALUES ('HELPDESK', 'Can view users and unlock accounts');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.name IN ('USER_READ', 'USER_UPDATE')
WHERE r.name = 'HELPDESK';
```

Restart. Flyway applies V3. HELPDESK works immediately because the code only checks permissions.

## 6. Permission matrix (what you'll test)

| Endpoint | ADMIN | MANAGER | HELPDESK | USER |
|---|---|---|---|---|
| `GET /users` | ✅ | ✅ | ✅ | ❌ 403 |
| `GET /users/{ownId}` | ✅ | ✅ | ✅ | ✅ (self) |
| `GET /users/{otherId}` | ✅ | ✅ | ✅ | ❌ 403 |
| `POST /users` | ✅ | ❌ | ❌ | ❌ |
| `PUT /users/{id}` | ✅ | ✅ | ✅ | ❌ |
| `PUT /users/{id}/roles` with `ADMIN` | ✅ | ❌ | ❌ | ❌ |
| `DELETE /users/{id}` | ✅ (not self) | ❌ | ❌ | ❌ |
| `GET /auth/me`, `POST /auth/me/password` | ✅ | ✅ | ✅ | ✅ |
| `GET /audit-logs` (ch. 07) | ✅ | ✅ | ❌ | ❌ |
| No token at all | 401 | 401 | 401 | 401 |

## 7. Try it

```bash
login() { curl -s -X POST localhost:8080/api/v1/auth/login -H 'Content-Type: application/json' \
          -d "{\"username\":\"$1\",\"password\":\"$2\"}" | jq -r .accessToken; }

ADMIN=$(login admin 'Admin@Passw0rd!')

# Admin creates a manager and a normal user
curl -s -X POST localhost:8080/api/v1/users -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d '{"username":"maria","email":"maria@example.com","password":"Manager#Pass123","fullName":"Maria Lee","roles":["MANAGER"]}' | jq .id
curl -s -X POST localhost:8080/api/v1/users -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d '{"username":"bob","email":"bob@example.com","password":"User#Passw0rd1","fullName":"Bob Lim"}' | jq .id

MARIA=$(login maria 'Manager#Pass123')
BOB=$(login bob 'User#Passw0rd1')

curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/api/v1/users -H "Authorization: Bearer $BOB"     # 403
curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/api/v1/users -H "Authorization: Bearer $MARIA"   # 200

# Manager tries to escalate bob to ADMIN → 403
curl -s -X PUT localhost:8080/api/v1/users/<BOB_ID>/roles -H "Authorization: Bearer $MARIA" \
  -H 'Content-Type: application/json' -d '{"roles":["ADMIN"]}' | jq
```

SQL: what can a given user effectively do?

```sql
SELECT u.username, r.name AS role, p.name AS permission
FROM users u
JOIN user_roles ur            ON ur.user_id = u.id
JOIN roles r                  ON r.id = ur.role_id
LEFT JOIN role_permissions rp ON rp.role_id = r.id
LEFT JOIN permissions p       ON p.id = rp.permission_id
WHERE u.username = 'maria'
ORDER BY role, permission;
```

## 8. Stale permissions: an important trade-off

Authorities are **inside the JWT**. If an admin removes Maria's MANAGER role, her current access token still says `USER_READ` for up to 15 minutes. At the next **refresh** we reload from the DB (chapter 05, `AuthService.refresh`), so the new rights apply then.

Options if that's not acceptable:
1. Shorter access TTL (5 min).
2. Revoke the user's refresh tokens when roles change, forcing re-login soon.
3. Keep only `sub` in the JWT and load authorities per request (cached in Redis/Caffeine). More accurate, less stateless.

Exercise: implement option 2. In `UserService.assignRoles`, call `refreshTokenService.revokeAllForUser(id)`.

## 🏋️ Exercises

1. **Last admin protection**: refuse to delete/disable/demote the last active ADMIN (`409`). Hint: a repository query counting active users with role ADMIN.
2. **Managers can't modify admins**: a MANAGER updating a user who has ADMIN gets 403. Implement `@authz.canModify(authentication, #id)` that loads the target's roles.
3. Write a SQL query listing users who have **no role at all** (`LEFT JOIN ... WHERE ur.user_id IS NULL`).

## ✅ Checkpoint

The permission matrix behaves exactly as in section 6, and 401 vs 403 are returned correctly.

Next: [07 · Enterprise hardening](07-enterprise-hardening.md)
