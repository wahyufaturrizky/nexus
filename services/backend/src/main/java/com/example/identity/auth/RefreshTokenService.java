package com.example.identity.auth;

import com.example.identity.audit.AuditAction;
import com.example.identity.audit.AuditService;
import com.example.identity.security.JwtProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RefreshTokenService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository repository;
    private final JwtProperties props;
    private final Clock clock;
    private final AuditService auditService;

    public record Rotation(UUID userId, String newRefreshToken) {}

    @Transactional
    public String issue(UUID userId, UUID familyId, ClientInfo client) {
        String raw = randomToken();
        Instant now = clock.instant();

        RefreshToken token = new RefreshToken();
        token.setUserId(userId);
        token.setFamilyId(familyId);
        token.setTokenHash(sha256(raw));
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(props.refreshTokenTtl()));
        token.setCreatedIp(client.ip());
        token.setUserAgent(client.userAgent());
        repository.save(token);

        return raw;                       // the raw value is returned ONCE and never stored
    }

    /**
     * noRollbackFor: when we detect reuse we revoke the family AND throw.
     * Without this, the exception would roll back the revocation. Classic @Transactional trap.
     */
    @Transactional(noRollbackFor = InvalidTokenException.class)
    public Rotation rotate(String rawToken, ClientInfo client) {
        RefreshToken current = repository.findByTokenHash(sha256(rawToken))
                .orElseThrow(() -> new InvalidTokenException("Invalid refresh token"));
        Instant now = clock.instant();

        if (current.getRevokedAt() != null) {
            int revoked = repository.revokeFamily(current.getFamilyId(), now);
            log.warn("SECURITY: refresh token reuse detected user={} family={} revokedTokens={}",
                    current.getUserId(), current.getFamilyId(), revoked);
            auditService.record("system", AuditAction.TOKEN_REUSE_DETECTED, "USER", current.getUserId(),
                    "family=" + current.getFamilyId());
            throw new InvalidTokenException("Refresh token was already used. Session revoked, please log in again.");
        }
        if (current.getExpiresAt().isBefore(now)) {
            throw new InvalidTokenException("Refresh token expired. Please log in again.");
        }

        current.setRevokedAt(now);
        String next = issue(current.getUserId(), current.getFamilyId(), client);
        return new Rotation(current.getUserId(), next);
    }

    @Transactional
    public void revoke(String rawToken) {
        repository.findByTokenHash(sha256(rawToken))
                .filter(t -> t.getRevokedAt() == null)
                .ifPresent(t -> t.setRevokedAt(clock.instant()));
    }

    @Transactional
    public void revokeAllForUser(UUID userId) {
        repository.revokeAllForUser(userId, clock.instant());
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];                          // 256 bits of entropy
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}