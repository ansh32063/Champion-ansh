import * as THREE from 'three';
import { BatSpec, JerseyKit, PlayerProfile } from './types';
import { configureColorTexture } from './threeHelpers';

/**
 * High-resolution 1024x1024 realistic human face texture using exact spherical UV mapping
 * (u=0.5 faces +Z when head mesh is rotated -PI/2 around Y; 1 rad = 163px horizontally).
 */
export function createHumanFaceTexture(
  player: PlayerProfile,
  renderer?: THREE.WebGLRenderer,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;

  // Base skin tone
  g.fillStyle = player.skin;
  g.fillRect(0, 0, 1024, 1024);

  // Subtle dermal pores & organic tone variation
  for (let i = 0; i < 3500; i++) {
    const px = Math.random() * 1024;
    const py = 260 + Math.random() * 580;
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,220,195,0.045)' : 'rgba(90,45,25,0.045)';
    g.fillRect(px, py, 2, 2);
  }

  // Facial contour shading: temples, under-cheekbones, nasolabial fold
  const templeL = g.createLinearGradient(280, 380, 420, 460);
  templeL.addColorStop(0, player.skinShadow);
  templeL.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.25;
  g.fillStyle = templeL;
  g.fillRect(280, 340, 150, 260);

  const templeR = g.createLinearGradient(744, 380, 604, 460);
  templeR.addColorStop(0, player.skinShadow);
  templeR.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = templeR;
  g.fillRect(594, 340, 150, 260);
  g.globalAlpha = 1;

  // Cheekbone subsurface warmth
  [445, 579].forEach((cx) => {
    const cheek = g.createRadialGradient(cx, 540, 6, cx, 540, 56);
    cheek.addColorStop(0, 'rgba(198, 86, 64, 0.20)');
    cheek.addColorStop(1, 'rgba(198, 86, 64, 0)');
    g.fillStyle = cheek;
    g.fillRect(cx - 60, 480, 120, 120);
  });

  // Nose bridge highlight
  const noseHighlight = g.createLinearGradient(512, 465, 512, 565);
  noseHighlight.addColorStop(0, 'rgba(255,235,215,0.16)');
  noseHighlight.addColorStop(1, 'rgba(255,235,215,0)');
  g.fillStyle = noseHighlight;
  g.fillRect(503, 465, 18, 100);

  // Forehead subtle expression lines
  g.strokeStyle = 'rgba(110, 58, 32, 0.14)';
  g.lineWidth = 2;
  [390, 405].forEach((fy) => {
    g.beginPath();
    g.moveTo(450, fy);
    g.quadraticCurveTo(512, fy - 4, 574, fy);
    g.stroke();
  });

  // Hairline & back-of-head hair coverage
  g.fillStyle = player.hair;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(1024, 0);
  g.lineTo(1024, 415);
  g.quadraticCurveTo(850, 390, 670, 415);
  g.quadraticCurveTo(590, 340, 512, 346);
  g.quadraticCurveTo(434, 340, 354, 415);
  g.quadraticCurveTo(174, 390, 0, 415);
  g.closePath();
  g.fill();

  // Sideburns fade
  [380, 634].forEach((sx, i) => {
    const sbGrad = g.createLinearGradient(sx, 410, sx + (i === 0 ? 22 : -22), 540);
    sbGrad.addColorStop(0, player.hair);
    sbGrad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.85;
    g.fillStyle = sbGrad;
    g.fillRect(sx - 10, 410, 26, 130);
    g.globalAlpha = 1;
  });

  // Eye socket shading + upper/lower lid crease (eyes sit at x=466 & x=558, y=476)
  [466, 558].forEach((ex) => {
    const sock = g.createRadialGradient(ex, 476, 4, ex, 476, 30);
    sock.addColorStop(0, 'rgba(65, 32, 18, 0.34)');
    sock.addColorStop(1, 'rgba(65, 32, 18, 0)');
    g.fillStyle = sock;
    g.fillRect(ex - 32, 444, 64, 64);

    // Eyelash & eyelid fold
    g.strokeStyle = 'rgba(28, 16, 12, 0.72)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(ex, 475, 19, 8, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  });

  // Natural individual eyebrow strokes (intense determined Kohli arch)
  g.strokeStyle = player.hair;
  const drawBrow = (startX: number, dir: number) => {
    for (let i = 0; i < 36; i++) {
      const t = i / 36;
      const bx = startX + dir * t * 44;
      const arch = player.beardStyle === 'kohli' ? Math.sin(t * Math.PI) * 9 : Math.sin(t * Math.PI) * 5;
      const by = 447 - arch;
      g.lineWidth = player.browThickness * 0.22;
      g.beginPath();
      g.moveTo(bx, by + 3);
      g.lineTo(bx + dir * 4, by - 4);
      g.stroke();
    }
  };
  drawBrow(492, -1); // Left brow
  drawBrow(532, 1);  // Right brow

  // Nostril shadows
  g.fillStyle = 'rgba(72, 32, 18, 0.42)';
  g.beginPath();
  g.ellipse(502, 562, 5.5, 3.2, -0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(522, 562, 5.5, 3.2, 0.35, 0, Math.PI * 2);
  g.fill();

  // Philtrum shadow
  g.fillStyle = 'rgba(90, 44, 24, 0.18)';
  g.fillRect(507, 568, 10, 28);

  // Natural Realistic Lips (x=512, y=624)
  g.fillStyle = '#9e584e';
  g.beginPath();
  g.moveTo(486, 624);
  g.quadraticCurveTo(500, 615, 512, 620);
  g.quadraticCurveTo(524, 615, 538, 624);
  g.quadraticCurveTo(512, 639, 486, 624);
  g.fill();
  g.strokeStyle = 'rgba(65, 25, 18, 0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(487, 624);
  g.quadraticCurveTo(512, 628, 537, 624);
  g.stroke();

  // Facial Hair (High-detail hair strokes + shaped beard)
  if (player.beardStyle === 'kohli' || player.beardStyle === 'full') {
    g.fillStyle = player.hair;
    g.globalAlpha = 0.88;
    // Precision trimmed cheek-line down to chin
    g.beginPath();
    g.moveTo(395, 515);
    g.quadraticCurveTo(432, 578, 475, 606);
    g.lineTo(481, 642);
    g.quadraticCurveTo(512, 650, 543, 642);
    g.lineTo(549, 606);
    g.quadraticCurveTo(592, 578, 629, 515);
    g.lineTo(652, 760);
    g.lineTo(372, 760);
    g.closePath();
    g.fill();

    // Connected Mustache
    g.beginPath();
    g.moveTo(476, 622);
    g.quadraticCurveTo(494, 598, 512, 604);
    g.quadraticCurveTo(530, 598, 548, 622);
    g.quadraticCurveTo(530, 614, 512, 616);
    g.quadraticCurveTo(494, 614, 476, 622);
    g.fill();

    // Soul patch
    g.beginPath();
    g.moveTo(500, 636);
    g.lineTo(524, 636);
    g.lineTo(512, 668);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;

    // Fine beard follicle grain along cheek edge
    g.fillStyle = player.hair;
    for (let i = 0; i < 900; i++) {
      const bx = 395 + Math.random() * 234;
      const by = 525 + Math.random() * 210;
      g.fillRect(bx, by, 1.5, 3);
    }
  } else if (player.beardStyle === 'goatee') {
    g.fillStyle = player.hair;
    g.globalAlpha = 0.72;
    g.beginPath();
    g.ellipse(512, 665, 38, 42, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(482, 618);
    g.quadraticCurveTo(512, 600, 542, 618);
    g.lineTo(512, 614);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  } else {
    // Stubble / Light beard
    g.fillStyle = player.hair;
    g.globalAlpha = player.beardStyle === 'light' ? 0.22 : 0.42;
    for (let i = 0; i < 1100; i++) {
      const angle = Math.random() * Math.PI;
      const rx = Math.cos(angle) * (60 + Math.random() * 62);
      const ry = Math.sin(angle) * (45 + Math.random() * 75);
      g.fillRect(512 + rx, 585 + ry, 1.5, 2.2);
    }
    g.globalAlpha = 1;
  }

  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createEyeTexture(eyeColor: string, renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 256, 256);

  // Subtle sclera capillaries near corners
  g.strokeStyle = 'rgba(220, 120, 120, 0.22)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(30, 128);
  g.lineTo(75, 124);
  g.moveTo(226, 128);
  g.lineTo(182, 132);
  g.stroke();

  // Iris at center (u=0.5 faces +Z)
  const cx = 128;
  const cy = 128;
  g.fillStyle = '#140c08';
  g.beginPath();
  g.arc(cx, cy, 42, 0, Math.PI * 2);
  g.fill();

  const irisGrad = g.createRadialGradient(cx, cy, 10, cx, cy, 38);
  irisGrad.addColorStop(0, '#5c3824');
  irisGrad.addColorStop(0.6, eyeColor);
  irisGrad.addColorStop(1, '#1c100a');
  g.fillStyle = irisGrad;
  g.beginPath();
  g.arc(cx, cy, 37, 0, Math.PI * 2);
  g.fill();

  // Pupil
  g.fillStyle = '#050505';
  g.beginPath();
  g.arc(cx, cy, 17, 0, Math.PI * 2);
  g.fill();

  // Catchlight
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(cx - 10, cy - 10, 6, 0, Math.PI * 2);
  g.fill();

  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createSkinBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const v = 110 + Math.floor(Math.random() * 36);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createRealisticJerseyTexture(
  jersey: JerseyKit,
  number: number,
  renderer?: THREE.WebGLRenderer,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;

  g.fillStyle = jersey.primary;
  g.fillRect(0, 0, 512, 512);

  // Breathable sports-mesh fabric pattern
  g.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < 512; y += 6) {
    for (let x = 0; x < 512; x += 6) {
      g.fillRect(x, y, 2, 2);
    }
  }

  // Athletic torso shading
  const shade = g.createLinearGradient(0, 0, 512, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.16)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.07)');
  shade.addColorStop(1, 'rgba(0,0,0,0.16)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, 512);

  // Shoulder & Side Stripes
  g.fillStyle = jersey.secondary;
  g.fillRect(0, 0, 512, 34);
  g.fillRect(114, 110, 20, 402);
  g.fillRect(378, 110, 20, 402);

  const textCol = jersey.primary === '#f1f5f9' ? '#1e3a8a' : '#ffffff';
  g.fillStyle = textCol;
  g.font = 'bold 46px sans-serif';
  g.textAlign = 'center';
  g.fillText(jersey.short, 256, 178);

  g.font = 'bold 28px sans-serif';
  g.fillStyle = jersey.secondary === '#111827' ? '#ffffff' : jersey.secondary;
  g.fillText(String(number), 256, 224);

  // Back squad number across u=0 / u=1 seam
  g.fillStyle = textCol;
  g.font = 'bold 112px sans-serif';
  g.fillText(String(number), 26, 206);
  g.fillText(String(number), 486, 206);

  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createForearmTattooTexture(
  skinHex: string,
  renderer?: THREE.WebGLRenderer,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = skinHex;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(20, 34, 46, 0.58)';
  g.lineWidth = 3.5;
  for (let y = 26; y < 224; y += 30) {
    g.beginPath();
    g.arc(128, y, 22, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(32, y);
    g.lineTo(224, y + 12);
    g.stroke();
    g.beginPath();
    g.arc(72, y + 10, 10, 0, Math.PI * 2);
    g.stroke();
  }
  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createBatStickerTexture(
  bat: BatSpec,
  renderer?: THREE.WebGLRenderer,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bat.blade;
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = 'rgba(130, 85, 35, 0.24)';
  for (let x = 8; x < 128; x += 9) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 256);
    g.stroke();
  }
  g.fillStyle = bat.sticker;
  g.fillRect(10, 76, 108, 78);
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(bat.short, 64, 115);
  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createGrassTexture(renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b6d2e';
  g.fillRect(0, 0, 1024, 1024);
  for (let r = 510; r > 32; r -= 42) {
    g.beginPath();
    g.arc(512, 512, r, 0, Math.PI * 2);
    g.fillStyle = Math.floor(r / 42) % 2 === 0 ? '#217d35' : '#186128';
    g.fill();
  }
  // Subtle turf blade texture
  g.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 6000; i++) {
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 3);
  }
  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createPitchTexture(renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8ad7d';
  g.fillRect(0, 0, 256, 1024);

  // Realistic bowler footmarks & good-length wear
  g.fillStyle = 'rgba(122, 92, 54, 0.28)';
  for (let i = 0; i < 85; i++) {
    g.beginPath();
    g.arc(54 + Math.random() * 148, 80 + Math.random() * 860, 4 + Math.random() * 10, 0, Math.PI * 2);
    g.fill();
  }

  // Crisp White Crease Markings
  g.fillStyle = '#ffffff';
  g.fillRect(20, 58, 216, 6);
  g.fillRect(20, 960, 216, 6);
  g.fillRect(10, 128, 236, 7);
  g.fillRect(10, 890, 236, 7);
  g.fillRect(28, 20, 6, 115);
  g.fillRect(222, 20, 6, 115);
  g.fillRect(28, 890, 6, 115);
  g.fillRect(222, 890, 6, 115);

  return configureColorTexture(new THREE.CanvasTexture(c), renderer);
}

export function createAdBoardTexture(renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 128;
  const g = c.getContext('2d')!;
  const banners = [
    { bg: '#0f172a', fg: '#38bdf8', text: 'CRICKET CHAMPIONS 3D' },
    { bg: '#b91c1c', fg: '#ffffff', text: 'MRF GENIUS' },
    { bg: '#1e3a8a', fg: '#fbbf24', text: 'T20 PREMIER LEAGUE' },
    { bg: '#065f46', fg: '#ffffff', text: 'WORLD CHAMPIONSHIP' },
  ];
  const segW = 2048 / 8;
  for (let i = 0; i < 8; i++) {
    const b = banners[i % banners.length];
    g.fillStyle = b.bg;
    g.fillRect(i * segW, 0, segW, 128);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.strokeRect(i * segW + 2, 2, segW - 4, 124);
    g.fillStyle = b.fg;
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(b.text, i * segW + segW / 2, 64);
  }
  const tex = configureColorTexture(new THREE.CanvasTexture(c), renderer);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}
