import { connectedGamepads } from '../input.js';

export async function drawEye(canvas, source, signal) {
  const image = new Image();
  image.src = source;
  await image.decode();
  if (signal.aborted) return;
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const luma = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
    pixels.data[i] = 210;
    pixels.data[i + 1] = 226;
    pixels.data[i + 2] = 235;
    pixels.data[i + 3] = Math.max(0, (luma - 24) * 1.55);
  }
  ctx.putImageData(pixels, 0, 0);
  // Bake the glow once so the full-screen fade only changes layer opacity.
  const phosphor = document.createElement('canvas');
  phosphor.width = canvas.width;
  phosphor.height = canvas.height;
  phosphor.getContext('2d').drawImage(canvas, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.filter = 'brightness(1.13) drop-shadow(0 0 3px #d8f2ffa0) drop-shadow(0 0 8px #b9e3ff48)';
  ctx.drawImage(phosphor, 0, 0);
  ctx.restore();
}

export function createVoice(source, emit, ready) {
  const audio = new Audio();
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let attempt = 0;
  let active = false;
  let started = false;

  audio.addEventListener('loadeddata', () => {
    emit('AWAKENING_AUDIO_LOADED', { source, duration: audio.duration });
  }, { once: true, ...options });
  audio.addEventListener('ended', () => {
    if (!active) return;
    active = false;
    emit('AWAKENING_AUDIO_ENDED');
    ready();
  }, options);
  audio.addEventListener('error', () => {
    emit('AWAKENING_AUDIO_ERROR', { source, code: audio.error?.code });
    if (!active) return;
    active = false;
    ready();
  }, options);
  audio.preload = 'auto';
  audio.src = source;

  function stop() {
    attempt++;
    active = false;
    audio.pause();
  }

  return {
    get duration() { return started && Number.isFinite(audio.duration) ? audio.duration : 0; },
    play() {
      if (active) return;
      active = true;
      started = false;
      audio.currentTime = 0;
      const token = ++attempt;
      audio.play().then(() => {
        if (token !== attempt || !active) return;
        started = true;
        emit('AWAKENING_AUDIO_PLAYING');
      }).catch((error) => {
        if (token !== attempt || !active) return;
        active = false;
        emit('AWAKENING_AUDIO_ERROR', { source, reason: error.name });
        ready();
      });
    },
    stop,
    dispose() {
      stop();
      listeners.abort();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}

export function createHaptics(settings, emit) {
  let attempted = false;
  let target = null;

  function stop(reason) {
    if (!target) return;
    const { actuator, id } = target;
    target = null;
    try {
      if (typeof actuator.reset === 'function') Promise.resolve(actuator.reset()).catch(() => {});
    } catch {
      // A disconnected controller may reject a reset synchronously.
    }
    if (reason) emit('AWAKENING_HAPTIC_RESULT', { id, success: false, reason });
  }

  function checkConnection() {
    if (target && !connectedGamepads().some((pad) => pad.index === target.index && pad.id === target.id)) {
      stop('disconnected');
    }
  }
  function disconnected({ gamepad }) {
    if (gamepad.index === target?.index) stop('disconnected');
  }
  window.addEventListener('gamepaddisconnected', disconnected);

  return {
    checkConnection,
    async pulse() {
      if (attempted) return;
      attempted = true;
      const pads = connectedGamepads();
      const pad = pads.find((item) => typeof item.vibrationActuator?.playEffect === 'function');
      if (!pad) {
        emit('AWAKENING_HAPTIC_UNAVAILABLE', { connected: pads.length > 0, id: pads[0]?.id });
        return;
      }
      const actuator = pad.vibrationActuator;
      const effect = { strongMagnitude: settings.strong, weakMagnitude: settings.weak };
      const current = { id: pad.id, index: pad.index, actuator };
      target = current;
      emit('AWAKENING_HAPTIC_TRIGGER', { id: pad.id });
      try {
        const first = await actuator.playEffect('dual-rumble', { ...effect, duration: settings.firstDuration });
        checkConnection();
        if (target !== current) return;
        const result = first === 'complete'
          ? await actuator.playEffect('dual-rumble', { ...effect, startDelay: settings.pause, duration: settings.secondDuration })
          : first;
        if (target !== current) return;
        emit('AWAKENING_HAPTIC_RESULT', { id: pad.id, success: result === 'complete', result });
        target = null;
      } catch (error) {
        if (target !== current) return;
        emit('AWAKENING_HAPTIC_RESULT', { id: pad.id, success: false, reason: error.name });
        stop();
      }
    },
    dispose() {
      stop('scene-exit');
      window.removeEventListener('gamepaddisconnected', disconnected);
    },
  };
}
