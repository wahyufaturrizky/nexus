# 09 · Automated Tests

Goal: a test suite that proves the security rules and SQL behaviour still hold after every change. A senior engineer is expected to talk about **what** to test at which level, not just "I wrote unit tests".

## The test pyramid for this service

| Level | Tool | Speed | What we test |
|---|---|---|---|
| Unit | JUnit 5 + Mockito + AssertJ | ms | Validators, JwtService, UserService rules |
| Slice | `@WebMvcTest` / `@DataJpaTest` | ~1-3 s | Controller security & validation; repository + real SQL |
| Integration | `@SpringBootTest` + **Testcontainers** | ~5-10 s | Full login → refresh → RBAC flow on a real PostgreSQL |
| E2E | Postman / Newman | s | Deployed environment smoke test (chapter 08) |

🧠 **Why Testcontainers instead of H2?** H2 is not PostgreSQL. Partial indexes, `gen_random_uuid()`, `TIMESTAMPTZ`, `FOR UPDATE`, and `pg_trgm` behave differently or don't exist, so "green on H2, broken in prod" is common. Testcontainers starts a real `postgres:16` Docker container for the tests. Docker must be running.

## 1. Test configuration

`src/test/resources/application-test.yml`

```yaml
app:
  security:
    jwt:
      secret: dGVzdC1vbmx5LXNlY3JldC10ZXN0LW9ubHktc2VjcmV0LXRlc3Qtb25seS1zZWNyZXQtMTIzNDU2Nzg5MA==
    login-rate-limit-per-minute: 1000
  bootstrap:
    admin:
      username: admin
      email: admin@example.com
      password: Admin@Passw0rd!

logging:
  level:
    org.hibernate.SQL: warn
```

## 2. Unit tests

`src/test/java/com/example/identity/common/validation/StrongPasswordValidatorTest.java`

```java
package com.example.identity.common.validation;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class StrongPasswordValidatorTest {

    private final StrongPasswordValidator validator = new StrongPasswordValidator();

    @ParameterizedTest
    @ValueSource(strings = {"Str0ng!Passw0rd", "Another#Good1pw"})
    void acceptsStrongPasswords(String pw) {
        assertThat(validator.isValid(pw, null)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"short1!A", "alllowercase1!x", "ALLUPPERCASE1!X", "NoDigitsHere!!", "NoSpecial123abc"})
    void rejectsWeakPasswords(String pw) {
        assertThat(validator.isValid(pw, null)).isFalse();
    }
}
```

`src/test/java/com/example/identity/security/JwtServiceTest.java`

