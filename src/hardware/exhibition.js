import { navigateOperatorPanel } from './operator-gamepad.js';

export function isExhibition() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
    new URLSearchParams(location.search).get('exhibition') === '1';
}

export function mountExhibition(hardware) {
  const panel = document.createElement('aside');
  panel.id = 'exhibition-hardware';
  panel.hidden = true;
  const root = panel.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { position: fixed; inset: 1rem 1rem auto auto; z-index: 10; }
      section { box-sizing: border-box; width: min(24rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem);
        overflow: auto; display: grid; gap: .75rem; padding: 1rem; border: 1px solid #526776;
        background: #080e14; color: #eef6ff; font: .9rem/1.4 system-ui, sans-serif; }
      header, .actions { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
      header { justify-content: space-between; }
      h2, p, dl, dd { margin: 0; }
      h2 { font-size: 1rem; }
      label { display: grid; gap: .25rem; }
      button, input { font: inherit; color: inherit; border: 1px solid #526776; background: #17232d; padding: .3rem .55rem; }
      button:not(:disabled) { cursor: pointer; }
      button:disabled { opacity: .45; }
      :is(button, input):focus { outline: 2px solid #eef6ff; outline-offset: 2px; }
      dl { display: grid; grid-template-columns: auto 1fr; gap: .2rem .75rem; }
      [role=alert] { color: #ffadad; overflow-wrap: anywhere; }
    </style>
    <section aria-labelledby="exhibition-heading">
      <header><h2 id="exhibition-heading">Physical brain</h2><button name="hide">Hide (Ctrl+Shift+H)</button></header>
      <p>D-pad Focus · A Confirm · B Hide</p>
      <label>ESP32 Wi-Fi endpoint <input name="endpoint" type="text" spellcheck="false" autocomplete="off"></label>
      <div class="actions">
        <button name="connect">Connect</button><button name="arm">Arm</button>
        <button name="stop">Stop</button><button name="disconnect">Disconnect</button>
      </div>
      <dl aria-live="polite"><dt>Connection</dt><dd id="connection"></dd><dt>Handshake</dt><dd id="handshake"></dd>
        <dt>Armed</dt><dd id="armed"></dd></dl>
      <p role="alert" hidden></p>
      <div><button name="fullscreen">Enter fullscreen</button></div>
    </section>`;
  document.body.append(panel);
  const find = name => root.querySelector(`[name="${name}"]`);
  const endpoint = find('endpoint');
  const connect = find('connect');
  const arm = find('arm');
  const stop = find('stop');
  const disconnect = find('disconnect');
  const hide = find('hide');
  const fullscreen = find('fullscreen');
  const error = root.querySelector('[role=alert]');
  let previousFocus;

  function close() {
    panel.hidden = true;
    previousFocus?.focus({ preventScroll: true });
  }

  function toggle() {
    if (!panel.hidden) {
      close();
      return;
    }
    previousFocus = document.activeElement;
    panel.hidden = false;
    hide.focus({ preventScroll: true });
  }

  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyH' || !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) toggle();
  });
  hide.addEventListener('click', toggle);
  endpoint.addEventListener('input', () => hardware.setEndpoint(endpoint.value));
  connect.addEventListener('click', hardware.connect);
  arm.addEventListener('click', hardware.arm);
  stop.addEventListener('click', hardware.stop);
  disconnect.addEventListener('click', hardware.disconnect);
  fullscreen.disabled = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', () => {
    const transition = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    transition.catch(() => {
      error.textContent = 'The browser declined fullscreen.';
      error.hidden = false;
    });
  });
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.textContent = active ? 'Exit fullscreen' : 'Enter fullscreen';
    // The browser can consume Escape to leave fullscreen before game input sees it.
    if (!active) hardware.stop();
  });

  hardware.setMode('wifi');
  hardware.renderWith(snapshot => {
    const { state } = snapshot;
    endpoint.disabled = connect.disabled = state !== 'disconnected';
    arm.disabled = state !== 'ready';
    stop.disabled = state !== 'arming' && state !== 'armed';
    disconnect.disabled = state === 'disconnected' || state === 'closing';
    if (root.activeElement !== endpoint) endpoint.value = snapshot.endpoint;
    root.getElementById('connection').textContent = state;
    root.getElementById('handshake').textContent = ['ready', 'arming', 'armed', 'stopping'].includes(state) ? 'Confirmed' : 'Pending';
    root.getElementById('armed').textContent = state === 'armed' ? 'Yes' : 'No';
    error.hidden = !snapshot.error;
    error.textContent = snapshot.error ?? '';
  });

  return {
    get isOpen() { return !panel.hidden; },
    handle(action, device) {
      if (action === 'operator-hardware') {
        toggle();
        return true;
      }
      if (panel.hidden) return false;
      if (action === 'menu') {
        close();
        return false;
      }
      if (device === 'gamepad') {
        if (action === 'back') close();
        else navigateOperatorPanel(root, action);
      }
      return true;
    },
  };
}

