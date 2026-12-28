package com.example.identity.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

import java.io.IOException;

@Component
@RequiredArgsConstructor
public class RestAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final SecurityProblemWriter writer;

    @Override
    public void commence(HttpServletRequest req, HttpServletResponse res, AuthenticationException ex)
            throws IOException {
        Object jwtError = req.getAttribute(JwtAuthenticationFilter.JWT_ERROR_ATTRIBUTE);
        String detail = jwtError != null ? jwtError.toString() : "Authentication is required to access this resource.";
        res.setHeader("WWW-Authenticate", "Bearer");
        writer.write(req, res, HttpStatus.UNAUTHORIZED, "Unauthorized", detail);
    }
}