```java
package com.example.identity.security;

import com.example.identity.role.Permission;
import com.example.identity.role.Role;
import com.example.identity.user.User;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;

class JwtServiceTest {

    private static final String SECRET =
            "dGVzdC1vbmx5LXNlY3JldC10ZXN0LW9ubHktc2VjcmV0LXRlc3Qtb25seS1zZWNyZXQtMTIzNDU2Nzg5MA==";
    private final JwtProperties props = new JwtProperties("test", SECRET, Duration.ofMinutes(15), Duration.ofDays(7));

    @Test
    void roundTripContainsSubjectAndAuthorities() {
        JwtService jwt = new JwtService(props, Clock.systemUTC());
        UserPrincipal principal = UserPrincipal.from(sampleUser(), Instant.now());

        var claims = jwt.parse(jwt.generateAccessToken(principal));

        assertThat(claims.getSubject()).isEqualTo(principal.getId().toString());
        assertThat(claims.get("authorities", java.util.List.class))
                .containsExactlyInAnyOrder("ROLE_MANAGER", "USER_READ");
    }

    @Test
    void tamperedTokenIsRejected() {
        JwtService jwt = new JwtService(props, Clock.systemUTC());
        String token = jwt.generateAccessToken(UserPrincipal.from(sampleUser(), Instant.now()));
        String tampered = token.substring(0, token.length() - 2) + (token.endsWith("A") ? "BB" : "AA");

        assertThatThrownBy(() -> jwt.parse(tampered)).isInstanceOf(JwtException.class);
    }

    @Test
    void expiredTokenIsRejected() {
        // Issue the token "2 hours ago" using a fixed clock → it's already expired now.
        Clock past = Clock.fixed(Instant.now().minus(Duration.ofHours(2)), ZoneOffset.UTC);
        String token = new JwtService(props, past).generateAccessToken(UserPrincipal.from(sampleUser(), Instant.now()));

        assertThatThrownBy(() -> new JwtService(props, Clock.systemUTC()).parse(token))
                .isInstanceOf(ExpiredJwtException.class);
    }

    @Test
    void shortSecretFailsFast() {
        var weak = new JwtProperties("test", "c2hvcnQ=", Duration.ofMinutes(1), Duration.ofDays(1));
        assertThatThrownBy(() -> new JwtService(weak, Clock.systemUTC())).isInstanceOf(IllegalStateException.class);
    }

    private static User sampleUser() {
        Permission read = new Permission();
        read.setName("USER_READ");
        Role manager = new Role();
        manager.setName("MANAGER");
        manager.setPermissions(Set.of(read));

        User u = new User();
        u.setId(UUID.randomUUID());
        u.setUsername("maria");
        u.setPasswordHash("{noop}irrelevant");
        u.setRoles(Set.of(manager));
        return u;
    }
}
```

`src/test/java/com/example/identity/user/UserServiceTest.java`

```java
package com.example.identity.user;

import com.example.identity.audit.AuditService;
import com.example.identity.auth.RefreshTokenService;
import com.example.identity.common.exception.BadRequestException;
import com.example.identity.common.exception.ConflictException;
import com.example.identity.role.RoleRepository;
import com.example.identity.user.dto.CreateUserRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock UserRepository userRepository;
    @Mock RoleRepository roleRepository;
    @Mock PasswordEncoder passwordEncoder;
    @Mock RefreshTokenService refreshTokenService;
    @Mock AuditService auditService;

    UserService service;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC);
        // Constructor argument order = field declaration order in UserService (Lombok @RequiredArgsConstructor)
        service = new UserService(userRepository, roleRepository, passwordEncoder, clock,
                refreshTokenService, auditService);
    }

    @Test
    void rejectsDuplicateUsernameCaseInsensitively() {
        when(userRepository.existsByUsername("alice")).thenReturn(true);

        assertThatThrownBy(() -> service.create(request("ALICE", Set.of())))
                .isInstanceOf(ConflictException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void rejectsUnknownRoles() {
        when(roleRepository.findByNameIn(Set.of("SUPERHERO"))).thenReturn(List.of());

        assertThatThrownBy(() -> service.create(request("bob", Set.of("superhero"))))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("SUPERHERO");
    }

    private static CreateUserRequest request(String username, Set<String> roles) {
        return new CreateUserRequest(username, username + "@example.com", "Str0ng!Passw0rd", "Test", roles);
    }
}
```

> If your field order in `UserService` differs, adjust the constructor call. A compile error will tell you. (This brittleness is one reason some teams prefer `@InjectMocks`.)

## 3. Slice test: controller security & validation (`@WebMvcTest`)

`src/test/java/com/example/identity/user/UserControllerSecurityTest.java`

