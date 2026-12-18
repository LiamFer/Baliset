export function Hud({ songCount }) {
  return (
    <div id="hud">
      <div id="brand">
        <div id="brandMark">D</div>
        <div>
          <div id="brandName">DUNAS</div>
          <div id="brandSub">CARTOGRAFIA MUSICAL</div>
        </div>
      </div>
      <div id="sector">
        ARRAKIS · SETOR 07
        <br />
        <span id="songCount">{String(songCount).padStart(2, '0')} REGISTROS MAPEADOS</span>
      </div>
      <div id="controlsHint">
        <span>ARRASTAR</span> orbitar &nbsp;·&nbsp; <span>BOTÃO DIREITO</span> mover &nbsp;·&nbsp; <span>SCROLL</span> aproximar
        &nbsp;·&nbsp; clicar numa duna &nbsp;·&nbsp; <span>ESC</span> visão geral
      </div>
    </div>
  );
}
