// Adaptador desacoplado de reprodução: hoje usa o timer do motor 3D;
// futuramente receberá a YouTube IFrame Player API mantendo a mesma interface.
export function createPlayerAdapter(engineRef) {
  return {
    sync({ playing, speed, currentPassageIndex, time, bpm, metronomeActive }) {
      if (!engineRef.current) return;
      engineRef.current.setPlayback({ playing, speed, currentPassageIndex, time, bpm, metronomeActive });
    },
    seek(time) {
      if (!engineRef.current) return;
      engineRef.current.setPlayback({ time });
    },
  };
}
