package com.baliset.song;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SongRepository extends JpaRepository<Song, UUID> {

    @EntityGraph(attributePaths = {"passages", "lyrics"})
    List<Song> findAllByUserIdOrderByCreatedAtAsc(UUID userId);

    @EntityGraph(attributePaths = {"passages", "lyrics"})
    Optional<Song> findByIdAndUserId(UUID id, UUID userId);
}
