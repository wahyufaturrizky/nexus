package com.example.identity.auth;

import com.example.identity.IntegrationTestBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AuthFlowIntegrationTest extends IntegrationTestBase {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper om;

    @Test
    void adminLogsInAndListsUsers() throws Exception {
        String token = login("admin", "Admin@Passw0rd!").get("accessToken").asText();

        mvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray());
    }

    @Test
    void regularUserIsForbiddenFromListingUsers() throws Exception {
        String username = createUser("USER");
        String token = login(username, "User#Passw0rd1").get("accessToken").asText();

        mvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void refreshTokenReuseRevokesTheWholeFamily() throws Exception {
        String username = createUser("USER");
        String r1 = login(username, "User#Passw0rd1").get("refreshToken").asText();

        String r2 = refresh(r1).andExpect(status().isOk()).andReturnJson().get("refreshToken").asText();
        refresh(r1).andExpect(status().isUnauthorized());     // reuse of old token detected
        refresh(r2).andExpect(status().isUnauthorized());     // newest token was revoked with the family
    }

    @Test
    void accountLocksAfterFiveFailedAttempts() throws Exception {
        String username = createUser("USER");
        for (int i = 0; i < 5; i++) {
            mvc.perform(loginRequest(username, "wrong-password")).andExpect(status().isUnauthorized());
        }
        mvc.perform(loginRequest(username, "User#Passw0rd1"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Account locked"));
    }

    // ------------------------------------------------------------------ helpers

    private String createUser(String role) throws Exception {
        String admin = login("admin", "Admin@Passw0rd!").get("accessToken").asText();
        String username = "it" + UUID.randomUUID().toString().substring(0, 8);
        mvc.perform(post("/api/v1/users")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(om.writeValueAsString(Map.of(
                                "username", username, "email", username + "@example.com",
                                "password", "User#Passw0rd1", "fullName", "IT User", "roles", new String[]{role}))))
                .andExpect(status().isCreated());
        return username;
    }

    private JsonNode login(String username, String password) throws Exception {
        String body = mvc.perform(loginRequest(username, password))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return om.readTree(body);
    }

    private org.springframework.test.web.servlet.RequestBuilder loginRequest(String u, String p) throws Exception {
        return post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(om.writeValueAsString(Map.of("username", u, "password", p)));
    }

    private ResultActionsJson refresh(String refreshToken) throws Exception {
        return new ResultActionsJson(mvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(om.writeValueAsString(Map.of("refreshToken", refreshToken)))));
    }

    /** Tiny wrapper so we can chain andExpect(...) and then read the JSON body. */
    private class ResultActionsJson {
        private final org.springframework.test.web.servlet.ResultActions actions;
        ResultActionsJson(org.springframework.test.web.servlet.ResultActions actions) { this.actions = actions; }
        ResultActionsJson andExpect(org.springframework.test.web.servlet.ResultMatcher m) throws Exception {
            actions.andExpect(m);
            return this;
        }
        JsonNode andReturnJson() throws Exception {
            return om.readTree(actions.andReturn().getResponse().getContentAsString());
        }
    }
}
