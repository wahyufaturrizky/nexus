package com.example.identity.role;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "permissions")
@Getter @Setter @NoArgsConstructor
public class Permission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // matches BIGSERIAL
    private Long id;

    @Column(nullable = false, unique = true, length = 100)
    private String name;

    private String description;
}