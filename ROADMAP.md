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

- **Entrada por URL do YouTube (`SearchDock`):**
  - Detecção automática de URL do YouTube com busca via **oEmbed**, limpeza básica de título e preenchimento de `Título` e `Artista` editáveis antes de criar a duna.
- **Painel da Duna Enxuto por Abas (`SongPanel`):**
  - **Topo fixo:** Título, Artista, botão animado **`GO LIVE`** (preparado para a Fase 3), timeline interativa com navegação por setas (`←/→`), tooltip de tempo, botões `-5s / -1s / +1s / +5s`, `#play` para faixa inteira + `▶ / Ⅱ` individual por trecho e velocidades `50% / 75% / 100%`.
  - **Aba `TRECHOS`:** lista de trechos salvos com play individual e criação recolhida (`+ Novo trecho`).
  - **Aba `RITMO`:** Metrônomo Web Audio (`BPM` + `Tap Tempo`) sincronizado com os *Thumpers* 3D, **Count-in** (4 batidas) e **Speed Trainer** (`+5%`).
  - **Aba `LETRA`:** busca automática de LRC na **LRCLIB**, botão geométrico estilo Duna de **Search again**, seletor de versões retornadas, cadastro de **vocalistas com cores**, marcação por clique em cada linha e Modo Palco em prévia local.

---

## Fase 2 — Monorepo, Autenticação JWT, PostgreSQL & Estudo Real (`baliset-app` + `baliset-server`)

- **Monorepo Organizado:** `baliset-app/` (React + Vite) + `baliset-server/` (Spring Boot 3, Java 21, Lombok) + `docker-compose.yml` (PostgreSQL).
- **Segurança & Persistência (`Spring Security JWT` + `JPA/Hibernate` + `Flyway`):**
  - Rotas dedicadas no frontend: `/login` (preparado para futura Landing Page em `/`) e `/app` protegido por JWT.
  - Conta nova inicia com deserto zerado e **`world_seed` única por usuário**, gerando posições determinísticas exclusivas para as 4 Sietches/mesas rochosas.
  - Persistência completa de músicas (incluindo `morphology`, `pos_x`, `pos_z`, `dune_seed`), trechos (`passages`) e letra + divisão colorida por vocalista (`song_lyrics` em `JSONB`).
- **Contabilização Real de Estudo (Server-Clock, sem jobs):**
  - Sessões `start / ping / stop` controladas pelo relógio do PostgreSQL/Spring (anti-spam/anti-forjamento), acumulando `practiced_seconds` reais e atualizando `last_practiced_at` com cálculo dinâmico de `ago`.

---

## Fase 3 — Salas Ao Vivo (`GO LIVE` via WebSocket/STOMP) + Modo Palco Mobile

- Host gera código / QR Code da sessão ao clicar em `GO LIVE`.
- Celulares da banda entram via `/live/:roomCode` direto pelo navegador (sem Three.js pesado) e recebem `play / pause / seek / speed / trecho / música` sincronizados em tempo real, destacando em alto contraste a vez do vocalista conectado.

---

## Fase 4 — Fila Assíncrona (Queue) + Worker Python + IA de Áudio

1. **Spring Boot** enfileira `AudioJob` (`PENDING`) no **RabbitMQ / Redis Streams**.
2. **Worker Python:**
   - **`yt-dlp`:** baixa o áudio da URL do YouTube e extrai duração real.
   - **Demucs (`htdemucs_6s`):** separa em stems (`vocals`, `guitar`, `bass`, `drums`, `other`) e envia para Storage (S3 / R2).
   - **BPM real (`librosa` no stem `drums`):** calcula o BPM limpo da bateria.
   - **WhisperX / `stable-ts` no stem `vocals`:** gera timestamps automáticos linha a linha quando não houver LRC na LRCLIB (incluindo músicas autorais).
   - **LLM leve (opcional):** sugere divisão de seções entre os vocalistas da banda.
3. Worker marca `READY` e notifica o frontend via WebSocket/SSE.

---

## Fase 5 — Mixer Web Audio & Palco Mobile (PWA)

- **Mixer de Stems no Frontend (`AudioContext` + `GainNode`):** Mute (`M`), Solo (`S`) e volume por instrumento (`Voz`, `Guitarra`, `Baixo`, `Bateria`) com slow-down (`50%–100%`) mantendo o pitch.
- **PWA / Mobile Palco:** layout mobile-first para ensaio e show com cache offline da setlist e letras.
