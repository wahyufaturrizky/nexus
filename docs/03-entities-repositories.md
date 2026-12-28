# 03 · Entities & Repositories (JPA / Hibernate)

Goal: map the SQL tables to Java classes, and query them with Spring Data JPA without writing boilerplate DAO code.

## 0. Mental model

```
Your code ─▶ Spring Data Repository (interface, you write no implementation)
                   │  generates queries from method names / @Query / Specifications
                   ▼
            JPA EntityManager (Hibernate) ─▶ persistence context (1st-level cache, dirty checking)
                   │  SQL
                   ▼
            HikariCP connection pool ─▶ PostgreSQL
```

Key ideas:

- An **entity** is a Java object mapped to a row.
- Inside a transaction, Hibernate tracks loaded entities (the **persistence context**). Change a field and Hibernate issues an `UPDATE` at commit, with no `save()` call. That's **dirty checking**.
- Relationships are **LAZY** by default for collections: they load only when you touch them, and only while the transaction/session is open.

## 1. Auditing base class

> 📁 Paths in this chapter are relative to `services/backend/src/main/java/com/example/identity/` (see the path convention in [chapter 01](01-project-bootstrap.md#4-main-class)). The package always matches the folder below `src/main/java`, so `common/AuditableEntity.java` → `package com.example.identity.common;`.

`common/AuditableEntity.java` (full path: `services/backend/src/main/java/com/example/identity/common/AuditableEntity.java`)

```java
package com.example.identity.common;

import jakarta.persistence.Column;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.MappedSuperclass;
import lombok.Getter;
import org.springframework.data.annotation.CreatedBy;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedBy;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;

@Getter
@MappedSuperclass                                  // fields are inherited into child tables
@EntityListeners(AuditingEntityListener.class)     // fills the fields below automatically
public abstract class AuditableEntity {

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @CreatedBy
    @Column(name = "created_by", updatable = false)
    private String createdBy;

    @LastModifiedDate
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @LastModifiedBy
    @Column(name = "updated_by")
    private String updatedBy;
}
```

`config/JpaConfig.java`

```java
package com.example.identity.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.AuditorAware;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

import java.util.Optional;

@Configuration
@EnableJpaAuditing(auditorAwareRef = "auditorAware")
public class JpaConfig {

    // TEMPORARY: in chapter 05 this will return the logged-in username.
    @Bean
    public AuditorAware<String> auditorAware() {
        return () -> Optional.of("system");
    }
}
```

## 2. Permission & Role

`role/Permission.java`

```java
package com.example.identity.role;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "permissions")
@Getter @Setter @NoArgsConstructor
public class Permission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // matches BIGSERIAL
    private Long id;

    @Column(nullable = false, unique = true, length = 100)
    private String name;

    private String description;
}
```

`role/Role.java`

```java
package com.example.identity.role;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "roles")
@Getter @Setter @NoArgsConstructor
public class Role {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String name;

    private String description;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "role_permissions",
            joinColumns = @JoinColumn(name = "role_id"),
            inverseJoinColumns = @JoinColumn(name = "permission_id"))
    private Set<Permission> permissions = new HashSet<>();
}
```

`role/RoleRepository.java`

```java
package com.example.identity.role;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RoleRepository extends JpaRepository<Role, Long> {

    Optional<Role> findByName(String name);

    List<Role> findByNameIn(Collection<String> names);
}
```

🧠 **Why no implementation?** Spring Data parses the method name (`findBy` + `NameIn`) and generates `select r from Role r where r.name in (:names)`. Spring creates a proxy class implementing the interface at startup.

## 3. User

`user/UserStatus.java`

```java
package com.example.identity.user;

public enum UserStatus {
    ACTIVE,
    DISABLED
}
```

`user/User.java`

```java
package com.example.identity.user;

import com.example.identity.common.AuditableEntity;
import com.example.identity.role.Role;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.SQLRestriction;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "users")
@SQLRestriction("deleted_at IS NULL")   // every query automatically hides soft-deleted rows
@Getter @Setter @NoArgsConstructor
public class User extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 50)
    private String username;

    @Column(nullable = false)
    private String email;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    @Column(name = "full_name", nullable = false, length = 150)
    private String fullName;

    @Enumerated(EnumType.STRING)           // store "ACTIVE", never the ordinal 0/1
    @Column(nullable = false, length = 20)
    private UserStatus status = UserStatus.ACTIVE;

    @Column(name = "failed_login_attempts", nullable = false)
    private int failedLoginAttempts;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    @Column(name = "password_changed_at")
    private Instant passwordChangedAt;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Version                                // optimistic locking
    private Long version;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "user_roles",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "role_id"))
    private Set<Role> roles = new HashSet<>();

    // ---- domain behaviour lives on the entity ("rich" model) ----

    public boolean isLocked(Instant now) {
        return lockedUntil != null && lockedUntil.isAfter(now);
    }

    public boolean isEnabled() {
        return status == UserStatus.ACTIVE;
    }

    public void softDelete(Instant now) {
        deletedAt = now;
        status = UserStatus.DISABLED;
    }
}
```

### 🧠 Why

| Thing                                                | Reason                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EnumType.STRING`                                    | `ORDINAL` stores 0/1. Insert a new enum constant in the middle and every existing row silently changes meaning.                                                            |
| `@Version`                                           | Hibernate adds `WHERE version = ?` to every UPDATE. If 0 rows changed, someone else updated first, and it throws `OptimisticLockingFailureException` (we return HTTP 409). |
| `@SQLRestriction`                                    | Soft delete: regulated organisations usually **must keep records** (audit, legal retention), so "delete" means "hide".                                                     |
| No Lombok `@Data` / `@EqualsAndHashCode` on entities | Generated `equals/hashCode/toString` touch lazy collections (extra queries, `LazyInitializationException`, infinite recursion User↔Role). Use `@Getter @Setter` only.      |
| `Set` not `List` for `@ManyToMany`                   | Hibernate deletes and re-inserts the whole join table for a `List` ("bag") on change.                                                                                      |

## 4. UserRepository

`user/UserRepository.java`

```java
package com.example.identity.user;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID>, JpaSpecificationExecutor<User> {

    // Loads user + roles + permissions in ONE query (LEFT JOIN FETCH), used at login
    @EntityGraph(attributePaths = {"roles", "roles.permissions"})
    Optional<User> findWithRolesByUsername(String username);

    @EntityGraph(attributePaths = {"roles", "roles.permissions"})
    Optional<User> findWithRolesById(UUID id);

    boolean existsByUsername(String username);

    boolean existsByEmail(String email);
}
```

`user/UserSpecifications.java` builds a dynamic search query:

```java
package com.example.identity.user;

import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;

public final class UserSpecifications {

    private UserSpecifications() {}

    public static Specification<User> search(String keyword, UserStatus status) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (keyword != null && !keyword.isBlank()) {
                String like = "%" + keyword.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("username")), like),
                        cb.like(cb.lower(root.get("email")), like),
                        cb.like(cb.lower(root.get("fullName")), like)));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
