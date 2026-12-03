package com.visionqc.backend.user;

import com.visionqc.backend.common.PageResult;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import com.visionqc.backend.common.BusinessException;
import java.util.stream.Collectors;

/** 管理员用户查询（Phase 3 分配质检员用）。只返回展示字段，绝不暴露密码。 */
@RestController
@RequestMapping("/api/v1/users")
public class UserController {

    private final UserRepository userRepository;
    private final UserRoleRepository userRoleRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwords;

    public UserController(UserRepository userRepository,
                          UserRoleRepository userRoleRepository,
                          RoleRepository roleRepository, PasswordEncoder passwords) {
        this.userRepository = userRepository;
        this.userRoleRepository = userRoleRepository;
        this.roleRepository = roleRepository;
        this.passwords = passwords;
    }

    @GetMapping
    public PageResult<UserSummary> list(
            @RequestParam(required = false) String role,
            @RequestParam(required = false) String keyword,
            @PageableDefault(size = 20) Pageable pageable) {

        List<UserSummary> all = userRepository.findAllActive().stream()
                .map(u -> new UserSummary(u.getId(), u.getUsername(), u.getDisplayName(),
                        u.isEnabled(), rolesOf(u.getId())))
                .filter(u -> role == null || u.roles().contains(role))
                .filter(u -> keyword == null || keyword.isBlank()
                        || u.username().toLowerCase().contains(keyword.toLowerCase())
                        || u.displayName().toLowerCase().contains(keyword.toLowerCase()))
                .collect(Collectors.toList());

        int from = Math.min(pageable.getPageNumber() * pageable.getPageSize(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        return new PageResult<>(all.subList(from, to), all.size(),
                pageable.getPageNumber(), pageable.getPageSize());
    }

    @PostMapping
    @Transactional
    public UserSummary create(@RequestBody CreateUser input) {
        if (input.username()==null || !input.username().matches("[a-zA-Z][a-zA-Z0-9_.-]{2,39}") ||
            input.displayName()==null || input.displayName().isBlank() || input.displayName().length()>50 ||
            !("INSPECTOR".equals(input.role()) || "REVIEWER".equals(input.role())) ||
            !SeedDataService.strongEnough(input.password()))
            throw BusinessException.badRequest("请检查账号、人员角色和密码长度");
        if (userRepository.findByUsernameAndDeletedFalse(input.username()).isPresent())
            throw BusinessException.badRequest("该账号已存在");
        var r = roleRepository.findByCode(input.role()).orElseThrow();
        User user = new User();
        user.setUsername(input.username()); user.setDisplayName(input.displayName().strip());
        user.setPassword(passwords.encode(input.password()));
        userRepository.save(user);
        userRoleRepository.save(new UserRole(user.getId(),r.getId()));
        return new UserSummary(user.getId(),user.getUsername(),user.getDisplayName(),true,List.of(input.role()));
    }
    public record CreateUser(String username,String displayName,String role,String password) {}
    private List<String> rolesOf(Long userId) {
        return userRoleRepository.findByUserId(userId).stream()
                .map(ur -> roleRepository.findById(ur.getRoleId()).map(Role::getCode).orElse(null))
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toList());
    }

    public record UserSummary(Long id, String username, String displayName,
                              boolean enabled, List<String> roles) {
    }
}
