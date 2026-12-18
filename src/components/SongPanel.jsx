import { useEffect, useRef, useState } from 'react';
import { TUNINGS } from '../data/initialSongs.js';
import { DUNE_LABELS } from '../engine/constants.js';
import { clamp } from '../engine/noise.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function SongPanel({
  song,
  time,
  playing,
  speed,
  currentPassageIndex,
  markIn,
  markOut,
  onClose,
  onTogglePlay,
  onChangeSpeed,
  onSeek,
  onMarkIn,
  onMarkOut,
  onSavePassage,
  onSelectPassage,
  onRenamePassage,
  onDeletePassage,
  onUpdateSong,
  onDeleteSong,
  onPractice,
  onForget,
}) {
  const [passageName, setPassageName] = useState('');
  const [editingSong, setEditingSong] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftArtist, setDraftArtist] = useState('');
  const [draftTuning, setDraftTuning] = useState('E Standard');
  const [editingPassageIdx, setEditingPassageIdx] = useState(-1);
  const [draftPassageName, setDraftPassageName] = useState('');
  const scrubbingRef = useRef(false);

  useEffect(() => {
    setEditingSong(false);
    setConfirmDelete(false);
    setEditingPassageIdx(-1);
    if (song) {
      setDraftTitle(song.title);
      setDraftArtist(song.artist);
      setDraftTuning(song.tuning || 'E Standard');
    }
  }, [song?.id]);

  if (!song) return null;

  const status =
    song.minutes >= 120 && song.ago < 7
      ? 'território consolidado'
      : song.ago >= 20
      ? 'território adormecido'
      : 'em exploração';

  const currentPassage = currentPassageIndex >= 0 ? song.passages[currentPassageIndex] : null;

  let rangeStyle = { display: 'none' };
  if (markIn !== null && markOut !== null && markOut > markIn) {
    rangeStyle = {
      display: 'block',
      left: `${(markIn / song.dur) * 100}%`,
      width: `${((markOut - markIn) / song.dur) * 100}%`,
    };
  } else if (currentPassage) {
    rangeStyle = {
      display: 'block',
      left: `${(currentPassage.a / song.dur) * 100}%`,
      width: `${((currentPassage.b - currentPassage.a) / song.dur) * 100}%`,
    };
  }

  const seekFromPointer = (el, clientX) => {
    const rect = el.getBoundingClientRect();
    const nextTime = clamp((clientX - rect.left) / rect.width, 0, 1) * song.dur;
    onSeek(nextTime);
  };

  const handleSave = () => {
    const saved = onSavePassage(passageName.trim());
    if (saved) setPassageName('');
  };

  const handleSaveSongEdit = () => {
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) return;
    onUpdateSong(song.id, {
      title: cleanTitle,
      artist: draftArtist.trim() || 'Artista não identificado',
      tuning: draftTuning,
    });
    setEditingSong(false);
  };

  const handleCycleTuning = () => {
    const current = song.tuning || 'E Standard';
    const idx = TUNINGS.indexOf(current);
    const next = TUNINGS[(idx + 1) % TUNINGS.length];
    onUpdateSong(song.id, { tuning: next });
  };

  return (
    <div id="panel">
      <div className="panelHead">
        <div>
          <div className="panelEyebrow">REGISTRO DE TERRITÓRIO</div>
          <h2>{song.title}</h2>
          <div className="sub">{song.artist}</div>
        </div>
        <div className="panelHeadActions">
          <button
            type="button"
            className="iconBtn"
            title="Editar título, artista e afinação"
            onClick={() => {
              setConfirmDelete(false);
              setDraftTitle(song.title);
              setDraftArtist(song.artist);
              setDraftTuning(song.tuning || 'E Standard');
              setEditingSong((e) => !e);
            }}
          >
            ✎
          </button>
          <button
            type="button"
            className="iconBtn danger"
            title="Remover território do mapa"
            onClick={() => {
              setEditingSong(false);
              setConfirmDelete((c) => !c);
            }}
          >
            🗑
          </button>
          <button id="close" className="iconBtn" type="button" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      {editingSong && (
        <div className="editSongBox">
          <input
            className="metaInput"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Título da música"
          />
          <div className="editSongRow">
            <input
              className="metaInput"
              value={draftArtist}
              onChange={(e) => setDraftArtist(e.target.value)}
              placeholder="Artista"
            />
            <select
              className="metaSelect"
              value={draftTuning}
              onChange={(e) => setDraftTuning(e.target.value)}
              aria-label="Afinação"
            >
              {TUNINGS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="editSongRow">
            <button type="button" className="action primary" onClick={handleSaveSongEdit}>
              Salvar dados
            </button>
            <button type="button" className="action" onClick={() => setEditingSong(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="deleteConfirmBar">
          <span>Remover território do mapa?</span>
          <div className="editSongRow">
            <button type="button" className="action primary" onClick={() => onDeleteSong(song.id)}>
              Remover
            </button>
            <button type="button" className="action" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="panelTags">
        <span className="tag">{Math.round(song.minutes)} min</span>
        <span className="tag">{song.ago ? `há ${song.ago}d` : 'hoje'}</span>
        <span className="tag">{status}</span>
        <button type="button" className="tag clickable" onClick={handleCycleTuning} title="Clique para alternar afinação">
          {song.tuning || 'E Standard'}
        </button>
        <span className="tag">{DUNE_LABELS[song.morphology] || 'FORMAÇÃO EÓLICA'}</span>
      </div>

      <div className="sectionLabel">
        Linha do tempo <small>{fmt(song.dur)}</small>
      </div>
      <div
        id="timeline"
        onPointerDown={(e) => {
          scrubbingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromPointer(e.currentTarget, e.clientX);
        }}
        onPointerMove={(e) => {
          if (scrubbingRef.current) seekFromPointer(e.currentTarget, e.clientX);
        }}
        onPointerUp={() => {
          scrubbingRef.current = false;
        }}
        onPointerCancel={() => {
          scrubbingRef.current = false;
        }}
      >
        {song.passages.map((p, i) => (
          <div
            key={`${p.n}-${i}`}
            className={`timelineBlock ${currentPassageIndex === i ? 'active' : ''}`}
            style={{
              left: `${(p.a / song.dur) * 100}%`,
              width: `${Math.max(1.2, ((p.b - p.a) / song.dur) * 100)}%`,
            }}
            title={`${p.n} (${fmt(p.a)} – ${fmt(p.b)})`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectPassage(i);
            }}
          />
        ))}
        <div id="range" style={rangeStyle} />
        <div id="playhead" style={{ left: `${(time / song.dur) * 100}%` }} />
      </div>
      <div id="clock">
        {fmt(time)} / {fmt(song.dur)}
        {currentPassage ? ` · loop: ${currentPassage.n}` : ''}
      </div>

      <div className="panelActions">
        <button className="action primary" id="play" type="button" onClick={onTogglePlay}>
          {playing ? 'Ⅱ \u00A0Pausar' : '▶ \u00A0Tocar'}
        </button>
        {[0.5, 0.75, 1].map((v) => (
          <button
            key={v}
            type="button"
            className={`action speed ${v === speed ? 'active' : ''}`}
            onClick={() => onChangeSpeed(v)}
          >
            {v * 100}%
          </button>
        ))}
      </div>

      <div className="sectionLabel">
        Definir trecho <small>arraste ou marque na timeline</small>
      </div>
      <div className="panelActions markRow">
        <button className="action" id="markIn" type="button" onClick={onMarkIn}>
          {markIn !== null ? `Início · ${fmt(markIn)}` : 'Marcar início'}
        </button>
        <button className="action" id="markOut" type="button" onClick={onMarkOut}>
          {markOut !== null ? `Fim · ${fmt(markOut)}` : 'Marcar fim'}
        </button>
      </div>
      <div className="panelActions markRow">
        <input
          id="nameInput"
          placeholder="Ex.: Refrão 02"
          maxLength={36}
          value={passageName}
          onChange={(e) => setPassageName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
          }}
        />
        <button className="action primary" id="savePassage" type="button" onClick={handleSave}>
          Salvar trecho
        </button>
      </div>

      <div className="sectionLabel">
        Trechos salvos <small>{song.passages.length} pontos de referência</small>
      </div>
      <div id="passages">
        {song.passages.length > 0 ? (
          song.passages.map((p, i) => (
            <div
              key={`${p.n}-${i}`}
              className={`passage ${currentPassageIndex === i ? 'on' : ''}`}
              onClick={() => {
                if (editingPassageIdx !== i) onSelectPassage(i);
              }}
            >
              <div className="passageMain">
                {editingPassageIdx === i ? (
                  <input
                    className="metaInput"
                    autoFocus
                    value={draftPassageName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftPassageName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onRenamePassage(i, draftPassageName.trim() || p.n);
                        setEditingPassageIdx(-1);
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setEditingPassageIdx(-1);
                      }
                    }}
                    onBlur={() => {
                      onRenamePassage(i, draftPassageName.trim() || p.n);
                      setEditingPassageIdx(-1);
                    }}
                  />
                ) : (
                  <>
                    <span className="passageName">{p.n}</span>
                    <span className="passageTime">
                      {fmt(p.a)} – {fmt(p.b)}
                    </span>
                  </>
                )}
              </div>
              <div className="passageTools" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="miniAction"
                  title="Renomear trecho"
                  onClick={() => {
                    setEditingPassageIdx(i);
                    setDraftPassageName(p.n);
                  }}
                >
                  ✎
                </button>
                <button
                  type="button"
                  className="miniAction"
                  title="Excluir trecho"
                  onClick={() => onDeletePassage(i)}
                >
                  ×
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="empty">Nenhum trecho mapeado neste território.</div>
        )}
      </div>

      <div className="simulation">
        <div className="sectionLabel">
          Simulação visual <small>apenas para testar o mapa</small>
        </div>
        <div className="panelActions">
          <button className="action" id="practice" type="button" onClick={onPractice}>
            +30 min de prática
          </button>
          <button className="action" id="forget" type="button" onClick={onForget}>
            +10 dias sem tocar
          </button>
        </div>
        <div className="simulationNote">
          O player é demonstrativo e os dados ficam somente nesta sessão. A reprodução real será integrada depois.
        </div>
      </div>
    </div>
  );
}
