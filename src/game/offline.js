import { round } from './round.js';
import { ink, polygon, textAt } from './ui.js';

export function offline(context) {
  return round(context, ({ config, ui, emit }, finish) => {
    const ground = 270;
    const runnerX = 106;
    let y = ground;
    let velocity = 0;
    let spawnAt = .9;
    const obstacles = [];
    ui.hints('jump');
    return {
      action(action, device) {
        const jump = action === 'action' || (action === 'confirm' && device === 'gamepad');
        if (!jump || y < ground || velocity !== 0) return;
        velocity = -config.jumpSpeed;
        emit('PLAYER_JUMP');
      },
      update(dt, input, elapsed) {
        if (y < ground || velocity < 0) {
          velocity += config.gravity * dt;
          y += velocity * dt;
          if (y >= ground) {
            y = ground;
            velocity = 0;
            emit('PLAYER_LAND');
          }
        }
        if (elapsed >= spawnAt) {
          obstacles.push({ x: 660, height: 18 + Math.round(Math.random() * 14) });
          spawnAt += config.spawnInterval * (.9 + .4 * Math.random());
        }
        for (const obstacle of obstacles) {
          obstacle.x -= config.speed * dt;
          if (Math.abs(obstacle.x - runnerX) < 21 && y > ground - obstacle.height + 2) {
            emit('PLAYER_COLLISION', { x: runnerX, y });
            finish('NO CONNECTION.', 'collision');
            return;
          }
        }
        while (obstacles.length && obstacles[0].x < -30) obstacles.shift();
      },
      timeout() { finish('CONTINUE ANYWAY.', 'survived'); },
      draw(elapsed) {
        const ctx = ui.draw;
        ctx.fillStyle = '#03080b';
        ctx.fillRect(0, 0, 640, 360);
        textAt(ctx, 'NO CONNECTION.', 22, 30);
        textAt(ctx, 'YOU MAY CONTINUE ANYWAY.', 22, 51, ink.dim, 12);
        ctx.fillStyle = '#587482';
        ctx.fillRect(0, ground, 640, 1);
        for (let i = 0; i < 30; i++) {
          const x = (i * 31 + Math.floor(elapsed * -config.speed) % 640 + 640) % 640;
          ctx.fillRect(x, ground + 5 + i % 5 * 3, 3 + i % 4, 1);
        }
        for (const { x, height } of obstacles) {
          polygon(ctx, [[x - 11, ground], [x - 4, ground - height + 6],
            [x + 3, ground - height], [x + 10, ground]], ink.dim);
        }
        const x = runnerX;
        polygon(ctx, [[x - 23, y - 19], [x - 10, y - 15], [x + 1, y - 20],
          [x + 4, y - 31], [x + 18, y - 30], [x + 21, y - 23],
          [x + 11, y - 22], [x + 10, y - 11], [x + 4, y - 7],
          [x - 6, y - 8], [x - 15, y - 12]], ink.white);
        ctx.fillStyle = ink.white;
        const step = y === ground ? (Math.floor(elapsed * 12) % 2) * 5 : 3;
        ctx.fillRect(x - 6, y - 9, 4, 5 + step);
        ctx.fillRect(x + 4, y - 10, 4, 10 - step);
        ctx.fillStyle = '#000';
        ctx.fillRect(x + 15, y - 28, 2, 2);
      },
    };
  });
}
