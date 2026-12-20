package com.baliset.audio;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface AudioJobRepository extends JpaRepository<AudioJob, UUID> {

    @EntityGraph(attributePaths = {"asset"})
    Optional<AudioJob> findWithAssetById(UUID id);
}
