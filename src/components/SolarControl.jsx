import { formatSolarHour, getSolarPhaseLabel, SOLAR_PRESETS } from '../engine/solar.js';

export function SolarControl({ hour, auto, onChangeHour, onToggleAuto }) {
  return (
    <div id="solarControl" role="region" aria-label="Controle do ciclo solar">
      <div className="solarTop">
        <div className="solarReadout">
          <span className="solarTime">{formatSolarHour(hour)}</span>
          <span className="solarPhase">{getSolarPhaseLabel(hour)}</span>
        </div>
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
  );
}
