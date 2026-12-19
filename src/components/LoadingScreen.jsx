export function LoadingScreen({ sceneReady, hidden }) {
  return (
    <div
      id="loading"
      className={`${sceneReady ? 'sceneReady' : ''} ${hidden ? 'hide' : ''}`.trim()}
      aria-hidden={hidden}
    >
      <div className="loadingCenter">
        <div className="loadingEyebrow">BALISET · ARRAKIS</div>
        <div className="loadingTitle">ARRIVING AT ARRAKIS</div>
        <div className="loadingBar">
          <span className="loadingBarFill" />
        </div>
      </div>
    </div>
  );
}
