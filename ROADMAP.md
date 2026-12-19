# BALISET — Roadmap de Funcionalidades & Arquitetura

Documento vivo com o plano consolidado do **BALISET** (*Guitar & Riff Studio* + *Band Stage Mode*) sobre o mapa 3D de Arrakis.

---

## O que já está implementado (`develop`)

- **Motor 3D Imperativo (`src/engine/` — Three.js `0.128.0` + React + Vite):**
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
  - **Topo fixo:** Título, Artista, botão animado **`GO LIVE`** (ícone de nave, preparado para a futura Sala Ao Vivo), timeline interativa e controles `▶ Tocar` + `50% / 75% / 100%`.
  - **Aba `TRECHOS`:** lista de trechos salvos e criação recolhida (`+ Novo trecho`) para manter o painel limpo.
  - **Aba `RITMO`:** Metrônomo Web Audio (`BPM` + `Tap Tempo`) sincronizado com os *Thumpers* 3D, **Count-in** (4 batidas antes do loop) e **Speed Trainer** (aceleração progressiva por repetições).
  - **Aba `LETRA`:** busca automática de LRC na **LRCLIB**, botão geométrico estilo Duna de **Search again**, seletor de versões retornadas, cadastro de **vocalistas com cores**, marcação por clique em cada linha/bloco e visualização sincronizada (incluindo modo expandido).

---

## Fase 2 — Backend + Banco + Salas Ao Vivo (Spring Boot + PostgreSQL + WebSocket)

- **Autenticação JWT + Persistência:** salvar músicas, trechos, `bpm`, `youtubeUrl`, `userSeed` (mapa único por usuário/banda) e letras com divisão colorida por vocalista.
- **Sala Ao Vivo (`GO LIVE` via WebSocket/STOMP):**
  - Host gera código / QR Code da sessão.
  - Celulares da banda entram direto pelo browser e recebem `play/pause/seek/speed` sincronizados em tempo real no **Modo Palco** (alto contraste, letra grande, cor do vocalista ativo).

---

## Fase 3 — Fila Assíncrona (Queue) + Worker Python + IA de Áudio

1. **Spring Boot** enfileira `AudioJob` (`PENDING`) no **RabbitMQ / Redis Streams**.
2. **Worker Python:**
   - **`yt-dlp`:** baixa o áudio da URL do YouTube e extrai duração real.
   - **Demucs (`htdemucs_6s`):** separa em stems (`vocals`, `guitar`, `bass`, `drums`, `other`) e envia para Storage (S3 / R2).
   - **BPM real (`librosa` no stem `drums`):** calcula o BPM limpo da bateria.
   - **WhisperX / `stable-ts` no stem `vocals`:** gera timestamps automáticos linha a linha quando não houver LRC na LRCLIB (incluindo músicas autorais).
   - **LLM leve (opcional):** sugere divisão de seções entre os vocalistas da banda.
3. Worker marca `READY` e notifica o frontend via WebSocket/SSE.

---

## Fase 4 — Mixer Web Audio & Palco Mobile (PWA)

- **Mixer de Stems no Frontend (`AudioContext` + `GainNode`):** Mute (`M`), Solo (`S`) e volume por instrumento (`Voz`, `Guitarra`, `Baixo`, `Bateria`) com slow-down (`50%–100%`) mantendo o pitch.
- **PWA / Mobile Palco:** layout mobile-first para ensaio e show com cache offline da setlist e letras.
