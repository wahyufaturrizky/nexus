package com.example.identity.demo;

import com.example.identity.IntegrationTestBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class DemoAccountsIntegrationTest extends IntegrationTestBase {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper om;

    @Test
    void everyListedAccountCanSignIn() throws Exception {
        JsonNode accounts = json(get("/api/v1/auth/demo/accounts"));
        assertThat(accounts).hasSize(3);
        for (JsonNode a : accounts) demoToken(a.get("username").asText());
    }

    @Test
    void onlyListedDemoAccountsHavePasswordlessSignIn() throws Exception {
        mvc.perform(post("/api/v1/auth/demo/admin")).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/auth/demo/marcus.lee")).andExpect(status().isNotFound());
    }

    @Test
    void seesOnlyDemoPeople() throws Exception {
        String token = demoToken("grace.lim");
        JsonNode users = json(as(token, get("/api/v1/users"))).get("content");
        assertThat(users).hasSize(7).allMatch(u -> u.get("email").asText().endsWith("@demo.example"));

        mvc.perform(as(token, get("/api/v1/users/" + realAdminId()))).andExpect(status().isNotFound());
    }

    @Test
    void auditLogHidesRealUsersAndAddresses() throws Exception {
        adminToken();                                     // leaves a LOGIN_SUCCESS entry by "admin"
        String token = demoToken("grace.lim");
        JsonNode logs = json(as(token, get("/api/v1/audit-logs"))).get("content");
        assertThat(logs).isNotEmpty()
                .noneMatch(l -> l.get("actor").asText().equals("admin"))
                .allMatch(l -> l.get("ipAddress").isNull());
        assertThat(json(as(token, get("/api/v1/audit-logs?actor=admin"))).get("content")).isEmpty();
    }

    @Test
    void cannotChangeAnything() throws Exception {
        String token = demoToken("grace.lim");
        String self = json(as(token, get("/api/v1/auth/me"))).get("id").asText();
        String update = """
                {"email":"x@example.com","fullName":"X","status":"DISABLED","version":0}""";

        mvc.perform(as(token, put("/api/v1/users/" + self)).content(update)).andExpect(status().isForbidden());
        mvc.perform(as(token, post("/api/v1/users/" + self + "/unlock"))).andExpect(status().isForbidden());
        mvc.perform(as(token, post("/api/v1/auth/logout-all"))).andExpect(status().isForbidden());
        mvc.perform(as(token, post("/api/v1/auth/me/password"))
                .content("{\"currentPassword\":\"a\",\"newPassword\":\"New#Passw0rd12\"}")).andExpect(status().isForbidden());
    }

    @Test
    void failedPasswordsDoNotLockADemoAccount() throws Exception {
        for (int i = 0; i < 6; i++) {
            mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"mei.tan\",\"password\":\"guess\"}"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.title").value("Unauthorized"));
        }
    }

    // ------------------------------------------------------------------ helpers

    private String demoToken(String username) throws Exception {
        return json(post("/api/v1/auth/demo/" + username)).get("accessToken").asText();
    }

    private String adminToken() throws Exception {
        return json(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"Admin@Passw0rd!\"}")).get("accessToken").asText();
    }

    private String realAdminId() throws Exception {
        return json(as(adminToken(), get("/api/v1/auth/me"))).get("id").asText();
    }

    private static MockHttpServletRequestBuilder as(String token, MockHttpServletRequestBuilder req) {
        return req.header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON);
    }

    private JsonNode json(MockHttpServletRequestBuilder req) throws Exception {
        return om.readTree(mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }
}
