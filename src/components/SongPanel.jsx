import { useState } from 'react';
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
  onPractice,
  onForget,
}) {
  const [passageName, setPassageName] = useState('');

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

  const handleTimelineClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nextTime = clamp((e.clientX - rect.left) / rect.width, 0, 1) * song.dur;
    onSeek(nextTime);
  };

  const handleSave = () => {
    const saved = onSavePassage(passageName.trim());
    if (saved) setPassageName('');
  };

  return (
    <div id="panel">
      <div className="panelHead">
        <div>
          <div className="panelEyebrow">REGISTRO DE TERRITÓRIO</div>
          <h2>{song.title}</h2>
          <div className="sub">{song.artist}</div>
        </div>
        <button id="close" type="button" aria-label="Fechar" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="panelTags">
        <span className="tag">{Math.round(song.minutes)} min de prática</span>
        <span className="tag">{song.ago ? `há ${song.ago} dias` : 'hoje'}</span>
        <span className="tag">{status}</span>
        <span className="tag">{DUNE_LABELS[song.morphology] || 'FORMAÇÃO EÓLICA'}</span>
      </div>

      <div className="sectionLabel">
        Linha do tempo <small>{fmt(song.dur)}</small>
      </div>
      <div id="timeline" onClick={handleTimelineClick}>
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
        Definir trecho <small>marque início e fim na linha do tempo</small>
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
              onClick={() => onSelectPassage(i)}
            >
              <span className="passageName">{p.n}</span>
              <span className="passageTime">
                {fmt(p.a)} – {fmt(p.b)}
              </span>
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
