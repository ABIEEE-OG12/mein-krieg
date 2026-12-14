import { ink, textAt } from './ui.js';

export function round(context, create) {
  const { config, ui, emit, next } = context;
  ui.begin(config.title, 'canvas', false);
  let elapsed = 0;
  let result = null;
  let remainingHold = 0;

  function finish(message, outcome, hold = .4) {
    if (result) return;
    result = message;
    remainingHold = hold;
    emit('SCENE_COMPLETE', { outcome, elapsed });
    ui.hints();
  }

  const scene = create(context, finish);
  return {
    action(action, device) {
      if (!result) scene.action?.(action, device);
      else if (action === 'confirm' && remainingHold <= 0) next();
    },
    update(dt, input) {
      if (result) {
        if (remainingHold > 0) {
          remainingHold -= dt;
          if (remainingHold <= 0) ui.hints('continue');
        }
        return;
      }
      elapsed = Math.min(config.duration, elapsed + dt);
      scene.update?.(dt, input, elapsed);
      if (!result && elapsed >= config.duration) scene.timeout();
    },
    draw() {
      const ctx = ui.draw;
      scene.draw(elapsed);
      textAt(ctx, String(Math.ceil(config.duration - elapsed)).padStart(2, '0'), 608, 30, ink.dim, 16, 'right');
      if (result && remainingHold <= 0) {
        ctx.fillStyle = '#000d';
        ctx.fillRect(0, 152, 640, 56);
        textAt(ctx, result, 320, 187, ink.blue, 19, 'center');
      }
    },
  };
}
