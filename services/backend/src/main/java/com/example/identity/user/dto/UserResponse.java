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