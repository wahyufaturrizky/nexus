package com.example.identity.security;

import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AppUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;
    private final Clock clock;

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) {
        return userRepository.findWithRolesByUsername(username.trim().toLowerCase(Locale.ROOT))
                .map(u -> UserPrincipal.from(u, clock.instant()))
                // Spring converts this into a generic BadCredentialsException, so the
                // client can't tell "no such user" from "wrong password" (prevents user enumeration)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
    }
}