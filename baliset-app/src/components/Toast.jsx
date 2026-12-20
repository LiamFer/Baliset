export function Toast({ toast, message, visible, onDismiss }) {
  const data = toast && typeof toast === 'object' ? toast : { message, visible, kind: 'info' };
  const isVisible = Boolean(data.visible);
  const kind = data.kind || 'info';
  const title = data.title || data.message || '';
  const subtitle = data.subtitle || '';
  const badge = data.badge || '';
  const isRich = Boolean(subtitle || badge);

  return (
    <div
      id="toast"
      role="status"
      aria-live="polite"
      className={`${isVisible ? 'show' : ''} toast-${kind} ${isRich ? 'rich' : ''}`}
    >
      {isRich && <span className={`toastPulse ${kind}`} aria-hidden="true" />}
      <div className="toastContent">
        {badge && <span className="toastBadge">{badge}</span>}
        {title && <div className="toastTitle">{title}</div>}
        {subtitle && <div className="toastSubtitle">{subtitle}</div>}
      </div>
      {isRich && onDismiss && (
        <button type="button" className="toastClose" aria-label="Fechar aviso" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}
