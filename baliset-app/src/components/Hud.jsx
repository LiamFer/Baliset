import { useEffect, useState } from 'react';

export function Hud({ songCount, user, indexOpen, immersed, intro = false, onToggleIndex, onToggleImmerse, onLogout }) {
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!confirmLogout) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setConfirmLogout(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [confirmLogout]);
  return (
    <>
      {immersed && !intro && (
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
      <div id="hud" className={immersed || intro ? 'immersed' : ''}>
        <div id="brand">
          <div id="brandMark" aria-hidden="true">
            <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
              <path
                d="M20 3L34 11L30 28L20 37L10 28L6 11Z"
                fill="rgba(42, 12, 11, 0.72)"
                stroke="#F2A81D"
                strokeWidth="1.3"
              />
              <line x1="16" y1="8.5" x2="16" y2="30" stroke="rgba(242, 168, 29, 0.36)" strokeWidth="0.9" />
              <line x1="20" y1="6.5" x2="20" y2="33.5" stroke="rgba(242, 168, 29, 0.52)" strokeWidth="1" />
              <line x1="24" y1="8.5" x2="24" y2="30" stroke="rgba(242, 168, 29, 0.36)" strokeWidth="0.9" />
              <path
                d="M8.5 24.5C13.5 17.5 17.5 17 21.5 21.5C24.5 24.8 28 24.2 31.5 22"
                stroke="#F2A81D"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle cx="25.5" cy="12.5" r="2.1" fill="#F2A81D" />
            </svg>
          </div>
          <div>
            <div id="brandName">BALISET</div>
            <div id="brandSub">GUITAR &amp; RIFF STUDIO</div>
          </div>
        </div>
        <div id="sector">
          <div className="sectorTag">ARRAKIS · DEEP DESERT</div>
          <div className="sectorActions">
            <button
              id="songCount"
              type="button"
              className={`hudPill ${indexOpen ? 'active' : ''}`}
              onClick={onToggleIndex}
              title="Abrir índice de faixas (Tab)"
            >
              {String(songCount).padStart(2, '0')} FAIXAS {indexOpen ? '▴' : '▾'}
            </button>
            <button
              type="button"
              className="hudPill"
              onClick={onToggleImmerse}
              title="Modo imersão (H)"
            >
              IMERSÃO
            </button>
            {onLogout && (
              <button
                type="button"
                className="hudPill hudUserPill"
                onClick={() => setConfirmLogout(true)}
                title={`Logado como ${user?.displayName || user?.email || 'Músico'} · Clique para sair`}
              >
                {user?.displayName ? `${user.displayName.split(' ')[0].toUpperCase()} · SAIR` : 'SAIR'}
              </button>
            )}
          </div>
        </div>
        <div id="controlsHint">
          <span>ARRASTAR</span> orbitar &nbsp;·&nbsp; <span>BOTÃO DIREITO</span> mover &nbsp;·&nbsp; <span>SCROLL</span> zoom
          &nbsp;·&nbsp; <span>TAB</span> faixas &nbsp;·&nbsp; <span>H</span> imersão &nbsp;·&nbsp; <span>ESC</span> visão geral
        </div>
      </div>

      {confirmLogout && (
        <div id="logoutModalBackdrop" onClick={() => setConfirmLogout(false)}>
          <div
            id="logoutModalCard"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logoutModalTitle"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panelEyebrow">SESSÃO ATIVA</div>
            <h3 id="logoutModalTitle">Deseja sair da sua conta?</h3>
            <p className="logoutModalDesc">
              {user?.displayName || 'Músico'} ({user?.email || ''}). Seu deserto, trechos e horas de prática ficam salvos.
            </p>
            <div className="logoutModalActions">
              <button type="button" className="action" onClick={() => setConfirmLogout(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="action primary"
                id="confirmLogoutBtn"
                onClick={() => {
                  setConfirmLogout(false);
                  onLogout();
                }}
              >
                Sair da conta
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
