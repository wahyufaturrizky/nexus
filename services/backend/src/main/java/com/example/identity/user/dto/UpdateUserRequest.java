package com.example.identity.user.dto;

import com.example.identity.user.UserStatus;
import jakarta.validation.constraints.*;

public record UpdateUserRequest(
        @NotBlank @Email @Size(max = 255) String email,
        @NotBlank @Size(max = 150)        String fullName,
        @NotNull                          UserStatus status,
        @NotNull                          Long version   // the version the client last read
) {}