package com.example.identity.user;

import com.example.identity.common.PageResponse;
import com.example.identity.config.AppConfig;
import com.example.identity.security.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(UserController.class)
@ActiveProfiles("test")
@Import({SecurityConfig.class, RestAuthenticationEntryPoint.class, RestAccessDeniedHandler.class,
         SecurityProblemWriter.class, AuthorizationRules.class, AppConfig.class})
class UserControllerSecurityTest {

    @Autowired MockMvc mvc;
    @MockitoBean UserService userService;
    @MockitoBean JwtService jwtService;

    @Test
    void anonymousGets401() throws Exception {
        mvc.perform(get("/api/v1/users"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Unauthorized"));
    }

    @Test
    @WithMockUser(authorities = "ROLE_USER")
    void userWithoutPermissionGets403() throws Exception {
        mvc.perform(get("/api/v1/users")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(authorities = "USER_READ")
    void userWithPermissionGets200() throws Exception {
        when(userService.search(any(), any(), any())).thenReturn(new PageResponse<>(List.of(), 0, 20, 0, 0));
        mvc.perform(get("/api/v1/users")).andExpect(status().isOk());
    }

    @Test
    @WithMockUser(authorities = "USER_CREATE")
    void invalidBodyGets400WithFieldErrors() throws Exception {
        mvc.perform(post("/api/v1/users").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"x","email":"bad","password":"123","fullName":""}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.email").exists())
                .andExpect(jsonPath("$.errors.password").exists());
    }

    @Test
    @WithMockUser(authorities = {"ROLE_MANAGER", "USER_ROLE_ASSIGN"})
    void nonAdminCannotGrantAdmin() throws Exception {
        mvc.perform(put("/api/v1/users/00000000-0000-0000-0000-000000000001/roles")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"roles\":[\"ADMIN\"]}"))
                .andExpect(status().isForbidden());
    }
}
