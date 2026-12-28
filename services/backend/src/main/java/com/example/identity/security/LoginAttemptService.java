package com.example.identity.security;

import com.example.identity.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class LoginAttemptService {

    private final UserRepository userRepository;
    private final LockoutProperties lockout;
    private final Clock clock;

    @Transactional
    public void onFailure(String username) {
        userRepository.incrementFailedAttempts(username);
        Instant until = clock.instant().plus(lockout.duration());
        if (userRepository.lockIfThresholdReached(username, lockout.maxAttempts(), until) > 0) {
            log.warn("SECURITY: account '{}' locked until {}", username, until);
        }
    }

    @Transactional
    public void onSuccess(UUID userId) {
        userRepository.recordSuccessfulLogin(userId, clock.instant());
    }
}