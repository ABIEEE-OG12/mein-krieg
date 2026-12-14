import * as THREE from '../../assets/vendor/three/three.module.min.js';
import { clamp } from './ui.js';

const up = new THREE.Vector3(0, 1, 0);
const sides = {
  left: { face: 4, normal: new THREE.Vector3(0, 0, 1), rotation: 0, direction: -1 },
  right: { face: 0, normal: new THREE.Vector3(1, 0, 0), rotation: Math.PI / 2, direction: 1 },
  top: { face: 2, normal: up },
};
const load = async src => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

function face(image, tiles) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const size = canvas.width / tiles;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) ctx.drawImage(image, x * size, y * size, size, size);
  }
  return { ctx, map: canvasTexture(canvas) };
}

function voxelPickaxe(image, size, resources) {
  const source = document.createElement('canvas');
  source.width = image.width;
  source.height = image.height;
  const ctx = source.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, source.width, source.height).data;
  const columns = 14, rows = 15;
  const pivotX = 2.3, pivotY = 12.8;
  const matrix = new THREE.Matrix4();
  const samples = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const px = Math.floor((x + .5) * source.width / columns);
      const py = Math.floor((y + .5) * source.height / rows);
      const i = (py * source.width + px) * 4;
      const [r, g, b, a] = pixels.subarray(i, i + 4);
      const turquoise = g > r * 1.25 && b > r * 1.15;
      const brown = r > g * 1.12 && g > b * 1.25;
      if (a >= 158 && (turquoise || brown)) samples.push({ x, y, r, g, b });
    }
  }
  const geom = new THREE.BoxGeometry(size, size, size * 1.15);
  const material = new THREE.MeshLambertMaterial();
  const mesh = new THREE.InstancedMesh(geom, material, samples.length);
  resources.push(geom, material, mesh);
  const centers = samples.map(({x,y,r,g,b}, i) => {
    const center = new THREE.Vector3((x - pivotX) * size, (pivotY - y) * size, 0);
    matrix.makeTranslation(center.x, center.y, center.z);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));
    return center;
  });
  mesh.computeBoundingSphere();
  return { mesh, centers, half: size / 2, tip: new THREE.Vector3((12.5 - pivotX) * size, (pivotY - 7) * size, -size * .575) };
}

function drawCrack(texture, point, count) {
  const ctx = texture.ctx;
  const size = 384;
  const x = point[0] * size;
  const y = point[1] * size;
  const angle = Math.random() * Math.PI * 2;
  function branch(startX, startY, direction, length, segments) {
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    for (let i = 0; i < segments; i++) {
      direction += (Math.random() - .5) * .95;
      startX += Math.cos(direction) * length / segments;
      startY += Math.sin(direction) * length / segments;
      ctx.lineTo(startX, startY);
    }
    ctx.strokeStyle = '#080a09';
    ctx.lineWidth = 1.8 + count * .24;
    ctx.stroke();
    ctx.strokeStyle = '#84968c75';
    ctx.lineWidth = .8;
    ctx.stroke();
    return [startX, startY];
  }
  for (let i = 0; i < 3; i++) {
    const direction = angle + i * Math.PI * .63;
    const tip = branch(x, y, direction, 28 + count * 9 + Math.random() * 22, 5);
    if (count >= 5) branch(...tip, direction - .85, 27 + count * 3, 3);
  }
  texture.map.needsUpdate = true;
}

