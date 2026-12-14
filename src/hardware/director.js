import { hardwareConfig as config, motionCommands } from './config.js';
import { cues } from './cues.js';
import { createHardwareSession } from './session.js';
import { openSerial } from './serial.js';
import { openWebSocket } from './websocket.js';

const SILENCE = 'MODE SILENCE';
const quietEnding = new Set(['DOOR_ENTER', 'GAME_END', 'CREDITS_START']);
const channels = { serial: openSerial, wifi: openWebSocket };

export function mountHardware({ gameEvents, screen, exhibition = false }) {
  let mode = 'disabled';
  let endpoint = config.wifiEndpoint;
  let state = 'disconnected';
  let scene = 'title';
  let diagnostic = false;
  let allowDiagnostics = false;
  let sceneEnding = false;
  let rendered;
  let latestEvent;
  let latestCommand;
  let error;
  let handoff;
  let lastMiningHit = 0;
  let refreshQueued = false;
  const seen = new Map();
  const log = [];

  function refresh() {
    if (!rendered || refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(() => {
      refreshQueued = false;
      rendered({ mode, endpoint, state, latestEvent, latestCommand, error, log });
    });
  }

  function record(item, result) {
    if (result === 'Dry Run' || result === 'Sent') latestCommand = item.command;
    // Keep heartbeat traffic visible without evicting the scene cue history.
    if (item.command !== 'HEARTBEAT' || result !== 'Sent') {
      log.unshift({ ...item, result });
      log.length = Math.min(log.length, config.logLimit);
    }
    refresh();
  }

  function focused() { return !document.hidden && document.hasFocus(); }
  function canCue() {
    return mode === 'dry' || (Object.hasOwn(channels, mode) && state === 'armed' && focused() && (!diagnostic || allowDiagnostics));
  }

  function issue(item) {
    if (!canCue() || (sceneEnding && item.command !== SILENCE)) return;
    if (performance.now() >= item.expiresAt) { record(item, 'Expired'); return; }
    if (mode === 'dry') record(item, 'Dry Run');
    else transport.enqueue(item);
  }

  function makeItem(command, source, at = performance.now(), timing) {
    return { command, source, timing, expiresAt: at + (command.startsWith('HIT ') ? config.hitExpiryMs : config.modeExpiryMs) };
  }

  const transport = createHardwareSession({
    onState(next) {
      state = next;
      if (next === 'armed') {
        if (!canCue()) transport.stop('Arm canceled');
        else issue(makeItem(SILENCE, 'Armed'));
      }
      refresh();
    },
    onWrite: item => record(item, 'Sent'),
    onError(reason) { error = reason; refresh(); },
    onDrop: (item, reason) => record(item, reason),
  });

  function stop(reason, logDryRun = false) {
    handoff = undefined;
    transport.stop(reason);
    if (mode === 'dry' && logDryRun) record(makeItem('STOP', reason), 'Dry Run');
  }

  function handleLifecycle({ sceneId, type, data }) {
    transport.invalidate();
    if (type === 'SCENE_EXIT') {
      if (!handoff?.confirmed) handoff = undefined;
      scene = undefined;
      return;
    }
    scene = sceneId;
    sceneEnding = false;
    seen.clear();
    lastMiningHit = 0;
    if (handoff?.destination !== scene) handoff = undefined;
    if (data.branch) diagnosticRun();
    if (scene === 'title') {
      const keepArmed = exhibition && data.reason === 'credits-completed' && !diagnostic && state === 'armed' && canCue();
      diagnostic = false;
      if (keepArmed) issue(makeItem(SILENCE, 'Completed exhibition playthrough'));
      else stop('Return to title', true);
    } else issue(makeItem(SILENCE, `${scene} / SCENE_ENTER`));
  }

  function sourceFor({ sceneId, type }) { return `${sceneId} / ${type}`; }

  function onGameEvent({ detail }) {
    const { sceneId, type, data, at } = detail;
    if (type === 'SCENE_ENTER' || type === 'SCENE_EXIT') {
      if (mode !== 'disabled') latestEvent = sourceFor(detail);
      handleLifecycle(detail);
      refresh();
      return;
    }
    if (mode === 'disabled' || sceneId !== scene || !Object.hasOwn(cues, sceneId)) return;
    const table = cues[sceneId];
    if (!Object.hasOwn(table, type)) return;
    const entry = table[type];
    const cue = typeof entry === 'string' ? { command: entry } : entry;
    if (cue.when && !cue.when(data)) return;

    const timing = cue.miningImpact ? {
      hits: data.hits, synced: data.synced, audioTime: data.audioTime, target: data.target, offsetMs: data.offsetMs,
    } : undefined;
    const source = sourceFor(detail);
    latestEvent = timing ? `${source} ${JSON.stringify(timing)}` : source;
    refresh();
    if (scene === 'mining' && quietEnding.has(type)) sceneEnding = true;
    if (!canCue() || (sceneEnding && cue.command !== SILENCE)) return;

    const item = makeItem(cue.command, source, at, timing);
    if (cue.miningImpact) {
      if (!Number.isSafeInteger(data.hits) || data.hits <= lastMiningHit) return;
      lastMiningHit = data.hits;
    } else {
      const key = cue.onceAs ?? type;
      const previous = seen.get(key);
      if (previous !== undefined && (cue.repeatMs === undefined || at <= previous || at - previous < cue.repeatMs)) return;
      seen.set(key, at);
    }

    if (cue.carryTo) {
      // Survival exits in the same JavaScript turn as the collision. Carry
      // only its fresh, confirmed result into Aftermath outside exhibition mode.
      if (!exhibition) handoff = { item, destination: cue.carryTo, confirmed: false };
    } else {
      if (type === 'SURVIVAL_COMPLETE' && handoff) handoff.confirmed = data.outcome === 'collision';
      issue(item);
      if (type === 'AFTERMATH_ENTER' && handoff?.confirmed) {
        issue(handoff.item);
        handoff = undefined;
      }
    }
  }

  function diagnosticRun() {
    diagnostic = true;
    transport.invalidate();
    handoff = undefined;
    if (!allowDiagnostics) stop('Diagnostic scene');
  }

  gameEvents.addEventListener('game-event', onGameEvent);
  window.addEventListener('blur', () => stop('Window lost focus'));
  window.addEventListener('pagehide', () => stop('Page closed'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop('Page hidden'); });

  return {
    diagnosticRun,
    renderWith(render) { rendered = render; refresh(); },
    setMode(next) {
      if (next === mode || !['disabled', 'dry', 'serial', 'wifi'].includes(next)) return;
      handoff = undefined;
      if (Object.hasOwn(channels, mode)) void transport.disconnect();
      mode = next;
      latestEvent = latestCommand = error = undefined;
      log.length = 0;
      if (mode === 'dry') record(makeItem(SILENCE, `${scene ?? 'title'} / Dry Run enabled`), 'Dry Run');
      refresh();
    },
    setAllowDiagnostics(allowed) {
      allowDiagnostics = allowed;
      if (diagnostic && !allowed) stop('Diagnostic motion disabled');
    },
    setEndpoint(value) {
      if (state === 'disconnected') endpoint = value.trim();
    },
    connect() {
      if (!Object.hasOwn(channels, mode) || state !== 'disconnected') return;
      error = undefined;
      void transport.connect(channels[mode], endpoint);
      refresh();
    },
    arm() {
      if (!Object.hasOwn(channels, mode) || state !== 'ready') return;
      if (screen.dataset.playing === 'true' && diagnostic && !allowDiagnostics) {
        error = 'Enable diagnostic motion explicitly or start a regular game before arming.';
      } else if (focused()) {
        error = undefined;
        transport.arm();
      }
      refresh();
    },
    stop() { stop('Operator', true); },
    disconnect() { handoff = undefined; void transport.disconnect(); },
    test(command) {
      if (mode === 'dry' && motionCommands.includes(command)) record(makeItem(command, 'Manual test'), 'Dry Run');
    },
  };
}
