const keys = {
  ArrowUp: 'previous', KeyW: 'previous',
  ArrowDown: 'next', KeyS: 'next',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', Escape: 'menu', Space: 'action',
  KeyF: 'branch-a', KeyN: 'back', KeyH: 'assist',
};

const xboxButtons = { 0: 'confirm', 1: 'back', 2: 'flag', 3: 'assist', 9: 'menu', 12: 'previous', 13: 'next', 14: 'left', 15: 'right' };

function stickVector(axes, deadZone) {
  const x = axes[0] ?? 0;
  const y = axes[1] ?? 0;
  const length = Math.hypot(x, y);
  if (length <= deadZone) return { x: 0, y: 0 };
  const scale = (Math.min(1, length) - deadZone) / ((1 - deadZone) * length);
  return { x: x * scale, y: y * scale };
}

export function connectedGamepads() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter((pad) => pad && pad.connected !== false);
  } catch (error) {
    if (error.name !== 'SecurityError') throw error;
    return [];
  }
}

export function mountInput({ dispatch, setDevice, frame, diagnostics, settings, operatorShortcut }) {
  let device = 'gamepad';
  const keyboard = new Set();
  const controllers = new Map();

  function useDevice(next) {
    if (device === next) return;
    device = next;
    setDevice(device);
  }

  window.addEventListener('keydown', (event) => {
    const action = keys[event.code];
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (action !== 'menu' && event.target.closest?.('#development, #exhibition-hardware, input, select, textarea, [contenteditable=true]')) return;
    if (action || event.code === 'Tab') useDevice('keyboard');
    if (!action) return;
    event.preventDefault();
    if (event.repeat || keyboard.has(event.code)) return;
    keyboard.add(event.code);
    dispatch(action, 'keyboard', event.code);
  });
  window.addEventListener('keyup', (event) => keyboard.delete(event.code));
  window.addEventListener('blur', () => keyboard.clear());
  window.addEventListener('pointerdown', () => useDevice('mouse'));
  window.addEventListener('pointermove', (event) => {
    if (event.target.closest('button') && (event.movementX || event.movementY)) useDevice('mouse');
  });

  function poll(time) {
    const pads = connectedGamepads();
    const connected = new Set();
    const held = new Set([...keyboard].map((code) => keys[code]));
    let stick = { x: 0, y: 0 };
    let gamepadConfirm = false;
    const interactive = !document.hidden && document.hasFocus();

    for (const pad of pads) {
      if (pad.mapping !== 'standard') continue;
      connected.add(pad.index);
      const previous = controllers.get(pad.index);
      const last = previous?.id === pad.id ? previous : null;
      const vector = stickVector(pad.axes, settings.deadZone);
      if (Math.hypot(vector.x, vector.y) > Math.hypot(stick.x, stick.y)) stick = vector;

      const buttons = Object.entries(xboxButtons)
        .filter(([index]) => pad.buttons[index]?.pressed)
        .map(([, action]) => action);
      gamepadConfirm ||= buttons.includes('confirm');
      // Menu navigation uses a stronger threshold than continuous movement.
      const up = pad.axes[1] < -(last?.up ? .38 : .55);
      const down = pad.axes[1] > (last?.down ? .38 : .55);
      const edges = new Set(buttons);
      if (up) edges.add('previous');
      if (down) edges.add('next');
      for (const action of buttons) held.add(action);
      const stickMoved = Math.hypot(vector.x - (last?.vector.x ?? 0), vector.y - (last?.vector.y ?? 0)) > .08;
      if (interactive && stickMoved && (vector.x || vector.y)) useDevice('gamepad');
      const shortcut = operatorShortcut && pad.buttons[8]?.pressed && edges.has('menu');
      for (const action of edges) {
        if (interactive && !last?.edges.has(action) && (!shortcut || action === 'menu')) {
          useDevice('gamepad');
          dispatch(shortcut ? 'operator-hardware' : action, 'gamepad');
        }
      }
      controllers.set(pad.index, { id: pad.id, edges, up, down, vector });
    }
    for (const index of controllers.keys()) {
      if (!connected.has(index)) controllers.delete(index);
    }
    if (diagnostics) diagnostics(pads, device, time);

    const x = Number(held.has('right')) - Number(held.has('left'));
    const y = Number(held.has('next')) - Number(held.has('previous'));
    const length = Math.max(1, Math.hypot(x, y));
    frame(time, interactive ? {
      held,
      gamepadConfirm,
      move: x || y ? { x: x / length, y: y / length } : stick,
    } : null);
    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);
}