export async function miningView(canvas, config, signal) {
  const [robot, pickaxe] = await Promise.all([load(config.robot), load(config.pickaxe)]);
  if (signal.aborted) return;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(config.cameraFov, 1, .1, 60);
  camera.position.set(config.cameraX, config.cameraY, config.cameraZ);
  camera.lookAt(0, .03, 0);
  scene.add(new THREE.AmbientLight(0xe8f4f1, config.ambientLight));
  const key = new THREE.DirectionalLight(0xfff7ec, config.keyLight);
  key.position.set(-3, 6, 5);
  scene.add(key);
  const textures = Array.from({ length: 6 }, () => face(robot, Math.max(1, Math.round(config.tiles))));
  const materials = textures.map(t => new THREE.MeshLambertMaterial({ map: t.map }));
  const cubeGeometry = new THREE.BoxGeometry(config.cubeScale, config.cubeScale, config.cubeScale);
  const cube = new THREE.Mesh(cubeGeometry, materials);
  scene.add(cube);
  const resources = [...textures.map(t => t.map), ...materials, cubeGeometry];
  const axe = voxelPickaxe(pickaxe, config.voxelSize, resources);
  scene.add(axe.mesh);

  const half = config.cubeScale / 2;
  const fragmentTexture = face(robot, 1).map;
  const fragmentMaterial = new THREE.MeshLambertMaterial({ map: fragmentTexture });
  const fragmentGeometry = new THREE.BoxGeometry(config.cubeScale / 3.25, config.cubeScale / 3.25, config.cubeScale / 3.25);
  resources.push(fragmentTexture, fragmentMaterial, fragmentGeometry);
  const debris = [];
  const contact = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const toolNormal = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const localUp = new THREE.Vector3();
  const inverse = new THREE.Quaternion();
  let disposed = false;
  let shake = 0;
  let lastW = 0, lastH = 0;

  function centerProjection(width, height) {
    camera.aspect = width / height;
    camera.clearViewOffset();
    camera.updateMatrixWorld();
    const bounds = new THREE.Box2();
    const point = new THREE.Vector3();
    for (const x of [-half, half]) {
      for (const y of [-half, half]) {
        for (const z of [-half, half]) {
          point.set(x, y, z).applyAxisAngle(up, config.cubeYaw).project(camera);
          bounds.expandByPoint(point);
        }
      }
    }
    const center = bounds.getCenter(new THREE.Vector2());
    camera.setViewOffset(width, height, center.x * width / 2, -center.y * height / 2, width, height);
  }

  function spawn(x, y, z, size, vx, vy, vz, life) {
    const piece = new THREE.Mesh(fragmentGeometry, fragmentMaterial);
    piece.position.set(x, y, z);
    piece.scale.setScalar(size);
    scene.add(piece);
    debris.push({
      piece, age: 0, life, size,
      velocity: new THREE.Vector3(vx, vy, vz),
      spin: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(7),
    });
  }

  function facePoint(side, hit, clearance = 0) {
    toolNormal.copy(side.normal).applyQuaternion(cube.quaternion);
    if (side === sides.top) {
      return contact.set((hit % 3 - 1) * .27, half + clearance, .08 + (hit % 4 - 1.5) * .16)
        .applyQuaternion(cube.quaternion).add(cube.position);
    }
    tangent.crossVectors(up, toolNormal).normalize();
    const hitX = (hit % 3 - 1) * .23;
    return contact.copy(cube.position)
      .addScaledVector(toolNormal, half + clearance)
      .addScaledVector(tangent, hitX)
      .addScaledVector(up, .16 - (hit % 4) * .13);
  }

  function pose(sideIndex, hit, raise, reach) {
    const side = sides[sideIndex];
    facePoint(side, hit);
    if (side === sides.top) {
      // Lean the head down from overhead. Pin the lowest voxel to the strike plane.
      axe.mesh.scale.x = -1;
      axe.mesh.rotation.set(.13, .43 + cube.rotation.y, .66 + raise * .66, 'YXZ');
      localUp.copy(up).applyQuaternion(inverse.copy(axe.mesh.quaternion).invert());
      localUp.x *= -1;
      let lowest = Infinity;
      for (const center of axe.centers) {
        const distance = center.dot(localUp);
        if (distance < lowest) { lowest = distance; tip.copy(center); }
      }
      tip.x -= Math.sign(localUp.x) * axe.half;
      tip.y -= Math.sign(localUp.y) * axe.half;
      tip.z -= Math.sign(localUp.z) * axe.half * 1.15;
      tip.x *= -1;
      tip.applyQuaternion(axe.mesh.quaternion);
      contact.y += reach * .8 + .012;
      contact.z -= reach * .18;
      axe.mesh.position.copy(contact).sub(tip);
      return;
    }
    axe.mesh.scale.x = 1;
    contact.addScaledVector(toolNormal, reach + .012);
    contact.addScaledVector(tangent, side.direction * reach * 1.18);
    contact.y += raise * .44;
    axe.mesh.rotation.set(0, side.rotation + cube.rotation.y, raise * side.direction * .87, 'YXZ');
    tip.copy(axe.tip).applyQuaternion(axe.mesh.quaternion);
    axe.mesh.position.copy(contact).sub(tip);
  }

  return {
    ready: true,
    damage(sideIndex, hit) {
      const side = sides[sideIndex];
      const position = facePoint(side, hit);
      shake = .10 + hit * .004;
      if (hit >= 3) {
        const point = side === sides.top
          ? [.5 + (hit % 3 - 1) * .27 / config.cubeScale, .5 + (.08 + (hit % 4 - 1.5) * .16) / config.cubeScale]
          : [.5 + (hit % 3 - 1) * .23 / config.cubeScale, .5 - (.16 - (hit % 4) * .13) / config.cubeScale];
        drawCrack(textures[side.face], point, hit);
      }
      for (let i = 0; i < (hit < 6 ? 3 : 5); i++) {
        const impulse = .7 + Math.random() * 2.3;
        spawn(position.x, position.y, position.z, .055 + Math.random() * .08,
          toolNormal.x * impulse + (Math.random() - .5) * 2, toolNormal.y * impulse + .7 + Math.random() * 1.5,
          toolNormal.z * impulse + (Math.random() - .5) * 2, .52 + Math.random() * .34);
      }
    },
    shatter() {
      cube.visible = axe.mesh.visible = false;
      const a = config.cubeScale / 3;
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          for (let z = -1; z <= 1; z++) {
            spawn(x * a, y * a, z * a, .96, x * (1.2 + Math.random()), .65 + y * .6 + Math.random() * 2,
              z * (1.35 + Math.random()), config.burstDuration * (.85 + Math.random() * .15));
          }
        }
      }
    },
    update(dt, time, reduced, strike, hit) {
      shake *= Math.exp(-dt * 15);
      cube.position.x = reduced ? 0 : Math.sin(time * 69) * shake;
      cube.rotation.y = config.cubeYaw + (reduced ? 0 : Math.sin(time * .65) * config.idleRotation);
      if (axe.mesh.visible) {
        let raise = .29, reach = 1.1;
        if (strike) {
          const t = clamp(strike.travel, 0, 1);
          if (strike.contact) {
            raise = -t * .35;
            reach = t * .85;
          } else {
            const windup = Math.min(1, t / .40);
            const swing = clamp((t - .40) / .60, 0, 1);
            raise = (.38 + windup * .62) * (1 - swing);
            reach = (1.1 + windup * .28) * (1 - swing);
          }
        }
        pose(strike?.side ?? config.strikeSides[hit % config.strikeSides.length],
          strike ? hit + (strike.contact ? 0 : 1) : hit + 1, raise, reach);
      }
      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i];
        d.age += dt;
        if (d.age >= d.life) { scene.remove(d.piece); debris.splice(i, 1); continue; }
        d.velocity.y -= dt * 3.4;
        d.piece.position.addScaledVector(d.velocity, dt);
        d.piece.rotation.x += d.spin.x * dt;
        d.piece.rotation.y += d.spin.y * dt;
        d.piece.rotation.z += d.spin.z * dt;
        d.piece.scale.setScalar(d.size * Math.min(1, (d.life - d.age) * 4));
      }
    },
    draw() {
      if (disposed) return;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      if (lastW !== width || lastH !== height) {
        lastW = width;
        lastH = height;
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4));
        renderer.setSize(width, height, false);
        centerProjection(width, height);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.clear();
      resources.forEach(resource => resource.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
