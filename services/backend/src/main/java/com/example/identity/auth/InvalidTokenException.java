package com.example.identity.auth;

public class InvalidTokenException extends RuntimeException {
    public InvalidTokenException(String message) { super(message); }
}