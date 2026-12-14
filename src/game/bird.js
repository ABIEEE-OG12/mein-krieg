import { clamp } from './ui.js';

// Draw in dorsal coordinates, with the beak on negative Y. The sprite's
// low-resolution buffer also keeps the halftone attached to the feathers.
export function createBirdRenderer() {
  const bitmap = document.createElement('canvas');
  bitmap.width = 224;
  bitmap.height = 128;
  const g = bitmap.getContext('2d');
  const stipple = document.createElement('canvas');
  stipple.width = stipple.height = 4;
  const dots = stipple.getContext('2d');
  dots.fillStyle = '#101926';
  dots.fillRect(0, 0, 1, 1);
  dots.fillRect(2, 2, 1, 1);
  const grain = g.createPattern(stipple, 'repeat');
  const path = (d, color) => { g.fillStyle = color; g.fill(new Path2D(d)); };
  function feather(x, y, tx, ty, width, color) {
    const dx = tx-x, dy = ty-y, len = Math.hypot(dx, dy);
    const nx = -dy/len*width, ny = dx/len*width;
    g.beginPath();
    g.moveTo(x,y);
    g.bezierCurveTo(x+dx*.32+nx,y+dy*.32+ny,tx+nx*.55,ty+ny*.55,tx,ty);
    g.bezierCurveTo(tx-nx*.3,ty-ny*.3,x+dx*.5-nx,y+dy*.5-ny,x,y);
    g.fillStyle = color;
    g.fill();
    g.beginPath(); g.moveTo(x,y); g.quadraticCurveTo(x+dx*.55,y+dy*.50,tx,ty);
    g.strokeStyle = '#3e515f'; g.lineWidth = .65; g.stroke();
  }
  function wing(side, config, wave) {
    g.save();
    g.translate(side*4,-6);
    g.scale(side*clamp(config.wingSpan,.5,1.3)*(1-clamp(config.flapAmplitude,0,.7)*wave),1);
    g.rotate(.12*wave);
    const n = clamp(Math.round(config.featherDensity),4,13);
    for (let i=0;i<n;i++) {
      const t=i/(n-1);
      feather(13+22*t,1-13*t,22+20*t+28*t*clamp(config.featherLength,.5,1.4),
        23-42*t,5.3,['#c4d5df','#aabcc8','#e2ebee'][i%3]);
    }
    path('M0 3 Q12 -9 27 -16 Q40 -22 56 -18 Q44 -13 38 -6 Q25 8 9 13 Q5 12 0 8Z','#879daa');
    for(let i=0;i<7;i++) feather(6+i*4,-4-i*1.6,10+i*5,12-i*2.7,3,'#c4d4df');
    path('M0 0 Q16 -12 31 -17 Q43 -20 52 -18 Q32 -14 22 -7 Q11 2 2 5Z','#edf2f1');
    g.restore();
  }
  return function draw(ctx, x, y, width, time, motionX, config, reduced) {
    g.clearRect(0,0,bitmap.width,bitmap.height);
    g.save(); g.translate(bitmap.width/2,bitmap.height/2);
    const wave = reduced ? .22 : (1-Math.cos(time*config.flapSpeed*Math.PI*2))/2;
    wing(-1, config, wave); wing(1,config,wave);
    g.scale(1,clamp(config.bodyProportions,.65,1.35));
    for(let i=-3;i<=3;i++) feather(i*.6,12,i*3.4,33-Math.abs(i)*1.5,2.9,'#abbdc8');
    path('M0 -17 C-10 -16 -11 1 -5 15 L0 23 L5 15 C11 1 10 -16 0 -17Z','#536b7b');
    for(let i=-2;i<=2;i++) feather(i*2,-10,i*1.9,13-Math.abs(i)*2,2.4,'#b6c9d3');
    path('M-3 -21 Q-2 -27 0 -32 Q3 -27 3 -21Z','#c6d6db');
    path('M-6 -13 C-8 -27 6 -29 7 -15 Q7 -10 4 -8 Q0 -12 -5 -8Z','#e3eced');
    g.fillStyle='#354a58'; g.fillRect(-5,-20,1.5,2); g.fillRect(4,-20,1.5,2);
    g.restore();
    g.save(); g.globalCompositeOperation='source-atop'; g.globalAlpha=clamp(config.dithering,0,1);
    g.fillStyle=grain; g.fillRect(0,0,bitmap.width,bitmap.height); g.restore();
    const scale=width/148;
    ctx.save(); ctx.translate(x,y); ctx.rotate(reduced ? 0 : motionX*config.tilt);
    ctx.imageSmoothingEnabled=false; ctx.shadowColor='#caedff'; ctx.shadowBlur=clamp(config.glow,0,2)*3;
    ctx.drawImage(bitmap,-112*scale,-64*scale,224*scale,128*scale);
    ctx.restore();
  };
}
