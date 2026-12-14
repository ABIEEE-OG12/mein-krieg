export function terminalLines(output, lines, [min, max], onLine) {
  let index = 0, wait = 0;
  return {
    get count() { return index; },
    update(dt) {
      wait -= dt;
      while (index < lines.length && wait <= 0) {
        output.append(document.createTextNode((index ? '\n' : '') + lines[index]));
        onLine(index, lines[index]);
        index++;
        wait += Math.max(.01, min + Math.random() * (max - min));
      }
    },
  };
}
