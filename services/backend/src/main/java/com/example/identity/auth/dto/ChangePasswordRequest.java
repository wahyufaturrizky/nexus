package com.example.identity.auth.dto;

import com.example.identity.common.validation.StrongPassword;
import jakarta.validation.constraints.NotBlank;

public record ChangePasswordRequest(@NotBlank String currentPassword, @StrongPassword String newPassword) {}