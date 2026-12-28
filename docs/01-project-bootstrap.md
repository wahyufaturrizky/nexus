# 01 · Project Bootstrap

Goal: a Spring Boot app that starts, connects to PostgreSQL in Docker, and answers `GET /actuator/health`.

## 1. Create the project folder

```bash
cd ~/Documents/nexus
mkdir -p services/backend && cd services/backend
mkdir -p src/main/java/com/example/identity
mkdir -p src/main/resources/db/migration
mkdir -p src/test/java/com/example/identity
```

> You *can* use https://start.spring.io instead, but writing the `pom.xml` yourself teaches you what each dependency does, and the interviewer may ask.

## 2. `pom.xml`

Create `services/backend/pom.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <!-- The parent gives us dependency versions (BOM) + sensible plugin config -->
    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version>3.5.7</version>
        <relativePath/>
    </parent>

    <groupId>com.example</groupId>
    <artifactId>identity-service</artifactId>
    <version>0.0.1-SNAPSHOT</version>
    <name>identity-service</name>

    <properties>
        <java.version>21</java.version>
        <jjwt.version>0.12.6</jjwt.version>
        <springdoc.version>2.8.9</springdoc.version>
    </properties>

    <dependencies>
        <!-- REST API: Spring MVC + embedded Tomcat + Jackson -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-web</artifactId>
        </dependency>
        <!-- Bean Validation (Jakarta Validation / Hibernate Validator): @NotBlank, @Email ... -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-validation</artifactId>
        </dependency>
        <!-- JPA = Hibernate + Spring Data repositories + HikariCP connection pool -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-data-jpa</artifactId>
        </dependency>
        <!-- Health checks, metrics -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-actuator</artifactId>
        </dependency>

        <!-- Database -->
        <dependency>
            <groupId>org.postgresql</groupId>
            <artifactId>postgresql</artifactId>
            <scope>runtime</scope>
        </dependency>
        <dependency>
            <groupId>org.flywaydb</groupId>
            <artifactId>flyway-core</artifactId>
        </dependency>
        <dependency>
            <groupId>org.flywaydb</groupId>
            <artifactId>flyway-database-postgresql</artifactId>
        </dependency>

        <!-- API docs: Swagger UI at /swagger-ui.html -->
        <dependency>
            <groupId>org.springdoc</groupId>
            <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
            <version>${springdoc.version}</version>
        </dependency>

        <!-- Boilerplate reduction (getters/setters/constructors) -->
        <dependency>
            <groupId>org.projectlombok</groupId>
            <artifactId>lombok</artifactId>
            <optional>true</optional>
        </dependency>
        <!-- IDE autocompletion for our own @ConfigurationProperties -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-configuration-processor</artifactId>
            <optional>true</optional>
        </dependency>

        <!-- ===== Security + JWT: ADD IN CHAPTER 05 (leave commented for now) =====
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-security</artifactId>
        </dependency>
        <dependency>
            <groupId>io.jsonwebtoken</groupId>
            <artifactId>jjwt-api</artifactId>
            <version>${jjwt.version}</version>
        </dependency>
        <dependency>
            <groupId>io.jsonwebtoken</groupId>
            <artifactId>jjwt-impl</artifactId>
            <version>${jjwt.version}</version>
            <scope>runtime</scope>
        </dependency>
        <dependency>
            <groupId>io.jsonwebtoken</groupId>
            <artifactId>jjwt-jackson</artifactId>
            <version>${jjwt.version}</version>
            <scope>runtime</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.security</groupId>
            <artifactId>spring-security-test</artifactId>
            <scope>test</scope>
        </dependency>
        ===================================================================== -->

        <!-- Tests -->
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-test</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-testcontainers</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.testcontainers</groupId>
            <artifactId>junit-jupiter</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.testcontainers</groupId>
            <artifactId>postgresql</artifactId>
            <scope>test</scope>
        </dependency>
    </dependencies>

    <build>
        <plugins>
            <plugin>
                <groupId>org.apache.maven.plugins</groupId>
                <artifactId>maven-compiler-plugin</artifactId>
                <configuration>
                    <annotationProcessorPaths>
                        <path>
                            <groupId>org.springframework.boot</groupId>
                            <artifactId>spring-boot-configuration-processor</artifactId>
                        </path>
                        <path>
                            <groupId>org.projectlombok</groupId>
                            <artifactId>lombok</artifactId>
                        </path>
                    </annotationProcessorPaths>
                </configuration>
            </plugin>
            <plugin>
                <groupId>org.springframework.boot</groupId>
                <artifactId>spring-boot-maven-plugin</artifactId>
                <configuration>
                    <excludes>
                        <exclude>
                            <groupId>org.projectlombok</groupId>
                            <artifactId>lombok</artifactId>
                        </exclude>
                    </excludes>
                </configuration>
            </plugin>
        </plugins>
    </build>
</project>
```

> **Version note.** This tutorial targets **Spring Boot 3.5.x** because that's the line most enterprises run in production today. Any 3.5.x patch works. Spring Boot **4.x** (Spring Framework 7, Spring Security 7, Jackson 3, modular starters) also exists. Chapter 11 lists the differences so you can talk about them.

🧠 **Why** a *starter*? A starter is a curated set of dependencies, and Boot's **auto-configuration** builds beans for whatever is on the classpath. Add `spring-boot-starter-data-jpa` plus a JDBC driver, and Boot builds a `DataSource` (HikariCP), an `EntityManagerFactory` and a `TransactionManager` for you. That's "convention over configuration".

Generate the Maven wrapper:

```bash
mvn -N wrapper:wrapper
./mvnw -v
```

## 3. Run PostgreSQL in Docker

