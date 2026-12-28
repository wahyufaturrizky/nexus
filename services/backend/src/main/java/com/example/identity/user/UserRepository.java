package com.example.identity.user;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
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
             and u.demo = false
           """)
    // Demo accounts have no usable password; locking them would only end other visitors' sessions.
    int lockIfThresholdReached(@Param("username") String username, @Param("max") int max,
                               @Param("until") Instant until);

    @Modifying
    @Query("""
           update User u set u.failedLoginAttempts = 0, u.lockedUntil = null, u.lastLoginAt = :now
           where u.id = :id
           """)
    int recordSuccessfulLogin(@Param("id") UUID id, @Param("now") Instant now);
}