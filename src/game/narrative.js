function art(canvas, kind) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const pixels = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = (x - width / 2) / 107;
      const py = (y - height / 2) / 40;
      const radius = Math.hypot(px * 2.7, py);
      const grain = ((x * 319 + y * 593 + x * y * 17) % 127) / 127;
      const inside = Math.abs(py) < .88 * (1 - px * px) && Math.abs(px) < 1;
      const value = kind === 'eye'
        ? (inside && radius > .3 ? (radius > .85 ? .9 : .34 + .38 * Math.sin(Math.atan2(py, px * 2.7) * 29)) : .045)
        : .26 + Math.sin(px * 21 + 4 * Math.cos(py * 8)) * .2 - Math.abs(py) * .17;
      const shade = value > grain ? 215 : 0;
      const offset = (y * width + x) * 4;
      pixels.data.set([shade, shade, shade, 255], offset);
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

export function typewriter(ui, emit) {
  let source = '';
  let nextIndex = 0;
  let starts = new Map();
  let elapsed = 0;
  let wordEnds = null;
  return {
    start(text, words = false, unit = 'character') {
      source = text;
      nextIndex = 0;
      elapsed = 0;
      starts = new Map(words ? [...source.matchAll(/\b[A-Za-z]+/g)].map((word) => [word.index, word[0].toUpperCase()]) : []);
      wordEnds = unit === 'word'
        ? [...source.matchAll(/\S+/g)].map(word => word.index + word[0].length)
        : null;
      if (wordEnds?.length) wordEnds[wordEnds.length - 1] = source.length;
      ui.text.textContent = '';
      ui.text.dataset.typing = 'true';
    },
    tick(dt, rate) {
      elapsed += dt;
      const step = 1 + Math.floor(elapsed / rate);
      const count = wordEnds ? (wordEnds[step - 1] ?? source.length) : Math.min(source.length, step);
      for (; nextIndex < count; nextIndex++) {
        if (starts.has(nextIndex)) emit('TEXT_WORD_REVEAL', { word: starts.get(nextIndex) });
      }
      const visible = source.slice(0, count);
      if (ui.text.textContent !== visible) ui.text.textContent = visible;
      ui.text.dataset.typing = String(count < source.length);
      return count === source.length;
    },
  };
}

function showImage(ui, image) {
  if (!image) return;
  if (image.src) {
    ui.imageFile.alt = image.alt ?? '';
    ui.imageFile.src = image.src;
    ui.imageFile.hidden = false;
    return;
  }
  art(ui.image, image);
  ui.image.hidden = false;
}

export function interlude({ config, ui, emit, next }) {
  ui.begin(config.title, 'narrative', true);
  showImage(ui, config.image);
  const writer = typewriter(ui, emit);
  writer.start(config.text, true);
  let ready = false;
  let hold = 0;
  let revealed = false;
  return {
    action(action) {
      if (ready && action === 'confirm') next();
    },
    update(dt) {
      if (ready) return;
      revealed ||= writer.tick(dt, config.letterTime);
      if (!revealed) return;
      hold += dt;
      if (hold < config.duration) return;
      ready = true;
      if (config.auto) next();
      else ui.choices(['continue', next]);
    },
  };
}

export function ending({ config, ui, emit, next }) {
  ui.begin(config.title, 'narrative', true);
  emit('GAME_END');
  let elapsed = 0;
  let ready = false;
  return {
    action(action) {
      if (ready && action === 'confirm') next();
    },
    update(dt) {
      if (ready) return;
      elapsed += dt;
      if (elapsed < config.blackout) return;
      ready = true;
      ui.text.textContent = config.text;
      ui.choices(['title', next]);
    },
  };
}
