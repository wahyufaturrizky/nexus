package com.example.identity;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication          // = @Configuration + @EnableAutoConfiguration + @ComponentScan
@ConfigurationPropertiesScan    // picks up our @ConfigurationProperties records (chapter 05)
@EnableScheduling               // RefreshTokenCleanupJob (chapter 07)
public class IdentityServiceApplication {
    public static void main(String[] args) {
        SpringApplication.run(IdentityServiceApplication.class, args);
    }
}
