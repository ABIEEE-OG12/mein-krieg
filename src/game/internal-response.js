import { typewriter } from './narrative.js';
import { createTextGlitch } from './text-glitch.js';
import { clamp } from './ui.js';

function image(src, className = '') {
  const element = new Image();
  element.className = className;
  element.alt = '';
  element.src = src;
  return element;
}

function makeWindow(title, content) {
  const frame = document.createElement('div');
  frame.className = 'memory-window';
  const bar = document.createElement('div');
  bar.className = 'memory-window-bar';
  bar.textContent = title;
  const icons = document.createElement('span');
  icons.setAttribute('aria-hidden', 'true');
  icons.className = 'memory-window-glyphs';
  bar.append(icons);
  const viewport = document.createElement('div');
  viewport.className = 'memory-window-viewport';
  viewport.append(content);
  frame.append(bar, viewport);
  return frame;
}

function place(prop, settings) {
  prop.style.setProperty('--prop-x', settings.x);
  prop.style.setProperty('--prop-y', settings.y);
  prop.style.setProperty('--prop-width', settings.width);
}

export function internalResponse({ config, ui, emit, next, branch, music }) {
  ui.begin(config.title, 'internal', true);
  const root = ui.internal;
  const game = root.parentElement;
  root.innerHTML = `
    <div class="memory-stage">
      <div class="memory-copy">
        <p class="memory-text"></p>
        <div class="memory-choices"></div>
      </div>
    </div>
    <div class="memory-smoke" hidden>
      <div class="memory-windows"></div>
      <div class="memory-video-prompt"></div>
    </div>`;
  const stage = root.querySelector('.memory-stage');
  const copy = root.querySelector('.memory-copy');
  const text = root.querySelector('.memory-text');
  const choices = root.querySelector('.memory-choices');
  const smoke = root.querySelector('.memory-smoke');
  const windows = root.querySelector('.memory-windows');
  const videoPrompt = root.querySelector('.memory-video-prompt');
  const brain = image(config.image, 'memory-art');
  const hammer = image(config.hammer.image, 'memory-prop memory-hammer');
  const finger = image(config.finger.image, 'memory-prop memory-finger');
  place(hammer, config.hammer);
  place(finger, config.finger);
  hammer.style.transformOrigin = config.hammer.pivot;
  hammer.hidden = finger.hidden = true;
  stage.prepend(brain, hammer, finger);
  copy.style.setProperty('--memory-text-top', config.textTop);
  windows.style.setProperty('--memory-window-width', config.windowWidth);
  windows.style.setProperty('--memory-window-gap', config.windowGap);

  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.src = config.video;
  const track = new Audio(config.resetTrack);
  track.preload = 'auto';
  track.volume = clamp(config.resetVolume, 0, 1);
  const cigaretteStrip = document.createElement('div');
  cigaretteStrip.className = 'memory-cigarettes';
  const cigaretteFrames = config.cigarettes.map(({ src, width, offset }) => {
    const frame = image(src);
    frame.style.width = width / config.cigarettes[0].width * 100 + '%';
    frame.style.right = offset[0] / config.cigarettes[0].width * 100 + '%';
    frame.style.top = 'calc(50% + ' + offset[1] / config.cigarettes[0].width * 100 + 'cqw)';
    frame.hidden = true;
    cigaretteStrip.append(frame);
    return frame;
  });
  const preloaded = Promise.allSettled(cigaretteFrames.map((frame) => frame.decode()));
  windows.append(makeWindow(config.windowTitles[0], video), makeWindow(config.windowTitles[1], cigaretteStrip));

  const listeners = new AbortController();
  const { signal } = listeners;
  const writer = typewriter({ text }, emit);
  const reduced = () => root.closest('.screen').dataset.reducedMotion === 'true';
  let state;
  let elapsed;
  let revealedAt = null;
  let activeChoice;
  let glitch;
  let frameIndex = -1;
  let impacted = false;
  let fingerShown = false;
  let trackRequested = false;
  let playingTrack = false;

  function setScreenLevel(level) {
    root.style.opacity = level;
    game.style.setProperty('--memory-effects-level', level);
  }

  function enter(nextState) {
    state = root.dataset.stage = nextState;
    elapsed = 0;
  }
  function button(where, pad, keyboard, title, action) {
    const control = document.createElement('button');
    control.type = 'button';
    for (const [kind, glyph] of [['game-pad', pad], ['game-keyboard', keyboard]]) {
      const kbd = document.createElement('kbd');
      kbd.className = kind;
      kbd.textContent = glyph;
      control.append(kbd);
    }
    const label = document.createElement('span');
    label.textContent = title;
    control.append(label);
    where.append(control);
    control.addEventListener('click', action, { signal });
    return { control, label };
  }
  function offer() {
    if (state !== 'intro-ready' && state !== 'intro') return;
    enter('choice');
    text.hidden = true;
    choices.replaceChildren();
    const first = button(choices, 'A', 'F', config.glitch.resting + config.glitch.suffix, chooseReset);
    first.control.setAttribute('aria-label', config.glitch.resting + config.glitch.suffix);
    glitch = createTextGlitch(first.label, config.glitch);
    activeChoice = first.control;
    button(choices, 'B', 'S', config.choiceB, chooseSmoke);
  }
  function chooseReset() {
    if (state !== 'choice') return;
    music.setEnabled(false);
    glitch.resolve();
    activeChoice.setAttribute('aria-label', config.glitch.resolved);
    enter('resolve');
  }
  function startReset() {
    choices.replaceChildren();
    hammer.hidden = false;
    emit('BRAIN_RESET_START');
    enter('reset');
  }
  function playResetTrack() {
    trackRequested = true;
    track.play().then(() => {
      if (signal.aborted || state !== 'reset') return;
      playingTrack = true;
      emit('BRAIN_RESET_AUDIO_START');
    }).catch((error) => {
      if (!signal.aborted) emit('BRAIN_RESET_AUDIO_ERROR', { reason: error.name });
    });
  }
  function completeBranch(event) {
    emit(event);
    track.pause();
    enter('branch-fade');
  }
  function showEnding() {
    smoke.hidden = true;
    brain.hidden = hammer.hidden = finger.hidden = true;
    text.hidden = false;
    text.dataset.typing = 'false';
    text.textContent = 'Good choice.';
    root.style.opacity = '1';
    copy.style.opacity = '0';
    enter('good-in');
  }
  function showFrame(index) {
    if (index < 0 || index === frameIndex) return;
    if (frameIndex >= 0) cigaretteFrames[frameIndex].hidden = true;
    cigaretteFrames[index].hidden = false;
    frameIndex = index;
    emit('CIGARETTE_FRAME_' + String(index + 1).padStart(2, '0'));
  }
  async function playVideo() {
    if (!['smoke-loading', 'video-blocked'].includes(state)) return;
    videoPrompt.replaceChildren();
    enter('video-starting');
    try {
      await video.play();
      if (signal.aborted || state !== 'video-starting') return;
      if (!video.videoWidth) {
        failVideo('no-decodable-video-track');
        return;
      }
      emit('LIGHTER_VIDEO_START');
      enter('smoke');
      showFrame(0);
    } catch (error) {
      if (signal.aborted || state !== 'video-starting') return;
      if (error.name === 'NotAllowedError') {
        enter('video-blocked');
        button(videoPrompt, 'A', 'Enter', 'Play video', playVideo);
      } else failVideo(error.name);
    }
  }
  function failVideo(reason) {
    if (!['smoke-loading', 'video-starting', 'video-blocked', 'smoke'].includes(state)) return;
    video.pause();
    emit('LIGHTER_VIDEO_ERROR', { source: config.video, reason });
    completeBranch('SMOKE_BREAK_COMPLETE');
  }
  async function chooseSmoke() {
    if (state !== 'choice') return;
    music.setEnabled(false);
    choices.replaceChildren();
    smoke.hidden = false;
    emit('SMOKE_BREAK_START');
    enter('smoke-loading');
    const frames = await preloaded;
    if (signal.aborted) return;
    frames.forEach((result, index) => {
      if (result.status === 'rejected') emit('CIGARETTE_FRAME_ERROR', { source: config.cigarettes[index].src });
    });
    playVideo();
  }

  video.addEventListener('error', () => failVideo(video.error?.code), { signal });
  video.addEventListener('ended', () => {
    if (state !== 'smoke') return;
    emit('LIGHTER_VIDEO_END');
    showFrame(cigaretteFrames.length - 1);
    enter('smoke-hold');
  }, { signal });

  if (branch === 'reset' || branch === 'smoke') {
    setScreenLevel(1);
    enter('intro');
    offer();
    if (branch === 'reset') chooseReset();
    if (branch === 'smoke') chooseSmoke();
  } else {
    setScreenLevel(0);
    enter(branch === 'intro' ? 'entry-in' : 'entry-black');
  }

  return {
    action(action, device, code) {
      if (state === 'choice') {
        if (action === 'branch-a' || (action === 'confirm' && (device !== 'keyboard' || document.activeElement !== choices.lastElementChild))) chooseReset();
        else if ((action === 'back' && device === 'gamepad') || code === 'KeyS' || action === 'confirm') chooseSmoke();
      } else if (action === 'confirm') {
        if (state === 'intro-ready') offer();
        if (state === 'video-blocked') playVideo();
        if (state === 'good-ready') next();
      }
    },
    update(dt) {
      elapsed += dt;
      switch (state) {
        case 'entry-black':
          if (elapsed >= config.entryBlackout) enter('entry-in');
          break;
        case 'entry-in':
          setScreenLevel(clamp(elapsed / config.entryFade, 0, 1));
          if (elapsed >= config.entryFade) {
            writer.start(config.text, true);
            enter('intro');
            music.setEnabled(true);
          }
          break;
        case 'intro': {
          if (writer.tick(dt, config.letterTime)) revealedAt ??= elapsed;
          if (revealedAt !== null && elapsed - revealedAt >= config.duration) {
            enter('intro-ready');
            button(choices, 'A', 'Enter', 'Continue', offer);
          }
          break;
        }
        case 'choice': glitch.update(dt, reduced()); break;
        case 'resolve':
          if (elapsed >= config.resolveHold) startReset();
          break;
        case 'reset': {
          const impactAt = config.hammer.duration;
          const hammerSettledAt = impactAt + config.impactDuration;
          const angle = elapsed < impactAt ? config.hammer.raised :
            elapsed < hammerSettledAt ? config.hammer.strike : config.hammer.settle;
          hammer.style.setProperty('--hammer-angle', (reduced() ? config.hammer.settle : angle) + 'deg');
          if (!impacted && elapsed >= impactAt) {
            impacted = true;
            emit('BRAIN_RESET_IMPACT');
          }
          if (!trackRequested && elapsed >= hammerSettledAt) playResetTrack();
          if (!reduced() && playingTrack && !track.paused) {
            const now = track.currentTime;
            const beat = config.resetBeats.findLast((time) => time <= now);
            const age = now - (beat ?? -1);
            const offset = age < .18 ? Math.sin(age * 105) * (1 - age / .18) * 4 : 0;
            brain.style.setProperty('--beat-x', offset + 'px');
          } else brain.style.removeProperty('--beat-x');
          if (!fingerShown && elapsed >= config.finger.reveal) {
            fingerShown = true;
            finger.hidden = false;
            emit('FINGER_REVEAL');
          }
          const minimum = Math.max(hammerSettledAt, config.finger.reveal) + config.resetHold;
          const trackLimit = hammerSettledAt + (Number.isFinite(track.duration) ? track.duration : 0) + 1;
          if (elapsed >= minimum && (!playingTrack || track.ended || elapsed >= trackLimit)) {
            completeBranch('BRAIN_RESET_COMPLETE');
          }
          break;
        }
        case 'smoke':
          if (video.currentTime >= config.cigaretteMotionStart) {
            const progress = (video.currentTime - config.cigaretteMotionStart) /
              Math.max(.001, video.duration - config.cigaretteMotionStart);
            showFrame(config.cigaretteThresholds.findLastIndex((threshold) => threshold <= progress));
          }
          break;
        case 'smoke-hold':
          if (elapsed >= config.smokeHold) completeBranch('SMOKE_BREAK_COMPLETE');
          break;
        case 'branch-fade':
          setScreenLevel(1 - clamp(elapsed / config.windowFade, 0, 1));
          if (elapsed >= config.windowFade) enter('ending-black');
          break;
        case 'ending-black':
          if (elapsed >= config.endingBlackout) showEnding();
          break;
        case 'good-in':
          copy.style.opacity = clamp(elapsed / config.endingFade, 0, 1);
          if (elapsed >= config.endingFade) enter('good');
          break;
        case 'good':
          if (elapsed >= config.endingDelay) {
            enter('good-ready');
            button(choices, 'A', 'Enter', 'Continue', next);
          }
          break;
      }
    },
    dispose() {
      listeners.abort();
      video.pause();
      video.removeAttribute('src');
      video.load();
      track.pause();
      track.removeAttribute('src');
      track.load();
      root.style.removeProperty('opacity');
      game.style.removeProperty('--memory-effects-level');
      root.replaceChildren();
    },
  };
}
