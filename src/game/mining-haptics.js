import { connectedGamepads } from '../input.js';
import { clamp } from './ui.js';

export function miningHaptics(config, emit, signal) {
  let target;
  const reported = new Set();

  function stop() {
    const actuator = target?.vibrationActuator;
    target = undefined;
    try {
      Promise.resolve(actuator?.reset?.()).catch(() => {});
    } catch {
      // Drivers may invalidate the actuator immediately on disconnect.
    }
  }

  window.addEventListener('gamepaddisconnected', ({ gamepad }) => {
    if (target?.index === gamepad.index && target?.id === gamepad.id) stop();
  }, { signal });

  function report(pad, error) {
    if (signal.aborted || reported.has(pad.id)) return;
    reported.add(pad.id);
    emit('MINING_HAPTIC_ERROR', { id: pad.id, reason: error.name });
  }

  return {
    pulse(finalHit) {
      const pads = connectedGamepads();
      const supportsRumble = pad => typeof pad.vibrationActuator?.playEffect === 'function';
      const pad = pads.find(p => p.index === target?.index && p.id === target?.id && supportsRumble(p))
        ?? pads.find(supportsRumble);
      if (!pad) return;
      target = pad;
      const gain = finalHit ? config.rumbleFinalBoost : 1;
      try {
        Promise.resolve(pad.vibrationActuator.playEffect('dual-rumble', {
          duration: config.rumbleDuration,
          strongMagnitude: clamp(config.rumbleStrong * gain, 0, 1),
          weakMagnitude: clamp(config.rumbleWeak * gain, 0, 1),
        })).catch(error => report(pad, error));
      } catch (error) {
        report(pad, error);
      }
    },
    stop,
  };
}
