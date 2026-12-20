package com.baliset.audio;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface AudioAssetRepository extends JpaRepository<AudioAsset, UUID> {
    Optional<AudioAsset> findByYoutubeId(String youtubeId);
}