```java
package com.example.identity.user;

import com.example.identity.common.PageResponse;
import com.example.identity.config.AppConfig;
import com.example.identity.security.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(UserController.class)
@ActiveProfiles("test")
@Import({SecurityConfig.class, RestAuthenticationEntryPoint.class, RestAccessDeniedHandler.class,
         SecurityProblemWriter.class, AuthorizationRules.class, AppConfig.class})
class UserControllerSecurityTest {

    @Autowired MockMvc mvc;
    @MockitoBean UserService userService;
    @MockitoBean JwtService jwtService;

    @Test
    void anonymousGets401() throws Exception {
        mvc.perform(get("/api/v1/users"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Unauthorized"));
    }

    @Test
    @WithMockUser(authorities = "ROLE_USER")
    void userWithoutPermissionGets403() throws Exception {
        mvc.perform(get("/api/v1/users")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "USER_READ")
    void userWithPermissionGets200() throws Exception {
        when(userService.search(any(), any(), any())).thenReturn(new PageResponse<>(List.of(), 0, 20, 0, 0));
        mvc.perform(get("/api/v1/users")).andExpect(status().isOk());
    }

    @Test
    @WithMockUser(authorities = "USER_CREATE")
    void invalidBodyGets400WithFieldErrors() throws Exception {
        mvc.perform(post("/api/v1/users").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"x","email":"bad","password":"123","fullName":""}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.email").exists())
                .andExpect(jsonPath("$.errors.password").exists());
    }

    @Test
    @WithMockUser(authorities = {"ROLE_MANAGER", "USER_ROLE_ASSIGN"})
    void nonAdminCannotGrantAdmin() throws Exception {
        mvc.perform(put("/api/v1/users/00000000-0000-0000-0000-000000000001/roles")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"roles\":[\"ADMIN\"]}"))
                .andExpect(status().isForbidden());
    }
}
```

🧠 `@WebMvcTest` loads only the web layer (controllers, advice, filters). It doesn't load `@Service`, `@Repository` or ordinary `@Configuration` classes. That's why we `@Import` the security pieces and mock `UserService`/`JwtService`. It's also why `@EnableJpaAuditing` lives in `JpaConfig` and **not** on the main class: on the main class it would break every `@WebMvcTest` ("JPA metamodel must not be empty").

## 4. Slice test: repository + real SQL (`@DataJpaTest` + Testcontainers)

`src/test/java/com/example/identity/user/UserRepositoryTest.java`

```java
package com.example.identity.user;

import com.example.identity.config.JpaConfig;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)  // don't swap in H2
@Testcontainers
@ActiveProfiles("test")
@Import(JpaConfig.class)      // auditing fills created_at/updated_at (NOT NULL columns)
class UserRepositoryTest {

    @Container
    @ServiceConnection        // Boot points the DataSource at this container automatically
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired UserRepository repository;
    @Autowired EntityManager em;

    @Test
    void softDeletedUserIsHiddenAndUsernameCanBeReused() {
        User first = repository.saveAndFlush(newUser("carol"));
        first.softDelete(Instant.now());
        repository.flush();
        em.clear();                                            // forget cached entities → force real SQL

        assertThat(repository.findByUsername("carol")).isEmpty();          // @SQLRestriction works
        repository.saveAndFlush(newUser("carol"));                         // partial unique index allows it

        Number rows = (Number) em.createNativeQuery("select count(*) from users where username = 'carol'")
                .getSingleResult();
        assertThat(rows.intValue()).isEqualTo(2);                          // both rows physically exist
    }

    private static User newUser(String username) {
        User u = new User();
        u.setUsername(username);
        u.setEmail(username + "@example.com");
        u.setFullName(username);
        u.setPasswordHash("{noop}x");
        return u;
    }
}
```

🧠 Flyway runs inside `@DataJpaTest` too, so this test also proves the **migrations** work on a clean database.

## 5. Full integration test (`@SpringBootTest` + Testcontainers)

`src/test/java/com/example/identity/IntegrationTestBase.java`

```java
package com.example.identity;

import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class IntegrationTestBase {

    // Singleton container: started once, shared by all subclasses (much faster than per-class)
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static {
        POSTGRES.start();
    }
}
```

`src/test/java/com/example/identity/auth/AuthFlowIntegrationTest.java`

