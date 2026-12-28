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
