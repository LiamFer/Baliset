# DUNAS — Roadmap de Funcionalidades & Arquitetura

Documento vivo com as features planejadas para transformar o **DUNAS** em uma ferramenta completa de estudo de guitarra sobre o mapa 3D de Arrakis.

---

## O que já está implementado (`develop`)

- **Motor 3D Imperativo (`src/engine/` — Three.js `0.128.0` + React + Vite):**
  - Terreno contínuo em chunks LOD com saias e atualização localizada (`updateChunkRegion`).
  - **Etapa 1:** 5 famílias naturais de dunas (`barchan`, `seif`, `transverse`, `parabolic`, `draa`), *Thumpers*, acampamentos Fremen, veios/névoa de especiaria, tempestades adormecidas, `Shai-Hulud` procedural e `Ornithopters`.
  - **Ciclo Solar & Duas Luas:** movimento contínuo do Sol + *Krelln* e *Muad'Dib*, controle de teste (`Alvorada`, `Dia`, `Crepúsculo`, `Noite`, `Auto`, slider) mantendo a paleta obrigatória (`#F2A81D`, `#F28E13`, `#F27B13`, `#BF491F`, `#591616`).
  - **Etapa 2:** `4` mesas rochosas dinâmicas com arquitetura brutalista Fremen (*Sietch*), filtragem dinâmica de dunas decorativas e desvio de rotas do `Shai-Hulud`.
  - **Etapa 3:** Rede Fremen dinâmica em MST conectando territórios consolidados (`mastered`), contornando dunas e mesas, com trilha compactada e *cairns* luminosos.
  - **Etapa 4:** `1–3` Colhedoras de Especiaria (`Spice Harvester`) dinâmicas percorrendo toda a rede MST em tour euleriano contínuo, com rastros de esteira, pluma de poeira, reação sísmica ao `Shai-Hulud` e escolta dos `Ornithopters`.

---

## Fase 1 — Estudo Real no Frontend (Alta Prioridade)

### 1.1 Player Real (YouTube IFrame Player API)
- Integrar a YouTube IFrame Player API no adaptador `src/services/playerAdapter.js`.
- Permitir adicionar música colando o link do YouTube (preenchendo título/duração automaticamente).
- Reprodução real com loop exato `[a, b]` nos trechos salvos e controle de velocidade (`50%`, `75%`, `100%` + ajuste fino de `5%`).

### 1.2 Ferramentas de Treino de Trecho
- **Count-in (Contagem de Entrada):** `4` batidas antes de reiniciar o loop de um trecho para dar tempo de reposicionar a mão no braço.
- **Speed Trainer (Aceleração Progressiva):** ex. iniciar o loop a `65%` e subir `+5%` automaticamente a cada `N` repetições limpas até `100%`.
- **Domínio por Trecho:** registrar velocidade/BPM atingido por trecho (não apenas minutos totais na música).
- **Gravação rápida de Take (`MediaRecorder`):** gravar `15–30s` direto do microfone/interface por cima do loop para autoavaliação imediata sem abrir DAW.

### 1.3 Metrônomo Web Audio + Sincronia com *Thumper*
- Metrônomo nativo via Web Audio API (baixíssima latência) com `BPM`, `Tap Tempo` e compasso (`4/4`, `3/4`, `6/8`, `7/8`).
- Pulsar o *Thumper* 3D no mapa exatamente no BPM real da música/trecho durante o estudo.

### 1.4 Tablatura Prática por Trecho & Afinação
- **Nível 1 (Tab ASCII + Colar Inteligente):**
  - Campos de **afinação** (`Standard`, `Drop D`, `Eb`, etc.), **capo** e **notas de timbre/rig** por música.
  - Bloco de Tab monoespaçada por trecho salvo + **Parser de Colagem (`Ctrl+V`)** que limpa cabeçalhos/lixo e separa automaticamente `[Intro]`, `[Verse]`, `[Chorus]`, `[Solo]` + auto-scroll suave durante o loop.
- **Nível 2 (Guitar Pro / MIDI via `alphaTab`):**
  - Drag & drop / upload de `.gp`, `.gp5`, `.gpx` e `.mid` renderizando partitura/tablatura interativa em SVG com cursor sincronizado.

### 1.5 Navegação & Organização no Mapa
- Busca rápida na barra inferior para **localizar e voar até dunas já existentes** (além de adicionar novas).
- Filtro visual de **Territórios em risco** (músicas esquecidas ameaçadas pelo `Shai-Hulud`) e filtro por afinação/status.

---

## Fase 2 — Backend Spring Boot + Fila (Queue) + Separação de Stems (Estilo Moises)

### 2.1 Backend Principal (Java + Spring Boot + PostgreSQL)
- Autenticação JWT (`User`) + persistência completa de `Song`, `Passage` (com `tabText`, `targetBpm`, `bestSpeed`), `StemJob` e `userSeed` (para variação geográfica única das mesas por usuário).
- Integração limpa via `src/services/songService.js`.

### 2.2 Arquitetura Assíncrona com Fila (Queue)
Fluxo para tarefas pesadas de áudio sem travar a API REST:
1. Usuário envia arquivo de áudio (`MP3 / WAV / M4A` — ou URL em ambiente local) no painel da música.
2. **Spring Boot** cria um registro `StemJob` (`status = PENDING`), envia a mensagem para a **Queue** (RabbitMQ ou Redis Streams) e responde imediatamente ao frontend.
3. **Worker Python (`FastAPI` / consumidor da fila)** processa o job em background:
   - **Separação de Stems (`Demucs — htdemucs_6s`):** divide o áudio em faixas individuais (`guitar`, `bass`, `drums`, `vocals`, `piano`, `other`).
   - **Rascunho Automático de Tab & BPM (`Spotify Basic Pitch` + detecção de BPM/Acordes):** roda sobre a faixa `guitar` já isolada para gerar BPM sugerido, acordes e rascunho inicial de notas/casas para o usuário refinar.
   - Faz upload dos stems comprimidos (`.mp3` / `.ogg`) para o **Storage** (disco local em dev / S3 ou Cloudflare R2 em produção).
4. Worker atualiza o job para `READY` (ou `FAILED` com retry/DLQ na fila), e o frontend recebe o status via SSE/WebSocket ou polling leve.

### 2.3 Mixer de Stems no Frontend (Web Audio API)
- Carregar as faixas separadas sincronizadas no mesmo `AudioContext` com `GainNode` por instrumento (`Guitarra`, `Baixo`, `Bateria`, `Voz`, `Outros`).
- Controles **Mute (`M`)**, **Solo (`S`)** e slider de volume por trilha — permitindo tocar como *backing track* (mutando a guitarra) ou estudar a guitarra isolada em câmera lenta (`50%–100%`) mantendo o pitch original.
