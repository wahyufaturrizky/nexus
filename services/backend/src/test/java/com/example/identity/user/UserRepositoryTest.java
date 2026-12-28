package com.example.identity.user;

import com.example.identity.config.JpaConfig;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)  // don't swap in H2
@Testcontainers
@ActiveProfiles("test")
@Import(JpaConfig.class)      // auditing fills created_at/updated_at (NOT NULL columns)
class UserRepositoryTest {

    @Container
    @ServiceConnection        // Boot points the DataSource at this container automatically
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired UserRepository repository;
    @Autowired EntityManager em;

    @Test
    void softDeletedUserIsHiddenAndUsernameCanBeReused() {
        User first = repository.saveAndFlush(newUser("carol"));
        first.softDelete(Instant.now());
        repository.flush();
        em.clear();                                            // forget cached entities → force real SQL

        assertThat(repository.findByUsername("carol")).isEmpty();          // @SQLRestriction works
        repository.saveAndFlush(newUser("carol"));                         // partial unique index allows it

        Number rows = (Number) em.createNativeQuery("select count(*) from users where username = 'carol'")
                .getSingleResult();
        assertThat(rows.intValue()).isEqualTo(2);                          // both rows physically exist
    }

    private static User newUser(String username) {
        User u = new User();
        u.setUsername(username);
        u.setEmail(username + "@example.com");
        u.setFullName(username);
        u.setPasswordHash("{noop}x");
        return u;
    }
}
