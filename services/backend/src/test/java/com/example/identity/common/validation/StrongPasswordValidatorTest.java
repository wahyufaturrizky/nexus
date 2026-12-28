package com.example.identity.common.validation;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class StrongPasswordValidatorTest {

    private final StrongPasswordValidator validator = new StrongPasswordValidator();

    @ParameterizedTest
    @ValueSource(strings = {"Str0ng!Passw0rd", "Another#Good1pw"})
    void acceptsStrongPasswords(String pw) {
        assertThat(validator.isValid(pw, null)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"short1!A", "alllowercase1!x", "ALLUPPERCASE1!X", "NoDigitsHere!!", "NoSpecial123abc"})
    void rejectsWeakPasswords(String pw) {
        assertThat(validator.isValid(pw, null)).isFalse();
    }
}
