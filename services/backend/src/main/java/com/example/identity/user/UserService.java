package com.example.identity.user;

import com.example.identity.audit.AuditAction;
import com.example.identity.audit.AuditService;
import com.example.identity.auth.RefreshTokenService;
import com.example.identity.auth.dto.ChangePasswordRequest;
import com.example.identity.common.PageResponse;
import com.example.identity.common.exception.BadRequestException;
import com.example.identity.common.exception.ConflictException;
import com.example.identity.common.exception.ResourceNotFoundException;
import com.example.identity.demo.DemoAccess;
import com.example.identity.role.Role;
import com.example.identity.role.RoleRepository;
import com.example.identity.user.dto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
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
    private final RefreshTokenService refreshTokenService;
    private final AuditService auditService;

    // ------------------------------------------------------------------ queries

    public PageResponse<UserResponse> search(String keyword, UserStatus status, Pageable pageable) {
        Instant now = clock.instant();
        Specification<User> spec = UserSpecifications.search(keyword, status);
        if (DemoAccess.isDemoViewer()) spec = spec.and(UserSpecifications.demoOnly());
        return PageResponse.from(
                userRepository.findAll(spec, safeSort(pageable))
                        .map(u -> UserResponse.from(u, now)));
    }

    public UserResponse getById(UUID id) {
        User user = findOrThrow(id);
        if (DemoAccess.isDemoViewer() && !user.isDemo()) throw new ResourceNotFoundException("User", id);
        return UserResponse.from(user, clock.instant());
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

        User saved = userRepository.save(user);
        auditService.record(null, AuditAction.USER_CREATED, "USER", saved.getId(), "roles=" + req.roles());
        return UserResponse.from(saved, clock.instant());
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
        if (req.status() == UserStatus.DISABLED) {
            refreshTokenService.revokeAllForUser(id);
        }
        auditService.record(null, AuditAction.USER_UPDATED, "USER", id, "status=" + req.status());
        // No save() call needed: dirty checking flushes the UPDATE at commit.
        // saveAndFlush only so the response shows the incremented version.
        return UserResponse.from(userRepository.saveAndFlush(user), clock.instant());
    }

    @Transactional
    public UserResponse assignRoles(UUID id, AssignRolesRequest req) {
        User user = findOrThrow(id);
        user.setRoles(resolveRoles(req.roles()));
        refreshTokenService.revokeAllForUser(id);   // ch.06 exercise: new rights apply at next login
        auditService.record(null, AuditAction.ROLES_CHANGED, "USER", id, "roles=" + req.roles());
        return UserResponse.from(userRepository.saveAndFlush(user), clock.instant());
    }

    @Transactional
    public void unlock(UUID id) {
        User user = findOrThrow(id);
        user.setLockedUntil(null);
        user.setFailedLoginAttempts(0);
        auditService.record(null, AuditAction.USER_UNLOCKED, "USER", id, null);
    }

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
        auditService.record(null, AuditAction.PASSWORD_CHANGED, "USER", userId, null);
    }

    @Transactional
    public void delete(UUID id) {
        findOrThrow(id).softDelete(clock.instant());
        refreshTokenService.revokeAllForUser(id);
        auditService.record(null, AuditAction.USER_DELETED, "USER", id, null);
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