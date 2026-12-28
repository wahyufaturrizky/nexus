package com.example.identity.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Locale;
import java.util.UUID;

/** Referenced from SpEL as @authz.  Keeps complex rules testable Java instead of long SpEL strings. */
@Component("authz")
public class AuthorizationRules {

    public boolean isSelf(Authentication auth, UUID userId) {
        return auth != null
                && auth.getPrincipal() instanceof AuthenticatedUser me
                && me.id().equals(userId);
    }

    /** Prevents privilege escalation: only an ADMIN may grant the ADMIN role. */
    public boolean canAssignRoles(Authentication auth, Collection<String> roles) {
        if (roles == null || roles.isEmpty()) return true;
        boolean grantingAdmin = roles.stream().anyMatch(r -> r.trim().toUpperCase(Locale.ROOT).equals("ADMIN"));
        return !grantingAdmin || hasAuthority(auth, "ROLE_ADMIN");
    }

    private boolean hasAuthority(Authentication auth, String authority) {
        return auth != null && auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(authority::equals);
    }
}
