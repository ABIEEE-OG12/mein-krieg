import { createHaptics, createVoice, drawEye } from './awakening-media.js';
import { typewriter } from './narrative.js';
import { clamp } from './ui.js';

const fade = (elapsed, seconds) => seconds > 0 ? clamp(elapsed / seconds, 0, 1) : 1;

export function awakening({ config, ui, emit, next, music }) {
  ui.begin(config.title, 'awakening', true);
  const intro = ui.intro;
  const eye = intro.querySelector('.awakening-eye');
  const effects = eye.querySelector('#game-effects');
  const opening = intro.querySelector('.awakening-opening');
  const dialogueLayout = intro.querySelector('.awakening-dialogue');
  const bubble = intro.querySelector('.awakening-bubble');
  const line = bubble.querySelector('p');
  const answers = intro.querySelector('.awakening-answers');
  const yes = answers.querySelector('.awakening-yes');
  const no = answers.querySelector('.awakening-no');
  const openingWriter = typewriter({ text: opening }, emit);
  const dialogueWriter = typewriter({ text: line }, emit);
  const listeners = new AbortController();
  const haptics = createHaptics(config.haptics, emit);
  let phase = 'blackout';
  let elapsed = 0;
  let dialogue = 'see';
  let shown = false;
  let animationElapsed = 0;
  let revealedAt = null;

  opening.textContent = '';
  opening.dataset.typing = 'true';
  opening.style.opacity = '.68';
  eye.style.opacity = '0';
  bubble.hidden = true;
  hideAnswers();
  drawEye(eye.querySelector('.awakening-art'), config.eyeImage, listeners.signal).catch(() => {
    if (!listeners.signal.aborted) emit('AWAKENING_EYE_ERROR', { source: config.eyeImage });
  });

  function enter(state) {
    phase = state;
    elapsed = 0;
    intro.dataset.stage = state;
  }
  enter('blackout');

  const voice = createVoice(config.voice, emit, () => {
    if (phase !== 'hear') return;
    enter('hear-pause');
  });

  function hideAnswers() {
    answers.hidden = true;
    answers.style.opacity = '1';
    delete yes.dataset.acknowledged;
  }

  function showEye(question) {
    dialogue = question;
    shown = false;
    animationElapsed = 0;
    revealedAt = null;
    eye.style.opacity = '0';
    eye.append(effects);
    dialogueLayout.dataset.side = question === 'see' ? 'left' : 'right';
    bubble.querySelector('img').src = config.bubbles[question];
    bubble.hidden = true;
    hideAnswers();
    enter(question);
  }

  function hear() {
    bubble.hidden = true;
    hideAnswers();
    eye.style.opacity = '0';
    intro.prepend(effects);
    enter('hear');
    voice.play();
  }

  function confirm() {
    if (phase === 'opening' && !answers.hidden) {
      emit('AWAKENING_OPENING_CONFIRM');
      yes.dataset.acknowledged = '';
      if (elapsed >= config.openingDuration) enter('opening-out');
    } else if (phase === 'hear-ready') {
      emit('AWAKENING_HEAR_CONFIRM');
      voice.stop();
      showEye('feel');
    } else if (phase === dialogue && !answers.hidden) {
      emit(dialogue === 'see' ? 'AWAKENING_SEE_CONFIRM' : 'AWAKENING_FEEL_CONFIRM');
      yes.dataset.acknowledged = '';
      enter('acknowledge');
    }
  }

  function decline() {
    if (answers.hidden) return;
    if (phase === 'opening') {
      emit('AWAKENING_OPENING_DECLINE');
      hideAnswers();
      revealedAt = null;
      openingWriter.start(config.openingDecline, true);
    } else if (phase === 'hear-ready') {
      emit('AWAKENING_HEAR_DECLINE');
      hear();
    } else if (phase === dialogue) {
      emit(dialogue === 'see' ? 'AWAKENING_SEE_DECLINE' : 'AWAKENING_FEEL_DECLINE');
      if (dialogue === 'see') {
        hideAnswers();
        revealedAt = null;
        dialogueWriter.start(config.seeDecline, true);
      }
    }
  }

  yes.addEventListener('click', confirm, { signal: listeners.signal });
  no.addEventListener('click', decline, { signal: listeners.signal });

  return {
    action(action, device) {
      if (action === 'back' || (action === 'confirm' && device === 'keyboard' && document.activeElement === no)) {
        decline();
      } else if (action === 'confirm') confirm();
    },
    update(dt) {
      elapsed += dt;
      haptics.checkConnection();
      switch (phase) {
        case 'blackout':
          if (elapsed >= config.blackout) {
            openingWriter.start(config.opening, true);
            opening.style.opacity = '0';
            enter('opening');
          }
          break;
        case 'opening':
          opening.style.opacity = String(fade(elapsed, config.openingFadeIn));
          if (openingWriter.tick(dt, config.openingLetterTime) && elapsed >= config.openingFadeIn) {
            revealedAt ??= elapsed;
            if (elapsed >= revealedAt + config.openingAnswerDelay) answers.hidden = false;
          }
          if (elapsed >= config.openingDuration && yes.hasAttribute('data-acknowledged')) enter('opening-out');
          break;
        case 'opening-out':
          opening.style.opacity = answers.style.opacity = String(1 - fade(elapsed, config.openingFadeOut));
          if (elapsed >= config.openingFadeOut) {
            hideAnswers();
            music.setEnabled(false);
            enter('pre-eye-blackout');
          }
          break;
        case 'pre-eye-blackout':
          if (elapsed >= config.preEyeBlackout) showEye('see');
          break;
        case 'see':
        case 'feel':
          eye.style.opacity = String(fade(elapsed, config.eyeFadeIn));
          const hapticAt = config.eyeFadeIn + config.bubbleDelay - config.hapticLead;
          if (dialogue === 'feel' && elapsed >= hapticAt && elapsed - dt < hapticAt) haptics.pulse();
          if (elapsed >= config.eyeFadeIn + config.bubbleDelay && !shown) {
            shown = true;
            bubble.hidden = false;
            dialogueWriter.start(config[dialogue], true);
          }
          if (shown && answers.hidden) {
            animationElapsed += dt;
            bubble.style.opacity = String(fade(animationElapsed, config.bubbleFade));
            if (dialogueWriter.tick(dt, config.letterTime) && animationElapsed >= config.bubbleFade) {
              revealedAt ??= elapsed;
              if (elapsed >= revealedAt + config.answerDelay) answers.hidden = false;
            }
          }
          break;
        case 'acknowledge':
          if (elapsed >= config.acknowledge) enter('fade-out');
          break;
        case 'fade-out': {
          const opacity = String(1 - fade(elapsed, config.eyeFadeOut));
          eye.style.opacity = bubble.style.opacity = answers.style.opacity = opacity;
          if (elapsed >= config.eyeFadeOut) {
            if (dialogue === 'see') hear();
            else next();
          }
          break;
        }
        case 'hear':
          if (elapsed >= config.voiceTimeout + voice.duration) {
            voice.stop();
            emit('AWAKENING_AUDIO_TIMEOUT', { source: config.voice });
            enter('hear-pause');
          }
          break;
        case 'hear-pause':
          if (elapsed >= config.hearAnswerDelay) {
            enter('hear-ready');
            answers.hidden = false;
          }
          break;
      }
    },
    dispose() {
      listeners.abort();
      voice.dispose();
      haptics.dispose();
    },
  };
}
