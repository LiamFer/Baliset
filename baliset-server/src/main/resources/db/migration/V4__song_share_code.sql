ALTER TABLE songs
    ADD COLUMN share_code VARCHAR(16);

CREATE UNIQUE INDEX idx_songs_share_code
    ON songs (share_code)
    WHERE share_code IS NOT NULL;
