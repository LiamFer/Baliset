export function LoadingScreen({ hidden }) {
  return (
    <div id="loading" className={hidden ? 'hide' : ''}>
      CARREGANDO CARTOGRAFIA DE ARRAKIS
    </div>
  );
}
