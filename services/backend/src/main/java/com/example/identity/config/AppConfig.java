package com.example.identity.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;

@Configuration
public class AppConfig {

    /**
     * Delegating encoder stores "{bcrypt}$2a$10$..." – the prefix lets you migrate to
     * a stronger algorithm (argon2) later without breaking existing passwords.
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /** Inject Clock instead of calling Instant.now() → time becomes testable. */
    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}