Create `services/backend/docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: identity-db
    environment:
      POSTGRES_DB: identity
      POSTGRES_USER: identity
      POSTGRES_PASSWORD: identity
      TZ: UTC
    ports:
      - "5432:5432"     # change left side to 5433 if you already run Postgres locally
    volumes:
      - identity-db-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U identity -d identity"]
      interval: 5s
      retries: 10

volumes:
  identity-db-data:
```

```bash
docker compose up -d
docker compose ps                       # STATUS should become "healthy"
psql "postgresql://identity:identity@localhost:5432/identity" -c "select version();"
```

No `psql`? Use the one in the container: `docker exec -it identity-db psql -U identity -d identity`.

## 4. Main class

`src/main/java/com/example/identity/IdentityServiceApplication.java`

> 📁 **Path convention used in every chapter.** All Java paths are relative to `services/backend/src/main/java/com/example/identity/`. So when a later chapter says `common/AuditableEntity.java`, the full path is `services/backend/src/main/java/com/example/identity/common/AuditableEntity.java`, and its package is `com.example.identity.common`.
>
> The package is the folder path **below `src/main/java`**, never including `src`, `main` or `java`. If your IDE suggests or auto-inserts `package main.java.com.example.identity;`, it has picked the wrong source root, usually because you opened the repo root and it did not detect `services/backend/pom.xml` as a Maven project. Fix it by opening `services/backend` as the project (or importing that `pom.xml` as a Maven project); don't "fix" the package name.

```java
package com.example.identity;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication          // = @Configuration + @EnableAutoConfiguration + @ComponentScan
@ConfigurationPropertiesScan    // picks up our @ConfigurationProperties records (chapter 05)
public class IdentityServiceApplication {
    public static void main(String[] args) {
        SpringApplication.run(IdentityServiceApplication.class, args);
    }
}
```

🧠 **Why** this matters: `@ComponentScan` scans `com.example.identity` **and its sub-packages**. A class placed outside that package tree silently never becomes a bean. Beginners hit this all the time.

## 5. Configuration: `application.yml`

`src/main/resources/application.yml`

```yaml
spring:
  application:
    name: identity-service
  profiles:
    default: local
  datasource:
    url: ${DB_URL:jdbc:postgresql://localhost:5432/identity}
    username: ${DB_USERNAME:identity}
    password: ${DB_PASSWORD:identity}
    hikari:
      maximum-pool-size: 10
      minimum-idle: 2
      connection-timeout: 5000      # ms to wait for a free connection before failing
  jpa:
    open-in-view: false             # IMPORTANT, see "Why" below
    hibernate:
      ddl-auto: validate            # Flyway owns the schema; Hibernate only checks it matches
    properties:
      hibernate:
        jdbc:
          time_zone: UTC
  flyway:
    enabled: true
    locations: classpath:db/migration

server:
  port: 8080
  error:
    include-stacktrace: never
    include-message: never

management:
  endpoints:
    web:
      exposure:
        include: health,info
  endpoint:
    health:
      probes:
        enabled: true               # /actuator/health/liveness and /readiness (Kubernetes)
```

`src/main/resources/application-local.yml` (only active with the `local` profile):

```yaml
spring:
  jpa:
    properties:
      hibernate:
        format_sql: true

logging:
  level:
    org.hibernate.SQL: debug                              # print every SQL statement
    org.hibernate.orm.jdbc.bind: trace                    # print bound parameter values
    org.springframework.security: info                    # switch to debug when learning ch.05
```

🧠 **Why**
- `${DB_URL:default}` reads an **environment variable**, with a fallback. In real environments (UAT/PROD) credentials come from env vars or a vault (HashiCorp Vault, CyberArk, Kubernetes Secrets), **never** from git.
- `ddl-auto: validate`. Never let Hibernate `update` a production schema. Schema changes are versioned SQL files (Flyway or Liquibase) that DBAs can review.
- `open-in-view: false`. Spring Boot's default keeps the DB connection open until the HTTP response is written, so lazy loading "works" inside JSON serialization. That hides N+1 problems and holds pool connections longer. Senior answer: turn it off and fetch what you need inside the service transaction.
- **Profiles** (`local`, `dev`, `uat`, `prod`) separate environment-specific config.

## 6. Run it

```bash
./mvnw spring-boot:run
```

You should see something like:

```
HikariPool-1 - Start completed.
Flyway ... Schema "public" is up to date. No migration necessary.
Tomcat started on port 8080 (http)
Started IdentityServiceApplication in 3.1 seconds
```

In another terminal:

```bash
curl -s localhost:8080/actuator/health | jq
# { "status": "UP", "groups": ["liveness","readiness"] }
```

## 7. Package structure (create these folders now)

We organise **by feature**, not by layer:

```
com.example.identity
├── IdentityServiceApplication.java
├── common/       ← shared: exceptions, error handler, BaseEntity, PageResponse
├── config/       ← JPA auditing, OpenAPI, CORS
├── security/     ← SecurityConfig, JWT, filters, principal
├── auth/         ← login / refresh / logout / me
├── user/         ← User entity, repository, service, controller, DTOs
├── role/         ← Role, Permission
└── audit/        ← audit trail
```

💬 **Interview angle:** "I package by feature so each feature can later be extracted into its own microservice with minimal untangling. Package-by-layer (`controller/`, `service/`, `repository/`) scatters a single feature across the whole codebase."

```bash
cd src/main/java/com/example/identity
mkdir common config security auth user role audit
```

## ✅ Checkpoint

- `docker compose ps` → postgres **healthy**
- `./mvnw spring-boot:run` starts with no errors
- `curl localhost:8080/actuator/health` → `"status":"UP"`

Next: [02 · Database schema with Flyway](02-database-schema-flyway.md)
