import * as THREE from 'three';
import { TAG36H11_MATRICES } from './apriltagData';

export interface ProceduralTextureSet {
  anodizedGreenMap: THREE.CanvasTexture;
  anodizedGreenBump: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  expansionPcbMap: THREE.CanvasTexture;
  jetsonPcbMap: THREE.CanvasTexture;
  csiRibbonMap: THREE.CanvasTexture;
  lidarTopMap: THREE.CanvasTexture;
  lidarTopBump: THREE.CanvasTexture;
  studioFloorMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  tagTextures: Record<number, THREE.CanvasTexture>;
  oledCanvas: HTMLCanvasElement;
  oledCtx: CanvasRenderingContext2D;
  oledTexture: THREE.CanvasTexture;
  updateOled: (lines: [string, string, string]) => void;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createAnodizedGreenTextures(maxAniso: number) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#2d9344';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(42);
  // Sandblasted metallic speckle seen clearly in the close-up anodized chassis photos
  for (let i = 0; i < 48000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const delta = (rand() - 0.5) * 34;
    const r = Math.min(255, Math.max(0, 46 + delta * 0.7));
    const g = Math.min(255, Math.max(0, 152 + delta * 1.1));
    const b = Math.min(255, Math.max(0, 70 + delta * 0.7));
    cCtx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    cCtx.fillRect(x, y, 2, 2);

    const bv = Math.min(255, Math.max(0, 128 + delta * 2.1));
    bCtx.fillStyle = `rgb(${bv | 0},${bv | 0},${bv | 0})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    anodizedGreenMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 2, 2),
    anodizedGreenBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAniso, 2, 2),
  };
}

function createTireTreadTextures(maxAniso: number) {
  const w = 512;
  const h = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base recessed rubber
  cCtx.fillStyle = '#151719';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, w, h);

  // Raised blocky rubber tire lugs mimicking the real JetBot wheels
  const cols = 20;
  const stepX = w / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * stepX;
    const alt = i % 2 === 0 ? 0 : stepX * 0.22;

    cCtx.fillStyle = '#24272b';
    bCtx.fillStyle = '#efefef';

    // Outer shoulder blocks
    cCtx.fillRect(x + 2, 6, stepX - 6, 26);
    bCtx.fillRect(x + 2, 6, stepX - 6, 26);

    cCtx.fillRect(x + 2, h - 32, stepX - 6, 26);
    bCtx.fillRect(x + 2, h - 32, stepX - 6, 26);

    // Inner staggered chevron lugs
    cCtx.fillRect(x + alt, 40, stepX * 0.62, 18);
    bCtx.fillRect(x + alt, 40, stepX * 0.62, 18);

    cCtx.fillRect(x + stepX * 0.35 - alt * 0.5, 68, stepX * 0.62, 18);
    bCtx.fillRect(x + stepX * 0.35 - alt * 0.5, 68, stepX * 0.62, 18);
  }

  return {
    tireTreadMap: configureTexture(new THREE.CanvasTexture(colorCanvas), true, maxAniso, 1, 1),
    tireTreadBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAniso, 1, 1),
  };
}

function createExpansionPcbTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14171a';
  ctx.fillRect(0, 0, w, h);

  // Subtle copper traces
  ctx.strokeStyle = '#1f2529';
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.moveTo(40 + i * 24, 40);
    ctx.lineTo(40 + i * 24, 240);
    ctx.lineTo(60 + i * 22, 460);
    ctx.stroke();
  }

  // Board outline silkscreen
  ctx.strokeStyle = 'rgba(235, 240, 245, 0.38)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Real Waveshare JetBot silkscreen markings seen in the photos
  ctx.fillStyle = '#e8edf2';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillText('Waveshare', 38, 66);
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  ctx.fillText('ON  OFF', 310, 465);
  ctx.fillText('12.6V', 142, 448);
  ctx.fillText('LED', 62, 458);
  ctx.fillText('A1 PWR', 415, 285);
  ctx.fillText('A1', 428, 222);

  ctx.save();
  ctx.translate(480, 405);
  ctx.rotate(-Math.PI / 2);
  ctx.font = 'bold 13px "JetBrains Mono", monospace';
  ctx.fillText('BOOT   RESET', 0, 0);
  ctx.restore();

  // GPIO pin markings strip
  ctx.fillStyle = '#d4dde4';
  ctx.font = '10px "JetBrains Mono", monospace';
  const pins = ['3.3V', '5V', 'GND', '8', '10', '12', '16', '18', '22', '24', '26', '32', '36', '38', '40'];
  pins.forEach((p, i) => {
    ctx.fillText(p, 118 + i * 19, 345);
  });

  // Mounting hole rings
  const holes = [
    [28, 28],
    [w - 28, 28],
    [28, h - 28],
    [w - 28, h - 28],
  ];
  holes.forEach(([hx, hy]) => {
    ctx.beginPath();
    ctx.arc(hx, hy, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#b99642';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx, hy, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0e10';
    ctx.fill();
  });

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAniso);
}

function createJetsonPcbTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 420;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#101316';
  ctx.fillRect(0, 0, w, h);

  // Subtle gold/copper SMD pads and tracks
  ctx.strokeStyle = '#1d2226';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.moveTo(20, 20 + i * 16);
    ctx.lineTo(w - 20, 20 + i * 16);
    ctx.stroke();
  }

  ctx.fillStyle = '#dce4ec';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('JETSON NANO 4GB', 30, 385);
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.fillText('CAM0', 148, 34);
  ctx.fillText('CAM1', 310, 34);
  ctx.fillText('FAN', 415, 290);
  ctx.fillText('DDR4 STD 1.2V', 280, 250);

  // Gold plated test pads
  const rand = seededRandom(77);
  ctx.fillStyle = '#c4a24d';
  for (let i = 0; i < 45; i++) {
    ctx.fillRect(30 + rand() * 440, 40 + rand() * 340, 4, 4);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAniso);
}

function createCsiRibbonTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4d8dc';
  ctx.fillRect(0, 0, w, h);

  // Parallel silver conductive ribbon tracks
  ctx.strokeStyle = '#adb4bc';
  ctx.lineWidth = 3;
  for (let y = 10; y < h - 8; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Printed cable code seen prominently in photos 8, 10, 18
  ctx.fillStyle = '#3c454e';
  ctx.font = 'bold 13px "JetBrains Mono", monospace';
  for (let x = 28; x < w - 30; x += 155) {
    ctx.fillText('AWM 20706 105C 60V', x, 38);
    ctx.fillText('VW-1   CSI-2', x + 12, 96);
  }

  // Blue stiffener tabs at both ends
  ctx.fillStyle = '#1854a8';
  ctx.fillRect(0, 0, 28, h);
  ctx.fillRect(w - 28, 0, 28, h);

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAniso);
}

function createLidarTopTextures(maxAniso: number) {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#1c1f22';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine matte ABS grain
  const rand = seededRandom(99);
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const d = (rand() - 0.5) * 14;
    const v = (29 + d) | 0;
    cCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    cCtx.fillRect(x, y, 2, 2);
  }

  // Inner circular recess groove
  cCtx.strokeStyle = '#101214';
  cCtx.lineWidth = 6;
  cCtx.beginPath();
  cCtx.arc(size / 2, size / 2, 128, 0, Math.PI * 2);
  cCtx.stroke();

  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 8;
  bCtx.beginPath();
  bCtx.arc(size / 2, size / 2, 128, 0, Math.PI * 2);
  bCtx.stroke();

  // Embossed RPLIDAR wordmark
  cCtx.fillStyle = '#2d3238';
  cCtx.font = 'bold 46px "Plus Jakarta Sans", sans-serif';
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'middle';
  cCtx.fillText('RPLIDAR', size / 2, size / 2);

  bCtx.fillStyle = '#404040';
  bCtx.font = 'bold 46px "Plus Jakarta Sans", sans-serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('RPLIDAR', size / 2, size / 2);

  // 3 mounting screw recesses spaced 120°
  for (let k = 0; k < 3; k++) {
    const ang = (k * Math.PI * 2) / 3 - Math.PI / 2;
    const sx = size / 2 + Math.cos(ang) * 195;
    const sy = size / 2 + Math.sin(ang) * 195;
    cCtx.beginPath();
    cCtx.arc(sx, sy, 22, 0, Math.PI * 2);
    cCtx.fillStyle = '#0c0e10';
    cCtx.fill();

    bCtx.beginPath();
    bCtx.arc(sx, sy, 22, 0, Math.PI * 2);
    bCtx.fillStyle = '#101010';
    bCtx.fill();
  }

  return {
    lidarTopMap: configureTexture(new THREE.CanvasTexture(cCanvas), true, maxAniso),
    lidarTopBump: configureTexture(new THREE.CanvasTexture(bCanvas), false, maxAniso),
  };
}

function createAprilTagTexture(tagId: number, maxAniso: number): THREE.CanvasTexture {
  const size = 500; // exact multiple of 10 modules (50 px per module)
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Pure white 1-module quiet zone around standard 8x8 tag36h11 square
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const modSize = size / 10; // 10x10 total grid: 1 white + 1 black + 6 data + 1 black + 1 white
  const borderX = modSize;
  const borderY = modSize;
  const blackSize = modSize * 8;

  // Solid black 8x8 outer border ring
  ctx.fillStyle = '#000000';
  ctx.fillRect(borderX, borderY, blackSize, blackSize);

  const mat = TAG36H11_MATRICES[tagId] ?? TAG36H11_MATRICES[0];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      ctx.fillStyle = mat[r][c] === 1 ? '#000000' : '#ffffff';
      ctx.fillRect(
        (c + 2) * modSize,
        (r + 2) * modSize,
        modSize,
        modSize
      );
    }
  }

  const tex = configureTexture(new THREE.CanvasTexture(canvas), true, maxAniso);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function createStudioFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dfe5ec';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.14)';
  ctx.lineWidth = 2;
  const divs = 4;
  const step = size / divs;
  for (let i = 0; i <= divs; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAniso, 12, 12);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const { anodizedGreenMap, anodizedGreenBump } = createAnodizedGreenTextures(maxAnisotropy);
  const { tireTreadMap, tireTreadBump } = createTireTreadTextures(maxAnisotropy);
  const expansionPcbMap = createExpansionPcbTexture(maxAnisotropy);
  const jetsonPcbMap = createJetsonPcbTexture(maxAnisotropy);
  const csiRibbonMap = createCsiRibbonTexture(maxAnisotropy);
  const { lidarTopMap, lidarTopBump } = createLidarTopTextures(maxAnisotropy);
  const studioFloorMap = createStudioFloorTexture(maxAnisotropy);
  const contactShadowMap = createContactShadowTexture();

  const tagTextures: Record<number, THREE.CanvasTexture> = {
    0: createAprilTagTexture(0, maxAnisotropy),
    1: createAprilTagTexture(1, maxAnisotropy),
    2: createAprilTagTexture(2, maxAnisotropy),
    3: createAprilTagTexture(3, maxAnisotropy),
  };

  // Dynamic 128x32 OLED texture on the back of the Waveshare JetBot PCB
  const oledCanvas = document.createElement('canvas');
  oledCanvas.width = 256;
  oledCanvas.height = 64;
  const oledCtx = oledCanvas.getContext('2d')!;
  const oledTexture = configureTexture(new THREE.CanvasTexture(oledCanvas), true, maxAnisotropy);

  let lastOledText = '';
  const updateOled = (lines: [string, string, string]) => {
    const sig = lines.join('|');
    if (sig === lastOledText) return;
    lastOledText = sig;

    oledCtx.fillStyle = '#040812';
    oledCtx.fillRect(0, 0, 256, 64);

    oledCtx.fillStyle = '#60d5ff';
    oledCtx.font = 'bold 14px "JetBrains Mono", monospace';
    oledCtx.fillText(lines[0], 8, 18);
    oledCtx.fillStyle = '#b4e8ff';
    oledCtx.font = '13px "JetBrains Mono", monospace';
    oledCtx.fillText(lines[1], 8, 38);
    oledCtx.fillStyle = '#7ef5a8';
    oledCtx.fillText(lines[2], 8, 56);

    oledTexture.needsUpdate = true;
  };

  updateOled(['IP: 192.168.1.42', 'BAT: 12.1V  IMX219', 'MODE: STUDIO READY']);

  const dispose = () => {
    anodizedGreenMap.dispose();
    anodizedGreenBump.dispose();
    tireTreadMap.dispose();
    tireTreadBump.dispose();
    expansionPcbMap.dispose();
    jetsonPcbMap.dispose();
    csiRibbonMap.dispose();
    lidarTopMap.dispose();
    lidarTopBump.dispose();
    studioFloorMap.dispose();
    contactShadowMap.dispose();
    Object.values(tagTextures).forEach((t) => t.dispose());
    oledTexture.dispose();
  };

  return {
    anodizedGreenMap,
    anodizedGreenBump,
    tireTreadMap,
    tireTreadBump,
    expansionPcbMap,
    jetsonPcbMap,
    csiRibbonMap,
    lidarTopMap,
    lidarTopBump,
    studioFloorMap,
    contactShadowMap,
    tagTextures,
    oledCanvas,
    oledCtx,
    oledTexture,
    updateOled,
    dispose,
  };
}
