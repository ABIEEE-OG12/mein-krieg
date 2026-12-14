import { clamp } from './ui.js';

const height = 360;
const ground = 267;
const spriteWidth = 32;
const bodyHeight = 24;
const spriteHeight = 31;
const smooth = t => t * t * (3 - 2 * t);
const fraction = (n, d) => d > 0 ? clamp(n / d, 0, 1) : 1;
const mix = (a, b, t) => a + t * (b - a);

function brainFrames(image) {
  const sample = document.createElement('canvas');
  sample.width = spriteWidth;
  sample.height = bodyHeight;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  // Crop to the pink figure in the supplied 399 × 352 reference.
  ctx.drawImage(image, 46, 24, 306, 232, 1, 1, spriteWidth - 2, bodyHeight - 2);
  const pixels = ctx.getImageData(0, 0, spriteWidth, bodyHeight);
  const outline = [114, 28, 48, 255];
  const silhouette = new Uint8Array(spriteWidth * bodyHeight);
  for (let i = 0; i < silhouette.length; i++) {
    const [r, g, b] = pixels.data.subarray(i * 4, i * 4 + 3);
    silhouette[i] = r >= 30 && r >= g + 9 && r >= b + 3 ? 1 : 0;
  }
  for (let y = 0; y < bodyHeight; y++) {
    for (let x = 0; x < spriteWidth; x++) {
      const i = y * spriteWidth + x;
      if (silhouette[i]) {
        if (pixels.data[i * 4] < outline[0]) pixels.data.set(outline, i * 4);
      } else if ((x && silhouette[i - 1]) || (x + 1 < spriteWidth && silhouette[i + 1]) ||
        silhouette[i - spriteWidth] || silhouette[i + spriteWidth]) {
        pixels.data.set(outline, i * 4);
      } else pixels.data[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(pixels, 0, 0);

  return [0, 1, 2].map(pose => {
    const frame = document.createElement('canvas');
    frame.width = spriteWidth;
    frame.height = spriteHeight;
    const f = frame.getContext('2d');
    f.drawImage(sample, 0, 0);
    f.fillStyle = '#fff';
    for (const [i, x] of [13, 19].entries()) {
      const raised = pose === i + 1;
      const foot = raised ? 27 : 30;
      f.fillRect(x, 23, 2, foot - 23);
      f.fillRect(x, foot, raised ? 4 : 3, 1);
    }
    return frame;
  });
}

function coffeeSprites() {
  const cup = document.createElement('canvas');
  cup.width = 13;
  cup.height = 16;
  const ctx = cup.getContext('2d');
  ctx.fillStyle = '#f5f4ee';
  ctx.fillRect(2, 2, 9, 14);
  ctx.fillRect(1, 0, 11, 3);
  ctx.fillRect(0, 1, 13, 2);
  ctx.fillStyle = '#cdceca';
  ctx.fillRect(2, 3, 9, 1);
  ctx.fillRect(2, 12, 9, 1);
  ctx.fillStyle = '#ad9881';
  ctx.fillRect(1, 5, 11, 5);
  ctx.fillRect(2, 10, 9, 2);
  ctx.fillStyle = '#817264';
  for (let row = 0; row < 5; row++) {
    for (let column = row % 2; column < 9; column += 2) ctx.fillRect(2 + column, 6 + row, 1, 1);
  }

  const steam = document.createElement('canvas');
  steam.width = 4;
  steam.height = 8;
  const plume = steam.getContext('2d');
  plume.fillStyle = '#e6e8e6';
  plume.fillRect(0, 0, 1, 2);
  plume.fillRect(1, 1, 1, 3);
  plume.fillRect(2, 2, 2, 2);
  plume.fillRect(0, 3, 2, 3);
  plume.fillRect(1, 7, 1, 1);
  return { cup, steam };
}

function cloudPlate() {
  const cloud = document.createElement('canvas');
  cloud.width = 560;
  cloud.height = 315;
  const ctx = cloud.getContext('2d');
  // Soft, loosely layered bands follow the openness of the staircase reference.
  const patches = [[66,144,84,13,.23],[142,104,96,10,.22],[66,236,120,17,.32],[187,219,107,19,.23],
    [332,156,143,17,.29],[507,118,124,13,.22],[423,228,149,20,.34],[255,277,126,21,.26],
    [521,256,103,18,.27],[243,54,104,9,.14],[472,69,134,9,.22]];
  for (const [x, y, rx, ry, alpha] of patches) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, .08, 0, 0, 1);
    g.addColorStop(0, `rgba(244,249,255,${alpha})`);
    g.addColorStop(.55, `rgba(225,241,250,${alpha * .64})`);
    g.addColorStop(1, 'rgba(225,241,250,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  return cloud;
}

export function lastWalk(canvas, config, emit) {
  const ctx = canvas.getContext('2d');
  const clouds = cloudPlate();
  const coffee = coffeeSprites();
  const source = new Image();
  let frames;
  let disposed = false;
  source.src = config.runnerImage;
  source.decode().then(() => { if (!disposed) frames = brainFrames(source); })
    .catch(() => { if (!disposed) emit('DINOSAUR_ASSET_ERROR', { source: config.runnerImage }); });

  let width = 640;
  let distance = 0;
  let nextObstacle = config.firstObstacle;
  let obstacles = [];
  let steamingCup = Math.random() < .5;
  let y = ground, velocity = 0, stepTime = 0, stopped = 0;
  let stairX = 0, lastStep = 0, faceRight = true, stairMoving = false;
  const scale = config.runnerScale;
  const stairCount = Math.max(2, Math.round(config.stairSteps));
  const halfRunner = spriteWidth * scale / 2;
  const doorWaitX = stairs => stairs.end - halfRunner - 2;
  const staircase = () => {
    const start = width * .562, end = width * .873;
    const skyLeft = width * .467, skyTop = height * .325;
    const span = ground - skyTop;
    return { step: (width * .833 - start) / stairCount, end, start, skyLeft, skyTop, low: ground,
      high: ground - span * .51, doorWidth: Math.max(width * .037, halfRunner + 3), doorHeight: span * .33 };
  };
  const runnerX = () => width * .277;
  const stairFoot = () => staircase().start - 13;
  const cameraStop = () => config.travelDistance - stairFoot();
  const cameraLeft = () => Math.min(distance - runnerX(), cameraStop());
  const skyWorldX = () => cameraStop() + staircase().skyLeft;
  const lastObstacleX = () => skyWorldX() - config.clearApproach - 16;
  const jump = () => {
    if (y !== ground || velocity || stopped > 0) return;
    velocity = -config.jumpSpeed;
    emit('DINOSAUR_JUMP', { distance });
  };

  function drawRunner(x, feet, moving, opacity = 1, ghost = false) {
    if (!frames) return;
    const pose = moving ? 1 + Math.floor(stepTime * 10) % 2 : 0;
    const sprite = frames[pose];
    const w = sprite.width * scale;
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.translate(Math.round(x), Math.round(feet));
    if (!faceRight) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    const top = -sprite.height * scale;
    if (ghost) {
      ctx.globalAlpha *= .48;
      ctx.drawImage(sprite, -w / 2 - 5, top + 1, w, -top);
      ctx.globalAlpha /= .48;
    }
    ctx.drawImage(sprite, -w / 2, top, w, -top);
    ctx.restore();
  }

  function trail(opacity = 1, time = 0) {
    if (opacity <= 0) return;
    ctx.save(); ctx.globalAlpha = opacity;
    ctx.fillStyle = '#aebdc4';
    ctx.fillRect(0, ground, width, 1);
    ctx.fillStyle = '#5f6c70';
    const camera = cameraLeft();
    const first = Math.floor(camera / 37);
    for (let i = first, x = i * 37 - camera; x < width; i++, x += 37) {
      ctx.fillRect(Math.floor(x), ground + 4 + Math.abs(i % 4) * 3, 1 + Math.abs(i % 6), 1);
    }
    ctx.imageSmoothingEnabled = false;
    for (const o of obstacles) {
      if (o.x > lastObstacleX()) continue;
      const x = Math.round(o.x - camera);
      const top = ground - o.h;
      const cupWidth = o.h * .85;
      ctx.globalAlpha = opacity * (o.hit ? .45 : 1);
      ctx.drawImage(coffee.cup, Math.round(x - cupWidth / 2), top, cupWidth, o.h);
      if (o.steaming) {
        const step = (Math.floor(time * 6) + Math.floor(o.x / 17)) % 5;
        const steamHeight = Math.ceil(o.h * .42);
        ctx.globalAlpha *= .75 - step * .1;
        ctx.drawImage(coffee.steam, x - 3 + step % 2, top - steamHeight - 2 - step, steamHeight / 2, steamHeight);
      }
    }
    ctx.restore();
  }

  function skyline(offset = 0) {
    const s = staircase();
    ctx.save();
    ctx.translate(offset, 0);
    ctx.beginPath();
    ctx.rect(s.skyLeft, s.skyTop, width - s.skyLeft, ground - s.skyTop);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, s.skyTop, 0, ground);
    sky.addColorStop(0, '#437aa1');
    sky.addColorStop(.52, '#6c9bb6');
    sky.addColorStop(1, '#a9c3cc');
    ctx.fillStyle = sky;
    ctx.fillRect(s.skyLeft, s.skyTop, width - s.skyLeft, ground - s.skyTop);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(clouds, s.skyLeft, s.skyTop, width - s.skyLeft, ground - s.skyTop);
    ctx.beginPath();
    ctx.moveTo(s.start - 16, s.low);
    let x = s.start, level = s.low;
    ctx.lineTo(x, level);
    const rise = (s.low - s.high) / stairCount;
    for (let i = 0; i < stairCount; i++) {
      level -= rise;
      ctx.lineTo(x, level);
      x += s.step;
      ctx.lineTo(x, level);
    }
    const landing = s.end + s.doorWidth + 20;
    ctx.lineTo(landing, s.high);
    ctx.lineTo(landing, s.high + 27);
    ctx.lineTo(s.start - 16, s.low + 28);
    ctx.closePath();
    ctx.fillStyle = '#84afc4';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s.start - 16, s.low);
    x = s.start;
    level = s.low;
    ctx.lineTo(x, level);
    for (let i = 0; i < stairCount; i++) {
      level -= rise;
      ctx.lineTo(x, level);
      x += s.step;
      ctx.lineTo(x, level);
    }
    ctx.lineTo(landing, s.high);
    ctx.strokeStyle = '#eff9ff';
    ctx.lineWidth = .8;
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.fillRect(s.end, s.high - s.doorHeight, s.doorWidth, s.doorHeight);
    ctx.restore();
  }
  function stairFeet(x, stair) {
    const index = clamp(Math.floor((x - stair.start) / stair.step) + 1, 0, stairCount);
    return mix(stair.low, stair.high, index / stairCount);
  }
  function drawAtDoor(stair, x, feet, moving) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, stair.end, height);
    ctx.clip();
    drawRunner(x, feet, moving);
    ctx.restore();
  }
  function drawEntry(stair, progress) {
    const x = mix(doorWaitX(stair), stair.end + halfRunner + 2, progress);
    drawAtDoor(stair, x, stair.high, true);

    // Keep the sprite visible within the opening as it crosses the threshold,
    // then use the right jamb to occlude it as it moves deeper inside.
    const occlusion = smooth(clamp((progress - .48) / .52, 0, 1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(stair.end, stair.high - stair.doorHeight, stair.doorWidth * (1 - occlusion), stair.doorHeight);
    ctx.clip();
    drawRunner(x, stair.high, true, .87);
    ctx.restore();
  }
  function updateJump(dt) {
    if (velocity || y < ground) {
      velocity += config.gravity * dt;
      y += velocity * dt;
      if (y >= ground) {
        y = ground;
        velocity = 0;
        emit('DINOSAUR_LAND', { distance });
      }
    }
  }

  return {
    jump,
    advanceDoor(dt) { stepTime += dt; },
    effectsStrength() {
      return 1 - .72 * clamp((distance - skyWorldX() + width) / Math.max(1, width), 0, 1);
    },
    beginStairs() {
      y = ground;
      velocity = 0;
      distance = config.travelDistance;
      stairX = stairFoot();
    },
    run(dt, speed = config.runSpeed, generate = true) {
      if (stopped > 0) stopped = Math.max(0, stopped - dt);
      const dx = Math.min(Math.max(0, config.travelDistance - distance), speed * dt * (stopped ? .27 : 1));
      distance += dx;
      stepTime += dx / config.runSpeed;
      updateJump(dt);
      const spawnX = nextObstacle + 330;
      if (generate && distance >= nextObstacle && spawnX <= lastObstacleX()) {
        obstacles.push({ x: spawnX, h: 16 + Math.floor(Math.random() * 13), steaming: steamingCup, hit: false });
        steamingCup = !steamingCup;
        nextObstacle += config.obstacleGap * (.83 + Math.random() * .28);
      }
      obstacles = obstacles.filter(o => o.x > cameraLeft() - 32 && o.x <= lastObstacleX());
      if (generate) {
        for (const o of obstacles) {
          if (!o.hit && Math.abs(o.x - distance) < o.h * .425 + 5 && y > ground - o.h + 3) {
            o.hit = true;
            stopped = config.collisionPause;
            emit('OBSTACLE_COLLISION', { distance });
          }
        }
      }
      return distance >= config.travelDistance && y === ground;
    },
    stairs(dt, input) {
      const s = staircase();
      const {x,y} = input.move;
      const direction = Math.abs(x) >= Math.abs(y) ? x : -y;
      stairMoving = Math.abs(direction) >= .12;
      if (!stairMoving) return false;
      faceRight = direction > 0;
      const stop = doorWaitX(s);
      stairX = clamp(stairX + direction * config.stairSpeed * dt, s.start - 17, stop);
      stepTime += dt;
      const step = clamp(Math.floor((stairX - s.start) / s.step) + 1, 0, stairCount);
      if (step !== lastStep) {
        lastStep = step;
        emit('STAIR_STEP', { step, ascending: direction > 0 });
      }
      return stairX >= stop;
    },
    draw(stage, elapsed, reduced) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const previousWidth = width, previousStairs = staircase();
      width = height * w / h;
      if (stairX && width !== previousWidth) {
        const current = staircase();
        const progress = (stairX - previousStairs.start) / (previousStairs.end - previousStairs.start);
        stairX = mix(current.start, current.end, progress);
      }
      const density = Math.min(devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(w * density) || canvas.height !== Math.round(h * density)) {
        canvas.width = Math.round(w * density);
        canvas.height = Math.round(h * density);
      }
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (stage === 'emerge') {
        const t = smooth(fraction(elapsed, config.burstDuration - config.emergeAt));
        trail(t);
        drawRunner(mix(width * .5, runnerX(), t), mix(height * .53, ground, t), t > .55, Math.min(1, t * 4));
        return;
      }
      if (stage === 'run') {
        trail(1, reduced ? 0 : elapsed);
        const exitOffset = cameraStop() - cameraLeft();
        if (staircase().skyLeft + exitOffset < width) skyline(exitOffset);
        drawRunner(distance - cameraLeft(), y, !stopped && y === ground && distance < config.travelDistance,
          1, Boolean(stopped && !reduced));
        return;
      }
      trail();
      skyline();
      const s = staircase();
      if (stage === 'stairs') drawAtDoor(s, stairX, stairFeet(stairX, s), stairMoving);
      if (stage === 'open') drawRunner(doorWaitX(s), s.high, false);
      if (stage === 'door') {
        drawEntry(s, fraction(elapsed, config.doorWalk));
      }
    },
    dispose() { disposed = true; },
  };
}
