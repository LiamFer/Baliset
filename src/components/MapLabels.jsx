export function MapLabels({ songs, selectedId, immersed, registerLabel, onSelectSong }) {
  return (
    <>
      {songs.map((s) => {
        const statusClass =
          s.minutes >= 120 && s.ago < 7 ? 'mastered' : s.ago >= 20 ? 'dormant' : 'exploring';
        return (
          <button
            key={s.id}
            type="button"
            className={`mapLabel ${selectedId === s.id ? 'selected' : ''} ${immersed ? 'immersed' : ''}`}
            ref={(el) => registerLabel(s.id, el)}
            style={{ display: 'none' }}
            onClick={() => onSelectSong(s.id)}
          >
            <span className={`statusDot ${statusClass}`} />
            <span>{s.title}</span>
          </button>
        );
      })}
    </>
  );
}
