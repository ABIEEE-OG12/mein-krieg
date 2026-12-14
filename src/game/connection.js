import { clamp } from './ui.js';

const mix = (from, to, t) => from + (to - from) * t;
const smooth = t => t * t * (3 - 2 * t);
const progressAt = (time, duration) => duration > 0 ? clamp(time / duration, 0, 1) : 1;

export function connection({ config, ui, emit, next, branch }) {
  ui.begin(config.title, 'connection', true);
  const root = document.createElement('div');
  root.className = 'connection-fragment';
  root.innerHTML = `
    <img class="connection-backdrop" alt="">
    <div class="connection-panel">
      <div class="connection-window"><div>01<span aria-hidden="true">─ □</span></div></div>
      <div class="connection-window"><div>02<span aria-hidden="true">─ □</span></div></div>
      <img class="connection-art connection-relic" alt="Relic">
      <img class="connection-art connection-head" alt="Head">
      <div class="connection-hud">
        <output class="connection-clock" aria-label="Seconds remaining"></output>
        <div class="connection-controls">
          <span class="connection-press"></span><span class="connection-hold" hidden></span>
          <progress max="1" value="0" aria-label="Connection strength"></progress>
          <button type="button" class="connection-assist" aria-pressed="false"></button>
        </div>
      </div>
      <div class="connection-timeout" hidden><p>SIGNAL LOST.</p><button type="button"></button></div>
    </div>`;
  ui.root.append(root);
  const find = selector => root.querySelector(selector);
  const screen = root.closest('.screen');
  const panel = find('.connection-panel');
  const background = find('.connection-backdrop');
  const hud = find('.connection-hud');
  const meter = find('progress');
  const clock = find('output');
  const pressHint = find('.connection-press');
  const holdHint = find('.connection-hold');
  const assist = find('.connection-assist');
  const timeout = find('.connection-timeout');
  const continueButton = timeout.querySelector('button');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };

  background.src = config.backdrop;
  background.style.objectPosition = `${config.backgroundX}% ${config.backgroundY}%`;
  panel.style.width = config.panelWidth * 100 + '%';
  panel.style.height = config.panelHeight * 100 + '%';
  ui.label(pressHint, 'connect');
  ui.label(holdHint, 'connectHold');
  ui.label(assist, 'connectAssist');
  ui.label(continueButton, 'continue');
  const frames = [...panel.querySelectorAll('.connection-window')];
  const units = [
    { side: -1, x: .24, y: .53, angle: -1, ratio: 215/133,
      src: config.relic, image: find('.connection-relic') },
    { side: 1, x: .76, y: .46, angle: 1, ratio: 228/237,
      src: config.head, image: find('.connection-head') },
  ];
  for (const [i, unit] of units.entries()) {
    unit.frame = frames[i];
    unit.image.src = unit.src;
    unit.driftX = 0;
    unit.driftY = 0;
    unit.turn = 0;
    unit.changeAt = 0;
  }

  let width = panel.clientWidth;
  let height = panel.clientHeight;
  const observer = new ResizeObserver(() => {
    width = panel.clientWidth;
    height = panel.clientHeight;
  });
  observer.observe(panel);
  const reduced = () => screen.dataset.reducedMotion === 'true';
  let phase;
  let timeInPhase = 0;
  let elapsed = 0;
  let progress = 0;
  let rate = 0;
  let totalPresses = 0;
  let telemetryAt = 0;
  let assistance = false;
  let startingPose = [];
  const recentPresses = [];

  function enter(stage) {
    phase = root.dataset.phase = stage;
    timeInPhase = 0;
  }

  function toggleAssist() {
    if (phase !== 'play') return;
    assistance = !assistance;
    assist.setAttribute('aria-pressed', String(assistance));
    pressHint.hidden = assistance;
    holdHint.hidden = !assistance;
  }
  assist.addEventListener('click', toggleAssist, options);
  continueButton.addEventListener('click', () => { if (phase === 'timeout') next(); }, options);

  function fail() {
    enter('timeout');
    hud.hidden = true;
    timeout.hidden = false;
    emit('CONNECTION_TIMEOUT', { progress, presses: totalPresses });
    emit('SCENE_COMPLETE', { outcome: 'timeout', elapsed });
  }

  function beginAlignment() {
    progress = 1;
    startingPose = units.map(({ x, y, angle }) => ({ x, y, angle }));
    enter('contact');
    hud.hidden = true;
    emit('CONNECTION_PROGRESS', { percent: 100, progress });
    emit('CONNECTION_SUCCESS', { presses: totalPresses, assisted: assistance });
    emit('RELIC_ALIGNMENT_START');
  }

  function completeAlignment() {
    enter('final');
    for (const unit of units) unit.frame.hidden = true;
    emit('RELIC_INSERTION_COMPLETE');
    emit('SCENE_COMPLETE', { outcome: 'success', elapsed });
  }

  function drift(dt) {
    const aspect = width / Math.max(1, height);
    const halfGap = mix(.263, config.windowWidth / 2 + .014, progress);
    const gap = units[1].x - units[0].x;
    const repel = Math.max(0, 2 * halfGap - gap) * config.repulsion * .38;
    const energy = mix(1, .58, progress);
    const wobble = reduced() ? 0 : config.jitter;
    const limitX = config.windowWidth / 2 + .025;
    const limitY = config.windowHeight / 2 + .024;
    for (const [index, unit] of units.entries()) {
      if (elapsed >= unit.changeAt) {
        const variation = () => 2 * Math.random() - 1;
        unit.driftX = variation() * .073;
        unit.driftY = variation() * .113;
        unit.turn = variation();
        unit.changeAt = elapsed + (.45 + Math.random() * .7) / Math.max(.25, config.driftSpeed / 2.6);
      }
      const ease = 1 - Math.exp(-config.driftSpeed * dt);
      const x = .5 + unit.side * (halfGap + repel) + unit.driftX * energy;
      const y = .49 - unit.side * .025 + unit.driftY * energy * Math.min(1.2, aspect / 1.5);
      unit.x = clamp(mix(unit.x, x, ease), limitX, 1 - limitX);
      unit.y = clamp(mix(unit.y, y, ease), limitY, 1 - limitY);
      unit.angle = mix(unit.angle, reduced() ? 0 : (unit.turn + Math.sin(elapsed * 2 + index) * .18) * config.rotation, ease);
      unit.nudgeX = wobble * Math.sin(elapsed * 47 + index * 4) * energy;
      unit.nudgeY = wobble * Math.sin(elapsed * 36 + index * 6) * energy;
    }
  }

  function play(dt, input) {
    elapsed += dt;
    while (recentPresses.length && elapsed - recentPresses[0] >= 1) recentPresses.shift();
    const held = input.held.has('action') || input.gamepadConfirm;
    const sample = assistance ? (held ? config.assistRate : 0) : recentPresses.length;
    rate = mix(rate, Math.min(config.maxRate, sample), 1 - Math.exp(-dt * 5));
    const late = smooth(clamp((progress - .58) / .42, 0, 1));
    const resistance = 1 + late * config.lateResistance;
    const force = (rate - config.rateThreshold) / Math.max(1, config.strongRate - config.rateThreshold);
    const gain = force > 0 ? config.progressGain * force / resistance : config.decay * Math.min(force * 1.6, -.14);
    progress = clamp(progress + gain * dt, 0, 1);
    meter.value = progress;
    const seconds = String(Math.ceil(Math.max(0, config.duration - elapsed))).padStart(2, '0');
    if (clock.textContent !== seconds) clock.textContent = seconds;
    drift(dt);
    if (progress >= 1) {
      beginAlignment();
      return;
    }
    if (elapsed >= config.duration) {
      fail();
      return;
    }
    if (elapsed >= telemetryAt) {
      telemetryAt = elapsed + .25;
      emit('CONNECTION_RATE_UPDATE', { rate, assisted: assistance });
      emit('CONNECTION_PROGRESS', { percent: Math.floor(progress * 100), progress });
      emit('CONNECTION_RESISTANCE', { resistance });
    }
  }

  function contactPoint(unit) {
    return { x: .5 + unit.side * config.windowWidth / 2, y: .49, angle: 0 };
  }

  function place(element, x, y, angle, size) {
    element.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${angle}deg)`;
    element.style.width = size + 'px';
  }

  function pictureWidth(unit) {
    return Math.min(width * config.windowWidth * .86, height * config.windowHeight * .83 * unit.ratio);
  }

  function finalPose(unit, index) {
    const size = Math.min(width * (index ? config.finalHeadSize : config.finalRelicSize), height * .76 * unit.ratio);
    const angle = index ? config.finalHeadRotation : config.finalRelicRotation;
    const radians = angle * Math.PI / 180;
    const dx = ((index ? config.headAnchorX : config.relicAnchorX) - .5) * size;
    const dy = ((index ? config.headAnchorY : config.relicAnchorY) - .5) * size / unit.ratio;
    return {
      x: width * config.contactX - dx * Math.cos(radians) + dy * Math.sin(radians),
      y: height * config.contactY - dx * Math.sin(radians) - dy * Math.cos(radians), angle, size,
    };
  }

  function drawUnit(unit, index) {
    let { x, y, angle } = unit;
    let jx = unit.nudgeX ?? 0, jy = unit.nudgeY ?? 0;
    let insertion = 0;
    if (phase === 'contact') {
      const t = smooth(progressAt(timeInPhase, config.contactDuration));
      const from = startingPose[index];
      const to = contactPoint(unit);
      x = mix(from.x, to.x, t);
      y = mix(from.y, to.y, t);
      angle = mix(from.angle, 0, t);
      jx *= 1 - t;
      jy *= 1 - t;
    } else if (phase === 'insert' || phase === 'final') {
      ({ x, y, angle } = contactPoint(unit));
      insertion = phase === 'final' ? 1 : smooth(progressAt(timeInPhase, config.insertionDuration));
      jx = jy = 0;
    }
    x = x * width + jx;
    y = y * height + jy;
    const target = finalPose(unit, index);
    const titleOffset = Math.min(13, height * .028);
    if (!unit.frame.hidden) {
      place(unit.frame, x, y, angle, width * config.windowWidth);
      unit.frame.style.height = height * config.windowHeight + 'px';
      unit.frame.style.opacity = 1 - insertion;
    }
    place(unit.image, mix(x, target.x, insertion), mix(y + titleOffset, target.y, insertion),
      mix(angle, target.angle, insertion), mix(pictureWidth(unit), target.size, insertion));
  }

  root.style.opacity = '0';
  enter('reveal');
  clock.textContent = String(Math.ceil(config.duration)).padStart(2, '0');
  emit('CONNECTION_START');
  if (branch) {
    root.style.opacity = '1';
    if (branch === 'final') beginAlignment();
    else if (branch === 'timeout') fail();
  }
  return {
    action(action, device) {
      if (phase === 'timeout') {
        if (action === 'confirm') next();
        return;
      }
      if (phase !== 'play') return;
      if (action === 'assist') toggleAssist();
      if (action !== 'action' && !(action === 'confirm' && device === 'gamepad')) return;
      recentPresses.push(elapsed);
      totalPresses++;
      emit('CONNECTION_PRESS', { progress, presses: totalPresses, device });
    },
    update(dt, input) {
      timeInPhase += dt;
      if (phase === 'reveal') {
        root.style.opacity = progressAt(timeInPhase, config.reveal);
        if (timeInPhase >= config.reveal) enter('play');
      } else if (phase === 'play') play(dt, input);
      else if (phase === 'contact' && timeInPhase >= config.contactDuration) enter('insert');
      else if (phase === 'insert' && timeInPhase >= config.insertionDuration) completeAlignment();
      else if (phase === 'final' && timeInPhase >= config.finalHold) next();
    },
    draw() { units.forEach(drawUnit); },
    dispose() {
      listeners.abort();
      observer.disconnect();
      root.remove();
      emit('CONNECTION_SCENE_EXIT');
    },
  };
}
