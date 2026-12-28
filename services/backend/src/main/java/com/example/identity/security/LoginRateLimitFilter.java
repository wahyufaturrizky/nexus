package com.example.identity.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Max N login attempts per IP per minute. In-memory → per instance only;
 * with several instances use Redis (Bucket4j/Resilience4j) or do it at the gateway.
 */
@RequiredArgsConstructor
public class LoginRateLimitFilter extends OncePerRequestFilter {

    private final int limitPerMinute;
    private final SecurityProblemWriter writer;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    private record Window(long minute, AtomicInteger count) {}

    @Override
    protected boolean shouldNotFilter(HttpServletRequest req) {
        String uri = req.getRequestURI();
        return !("POST".equals(req.getMethod())
                && ("/api/v1/auth/login".equals(uri) || uri.startsWith("/api/v1/auth/demo/")));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        long minute = clock.millis() / 60_000;
        Window w = windows.compute(req.getRemoteAddr(), (ip, old) ->
                (old == null || old.minute() != minute) ? new Window(minute, new AtomicInteger()) : old);

        if (w.count().incrementAndGet() > limitPerMinute) {
            res.setHeader("Retry-After", "60");
            writer.write(req, res, HttpStatus.TOO_MANY_REQUESTS, "Too many requests",
                    "Too many login attempts. Try again in a minute.");
            return;
        }
        chain.doFilter(req, res);
    }
}
