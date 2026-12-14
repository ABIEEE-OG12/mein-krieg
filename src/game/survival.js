import { clamp } from './ui.js';
import { createMinefield } from './minefield.js';
import { createBirdRenderer } from './bird.js';
import { terminalLines } from './terminal-lines.js';

const directions = { previous: [0,-1], next: [0,1], left: [-1,0], right: [1,0] };
const pct = value => value * 100 + '%';

export function survival({ config, ui, emit, next, branch }) {
  ui.begin(config.title, 'survival', true);
  const root = document.createElement('div');
  root.className = 'survival-fragment';
  root.innerHTML = `
    <div class="survival-laptop">
      <img class="survival-case" width="330" height="344" alt="Portable computer">
      <div class="survival-display">
        <div class="mine-grid" role="group" aria-label="Minesweeper"></div>
        <span class="mine-status" hidden>No errors detected.</span>
      </div>
      <div class="survival-keys"></div>
    </div>
    <div class="survival-terminal" hidden>
      <div class="survival-terminal-clip">
        <div class="survival-terminal-feed"><pre></pre></div>
      </div>
    </div>
    <canvas class="survival-field" aria-label="Survival playfield" hidden></canvas>
    <div class="survival-hud" hidden>KEEP MOVING.</div>
    <div class="survival-move" hidden></div>`;
  ui.root.append(root);
  const find = sel => root.querySelector(sel);
  const laptop = find('.survival-laptop'), display = find('.survival-display'), grid = find('.mine-grid');
  const terminal = find('.survival-terminal'), canvas = find('canvas'), ctx = canvas.getContext('2d');
  const terminalFeed = find('.survival-terminal-feed'), terminalText = terminalFeed.firstElementChild;
  const hud = find('.survival-hud');
  const moveHint = find('.survival-move');
  ui.label(moveHint,'move');
  const listeners = new AbortController(), options = {signal:listeners.signal};
  const board = createMinefield(config.boardSize, config.mineCount);
  const drawBird = createBirdRenderer();
  const bombArt = new Image();
  const bombSprite = document.createElement('canvas');
  bombArt.onload = () => {
    // Downsample the large transparent collage once, before the per-frame draws.
    bombSprite.height = Math.ceil(config.bombHeight * 3);
    bombSprite.width = Math.round(bombSprite.height * bombArt.naturalWidth / bombArt.naturalHeight);
    const context = bombSprite.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bombArt, 0, 0, bombSprite.width, bombSprite.height);
  };
  bombArt.src = config.bomb;
  find('.survival-case').src = config.computer.src;
  function position(node, x,y,width,height) {
    Object.assign(node.style,{left:pct(x), top:pct(y), width:pct(width)});
    if (height !== undefined) node.style.height=pct(height);
  }
  position(laptop,config.computer.x,config.computer.y,config.computer.width);
  position(display,...config.computer.opening);
  position(terminal,config.blue.x,config.blue.y,config.blue.width,config.blue.height);
  terminal.style.backgroundColor=config.blue.color;
  terminalFeed.style.setProperty('--bsod-scroll-duration',config.blue.scrollDuration+'s');
  for (const name of ['cell','reveal','flag']) {
    const hint=document.createElement('span');
    ui.label(hint,name);
    if (name === 'cell') {
      const cross = document.querySelector('.gamepad-keys svg').cloneNode(true);
      hint.querySelector('.game-pad').replaceChildren(cross);
    }
    find('.survival-keys').append(hint);
  }
  grid.style.setProperty('--mine-size',board.size);
  let selected = Math.floor(board.size/2)*(board.size+1);
  let phase, elapsed, repeatDirection='', repeatWait=0, spawnWait=0, moving=false;
  let lines, width=640, clock=0, tilt=0, birdActive=false;
  const height=360, bird={x:0,y:0}, bombs=[];
  // Include the tail and phosphor fringe when deciding whether the bird has left.
  const birdClearance = config.birdSize * .36 + 3;
  const cells=board.cells.map((_,i)=>{
    const tile=document.createElement('button');
    tile.type='button';
    tile.addEventListener('click',()=>{if(phase==='board'){select(i); reveal(i);}},options);
    tile.addEventListener('contextmenu',e=>{
      e.preventDefault();
      if(phase==='board'){select(i); flag();}
    },options);
    grid.append(tile);
    return tile;
  });
  function paintBoard() {
    board.cells.forEach((cell,i)=>{
      const tile=cells[i];
      tile.textContent=cell.flag?'⚑':cell.open?(cell.mine?'✹':cell.number||''):'';
      tile.dataset.open=cell.open;
      tile.dataset.cursor=i===selected;
      tile.tabIndex=i===selected?0:-1;
      tile.setAttribute('aria-label',`Row ${1+Math.floor(i/board.size)}, column ${1+i%board.size}: ${cell.flag?'flagged':cell.open?(cell.mine?'mine':cell.number):'covered'}`);
    });
  }
  function select(i) {
    if(i===selected)return;
    cells[selected].dataset.cursor=false;
    cells[selected].tabIndex=-1;
    selected=i;
    cells[i].dataset.cursor=true;
    cells[i].tabIndex=0;
    emit('MINESWEEPER_CURSOR_MOVE',{cell:i});
  }
  function move(direction) {
    const [dx,dy]=directions[direction], n=board.size;
    select(clamp(Math.floor(selected/n)+dy,0,n-1)*n+clamp(selected%n+dx,0,n-1));
  }
  function enter(state) {
    root.dataset.phase=phase=state;
    elapsed=0;
  }
  function boardFinished(status) {
    enter(status);
    find('.mine-status').hidden=status!=='clear';
    emit(status==='hit'?'MINESWEEPER_MINE_HIT':'MINESWEEPER_COMPLETE',{cell:selected});
  }
  function reveal(i) {
    const status=board.reveal(i);
    if(!status)return;
    emit('MINESWEEPER_CELL_REVEAL',{cell:i,status});
    paintBoard();
    if(status!=='safe')boardFinished(status);
  }
  function flag() {
    if(board.flag(selected)){
      emit('MINESWEEPER_FLAG',{cell:selected,flagged:board.cells[selected].flag});
      paintBoard();
    }
  }
  function blue() {
    enter('blue');
    laptop.hidden=true;
    terminal.hidden=false;
    emit('SYSTEM_FAILURE');
    emit('BSOD_APPEAR');
    lines=terminalLines(terminalText,config.blue.lines,config.blue.interval,(index,line)=>emit('BSOD_LINE_REVEAL',{index,line}));
  }
  function updateTerminal(dt) {
    if (!lines || lines.count >= config.blue.lines.length) return;
    lines.update(dt);
    if (lines.count === config.blue.lines.length) {
      const copy = terminalText.cloneNode(true);
      copy.setAttribute('aria-hidden','true');
      terminalFeed.append(copy);
      terminalFeed.classList.add('is-looping');
    }
  }
  function rain() {
    enter('rain');
    bird.x=width*.5;
    bird.y=height-birdClearance;
    canvas.hidden=false;
    emit('BOMB_RAIN_START');
  }
  function finish(outcome) {
    emit('SURVIVAL_COMPLETE',{outcome,elapsed});
    emit('SCENE_COMPLETE',{outcome,elapsed});
    next();
  }

  function resize() {
    const rect=root.getBoundingClientRect();
    if(!rect.height)return;
    const previous=width;
    width=height*rect.width/rect.height;
    canvas.width=Math.round(width*2);
    canvas.height=height*2;
    bird.x*=width/previous;
    bombs.forEach(bomb=>bomb.x*=width/previous);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(root);
  resize();
  paintBoard();
  enter('board');
  emit('COMPUTER_APPEAR');
  if(branch==='bird'){
    enter('bird');
    laptop.hidden=true;
    canvas.hidden=false;
  } else if(branch==='blue'||branch==='rain'){
    blue();
    if(branch==='rain')rain();
  } else if(branch==='hit'||branch==='clear'){
    // Development entries exercise the same end states as a played board.
    boardFinished(branch);
    if(branch==='hit'){cells[selected].textContent='✹';cells[selected].dataset.open=true;}
  }

  function updateRain(dt,input) {
    if (!birdActive && elapsed >= config.birdDelay) {
      birdActive = true;
      hud.hidden = moveHint.hidden = false;
      emit('BIRD_APPEAR', { ...bird });
    } else if (birdActive) {
      const {x,y}=input.move;
      tilt=x;
      const margin=config.birdSize*.42;
      bird.x=clamp(bird.x+x*config.speed*dt,margin,width-margin);
      bird.y=Math.min(bird.y+y*config.speed*dt,height-birdClearance);
      if(Boolean(x||y)!==moving){moving=!moving;emit('PLAYER_MOVE',{moving,...bird});}
      if (bird.y < -birdClearance) {
        emit('PLAYER_SURVIVED', { ...bird });
        finish('survived');
        return;
      }
    }
    spawnWait-=dt;
    const h=config.bombHeight,w=h*(bombArt.naturalWidth||1035)/(bombArt.naturalHeight||1519);
    if(spawnWait<=0){
      const sample = Math.random();
      // Averaging two draws favors the middle while keeping a full-width spread.
      const lane = Math.random() < config.bombCenterBias ? (sample + Math.random()) / 2 : sample;
      const bomb={x:w*.35+lane*(width-w*.7),y:-h*.55,speed:config.fallSpeed*(.84+Math.random()*.38),near:false};
      bombs.push(bomb);
      emit('BOMB_SPAWN',{x:bomb.x,y:bomb.y});
      spawnWait=config.spawnInterval*(.78+Math.random()*.44);
    }
    for(let i=bombs.length-1;i>=0;i--){
      const bomb=bombs[i];
      bomb.y+=dt*bomb.speed;
      if(bomb.y>height+h*.5){bombs.splice(i,1);continue;}
      if(!birdActive)continue;
      const dx=(bomb.x-bird.x)/(w*.31+config.birdSize*.18);
      const dy=(bomb.y-bird.y)/(h*.39+config.birdSize*.15);
      const distance=dx*dx+dy*dy;
      if(distance<1){
        emit('PLAYER_COLLISION',{...bird});
        emit('BIRD_COLLISION',{...bird});
        finish('collision');
        return;
      }
      if(!bomb.near&&distance<2.8 && bomb.y>=bird.y){
        bomb.near=true;emit('PLAYER_NEAR_MISS',{distance:Math.hypot(bomb.x-bird.x,bomb.y-bird.y)});
        emit('BIRD_NEAR_MISS',{...bird});
      }
    }
  }
  return {
    action(action){
      if(phase!=='board')return;
      if(action in directions){
        move(action);
        repeatDirection=action;repeatWait=.34;
      }else if(action==='action'||action==='confirm')reveal(selected);
      else if(action==='flag'||action==='branch-a')flag();
    },
    update(dt,input){
      clock+=dt;
      elapsed+=dt;
      if(phase==='blue'||phase==='rain')updateTerminal(dt);
      if(phase==='board'){
        const {x,y}=input.move;
        if(Math.max(Math.abs(x),Math.abs(y))<.4){repeatDirection='';return;}
        const dir=Math.abs(x)>Math.abs(y)?(x<0?'left':'right'):(y<0?'previous':'next');
        if(dir!==repeatDirection){
          repeatDirection=dir;move(dir);repeatWait=.34;
        }else if((repeatWait-=dt)<=0){move(dir);repeatWait=.14;}
      }else if((phase==='hit'||phase==='clear')&&elapsed>=config.failureHold)blue();
      else if(phase==='blue'&&lines.count>=Math.min(config.blue.rainAtLine,config.blue.lines.length))rain();
      else if(phase==='rain')updateRain(dt,input);
    },
    draw(){
      if(canvas.hidden)return;
      ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
      ctx.clearRect(0,0,width,height);
      const reduced=root.closest('.screen').dataset.reducedMotion==='true';
      if(phase==='bird'){
        drawBird(ctx,width*.5,height*.5,config.birdSize*4.7,clock,0,config,reduced);
        return;
      }
      const h=config.bombHeight;
      if(bombArt.naturalWidth){
        const w=h*bombArt.naturalWidth/bombArt.naturalHeight;
        for(const b of bombs)ctx.drawImage(bombSprite,b.x-w/2,b.y-h/2,w,h);
      }
      if(birdActive)drawBird(ctx,bird.x,bird.y,config.birdSize,clock,tilt,config,reduced);
    },
    dispose(){listeners.abort();observer.disconnect();bombArt.onload=null;root.remove();}
  };
}
