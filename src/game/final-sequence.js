import { clamp } from './ui.js';
import { lastWalk } from './last-walk.js';
import { miningHaptics } from './mining-haptics.js';

export function finalSequence({ config, ui, emit, next, branch }) {
  ui.begin(config.title, 'final-sequence', true);
  const screen = ui.root.closest('.screen');
  const root = document.createElement('div');
  root.className = 'final-sequence';
  root.innerHTML = `
    <canvas class="final-mine" aria-label="Robot cube and voxel pickaxe"></canvas>
    <canvas class="final-walk" aria-label="Pixel brain runner landscape" hidden></canvas>
    <div class="final-hint"></div>
    <button class="final-open" type="button" hidden></button>
    <video class="final-credits" playsinline hidden></video>
    <button class="final-media-action" type="button" hidden></button>
    <p class="final-status" role="status" hidden></p>`;
  ui.root.append(root);
  const canvas = root.querySelector('.final-mine');
  const ground = root.querySelector('.final-walk');
  const hint = root.querySelector('.final-hint');
  const openButton = root.querySelector('.final-open');
  const credits = root.querySelector('.final-credits');
  credits.volume = clamp(config.creditsVolume, 0, 1);
  const mediaButton = root.querySelector('.final-media-action');
  const status = root.querySelector('.final-status');
  const listeners = new AbortController(), { signal } = listeners;
  const haptics = miningHaptics(config, emit, signal);
  const walk = lastWalk(ground, config, emit);
  const track = new Audio(config.drum);
  ui.label(openButton, 'open');
  track.preload = 'auto';
  track.loop = true;
  track.volume = clamp(config.drumVolume, 0, 1);

  let phase, elapsed = 0, time = 0, hits = 0;
  let view, strike, passes = 0, lastAudio = 0;
  let returnTimer;
  let music = 'idle';
  const reduced = () => screen.dataset.reducedMotion === 'true';

  function enter(stage, controls) {
    phase = root.dataset.stage = stage;
    elapsed = 0;
    hint.hidden = !controls;
    openButton.hidden = stage !== 'open';
    hint.replaceChildren();
    if (controls) ui.label(hint, controls);
  }

  function startAudio() {
    if (music !== 'idle' && music !== 'blocked') return;
    music = 'loading';
    mediaButton.hidden = true;
    track.play().catch(error => {
      if (signal.aborted) return;
      music = error.name === 'NotAllowedError' ? 'blocked' : 'failed';
      if (music === 'blocked') revealMediaButton('Play drums');
      emit('MINING_AUDIO_ERROR', { reason: error.name });
    });
  }
  track.addEventListener('playing', () => { music = 'playing'; }, { signal });

  function audioClock() {
    const current = track.currentTime;
    if (Number.isFinite(track.duration) && current + track.duration / 2 < lastAudio) passes++;
    lastAudio = current;
    return passes * (Number.isFinite(track.duration) ? track.duration : 0) + current;
  }

  function beginStrike(audioTime) {
    const side = config.strikeSides[hits % config.strikeSides.length];
    const duration = track.duration;
    let target = null;
    if (music === 'playing' && Number.isFinite(duration) && duration > 0) {
      const first = audioTime + config.strikeLead;
      outer: for (let loop = passes; loop <= passes + 1; loop++) {
        for (const beat of config.beats) {
          const onset = loop * duration + beat + config.beatOffset;
          if (onset >= first) { target = onset; break outer; }
        }
      }
    }
    strike = { side, start: time, audioStart: audioTime, target, travel: 0, contact: false };
    emit('PICKAXE_SWING', { side, synced: target !== null, target });
  }

  function applyImpact(audioTime, synced) {
    strike.contact = true;
    strike.hitAt = time;
    strike.travel = 0;
    hits++;
    view?.damage(strike.side, hits);
    haptics.pulse(hits >= config.strikes);
    emit('PICKAXE_IMPACT_' + strike.side.toUpperCase(), {
      hits, synced, audioTime, target: strike.target,
      offsetMs: synced ? Math.round((audioTime - strike.target) * 1000) : null,
    });
    emit('CUBE_DAMAGE', { hits, required: config.strikes });
  }

  function updateStrike(audioTime) {
    if (!strike && (music === 'playing' || music === 'failed')) beginStrike(audioTime);
    if (!strike) return;
    if (strike.contact) {
      strike.travel = clamp((time - strike.hitAt) / Math.max(.01, config.strikeRebound), 0, 1);
      if (strike.travel >= 1) {
        strike = null;
        if (hits >= config.strikes) shatter();
      }
      return;
    }
    if (strike.target === null) {
      strike.travel = clamp((time - strike.start) / Math.max(.01, config.strikeLead), 0, 1);
      if (strike.travel >= 1) applyImpact(audioTime, false);
    } else {
      strike.travel = clamp((audioTime - strike.audioStart) / (strike.target - strike.audioStart), 0, 1);
      if (audioTime >= strike.target) applyImpact(audioTime, true);
    }
  }

  function shatter() {
    view?.shatter();
    haptics.stop();
    track.pause();
    emit('CUBE_BREAK', { hits });
    enter('break');
  }
  function emerge() {
    emit('DINOSAUR_EMERGE');
    ground.hidden = false;
    enter('emerge');
  }
  function endMining() {
    view?.dispose();
    view = null;
    canvas.hidden = true;
  }
  function running() {
    endMining();
    ground.hidden = false;
    emit('RUN_START');
    enter('run', 'jump');
  }
  function staircase() {
    endMining();
    ground.hidden = false;
    walk.beginStairs();
    prepareCredits();
    enter('stairs', 'move');
  }

  function revealMediaButton(label) {
    mediaButton.textContent = label;
    mediaButton.hidden = false;
  }
  function openDoor() {
    if (phase !== 'open') return;
    emit('DOOR_ENTER');
    enter('door');
  }
  function prepareCredits() {
    if (!credits.hasAttribute('src')) {
      credits.preload = 'auto';
      credits.src = config.credits;
    }
  }
  function startEnding() {
    ground.hidden = true;
    ui.root.style.setProperty('--final-static', '0');
    emit('GAME_END');
    enter('blackout');
  }
  async function playCredits() {
    prepareCredits();
    enter('credits-starting');
    mediaButton.hidden = true;
    try {
      await credits.play();
      if (signal.aborted || phase !== 'credits-starting') return;
      if (!credits.videoWidth) throw new Error('No decodable video track');
      credits.hidden = false;
      enter('credits');
      emit('CREDITS_START');
    } catch (error) {
      if (signal.aborted || phase !== 'credits-starting') return;
      if (error.name === 'NotAllowedError') {
        enter('credits-blocked');
        revealMediaButton('Play credits');
      } else {
        credits.pause();
        enter('credits-failed');
        revealMediaButton('Return to title');
        emit('CREDITS_ERROR', { reason: error.message });
      }
    }
  }
  openButton.addEventListener('click', openDoor, { signal });
  mediaButton.addEventListener('click', () => {
    if (music === 'blocked' && phase === 'mining') startAudio();
    else if (phase === 'credits-blocked') playCredits();
    else if (phase === 'credits-failed') next();
  }, { signal });
  credits.addEventListener('ended', () => {
    if (phase !== 'credits') return;
    credits.hidden = true;
    enter('credits-tail');
    emit('CREDITS_END');
    returnTimer = setTimeout(() => next('credits-completed'), config.creditsTail * 1000);
  }, { signal });
  credits.addEventListener('error', () => {
    if (phase !== 'credits') return;
    credits.hidden = true;
    enter('credits-failed');
    revealMediaButton('Return to title');
    emit('CREDITS_ERROR', { reason: credits.error?.message });
  }, { signal });

  const direct = ['run','emerge','stairs','ending'].includes(branch);
  if (direct) {
    canvas.hidden = true;
    ground.hidden = false;
    if (branch === 'stairs') {
      ui.root.style.setProperty('--final-static', '.28');
      emit('EXIT_ENVIRONMENT_ENTER');
      staircase();
    } else if (branch === 'ending') {
      startEnding();
    } else if (branch === 'emerge') emerge();
    else running();
  } else {
    enter('mining', 'mine');
    emit('MINING_START', { preview: branch === 'preview', beatTest: branch === 'beat' });
    import('./mining-view.js').then(module => module.miningView(canvas, config, signal)).then(created => {
      if (signal.aborted) { created?.dispose(); return; }
      view = created;
      if (branch === 'break') shatter();
    }).catch(error => {
      if (signal.aborted) return;
      view = null;
      status.hidden = false;
      status.textContent = '3D DISPLAY UNAVAILABLE.';
      canvas.hidden = true;
      emit('MINING_RENDER_ERROR', { message: error.message });
      if (branch === 'break') shatter();
    });
  }

  return {
    action(action, device) {
      if ((action === 'action' || action === 'confirm') && phase === 'open') { openDoor(); return; }
      if (!mediaButton.hidden && (action === 'action' || action === 'confirm')) { mediaButton.click(); return; }
      if (action !== 'action' && !(action === 'confirm' && device === 'gamepad')) return;
      if (phase === 'mining' && music === 'idle') {
        startAudio();
        hint.hidden = true;
        emit('MINING_PRESS', { device });
      } else if (phase === 'run') walk.jump();
    },
    update(dt, input) {
      time += dt;
      elapsed += dt;
      switch (phase) {
        case 'mining':
          if (view !== undefined) updateStrike(audioClock());
          break;
        case 'break':
          if (elapsed >= config.emergeAt) emerge();
          break;
        case 'emerge':
          if (elapsed >= config.burstDuration - config.emergeAt) {
            status.hidden = true;
            running();
          } else if (elapsed > (config.burstDuration - config.emergeAt) * .53) walk.run(dt, config.runSpeed * .35, false);
          break;
        case 'run':
          if (walk.run(dt)) {
            emit('EXIT_ENVIRONMENT_ENTER');
            ui.root.style.setProperty('--final-static', '.28');
            staircase();
          } else ui.root.style.setProperty('--final-static', String(walk.effectsStrength()));
          break;
        case 'stairs':
          if (walk.stairs(dt, input)) enter('open');
          break;
        case 'door':
          walk.advanceDoor(dt);
          if (elapsed >= config.doorWalk) startEnding();
          break;
        case 'blackout':
          if (elapsed >= config.creditsDelay) playCredits();
          break;
      }
      view?.update(dt, time, reduced(), strike, hits);
    },
    draw() {
      view?.draw();
      if (!ground.hidden) walk.draw(phase, elapsed, reduced());
    },
    dispose() {
      listeners.abort();
      clearTimeout(returnTimer);
      haptics.stop();
      track.pause();
      track.removeAttribute('src');
      track.load();
      credits.pause();
      credits.removeAttribute('src');
      credits.load();
      endMining();
      walk.dispose();
      ui.root.style.removeProperty('--final-static');
      root.remove();
    },
  };
}
