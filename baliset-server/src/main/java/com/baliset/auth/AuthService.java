package com.baliset.auth;

import com.baliset.common.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    @Transactional
    public AuthDtos.AuthResponse register(AuthDtos.RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "Este e-mail já está cadastrado.");
        }

        long worldSeed = 100_000L + RANDOM.nextInt(1_900_000_000);
        User user = User.builder()
                .email(email)
                .displayName(req.displayName().trim())
                .passwordHash(passwordEncoder.encode(req.password()))
                .worldSeed(worldSeed)
                .build();

        User saved = userRepository.save(user);
        String token = jwtService.issueToken(saved);
        return new AuthDtos.AuthResponse(token, AuthDtos.UserProfile.from(saved));
    }

    @Transactional(readOnly = true)
    public AuthDtos.AuthResponse login(AuthDtos.LoginRequest req) {
        String email = req.email().trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "E-mail ou senha inválidos."));

        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "E-mail ou senha inválidos.");
        }

        String token = jwtService.issueToken(user);
        return new AuthDtos.AuthResponse(token, AuthDtos.UserProfile.from(user));
    }

    @Transactional(readOnly = true)
    public AuthDtos.UserProfile me(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Usuário não encontrado."));
        return AuthDtos.UserProfile.from(user);
    }
}
