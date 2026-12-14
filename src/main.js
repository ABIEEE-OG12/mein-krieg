import { drawBackground } from './background.js';
import { mountCRT } from './crt.js';
import { mountInput } from './input.js';
import { mountMenu } from './menu.js';
import { createSceneManager } from './game/manager.js';
import { createLoopMusic } from './game/loop-music.js';
import { inputSettings } from './game/config.js';
import { mountDevelopment } from './game/dev.js';
import { gameEvents } from './game/events.js';
import { mountHardware } from './hardware/director.js';
import { isExhibition, mountExhibition } from './hardware/exhibition.js';

const byId = (id) => document.getElementById(id);
drawBackground(byId('apparition'));
const screen = document.querySelector('.screen');
const exhibition = isExhibition();
const hardware = mountHardware({ gameEvents, screen, exhibition });
const crt = mountCRT(screen, byId('wordmark'), byId('snow'), byId('awakening-snow'));
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const motionKey = 'mein-krieg:reduced-motion';
let motionOverride = null;
try {
  const saved = localStorage.getItem(motionKey);
  if (saved === 'true' || saved === 'false') motionOverride = saved === 'true';
} catch {
  // The terminal also runs in browser sessions where storage is unavailable.
}
const getMotion = () => motionOverride ?? motionPreference.matches;

const menu = mountMenu({
  titleView: byId('title-view'),
  subview: byId('subview'),
  heading: byId('view-title'),
  description: byId('view-description'),
  actions: byId('view-actions'),
  backHint: byId('back-hint'),
  start: () => game.start(),
  test: () => {
    hardware.diagnosticRun();
    game.jumpTo('mining');
  },
  getMotion,
  setMotion(reduced) {
    motionOverride = reduced;
    try {
      localStorage.setItem(motionKey, String(reduced));
    } catch {
      // The setting still applies in memory.
    }
    applyMotion();
  },
});

const music = createLoopMusic();
const game = createSceneManager({ root: byId('game'), screen, showTitle: menu.showTitle, music });
music.playTitle();
const diagnostics = exhibition ? null : mountDevelopment({ game, hideTitle: menu.hideTitle, hardware });
const operator = exhibition ? mountExhibition(hardware) : null;
const neutralInput = { held: new Set(), gamepadConfirm: false, move: { x: 0, y: 0 } };

function applyMotion() {
  crt.setReducedMotion(getMotion());
  menu.updateMotion();
}

motionPreference.addEventListener('change', applyMotion);
applyMotion();
mountInput({
  dispatch(action, device, code) {
    if (operator?.handle(action, device)) return;
    if (game.active) game.dispatch(action, device, code);
    else menu.dispatch(action);
    if (device === 'gamepad') music.resume();
  },
  setDevice: (device) => { screen.dataset.inputDevice = device; },
  frame: (time, input) => game.frame(time, operator?.isOpen && input ? neutralInput : input),
  diagnostics,
  operatorShortcut: exhibition,
  settings: inputSettings,
});
