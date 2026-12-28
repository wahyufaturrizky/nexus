package com.example.identity.auth;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;

@Slf4j
@Component
@RequiredArgsConstructor
public class RefreshTokenCleanupJob {

    private final RefreshTokenRepository repository;
    private final Clock clock;

    @Scheduled(cron = "0 0 3 * * *", zone = "Asia/Kuala_Lumpur")    // every day at 03:00 MYT
    @Transactional
    public void purge() {
        // keep 30 days of history for investigations
        int deleted = repository.deleteExpiredBefore(clock.instant().minus(Duration.ofDays(30)));
        log.info("Purged {} expired refresh tokens", deleted);
    }
}
