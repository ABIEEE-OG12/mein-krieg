import { clamp } from './ui.js';

export function createMinefield(size, mineCount, random = Math.random) {
  size = clamp(Math.round(size), 2, 20);
  const cells = Array.from({ length: size * size }, () => ({ mine: false, number: 0, open: false, flag: false }));
  const mines = clamp(Math.round(mineCount), 1, cells.length - 1);
  let initialized = false;
  let remaining = cells.length - mines;
  let ended = false;

  function neighbors(i) {
    const x = i % size, y = Math.floor(i / size);
    const result = [];
    for (let row = Math.max(0,y-1); row <= Math.min(size-1,y+1); row++) {
      for (let col = Math.max(0,x-1); col <= Math.min(size-1,x+1); col++) {
        const n = row*size + col;
        if (n !== i) result.push(n);
      }
    }
    return result;
  }
  function seed(first) {
    const pool = cells.map((_, i) => i).filter(i => i !== first);
    for (let n = 0; n < mines; n++) {
      const j = n + Math.floor(random() * (pool.length - n));
      [pool[n], pool[j]] = [pool[j], pool[n]];
      cells[pool[n]].mine = true;
    }
    cells.forEach((cell, i) => { cell.number = neighbors(i).filter(n => cells[n].mine).length; });
    initialized = true;
  }
  return {
    size, cells,
    flag(i) {
      if (ended || cells[i].open) return false;
      cells[i].flag = !cells[i].flag;
      return true;
    },
    reveal(i) {
      if (ended || cells[i].flag || cells[i].open) return;
      if (!initialized) seed(i);
      if (cells[i].mine) {
        cells[i].open = ended = true;
        return 'hit';
      }
      const queue = [i];
      while (queue.length) {
        const n = queue.pop(), cell = cells[n];
        if (cell.open || cell.flag || cell.mine) continue;
        cell.open = true;
        remaining--;
        if (!cell.number) queue.push(...neighbors(n));
      }
      ended = remaining === 0;
      return ended ? 'clear' : 'safe';
    },
  };
}
