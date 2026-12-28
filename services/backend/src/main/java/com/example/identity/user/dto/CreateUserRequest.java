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