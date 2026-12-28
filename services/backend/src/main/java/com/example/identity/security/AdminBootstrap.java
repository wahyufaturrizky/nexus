package com.example.identity.security;

import com.example.identity.user.UserRepository;
import com.example.identity.user.UserService;
import com.example.identity.user.dto.CreateUserRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Set;

/** Creates the first ADMIN from configuration (env vars) if it doesn't exist yet. */
@Slf4j
@Component
@RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {

    private final BootstrapAdminProperties props;
    private final UserRepository userRepository;
    private final UserService userService;

    @Override
    public void run(ApplicationArguments args) {
        if (props.username() == null || props.password() == null || props.password().isBlank() || props.email() == null) {
            log.info("No bootstrap admin configured, skipping");
            return;
        }
        if (userRepository.existsByUsername(props.username().toLowerCase(Locale.ROOT))) {
            return;
        }
        userService.create(new CreateUserRequest(props.username(), props.email(), props.password(),
                "System Administrator", Set.of("ADMIN")));
        log.warn("Bootstrap admin '{}' created. Change its password immediately.", props.username());
    }
}
