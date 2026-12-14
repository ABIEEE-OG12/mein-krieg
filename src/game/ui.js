const bindings = {
  move: ['Left stick / D-pad', 'Arrows / WASD', 'Move'],
  cell: ['✚', 'Arrows / WASD', 'Move'],
  reveal: ['A', 'Space', 'Reveal'],
  flag: ['X', 'F', 'Flag'],
  continue: ['A', 'Enter', 'Continue'],
  yes: ['A', 'Enter', 'Yes'],
  no: ['B', 'N', 'No'],
  connect: ['A', 'Space', 'Press repeatedly'],
  connectHold: ['A', 'Space', 'Hold to connect'],
  connectAssist: ['Y', 'H', 'Hold assist'],
  jump: ['A', 'Space', 'Jump'],
  mine: ['A', 'Space', 'Start'],
  open: ['A', 'Space', 'Open'],
  interact: ['A', 'Enter', 'Open'],
  title: ['A', 'Enter', 'Return to title'],
};

export function createGameUI(root) {
  const get = (id) => root.querySelector('#' + id);
  const heading = get('game-heading');
  const viewport = get('game-viewport');
  const canvas = get('game-canvas');
  const narrative = get('game-narrative');
  const image = get('game-image');
  const imageFile = get('game-image-file');
  const text = get('game-text');
  const choices = get('game-choices');
  const controls = get('game-controls');
  const intro = get('awakening');
  const internal = get('internal-response');
  const effects = get('game-effects');
  const draw = canvas.getContext('2d');

  function label(element, binding) {
    const [pad, keyboard, copy] = bindings[binding];
    for (const [kind, glyph] of [['game-pad', pad], ['game-keyboard', keyboard]]) {
      const key = document.createElement('kbd');
      key.className = kind;
      key.textContent = glyph;
      element.append(key);
    }
    element.append(copy);
  }

  return {
    draw, canvas, image, imageFile, text, intro, internal, root, label,
    begin(title, kind, cinematic) {
      root.hidden = false;
      root.dataset.cinematic = String(cinematic);
      heading.textContent = title;
      canvas.hidden = kind !== 'canvas';
      narrative.hidden = kind !== 'narrative';
      intro.hidden = kind !== 'awakening';
      internal.hidden = kind !== 'internal';
      (intro.hidden ? root : intro.querySelector('.awakening-eye')).append(effects);
      image.hidden = true;
      imageFile.hidden = true;
      imageFile.removeAttribute('src');
      text.textContent = '';
      delete text.dataset.typing;
      controls.replaceChildren();
      choices.replaceChildren();
      viewport.focus({ preventScroll: true });
    },
    setCinematic(on) { root.dataset.cinematic = String(on); },
    hints(...names) {
      controls.replaceChildren(...names.map((name) => {
        const span = document.createElement('span');
        label(span, name);
        return span;
      }));
    },
    choices(...entries) {
      choices.replaceChildren(...entries.map(([name, callback]) => {
        const button = document.createElement('button');
        button.type = 'button';
        label(button, name);
        button.addEventListener('click', callback);
        return button;
      }));
    },
    close() { root.hidden = true; },
  };
}

export const ink = { white: '#d6e5e9', blue: '#a1e8ff', dim: '#7998a6', red: '#d36161' };
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function textAt(ctx, text, x, y, color = ink.blue, size = 16, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = size + 'px monospace';
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

export function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}
