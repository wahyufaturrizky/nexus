package com.example.identity.audit;

import com.example.identity.common.PageResponse;
import com.example.identity.demo.DemoAccess;
import com.example.identity.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.web.PageableDefault;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1/audit-logs")
@RequiredArgsConstructor
public class AuditController {

    private final AuditLogRepository repository;

    public record AuditLogResponse(Long id, Instant occurredAt, String actor, AuditAction action,
                                   String targetType, String targetId, String ipAddress, String details) {
        static AuditLogResponse from(AuditLog a, boolean hideIp) {
            return new AuditLogResponse(a.getId(), a.getOccurredAt(), a.getActor(), a.getAction(),
                    a.getTargetType(), a.getTargetId(), hideIp ? null : a.getIpAddress(), a.getDetails());
        }
    }

    @GetMapping
    @PreAuthorize("hasAuthority('AUDIT_READ')")
    public PageResponse<AuditLogResponse> search(
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) AuditAction action,
            @PageableDefault(size = 50, sort = "occurredAt", direction = Sort.Direction.DESC) Pageable pageable) {

        Specification<AuditLog> spec = (root, q, cb) -> cb.conjunction();
        if (actor != null)  spec = spec.and((root, q, cb) -> cb.equal(root.get("actor"), actor));
        if (action != null) spec = spec.and((root, q, cb) -> cb.equal(root.get("action"), action));

        // Demo visitors see what demo accounts did, but no real users and no other visitor's address.
        boolean demo = DemoAccess.isDemoViewer();
        if (demo) {
            spec = spec.and((root, q, cb) -> {
                var names = q.subquery(String.class);
                var user = names.from(User.class);
                names.select(user.get("username")).where(cb.isTrue(user.get("demo")));
                return root.get("actor").in(names);
            });
        }
        return PageResponse.from(repository.findAll(spec, pageable).map(a -> AuditLogResponse.from(a, demo)));
    }
}
