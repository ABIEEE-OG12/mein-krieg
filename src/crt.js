export const crtSettings = {
  backgroundOpacity: .8,
  noiseIntensity: .17,
  scanlineOpacity: .35,
  glowIntensity: .68,
  blurAmount: .25,
  chromaticAberration: 1.15,
  glitchFrequency: .43, // Average pulses per second.
  refreshBandSpeed: 1 / 9, // Passes per second. Zero stops the band.
};

export function mountCRT(screen, wordmark, titleSnow, awakeningSnow, settings = crtSettings) {
  const styles = {
    '--art-opacity': settings.backgroundOpacity,
    '--noise-opacity': settings.noiseIntensity,
    '--scanline-opacity': settings.scanlineOpacity,
    '--wordmark-glow': settings.glowIntensity,
    '--wordmark-blur': `${settings.blurAmount}px`,
    '--rgb-offset': `${settings.chromaticAberration}px`,
    '--refresh-duration': settings.refreshBandSpeed > 0 ? `${1 / settings.refreshBandSpeed}s` : '0s',
  };
  Object.entries(styles).forEach(([name, value]) => screen.style.setProperty(name, value));


  const layers = [titleSnow, awakeningSnow].map((canvas) => {
    const context = canvas.getContext('2d');
    return { canvas, context, noise: context.createImageData(canvas.width, canvas.height) };
  });
  const wordmarkFrame = wordmark;
  let frame = 0;
  let lastNoise = -Infinity;
  let nextPulse = 0;
  let pulseEnd = 0;

  function drawNoise({ canvas, context, noise }, pulsing) {
    for (let offset = 0; offset < noise.data.length; offset += 4) {
      const tone = Math.random();
      noise.data[offset] = 116;
      noise.data[offset + 1] = 162;
      noise.data[offset + 2] = 203;
      // Clear the low-level haze between flakes while preserving bright samples.
      const shadowGain = Math.max(0, Math.min(1, (tone - .76) / .12));
      noise.data[offset + 3] = tone ** 5 * shadowGain * (pulsing ? 90 : 65);
    }
    context.putImageData(noise, 0, 0);
    for (let cluster = 0; cluster < (pulsing ? 15 : 6); cluster++) {
      context.fillStyle = cluster % 2 ? '#8cc8e260' : '#539ac946';
      const x = Math.random() * canvas.width;
      const y = Math.random() * canvas.height;
      context.fillRect(x, y, 2 + Math.random() * (pulsing ? 19 : 8), 1);
    }
  }

  function schedulePulse(time) {
    return settings.glitchFrequency > 0
      ? time + (650 + Math.random() * 700) / settings.glitchFrequency
      : Infinity;
  }

  function animate(time) {
    if (time >= nextPulse) {
      pulseEnd = time + 110;
      nextPulse = schedulePulse(time);
    }
    const pulsing = time < pulseEnd;
    wordmarkFrame.classList.toggle('is-distorted', pulsing);
    screen.classList.toggle('is-distorted', pulsing);
    const layer = screen.dataset.playing === 'true' ? layers[1] : layers[0];
    if (!layer.canvas.closest('[hidden]')) {
      layer.canvas.style.opacity = `calc(var(--noise-opacity) * ${.93 + .07 * Math.sin(time / 1800)})`;
      if (time - lastNoise >= 95) {
        drawNoise(layer, pulsing);
        lastNoise = time;
      }
    }
    frame = requestAnimationFrame(animate);
  }

  return {
    setReducedMotion(reduce) {
      cancelAnimationFrame(frame);
      screen.dataset.reducedMotion = String(reduce);
      wordmarkFrame.classList.remove('is-distorted');
      screen.classList.remove('is-distorted');
      for (const layer of layers) {
        layer.canvas.style.removeProperty('opacity');
        drawNoise(layer, false);
      }
      pulseEnd = 0;
      nextPulse = schedulePulse(performance.now());
      if (!reduce) frame = requestAnimationFrame(animate);
    },
  };
}



