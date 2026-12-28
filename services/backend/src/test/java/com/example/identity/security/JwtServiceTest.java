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
