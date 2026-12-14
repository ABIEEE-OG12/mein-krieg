import { inputSettings, sequence } from './config.js';
import { gameEvents } from './events.js';
import { motionCommands } from '../hardware/config.js';

const standardButtonNames = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu',
  'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'];

export function mountDevelopment({ game, hideTitle, hardware }) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ||
      new URLSearchParams(location.search).get('diagnostics') !== '1') return null;

  const panel = document.createElement('details');
  panel.id = 'development';
  panel.open = true;
  panel.innerHTML = `
    <summary>Development</summary>
    <pre id="pad-status"></pre>
    <label>Stick dead zone <input id="dead-zone" type="number" step=".05" min="0" max=".95"></label>
    <details id="hardware-diagnostics"><summary>Physical brain hardware</summary></details>
    <fieldset>
      <legend>Scenes</legend>
      <select id="scene-selector" aria-label="Scene"></select>
      <div>
        <button id="dev-jump" type="button">Jump</button>
        <button id="dev-restart" type="button">Restart</button>
        <button id="dev-skip" type="button">Skip</button>
      </div>
      <div id="scene-settings"></div>
    </fieldset>
    <span>Recent events</span>
    <ol id="event-log"></ol>`;
  document.body.append(panel);
  const get = (id) => panel.querySelector('#' + id);
  const selector = get('scene-selector');
  const log = get('event-log');
  const settings = get('scene-settings');
  mountHardwareControls(get('hardware-diagnostics'), hardware);
  selector.add(new Option('Title Screen', 'title'));
  for (const scene of sequence) {
    selector.add(new Option(scene.title, scene.id));
    if (scene.type === 'internal') {
      selector.add(new Option(scene.title + ' / Branch A', scene.id + ':reset'));
      selector.add(new Option(scene.title + ' / Branch B', scene.id + ':smoke'));
    }
    if (scene.type === 'survival') {
      for (const [phase, label] of Object.entries({ hit: 'Triggered mine', clear: 'Board cleared',
        blue: 'System failure', rain: 'Bomb rain / gameplay', bird: 'Bird study' })) {
        selector.add(new Option('Survival / ' + label, scene.id + ':' + phase));
      }
    }
    if (scene.type === 'aftermath') selector.add(new Option('Aftermath / Intrusive typography', scene.id + ':intrusion'));
    if (scene.type === 'final-sequence') {
      for (const [stage, label] of Object.entries({ preview:'Cube and pickaxe preview', beat:'Beat synchronization',
        break:'Cube destruction', emerge:'Dinosaur emergence', run:'Side scrolling', stairs:'Staircase and doorway',
        ending:'End credits' })) selector.add(new Option(label, scene.id + ':' + stage));
    }
  }
  const deadZone = get('dead-zone');
  deadZone.value = inputSettings.deadZone;
  deadZone.addEventListener('change', () => {
    if (deadZone.checkValidity() && deadZone.value !== '') inputSettings.deadZone = deadZone.valueAsNumber;
    else deadZone.value = inputSettings.deadZone;
  });

  function tuning() {
    const config = sequence.find((entry) => entry.id === selector.value.split(':')[0]);
    const birdRanges = { birdSize: [20,100], wingSpan: [.5,1.3], featherLength: [.5,1.4],
      featherDensity: [4,13], flapSpeed: [0,6], flapAmplitude: [0,.7], bodyProportions: [.65,1.35],
      dithering: [0,1], glow: [0,2], tilt: [0,.3] };
    settings.replaceChildren();
    for (const [name, value] of Object.entries(config ?? {})) {
      if (typeof value !== 'number') continue;
      if (selector.value === 'survival:bird' && !(name in birdRanges)) continue;
      const label = document.createElement('label');
      label.textContent = name.replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase());
      const input = document.createElement('input');
      input.dataset.setting = name;
      input.type = 'number';
      input.min = config.type === 'aftermath' || config.type === 'final-sequence'
        ? (name === 'beatOffset' || name === 'cubeYaw' ? -1 : 0)
        : (['decay', 'drift', 'shake', 'blackout'].includes(name) ? 0 : .001);
      input.step = 'any';
      if (name === 'bombCenterBias') {
        input.min = 0;
        input.max = 1;
      }
      if (config.type === 'survival' && name in birdRanges) {
        [input.min, input.max] = birdRanges[name];
        input.step = name === 'featherDensity' ? '1' : '.01';
      }
      input.value = value;
      input.addEventListener('change', () => {
        if (input.checkValidity() && input.value !== '') config[name] = input.valueAsNumber;
        else input.value = config[name];
      });
      label.append(input);
      settings.append(label);
    }
  }

  selector.addEventListener('change', tuning);
  get('dev-jump').addEventListener('click', () => {
    hardware.diagnosticRun();
    hideTitle();
    game.jumpTo(...selector.value.split(':'));
  });
  get('dev-restart').addEventListener('click', () => {
    if (!game.active) return;
    hardware.diagnosticRun();
    game.restart();
  });
  get('dev-skip').addEventListener('click', () => {
    if (!game.active) return;
    hardware.diagnosticRun();
    game.skip();
  });
  gameEvents.addEventListener('game-event', ({ detail }) => {
    if (detail.type === 'SCENE_ENTER') {
      const target = detail.sceneId + ':' + detail.data.branch;
      selector.value = Array.from(selector.options).some(option => option.value === target) ? target : detail.sceneId;
      tuning();
    }
    const entry = document.createElement('li');
    entry.dataset.event = detail.type;
    const payload = Object.keys(detail.data).length ? ' ' + JSON.stringify(detail.data) : '';
    entry.textContent = '[' + detail.sceneId + '] ' + detail.type + payload;
    log.prepend(entry);
    if (log.children.length > 100) log.lastElementChild.remove();
  });

  const status = get('pad-status');
  let lastRefresh = -Infinity;
  return (pads, device, time) => {
    if (time - lastRefresh < 80) return;
    lastRefresh = time;
    status.textContent = [
      'Last input: ' + device,
      pads.length ? 'Controller connected' : 'Controller disconnected',
      ...pads.map((pad) => {
        const axis = [...pad.axes].map((value) => value.toFixed(2));
        const names = pad.mapping === 'standard' ? standardButtonNames : [];
        const pressed = [...pad.buttons].flatMap((button, index) => button.pressed ? [names[index] ?? index] : []);
        return [
          pad.id,
          'Mapping: ' + (pad.mapping || 'unmapped'),
          'Haptics: ' + (typeof pad.vibrationActuator?.playEffect === 'function' ? 'available' : 'unavailable'),
          'Left X/Y: ' + axis.slice(0, 2).join(', ') + '   Right X/Y: ' + axis.slice(2, 4).join(', '),
          'Pressed: ' + (pressed.join(', ') || '—'),
        ].join('\n');
      }),
    ].join('\n');
  };
}

