package com.example.identity.auth;

import com.example.identity.audit.AuditAction;
import com.example.identity.audit.AuditService;
import com.example.identity.auth.dto.*;
import com.example.identity.demo.DemoAccounts;
import com.example.identity.security.AuthenticatedUser;
import com.example.identity.user.UserService;
import com.example.identity.user.dto.CreateUserRequest;
import com.example.identity.user.dto.UserResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final UserService userService;
    private final AuditService auditService;
    private final DemoAccounts demoAccounts;

    @PostMapping("/login")
    public TokenResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        return authService.login(req, ClientInfo.from(http));
    }

    @GetMapping("/demo/accounts")
    public List<DemoAccounts.DemoAccount> demoAccounts() {
        return demoAccounts.list();
    }

    @PostMapping("/demo/{username}")
    public TokenResponse demoLogin(@PathVariable String username, HttpServletRequest http) {
        return authService.demoLogin(username, ClientInfo.from(http));
    }

    @PostMapping("/refresh")
    public TokenResponse refresh(@Valid @RequestBody RefreshRequest req, HttpServletRequest http) {
        return authService.refresh(req.refreshToken(), ClientInfo.from(http));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@Valid @RequestBody RefreshRequest req) {
        authService.logout(req.refreshToken());
        auditService.record(null, AuditAction.LOGOUT, "USER", null, null);
    }

    @PostMapping("/logout-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logoutAll(@AuthenticationPrincipal AuthenticatedUser me) {
        authService.logoutAll(me.id());
        auditService.record(me.username(), AuditAction.LOGOUT_ALL, "USER", me.id(), null);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse register(@Valid @RequestBody RegisterRequest req) {
        // Self-registration always gets the default USER role, never what the client asks for.
        return userService.create(new CreateUserRequest(req.username(), req.email(), req.password(), req.fullName(), null));
    }

    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal AuthenticatedUser me) {
        return userService.getById(me.id());
    }

    @PostMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@AuthenticationPrincipal AuthenticatedUser me,
                               @Valid @RequestBody ChangePasswordRequest req) {
        userService.changePassword(me.id(), req);
    }
}
