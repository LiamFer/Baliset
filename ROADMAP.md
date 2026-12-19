# BALISET — Roadmap de Funcionalidades & Arquitetura

Documento vivo com o plano consolidado do **BALISET** (*Guitar & Riff Studio* + *Band Stage Mode*) sobre o mapa 3D de Arrakis.

---

## O que já está implementado (`develop`)

- **Motor 3D Imperativo (`baliset-app/src/engine/` — Three.js `0.128.0` + React + Vite):**
  - Terreno contínuo em chunks LOD com saias e atualização localizada (`updateChunkRegion`).
  - **Etapa 1:** 5 famílias naturais de dunas (`barchan`, `seif`, `transverse`, `parabolic`, `draa`), *Thumpers* articulados, acampamentos Fremen, veios/névoa de especiaria, tempestades adormecidas, `Shai-Hulud` procedural e `Ornithopters`.
  - **Ciclo Solar & Duas Luas:** movimento contínuo do Sol + *Krelln* e *Muad'Dib* + céu 3D sem costura com nuvens coriolis estratificadas.
  - **Etapa 2:** `4` mesas rochosas dinâmicas com *Sietches* Fremen, filtragem dinâmica de dunas e desvio do `Shai-Hulud`.
  - **Etapa 3:** Rede Fremen dinâmica em MST conectando territórios consolidados (`mastered`) com meandro procedural.
  - **Etapa 4:** Colhedoras de Especiaria (`Spice Harvester`) em tour euleriano contínuo com reação sísmica ao `Shai-Hulud` e escolta de `Ornithopters`.
  - **Abertura Cinemática:** Thumper articulado batendo no cume natural de uma duna ao entardecer com tremor e ondas sísmicas reais na areia (`ARRIVING AT ARRAKIS`).

---

## Fase 1 — Entrada YouTube, Letras de Banda & Ritmo (Frontend)

- **Entrada por URL do YouTube (`SearchDock`):** detecção automática com **oEmbed**, limpeza básica de título e campos editáveis antes de criar a duna.
- **Painel da Duna Enxuto por Abas (`SongPanel`):**
  - **Topo fixo:** Título, Artista, botão **`GO LIVE`**, timeline interativa (`←/→`, tooltip, `-5s / -1s / +1s / +5s`), `#play` (música inteira) + `▶ / Ⅱ` individual por trecho e `50% / 75% / 100%`.
  - **Aba `TRECHOS`:** lista de trechos salvos com play individual e criação recolhida (`+ Novo trecho`).
  - **Aba `RITMO`:** Metrônomo Web Audio (`BPM` + `Tap Tempo`) sincronizado com os *Thumpers* 3D, **Count-in** e **Speed Trainer**.
  - **Aba `LETRA`:** busca automática na **LRCLIB** (incluindo estimativa automática de duração da faixa), **Search again**, versões LRC, cores por vocalista e prévia do Modo Palco.

---

## Fase 2 — Monorepo, Autenticação JWT, PostgreSQL & Estudo Real (`baliset-app` + `baliset-server`)

- **Monorepo Organizado:** `baliset-app/` + `baliset-server/` (Spring Boot 3, Java 21, Lombok) + `docker-compose.yml` (PostgreSQL).
- **Segurança & Persistência (`Spring Security JWT` + `JPA/Hibernate` + `Flyway`):**
  - Rotas dedicadas: `/login` (com espaço livre para futura Landing Page em `/`) e `/app` protegido por JWT.
  - Conta nova inicia zerada com **`world_seed` única por usuário** gerando Sietches determinísticas exclusivas.
  - Persistência de músicas (`morphology`, `pos_x`, `pos_z`, `dune_seed`, `duration_sec`, `bpm`), trechos (`passages`) e `song_lyrics` (`JSONB`).
- **Contabilização Real de Estudo (Server-Clock, sem jobs):** sessões `start / ping / stop` calculadas pelo servidor e `ago` dinâmico via `last_practiced_at`.

---

## Fase 3 — Fila Assíncrona (Queue) + Worker Python + MinIO/R2 + Mixer Web Audio

1. **Storage S3-Compatível:** `MinIO` local no `docker-compose.yml` (mesma SDK S3 pronta para trocar por **Cloudflare R2** em produção via `.env`).
2. **Spring Boot** enfileira `AudioJob` (`PENDING`) no **RabbitMQ / Redis Streams**.
3. **Worker Python:**
   - **`yt-dlp` / `ffprobe`:** baixa o áudio da URL do YouTube e extrai duração real exata.
   - **Demucs (`htdemucs_6s`):** separa em stems (`vocals`, `guitar`, `bass`, `drums`, `other`) em MP3/OGG e envia ao bucket S3/MinIO.
   - **BPM real (`librosa` no stem `drums`):** calcula o BPM limpo da bateria.
   - **WhisperX / `stable-ts` no stem `vocals`:** gera timestamps automáticos quando não houver LRC na LRCLIB.
4. **Mixer de Stems no Frontend (`AudioContext` + `GainNode`):** Mute (`M`), Solo (`S`) e volume por instrumento (`Voz`, `Guitarra`, `Baixo`, `Bateria`) com slow-down (`50%–100%`) mantendo o pitch.

---

## Fase 4 — Salas Ao Vivo (`GO LIVE` via WebSocket/STOMP) + Palco Mobile (PWA)

- Host gera código / QR Code da sessão ao clicar em `GO LIVE`.
- Celulares da banda entram via `/live/:roomCode` direto pelo navegador (sem Three.js pesado) e recebem `play / pause / seek / speed / trecho / música` sincronizados em tempo real, destacando a vez do vocalista conectado + cache offline PWA para setlist e letras.