function mountHardwareControls(panel, hardware) {
  panel.insertAdjacentHTML('beforeend', `
    <fieldset>
      <label>Transport <select name="mode">
        <option value="disabled">Disabled</option><option value="dry">Dry Run</option>
        <option value="serial">USB Serial</option><option value="wifi">ESP32 Wi-Fi</option>
      </select></label>
      <label class="hardware-endpoint" hidden>WebSocket endpoint <input name="endpoint" type="text" spellcheck="false" autocomplete="off"></label>
      <div class="hardware-actions">
        <button type="button" name="connect" disabled>Connect</button>
        <button type="button" name="arm" disabled>Arm</button>
        <button type="button" name="stop" disabled>Stop</button>
        <button type="button" name="disconnect" disabled>Disconnect</button>
      </div>
      <label>Allow motion during diagnostic scenes <input name="allow-diagnostics" type="checkbox"></label>
      <label>Dry-run cue <select name="cue" disabled></select></label>
      <button type="button" name="test-cue" disabled>Test cue</button>
      <pre class="hardware-status" role="status"></pre>
      <pre class="hardware-error" role="alert" hidden></pre>
      <ol class="hardware-log" aria-label="Recent hardware commands"></ol>
    </fieldset>`);
  const find = (name) => panel.querySelector(`[name="${name}"]`);
  const mode = find('mode');
  const endpoint = find('endpoint');
  const connect = find('connect');
  const arm = find('arm');
  const stop = find('stop');
  const disconnect = find('disconnect');
  const cue = find('cue');
  const test = find('test-cue');
  const status = panel.querySelector('.hardware-status');
  const error = panel.querySelector('.hardware-error');
  const log = panel.querySelector('.hardware-log');
  for (const command of motionCommands) cue.add(new Option(command, command));
  mode.addEventListener('change', () => hardware.setMode(mode.value));
  endpoint.addEventListener('input', () => hardware.setEndpoint(endpoint.value));
  connect.addEventListener('click', hardware.connect);
  arm.addEventListener('click', hardware.arm);
  stop.addEventListener('click', hardware.stop);
  disconnect.addEventListener('click', hardware.disconnect);
  find('allow-diagnostics').addEventListener('change', event => hardware.setAllowDiagnostics(event.target.checked));
  test.addEventListener('click', () => hardware.test(cue.value));

  hardware.renderWith(snapshot => {
    const wifi = snapshot.mode === 'wifi';
    const physical = wifi || snapshot.mode === 'serial';
    const dry = snapshot.mode === 'dry';
    connect.disabled = !physical || snapshot.state !== 'disconnected';
    arm.disabled = !physical || snapshot.state !== 'ready';
    stop.disabled = !dry && !(physical && ['arming', 'armed'].includes(snapshot.state));
    disconnect.disabled = ['disconnected', 'closing'].includes(snapshot.state);
    endpoint.parentElement.hidden = !wifi;
    endpoint.disabled = snapshot.state !== 'disconnected';
    if (document.activeElement !== endpoint) endpoint.value = snapshot.endpoint;
    cue.disabled = test.disabled = !dry;
    status.textContent = `Connection: ${snapshot.state}\nArmed: ${snapshot.state === 'armed' ? 'yes' : 'no'}\nLatest event: ${snapshot.latestEvent ?? '—'}\nLatest outgoing command: ${snapshot.latestCommand ?? '—'}`;
    error.hidden = !snapshot.error;
    error.textContent = snapshot.error ?? '';
    log.replaceChildren(...snapshot.log.map(({ command, source, result, timing }) => {
      const entry = document.createElement('li');
      entry.dataset.command = command;
      entry.dataset.source = source;
      entry.textContent = `[${result}] ${command} · ${source}${timing ? ` ${JSON.stringify(timing)}` : ''}`;
      return entry;
    }));
  });
}
