CREATE TABLE audio_assets (
    id            UUID PRIMARY KEY,
    youtube_id    VARCHAR(32)  NOT NULL UNIQUE,
    status        VARCHAR(24)  NOT NULL,
    model_name    VARCHAR(32)  NOT NULL DEFAULT 'htdemucs_6s',
    bpm           INTEGER,
    duration_sec  INTEGER,
    stems_json    JSONB        NOT NULL DEFAULT '{}'::jsonb,
    error_message VARCHAR(500),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audio_assets_status ON audio_assets (status);

CREATE TABLE audio_jobs (
    id                   UUID PRIMARY KEY,
    asset_id             UUID         NOT NULL REFERENCES audio_assets (id) ON DELETE CASCADE,
    requested_by_user_id UUID                  REFERENCES users (id) ON DELETE SET NULL,
    youtube_url          VARCHAR(500) NOT NULL,
    status               VARCHAR(24)  NOT NULL,
    attempts             INTEGER      NOT NULL DEFAULT 0,
    error_message        VARCHAR(500),
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    started_at           TIMESTAMPTZ,
    finished_at          TIMESTAMPTZ
);

CREATE INDEX idx_audio_jobs_asset  ON audio_jobs (asset_id, created_at DESC);
CREATE INDEX idx_audio_jobs_status ON audio_jobs (status);

ALTER TABLE songs
    ADD COLUMN audio_asset_id UUID REFERENCES audio_assets (id) ON DELETE SET NULL;

CREATE INDEX idx_songs_audio_asset ON songs (audio_asset_id);
