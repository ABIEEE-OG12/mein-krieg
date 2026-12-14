import { clamp, ink, textAt } from './ui.js';

const stairStart = 248;
const steps = 12;
const stepWidth = 18;
const stepHeight = 10;
const floor = 288;
const stairEnd = stairStart + steps * stepWidth;
const landing = floor - steps * stepHeight;
const doorX = 520;

export function exitScene({ config, ui, emit, next }) {
  ui.begin(config.title, 'canvas', false);
  ui.hints('move');
  let x = 85;
  let stairsReached = false;
  let doorReached = false;
  let inReach = false;
  return {
    action(action) {
      if (action !== 'confirm' || !inReach) return;
      emit('DOOR_OPEN', { x });
      next();
    },
    update(dt, { move }) {
      const climb = x >= stairStart - 12 && Math.abs(move.y) > Math.abs(move.x) ? -move.y : move.x;
      x = clamp(x + climb * config.speed * dt, 30, doorX);
      if (!stairsReached && x >= stairStart - 24) {
        stairsReached = true;
        emit('STAIRS_APPROACH', { x });
      }
      const near = Math.abs(x - doorX) < 24;
      if (near && !doorReached) {
        doorReached = true;
        emit('DOOR_REACHED', { x });
      }
      if (near !== inReach) {
        inReach = near;
        ui.hints('move', ...(near ? ['interact'] : []));
      }
    },
    draw() {
      const ctx = ui.draw;
      const y = floor - clamp(Math.floor((x - stairStart) / stepWidth) + 1, 0, steps) * stepHeight;
      ctx.fillStyle = '#000508';
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = '#20343e';
      ctx.fillRect(16, floor, stairStart - 16, 1);
      for (let step = 0; step < steps; step++) {
        const left = stairStart + step * stepWidth;
        const top = floor - (step + 1) * stepHeight;
        ctx.fillStyle = step % 2 ? '#14232b' : '#182932';
        ctx.fillRect(left, top, stepWidth, floor - top);
        ctx.fillStyle = '#526a76';
        ctx.fillRect(left, top, stepWidth, 1);
      }
      ctx.fillStyle = '#172a32';
      ctx.fillRect(stairEnd, landing, 112, floor - landing);
      ctx.fillStyle = '#526a76';
      ctx.fillRect(stairEnd, landing, 112, 1);
      ctx.save();
      ctx.shadowColor = inReach ? ink.blue : '#527989';
      ctx.shadowBlur = inReach ? 15 : 8;
      ctx.strokeStyle = inReach ? ink.blue : '#7b9ca8';
      ctx.strokeRect(doorX - 17.5, landing - 62.5, 35, 62);
      ctx.restore();
      ctx.fillStyle = '#a8d1de';
      ctx.fillRect(doorX + 9, landing - 30, 2, 3);
      ctx.fillStyle = ink.white;
      ctx.fillRect(Math.round(x - 3), y - 20, 6, 6);
      ctx.fillRect(Math.round(x - 4), y - 12, 8, 8);
      ctx.fillRect(Math.round(x - 3), y - 4, 2, 4);
      ctx.fillRect(Math.round(x + 1), y - 4, 2, 4);
      if (inReach) textAt(ctx, 'OPEN', doorX, landing - 77, ink.blue, 12, 'center');
    },
  };
}
