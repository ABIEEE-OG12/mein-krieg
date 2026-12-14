export function createLoopMusic() {
  const track = new Audio(new URL('../../assets/Brian-Reitzell-Ded-Sec.mp3', import.meta.url).href);
  track.loop = true;
  let enabled = false;

  function resume() {
    if (enabled && track.paused) {
      // Autoplay can be blocked until the first trusted interaction.
      track.play().catch(() => {});
    }
  }

  function setEnabled(next, volume = .4) {
    enabled = next;
    if (enabled) {
      track.volume = volume;
      resume();
    } else {
      track.pause();
    }
  }

  window.addEventListener('pointerup', resume);
  window.addEventListener('keydown', resume);

  return {
    resume,
    setEnabled,
    playTitle: () => setEnabled(true, .6),
  };
}
