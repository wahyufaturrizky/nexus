package com.example.identity.auth;

import jakarta.servlet.http.HttpServletRequest;

public record ClientInfo(String ip, String userAgent) {
    public static ClientInfo from(HttpServletRequest req) {
        String ua = req.getHeader("User-Agent");
        return new ClientInfo(req.getRemoteAddr(), ua == null ? null : ua.substring(0, Math.min(ua.length(), 255)));
    }
}
