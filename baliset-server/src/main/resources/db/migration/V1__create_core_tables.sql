CREATE TABLE users (
    id            UUID PRIMARY KEY,
    email         VARCHAR(180) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name  VARCHAR(80)  NOT NULL,
    world_seed    BIGINT       NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users (email);

CREATE TABLE songs (
    id                UUID PRIMARY KEY,
    user_id           UUID             NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title             VARCHAR(180)     NOT NULL,
    artist            VARCHAR(180)     NOT NULL,
    tuning            VARCHAR(40)      NOT NULL DEFAULT 'E Standard',
    bpm               INTEGER          NOT NULL DEFAULT 120,
    duration_sec      INTEGER          NOT NULL DEFAULT 240,
    practiced_seconds INTEGER          NOT NULL DEFAULT 0,
    last_practiced_at TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    morphology        VARCHAR(32)      NOT NULL,
    pos_x             DOUBLE PRECISION,
    pos_z             DOUBLE PRECISION,
    dune_seed         INTEGER,
    youtube_url       VARCHAR(500),
    youtube_id        VARCHAR(32),
    created_at        TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_songs_user_created ON songs (user_id, created_at);

CREATE TABLE passages (
    id         UUID PRIMARY KEY,
    song_id    UUID         NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
    name       VARCHAR(120) NOT NULL,
    start_sec  INTEGER      NOT NULL,
    end_sec    INTEGER      NOT NULL,
    sort_order INTEGER      NOT NULL DEFAULT 0
);

CREATE INDEX idx_passages_song ON passages (song_id, sort_order);

CREATE TABLE song_lyrics (
    song_id           UUID PRIMARY KEY REFERENCES songs (id) ON DELETE CASCADE,
    source            VARCHAR(40) NOT NULL DEFAULT 'LRCLIB',
    selected_match_id BIGINT,
    is_synced         BOOLEAN     NOT NULL DEFAULT FALSE,
    vocalists_json    JSONB       NOT NULL DEFAULT '[]'::jsonb,
    lines_json        JSONB       NOT NULL DEFAULT '[]'::jsonb,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE practice_sessions (
    id               UUID PRIMARY KEY,
    user_id          UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    song_id          UUID        NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
    started_at       TIMESTAMPTZ NOT NULL,
    last_ping_at     TIMESTAMPTZ NOT NULL,
    ended_at         TIMESTAMPTZ,
    credited_seconds INTEGER     NOT NULL DEFAULT 0,
    status           VARCHAR(20) NOT NULL
);

CREATE INDEX idx_practice_user_status ON practice_sessions (user_id, status);
CREATE INDEX idx_practice_song        ON practice_sessions (song_id);
