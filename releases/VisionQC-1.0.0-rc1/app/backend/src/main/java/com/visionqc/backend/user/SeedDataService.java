package com.visionqc.backend.user;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;

/** Bootstrap a fresh database once. No built-in account or password. */
@Service
public class SeedDataService {
    private final UserRepository users;
    private final RoleRepository roles;
    private final UserRoleRepository userRoles;
    private final PasswordEncoder passwords;
    private final String username;
    private final String password;

    public SeedDataService(UserRepository users, RoleRepository roles, UserRoleRepository userRoles,
                           PasswordEncoder passwords,
                           @Value("${VQC_BOOTSTRAP_USERNAME:}") String username,
                           @Value("${VQC_BOOTSTRAP_PASSWORD:}") String password) {
        this.users = users; this.roles = roles; this.userRoles = userRoles;
        this.passwords = passwords; this.username = username; this.password = password;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void initialize() {
        if (users.count() != 0) return;
        if (username == null || !username.matches("[a-zA-Z][a-zA-Z0-9_.-]{2,39}") || !strongEnough(password)) {
            throw new IllegalStateException("A fresh database requires an explicitly configured administrator and a unique password (16 characters minimum, max 72 UTF-8 bytes).");
        }
        User user = new User();
        user.setUsername(username);
        user.setDisplayName("系统管理员");
        user.setPassword(passwords.encode(password));
        users.save(user);
        Role admin = roles.findByCode("ADMIN").orElseThrow();
        userRoles.save(new UserRole(user.getId(), admin.getId()));
    }

    static boolean strongEnough(String value) {
        return value != null && value.length() >= 16 && value.getBytes(StandardCharsets.UTF_8).length <= 72
              && value.chars().anyMatch(Character::isLetter) && value.chars().anyMatch(Character::isDigit);
    }
}
