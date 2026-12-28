package com.example.identity.audit;

import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Clock;

@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository repository;
    private final Clock clock;

    /**
     * Propagation REQUIRED (default) on purpose:
     *  - called inside a business transaction → audit row commits/rolls back TOGETHER with the change
     *    (no "USER_CREATED" entry for a user that was never created)
     *  - called outside a transaction (failed login) → gets its own transaction and commits.
     * REQUIRES_NEW would record even rolled-back actions, but costs a 2nd DB connection per call.
     *
     * @param actor null = take the current authenticated user
     */
    @Transactional
    public void record(String actor, AuditAction action, String targetType, Object targetId, String details) {
        AuditLog log = new AuditLog();
        log.setOccurredAt(clock.instant());
        log.setActor(actor != null ? actor : currentActor());
        log.setAction(action);
        log.setTargetType(targetType);
        log.setTargetId(targetId == null ? null : targetId.toString());
        log.setIpAddress(currentIp());
        log.setDetails(details);
        repository.save(log);
    }

    private static String currentActor() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a == null || !a.isAuthenticated() || a instanceof AnonymousAuthenticationToken) return "anonymous";
        return a.getName();
    }

    private static String currentIp() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes sra
                ? sra.getRequest().getRemoteAddr() : null;
    }
}
