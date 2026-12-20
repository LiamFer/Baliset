package com.baliset.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {}

    public record RegisterRequest(
            @NotBlank(message = "Informe o seu nome.")
            @Size(min = 2, max = 80, message = "Nome deve ter entre 2 e 80 caracteres.")
            String displayName,

            @NotBlank(message = "Informe um e-mail.")
            @Email(message = "E-mail inválido.")
            String email,

            @NotBlank(message = "Informe uma senha.")
            @Size(min = 6, max = 100, message = "Senha deve ter pelo menos 6 caracteres.")
            String password
    ) {}

    public record LoginRequest(
            @NotBlank(message = "Informe o e-mail.")
            @Email(message = "E-mail inválido.")
            String email,

            @NotBlank(message = "Informe a senha.")
            String password
    ) {}

    public record UserProfile(
            UUID id,
            String email,
            String displayName,
            Long worldSeed
    ) {
        public static UserProfile from(User user) {
            return new UserProfile(
                    user.getId(),
                    user.getEmail(),
                    user.getDisplayName(),
                    user.getWorldSeed()
            );
        }
    }

    public record AuthResponse(
            String token,
            UserProfile user
    ) {}
}
