export async function drawBackground(canvas) {
  const tracking = document.querySelector('#tracking');
  const field = tracking.getContext('2d');
  for (let i = 0; i < 320; i++) {
    const x = Math.random() * tracking.width;
    const y = Math.random() * tracking.height;
    const strength = .1 + .75 * Math.random() ** 2;
    const breadth = 4 + Math.random() ** 2 * 95;
    for (let dx = 0; dx < breadth; dx += 2) {
      field.fillStyle = 'rgba(178,209,248,' + Math.random() * strength + ')';
      field.fillRect(x + dx, y, 1 + Math.random() * 3, Math.random() > .94 ? 3 : 1);
    }
  }
  const source = new Image();
  source.src = new URL('../references/Reference 10.jpg?v=3', import.meta.url);
  await source.decode();
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0);
  const mask = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const weaponBoundaryX = canvas.width * .24;
  const weaponBoundaryY = canvas.height * .55;
  for (let i = 0; i < mask.data.length; i += 4) {
    const x = (i / 4) % canvas.width;
    const y = Math.floor(i / 4 / canvas.width);
    const left = Math.max(0, Math.min(1, (weaponBoundaryX - x) / (canvas.width * .035)));
    const low = Math.max(0, Math.min(1, (y - weaponBoundaryY) / (canvas.height * .045)));
    const coverage = Math.max(0, Math.min(1, (mask.data[i] - 65) / 110));
    const phosphor = 180 + 48 * Math.random();
    mask.data[i] = phosphor;
    mask.data[i + 1] = phosphor + 10;
    mask.data[i + 2] = phosphor + 15;
    mask.data[i + 3] = coverage * (1 - .58 * left * low) * 255;
  }
  ctx.putImageData(mask, 0, 0);
}

