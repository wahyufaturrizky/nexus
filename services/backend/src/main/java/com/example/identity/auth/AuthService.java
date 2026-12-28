package com.example.identity.auth;

import com.example.identity.audit.AuditAction;
import com.example.identity.audit.AuditService;
import com.example.identity.auth.dto.LoginRequest;
import com.example.identity.auth.dto.TokenResponse;
import com.example.identity.common.exception.ResourceNotFoundException;
import com.example.identity.demo.DemoAccounts;
import com.example.identity.security.JwtService;
import com.example.identity.security.LoginAttemptService;
import com.example.identity.security.UserPrincipal;
import com.example.identity.user.User;
import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final LoginAttemptService loginAttemptService;
    private final UserRepository userRepository;
    private final AuditService auditService;
    private final DemoAccounts demoAccounts;
    private final Clock clock;

    /** Deliberately NOT @Transactional: failed-attempt counting must commit even though login fails. */
    public TokenResponse login(LoginRequest req, ClientInfo client) {
        String username = req.username().trim().toLowerCase(Locale.ROOT);
        Authentication auth;
        try {
            auth = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(username, req.password()));
        } catch (BadCredentialsException e) {
            loginAttemptService.onFailure(username);
            auditService.record(username, AuditAction.LOGIN_FAILURE, "USER", null, "bad credentials");
            throw e;
        } catch (LockedException | DisabledException e) {
            auditService.record(username, AuditAction.LOGIN_BLOCKED, "USER", null, e.getClass().getSimpleName());
            throw e;
        }
        return startSession((UserPrincipal) auth.getPrincipal(), client);
    }

    /** Sign-in without a password. Works only for the listed demo accounts, and only when demo mode is on. */
    public TokenResponse demoLogin(String username, ClientInfo client) {
        User user = demoAccounts.find(username)
                .orElseThrow(() -> new ResourceNotFoundException("Demo account", username));
        UserPrincipal principal = UserPrincipal.from(user, clock.instant());
        if (!principal.isEnabled()) throw new DisabledException("Demo account is disabled");
        return startSession(principal, client);
    }

    private TokenResponse startSession(UserPrincipal principal, ClientInfo client) {
        loginAttemptService.onSuccess(principal.getId());
        auditService.record(principal.getUsername(), AuditAction.LOGIN_SUCCESS, "USER", principal.getId(), null);

        String refresh = refreshTokenService.issue(principal.getId(), UUID.randomUUID(), client); // new family
        return TokenResponse.bearer(jwtService.generateAccessToken(principal), refresh, jwtService.accessTokenTtlSeconds());
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public TokenResponse refresh(String rawRefreshToken, ClientInfo client) {
        RefreshTokenService.Rotation rotation = refreshTokenService.rotate(rawRefreshToken, client);

        // Reload user: roles/permissions may have changed, or the account may be disabled/locked/deleted.
        User user = userRepository.findWithRolesById(rotation.userId())
                .orElseThrow(() -> new InvalidTokenException("User no longer exists"));
        if (user.isDemo() && !demoAccounts.isEnabled()) throw new InvalidTokenException("Demo mode is off");
        UserPrincipal principal = UserPrincipal.from(user, clock.instant());
        if (!principal.isEnabled() || !principal.isAccountNonLocked()) {
            refreshTokenService.revokeAllForUser(user.getId());
            throw new InvalidTokenException("Account is disabled or locked");
        }
        return TokenResponse.bearer(jwtService.generateAccessToken(principal), rotation.newRefreshToken(),
                jwtService.accessTokenTtlSeconds());
    }

    public void logout(String rawRefreshToken) {
        refreshTokenService.revoke(rawRefreshToken);
    }

    public void logoutAll(UUID userId) {
        refreshTokenService.revokeAllForUser(userId);
    }
}
