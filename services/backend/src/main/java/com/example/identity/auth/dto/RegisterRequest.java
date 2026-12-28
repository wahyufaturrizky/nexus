package com.example.identity.auth.dto;

import com.example.identity.common.validation.StrongPassword;
import jakarta.validation.constraints.*;

public record RegisterRequest(
        @NotBlank @Size(min = 3, max = 50) @Pattern(regexp = "^[a-zA-Z0-9._-]+$") String username,
        @NotBlank @Email @Size(max = 255) String email,
        @StrongPassword String password,
        @NotBlank @Size(max = 150) String fullName) {}