package com.example.identity.security;

import com.example.identity.demo.DemoAccess;
import com.example.identity.user.User;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.time.Instant;
import java.util.*;

@Getter
public class UserPrincipal implements UserDetails {

    private final UUID id;
    private final String username;
    private final String password;
    private final Set<GrantedAuthority> authorities;
    private final boolean enabled;
    private final boolean accountNonLocked;

    private UserPrincipal(UUID id, String username, String password, Set<GrantedAuthority> authorities,
                          boolean enabled, boolean accountNonLocked) {
        this.id = id;
        this.username = username;
        this.password = password;
        this.authorities = authorities;
        this.enabled = enabled;
        this.accountNonLocked = accountNonLocked;
    }

    /** Roles become "ROLE_ADMIN"; permissions stay as-is ("USER_DELETE"). Demo accounts keep only the *_READ ones. */
    public static UserPrincipal from(User user, Instant now) {
        Set<GrantedAuthority> authorities = new TreeSet<>(Comparator.comparing(GrantedAuthority::getAuthority));
        user.getRoles().forEach(role -> {
            authorities.add(new SimpleGrantedAuthority("ROLE_" + role.getName()));
            role.getPermissions().stream()
                    .filter(p -> !user.isDemo() || p.getName().endsWith("_READ"))
                    .forEach(p -> authorities.add(new SimpleGrantedAuthority(p.getName())));
        });
        if (user.isDemo()) authorities.add(new SimpleGrantedAuthority(DemoAccess.AUTHORITY));
        return new UserPrincipal(user.getId(), user.getUsername(), user.getPasswordHash(),
                Collections.unmodifiableSet(authorities), user.isEnabled(), !user.isLocked(now));
    }

    @Override public Collection<? extends GrantedAuthority> getAuthorities() { return authorities; }
    @Override public boolean isAccountNonLocked() { return accountNonLocked; }
    @Override public boolean isEnabled() { return enabled; }
}