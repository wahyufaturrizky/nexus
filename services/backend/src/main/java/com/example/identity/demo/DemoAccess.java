package com.example.identity.demo;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Tells whether the current request comes from a demo account. */
public final class DemoAccess {

    /** Added to the token of every demo account. It is not a permission, so no role can grant it. */
    public static final String AUTHORITY = "DEMO";

    private DemoAccess() {}

    public static boolean isDemoViewer() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a != null && a.getAuthorities().stream().anyMatch(g -> AUTHORITY.equals(g.getAuthority()));
    }
}
