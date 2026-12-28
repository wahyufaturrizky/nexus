package com.example.identity.demo;

import com.example.identity.role.RoleRepository;
import com.example.identity.user.User;
import com.example.identity.user.UserRepository;
import com.example.identity.user.UserStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Sample people for trying the app. Visitors sign in to the {@link #ACCOUNTS} with one click.
 * Nobody knows their passwords (random and thrown away), so there is nothing to leak or guess.
 * What they may do is limited in UserPrincipal, SecurityConfig, UserService and AuditController.
 */
@Component
@RequiredArgsConstructor
public class DemoAccounts implements ApplicationRunner {

    public record DemoAccount(String username, String fullName, String description) {}

    private record Person(String username, String fullName, String role, UserStatus status) {}

    /** Offered on the sign-in page, in this order. */
    private static final List<DemoAccount> ACCOUNTS = List.of(
            new DemoAccount("grace.lim", "Grace Lim", "Manager: people and the audit log"),
            new DemoAccount("mei.tan", "Mei Tan", "Helpdesk: look people up"),
            new DemoAccount("daniel.wong", "Daniel Wong", "Employee: own profile only"));

    private static final List<Person> PEOPLE = List.of(
            new Person("grace.lim", "Grace Lim", "MANAGER", UserStatus.ACTIVE),
            new Person("mei.tan", "Mei Tan", "HELPDESK", UserStatus.ACTIVE),
            new Person("daniel.wong", "Daniel Wong", "USER", UserStatus.ACTIVE),
            new Person("priya.menon", "Priya Menon", "USER", UserStatus.ACTIVE),
            new Person("arjun.nair", "Arjun Nair", "HELPDESK", UserStatus.ACTIVE),
            new Person("olivia.brown", "Olivia Brown", "USER", UserStatus.ACTIVE),
            new Person("marcus.lee", "Marcus Lee", "USER", UserStatus.DISABLED));

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.demo.enabled:false}")
    private boolean enabled;

    public boolean isEnabled() {
        return enabled;
    }

    /** Empty when demo mode is off, so the sign-in page shows nothing. */
    public List<DemoAccount> list() {
        return enabled ? ACCOUNTS : List.of();
    }

    public Optional<User> find(String username) {
        if (list().stream().noneMatch(a -> a.username().equals(username))) return Optional.empty();
        return userRepository.findWithRolesByUsername(username).filter(User::isDemo);
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!enabled) return;
        for (Person p : PEOPLE) {
            String email = p.username() + "@demo.example";
            if (userRepository.existsByUsername(p.username()) || userRepository.existsByEmail(email)) continue;
            User user = new User();
            user.setUsername(p.username());
            user.setEmail(email);
            user.setFullName(p.fullName());
            user.setStatus(p.status());
            user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
            user.setRoles(new HashSet<>(roleRepository.findByNameIn(Set.of(p.role()))));
            user.setDemo(true);
            userRepository.save(user);
        }
    }
}
