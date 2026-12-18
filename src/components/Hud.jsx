export function Hud({ songCount, indexOpen, immersed, onToggleIndex, onToggleImmerse }) {
  return (
    <>
      {immersed && (
        <button
          id="immerseRestore"
          type="button"
          className="hudPill"
          onClick={onToggleImmerse}
          title="Restaurar interface (H)"
        >
          EXIBIR HUD · [H]
        </button>
      )}
      <div id="hud" className={immersed ? 'immersed' : ''}>
        <div id="brand">
          <div id="brandMark">D</div>
          <div>
            <div id="brandName">DUNAS</div>
            <div id="brandSub">CARTOGRAFIA MUSICAL</div>
          </div>
        </div>
        <div id="sector">
          <div className="sectorTag">ARRAKIS · SETOR 07</div>
          <div className="sectorActions">
            <button
              id="songCount"
              type="button"
              className={`hudPill ${indexOpen ? 'active' : ''}`}
              onClick={onToggleIndex}
              title="Abrir índice cartográfico (Tab)"
            >
              {String(songCount).padStart(2, '0')} REGISTROS {indexOpen ? '▴' : '▾'}
            </button>
            <button
              type="button"
              className="hudPill"
              onClick={onToggleImmerse}
              title="Modo imersão (H)"
            >
              IMERSÃO
            </button>
          </div>
        </div>
        <div id="controlsHint">
          <span>ARRASTAR</span> orbitar &nbsp;·&nbsp; <span>BOTÃO DIREITO</span> mover &nbsp;·&nbsp; <span>SCROLL</span> zoom
          &nbsp;·&nbsp; <span>TAB</span> índice &nbsp;·&nbsp; <span>H</span> imersão &nbsp;·&nbsp; <span>ESC</span> visão geral
        </div>
      </div>
    </>
  );
}