```java
package com.example.identity.auth;

import com.example.identity.IntegrationTestBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AuthFlowIntegrationTest extends IntegrationTestBase {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper om;

    @Test
    void adminLogsInAndListsUsers() throws Exception {
        String token = login("admin", "Admin@Passw0rd!").get("accessToken").asText();

        mvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray());
    }

    @Test
    void regularUserIsForbiddenFromListingUsers() throws Exception {
        String username = createUser("USER");
        String token = login(username, "User#Passw0rd1").get("accessToken").asText();

        mvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void refreshTokenReuseRevokesTheWholeFamily() throws Exception {
        String username = createUser("USER");
        String r1 = login(username, "User#Passw0rd1").get("refreshToken").asText();

        String r2 = refresh(r1).andExpect(status().isOk()).andReturnJson().get("refreshToken").asText();
        refresh(r1).andExpect(status().isUnauthorized());     // reuse of old token detected
        refresh(r2).andExpect(status().isUnauthorized());     // newest token was revoked with the family
    }

    @Test
    void accountLocksAfterFiveFailedAttempts() throws Exception {
        String username = createUser("USER");
        for (int i = 0; i < 5; i++) {
            mvc.perform(loginRequest(username, "wrong-password")).andExpect(status().isUnauthorized());
        }
        mvc.perform(loginRequest(username, "User#Passw0rd1"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Account locked"));
    }

    // ------------------------------------------------------------------ helpers

    private String createUser(String role) throws Exception {
        String admin = login("admin", "Admin@Passw0rd!").get("accessToken").asText();
        String username = "it" + UUID.randomUUID().toString().substring(0, 8);
        mvc.perform(post("/api/v1/users")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(om.writeValueAsString(Map.of(
                                "username", username, "email", username + "@example.com",
                                "password", "User#Passw0rd1", "fullName", "IT User", "roles", new String[]{role}))))
                .andExpect(status().isCreated());
        return username;
    }

    private JsonNode login(String username, String password) throws Exception {
        String body = mvc.perform(loginRequest(username, password))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return om.readTree(body);
    }

    private org.springframework.test.web.servlet.RequestBuilder loginRequest(String u, String p) throws Exception {
        return post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(om.writeValueAsString(Map.of("username", u, "password", p)));
    }

    private ResultActionsJson refresh(String refreshToken) throws Exception {
        return new ResultActionsJson(mvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(om.writeValueAsString(Map.of("refreshToken", refreshToken)))));
    }

    /** Tiny wrapper so we can chain andExpect(...) and then read the JSON body. */
    private class ResultActionsJson {
        private final org.springframework.test.web.servlet.ResultActions actions;
        ResultActionsJson(org.springframework.test.web.servlet.ResultActions actions) { this.actions = actions; }
        ResultActionsJson andExpect(org.springframework.test.web.servlet.ResultMatcher m) throws Exception {
            actions.andExpect(m);
            return this;
        }
        JsonNode andReturnJson() throws Exception {
            return om.readTree(actions.andReturn().getResponse().getContentAsString());
        }
    }
}
```

## 6. Run

```bash
./mvnw test
```

The first run pulls the `postgres:16-alpine` image. Expect output like:

```
[INFO] Tests run: 16, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

Coverage report (optional): add the `jacoco-maven-plugin` and run `./mvnw verify`. Enterprise CI pipelines usually gate on a minimum coverage % and a SonarQube quality gate.

## 🏋️ Exercises

1. Test that a MANAGER can `PUT /users/{id}` but gets 403 on `DELETE`.
2. Test that `GET /users/{ownId}` works for a USER but `GET /users/{otherId}` returns 403.
3. Test that after `POST /auth/me/password` the old refresh token is rejected.
4. Test concurrency: fire two `/auth/refresh` calls with the same token from two threads (`CompletableFuture`). Exactly one must succeed.

## ✅ Checkpoint

`./mvnw test` is green, and you can explain why each test lives at the level it does.

Next: [10 · From one service to microservices](10-microservices-next-steps.md)
