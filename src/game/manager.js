import { sequence } from './config.js';
import { emit } from './events.js';
import { createGameUI } from './ui.js';
import { awakening } from './awakening.js';
import { interlude } from './narrative.js';
import { survival } from './survival.js';
import { internalResponse } from './internal-response.js';
import { aftermath } from './aftermath.js';
import { finalSequence } from './final-sequence.js';

const create = { awakening, internal: internalResponse, interlude, survival, aftermath, 'final-sequence': finalSequence };

export function createSceneManager({ root, screen, showTitle, music }) {
  const ui = createGameUI(root);
  let index = -1;
  let scene = null;
  let previousTime = null;
  let generation = 0;
  let entryBranch;

  function goTo(nextIndex, branch, reason) {
    scene?.dispose?.();
    if (index >= 0) emit(sequence[index].id, 'SCENE_EXIT');
    const token = ++generation;
    entryBranch = ['survival','aftermath','final-sequence'].includes(sequence[nextIndex]?.type) ? branch : undefined;
    previousTime = null;
    index = sequence[nextIndex] ? nextIndex : -1;
    scene = null;
    screen.dataset.playing = String(index >= 0);
    if (index < 0) {
      music.playTitle();
      ui.close();
      showTitle();
      emit('title', 'SCENE_ENTER', { reason: reason ?? 'aborted' });
      return;
    }
    const config = sequence[index];
    music.setEnabled(config.type === 'awakening');
    emit(config.id, 'SCENE_ENTER', branch ? { branch } : {});
    scene = create[config.type]({
      config,
      ui,
      music,
      branch,
      emit: (type, data) => emit(config.id, type, data),
      next: (reason) => {
        if (generation === token) goTo(nextIndex + 1, undefined, reason);
      },
    });
    scene.draw?.();
  }

  return {
    get active() { return index >= 0; },
    start() {
      emit('title', 'SCENE_EXIT');
      goTo(0);
    },
    jumpTo(id, branch) {
      const target = sequence.findIndex((entry) => entry.id === id);
      if (index < 0 && target >= 0) emit('title', 'SCENE_EXIT');
      goTo(target, branch);
    },
    restart() { if (index >= 0) goTo(index, entryBranch); },
    skip() { if (index >= 0) goTo(index + 1); },
    dispatch(action, device, code) {
      if (action === 'menu') goTo(-1, undefined, 'manual-exit');
      else scene?.action?.(action, device, code);
    },
    frame(time, input) {
      const dt = previousTime === null ? 0 : Math.min((time - previousTime) / 1000, .05);
      previousTime = time;
      if (input) scene?.update?.(dt, input);
      scene?.draw?.();
    },
  };
}
