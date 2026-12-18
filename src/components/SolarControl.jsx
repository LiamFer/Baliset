import { useEffect, useRef, useState } from 'react';
import { formatSolarHour, getSolarPhaseLabel, SOLAR_PRESETS } from '../engine/solar.js';

export function SolarControl({ hour, auto, immersed, onChangeHour, onToggleAuto }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (immersed) return null;

  const hNorm = ((hour % 24) + 24) % 24;
  const isNight = hNorm < 5.5 || hNorm >= 18.5;

  return (
    <div id="solarControl" ref={rootRef} role="region" aria-label="Controle do ciclo solar">
      <button
        type="button"
        className={`solarPill ${open ? 'open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        title="Ajustar horário em Arrakis"
      >
        <span className={`solarSunDot ${isNight ? 'night' : ''}`} />
        <span className="solarTime">{formatSolarHour(hour)}</span>
        <span className="solarPhase">{getSolarPhaseLabel(hour)}</span>
        <span className="solarChevron">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div className="solarPopover">
          <div className="solarPresets">
            {SOLAR_PRESETS.map((preset) => {
              const isNear = Math.abs(hour - preset.hour) < 0.35;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`solarBtn ${isNear ? 'active' : ''}`}
                  onClick={() => onChangeHour(preset.hour)}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              id="solarAutoBtn"
              className={`solarBtn ${auto ? 'active' : ''}`}
              onClick={onToggleAuto}
              title="Alternar ciclo automático"
            >
              {auto ? 'Auto · ON' : 'Auto'}
            </button>
          </div>
          <input
            id="solarSlider"
            type="range"
            min="0"
            max="24"
            step="0.05"
            value={hour}
            aria-label="Hora em Arrakis"
            onChange={(e) => onChangeHour(parseFloat(e.target.value))}
          />
        </div>
      )}
    </div>
  );
}