```

🧠 **Why Specifications?** Search screens have optional filters. Concatenating JPQL strings is messy and error-prone, and string concatenation with user input is how **SQL injection** happens. Specifications build a type-safe, parameterised query. Every value is bound as a `?` parameter.

## 5. The N+1 problem (most asked JPA interview question)

Listing 20 users and printing each user's roles:

```
select ... from users limit 20;              -- 1 query
select ... from user_roles ... where user_id = ?   -- +1 per user  → 20 more queries
```

That's **N+1**. Fixes:

| Fix                                       | When                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `@EntityGraph` / `JOIN FETCH`             | Loading **one** entity with its children (login, get by id)                                |
| `hibernate.default_batch_fetch_size`      | **Paginated lists**. Lazy collections are loaded in batches: `where user_id in (?,?,...?)` |
| DTO projection (`select new ...Dto(...)`) | Read-only reports, only the columns you need                                               |

⚠️ Don't `JOIN FETCH` a collection together with pagination. Hibernate then loads **all rows into memory** and paginates in Java (warning `HHH90003004`).

Add batch fetching to `application.yml` under `spring.jpa.properties.hibernate`:

```yaml
spring:
  jpa:
    properties:
      hibernate:
        jdbc:
          time_zone: UTC
        default_batch_fetch_size: 50
```

## ✅ Checkpoint

```bash
./mvnw spring-boot:run
```

The app starts. Because `ddl-auto: validate` is on, Hibernate has **compared every entity to the real tables**.

Try breaking it on purpose: rename `@Column(name = "full_name")` to `"fullname"` and restart. You get `Schema-validation: missing column [fullname] in table [users]`. Revert the change.

Next: [04 · User CRUD API](04-user-crud-api.md)
