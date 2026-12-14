import { typewriter } from './narrative.js';
import { clamp } from './ui.js';

export function aftermath({ config, ui, emit, next, branch }) {
  ui.begin(config.title, 'aftermath', true);
  const root = document.createElement('div');
  root.className = 'aftermath';
  root.innerHTML = `
    <div class="aftermath-echo-field" aria-hidden="true"></div>
    <img class="aftermath-head" alt="">
    <p class="aftermath-left"></p>
    <div class="aftermath-right"><p></p><p></p></div>
    <div class="aftermath-signal" lang="ja" role="img" aria-label="不安の解消" hidden></div>`;
  ui.root.append(root);

  const screen = root.closest('.screen');
  const head = root.querySelector('.aftermath-head');
  const left = root.querySelector('.aftermath-left');
  const right = root.querySelector('.aftermath-right');
  const [rightOpening, hello] = right.children;
  const signal = root.querySelector('.aftermath-signal');
  const leftText = config.left.join('\n');
  const rightText = config.right.slice(0, -1).join('\n');
  const helloText = config.right.at(-1);
  const leftWriter = typewriter({ text: left }, emit);
  const rightWriter = typewriter({ text: rightOpening }, emit);
  const helloWriter = typewriter({ text: hello }, emit);
  const layers = [];

  function place(group, x, y, size) {
    group.style.setProperty('--group-x', x + '%');
    group.style.setProperty('--group-y', y + '%');
    group.style.setProperty('--group-size', size + 'vw');
  }

  head.src = config.head;
  place(head, config.headX, config.headY, config.headSize);
  place(left, config.leftX, config.leftY, config.leftSize);
  place(right, config.rightX, config.rightY, config.rightSize);
  root.style.setProperty('--aftermath-line-height', config.rightSize * 1.65 + 'vw');
  place(signal, config.signalX, config.signalY, config.signalSize);
  function signalImage(src, x, y, className) {
    const layer = document.createElement('img');
    layer.src = src;
    layer.alt = '';
    layer.className = className;
    layer.style.setProperty('--layer-x', x + '%');
    layer.style.setProperty('--layer-y', y + '%');
    signal.append(layer);
    return layer;
  }
  for (const [index, [src, x, y]] of [
    [config.japanese, -15, -82],
    [config.japaneseRed, -4, -32],
    [config.japanese, 7, 24],
    [config.japaneseRed, 16, 72],
  ].entries()) {
    const layer = signalImage(src, x, y, 'aftermath-glyph');
    layer.hidden = true;
    layer.style.setProperty('--layer-phase', -index * .036 + 's');
    layers.push(layer);
  }
  const echoField = root.querySelector('.aftermath-echo-field');
  const between = (min, max) => min + Math.random() * (max - min);
  const echoAreas = [
    [12, 38, 7, 21],
    [62, 91, 77, 94],
    [59, 91, 6, 21],
    [9, 42, 79, 95],
    [26, 75, 37, 65],
  ];
  const echoes = [
    [config.japanese, 33, 54, 90, 1],
    [config.japaneseRed, 69, 29, 0, 1],
    ...echoAreas.map(([minX, maxX, minY, maxY], i) => [
      i % 2 ? config.japaneseRed : config.japanese,
      between(minX, maxX), between(minY, maxY),
      90 * Math.floor(Math.random() * 4), Math.random() < .5 ? -1 : 1,
    ]),
  ].map(([src, x, y, turn, flip], i) => {
    const echo = document.createElement('img');
    echo.src = src;
    echo.alt = '';
    echo.hidden = true;
    echo.style.left = x + '%';
    echo.style.top = y + '%';
    echo.style.width = turn % 180 ? '96vh' : '85vw';
    echo.style.setProperty('--echo-turn', turn + 'deg');
    echo.style.setProperty('--echo-flip', flip);
    echo.style.setProperty('--echo-phase', -i * .045 + 's');
    echoField.append(echo);
    return echo;
  });

  let phase;
  let elapsed = 0;
  let line = 0;
  let visibleLayers = 0;
  let visibleEchoes = 0;
  let headMotion;
  let headBeat = 1;
  const echoStart = (layers.length - 1) * config.layerInterval + config.echoDelay;
  emit('AFTERMATH_ENTER');

  function enter(stage) {
    phase = root.dataset.phase = stage;
    elapsed = 0;
  }
  function typeRightLine() {
    rightWriter.start(rightText, true, 'word');
    enter('right');
  }
  function typeWithHead(writer, text, dt) {
    const before = text.textContent;
    const done = writer.tick(dt, config.wordTime);
    if (before !== text.textContent && screen.dataset.reducedMotion === 'false') {
      headBeat *= -1;
      headMotion?.cancel();
      headMotion = head.animate([
        { translate: '0 0', rotate: '0deg' },
        { translate: headBeat * 2.8 + 'px 2px', rotate: headBeat * 1.25 + 'deg', offset: .22 },
        { translate: -headBeat * 1.25 + 'px -1px', rotate: -headBeat * .55 + 'deg', offset: .53 },
        { translate: '0 0', rotate: '0deg' },
      ], { duration: 185, easing: 'ease-out' });
    }
    return done;
  }
  function interrupt() {
    signal.hidden = false;
    enter('intrusion');
    emit('INTRUSIVE_TEXT_START');
  }

  if (branch === 'intrusion') {
    left.textContent = leftText;
    rightOpening.textContent = rightText;
    hello.textContent = helloText;
    interrupt();
  } else enter('head');

  return {
    update(dt) {
      if (phase === 'head' && !head.complete) return;
      elapsed += dt;
      switch (phase) {
        case 'head':
          if (elapsed >= config.headLead) {
            leftWriter.start(leftText, true, 'word');
            emit('AFTERMATH_LEFT_TEXT_REVEAL');
            enter('left');
          }
          break;
        case 'left':
          if (typeWithHead(leftWriter, left, dt)) enter('right-delay');
          break;
        case 'right-delay':
          if (elapsed >= config.rightLead) typeRightLine();
          break;
        case 'right':
          {
            const done = typeWithHead(rightWriter, rightOpening, dt);
            const visibleLines = rightOpening.textContent.split('\n').length;
            while (line < visibleLines) {
              emit('AFTERMATH_RIGHT_LINE_REVEAL', { index: line, line: config.right[line] });
              line++;
            }
            if (done) enter('hello-pause');
          }
          break;
        case 'hello-pause':
          if (elapsed >= config.helloPause) {
            helloWriter.start(helloText, true, 'word');
            emit('AFTERMATH_RIGHT_LINE_REVEAL', { index: line, line: helloText });
            enter('hello');
          }
          break;
        case 'hello':
          if (typeWithHead(helloWriter, hello, dt)) enter('quiet-hold');
          break;
        case 'quiet-hold':
          if (elapsed >= config.quietHold) interrupt();
          break;
        case 'intrusion':
          while (visibleLayers < layers.length && elapsed >= visibleLayers * config.layerInterval) {
            layers[visibleLayers++].hidden = false;
          }
          while (visibleEchoes < echoes.length && elapsed >= echoStart + config.echoBeats[visibleEchoes]) {
            echoes[visibleEchoes++].hidden = false;
          }
          if (elapsed >= config.intrusionHold) enter('fade');
          break;
        case 'fade':
          root.style.opacity = 1 - (config.intrusionFade ? clamp(elapsed / config.intrusionFade, 0, 1) : 1);
          if (elapsed >= config.intrusionFade) {
            emit('INTRUSIVE_TEXT_END');
            next();
          }
          break;
      }
    },
    dispose() { headMotion?.cancel(); root.remove(); },
  };
}
