const between = ([min, max]) => min + Math.random() * (max - min);

export function createTextGlitch(label, config) {
  const lead = config.resting[0];
  const unstable = document.createElement('span');
  unstable.className = 'text-glitch';
  const cell = document.createElement('span');
  cell.className = 'text-glitch-cell';
  const variants = [config.resting, config.alternate, ...config.corrupted];
  const longest = variants.reduce((a, b) => a.length >= b.length ? a : b);
  unstable.dataset.reserve = longest.slice(1);
  unstable.append(cell);
  label.replaceChildren(lead, unstable, config.suffix);
  let remaining = between(config.interval);
  let duration = 0;
  let active = false;
  let resolved = false;
  let noise = config.alternate;

  function render(word, corrupt = false) {
    const value = word.slice(1);
    if (cell.textContent !== value) cell.textContent = value;
    cell.classList.toggle('is-corrupt', corrupt);
  }
  cell.style.setProperty('--separation', config.separation + 'px');
  render(config.resting);
  return {
    update(dt, reduced) {
      if (resolved) return;
      if (reduced) {
        if (active) {
          active = false;
          remaining = between(config.interval);
          render(config.resting);
        }
        return;
      }
      remaining -= dt;
      if (!active && remaining <= 0) {
        active = true;
        remaining = duration = between(config.duration);
        noise = config.corrupted[Math.floor(Math.random() * config.corrupted.length)] ?? config.alternate;
        cell.style.setProperty('--displacement', (Math.random() < .5 ? -1 : 1) * config.displacement + 'px');
      } else if (active && remaining <= 0) {
        active = false;
        remaining = between(config.interval);
        render(config.resting);
      }
      if (active) {
        const progress = 1 - remaining / duration;
        render(progress < .22 || progress > .84 ? noise : config.alternate, true);
      }
    },
    resolve() {
      resolved = true;
      const ending = config.resolved.endsWith(config.suffix) ? config.resolved.slice(0, -config.suffix.length) : '';
      if (ending.startsWith(lead)) render(ending);
      else label.textContent = config.resolved;
    },
  };
}
