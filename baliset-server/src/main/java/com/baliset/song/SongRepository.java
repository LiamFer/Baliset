package com.baliset.song;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SongRepository extends JpaRepository<Song, UUID> {

    @EntityGraph(attributePaths = {"passages", "lyrics", "audioAsset"})
    List<Song> findAllByUserIdOrderByCreatedAtAsc(UUID userId);

    @EntityGraph(attributePaths = {"passages", "lyrics", "audioAsset"})
    Optional<Song> findByIdAndUserId(UUID id, UUID userId);

    @EntityGraph(attributePaths = {"lyrics", "user"})
    List<Song> findAllByAudioAssetId(UUID audioAssetId);

    @EntityGraph(attributePaths = {"lyrics", "audioAsset", "user"})
    Optional<Song> findByShareCodeIgnoreCase(String shareCode);
}
