export function MapLabels({ songs, registerLabel }) {
  return (
    <>
      {songs.map((s) => (
        <div
          key={s.id}
          className="mapLabel"
          ref={(el) => registerLabel(s.id, el)}
          style={{ display: 'none' }}
        >
          {s.title}
        </div>
      ))}
    </>
  );
}
