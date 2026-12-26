// Emberglen renderer: draws maps, heroes, monsters, NPCs and effects on a 2D canvas.
import { MAPS, NPCS, CLASSES, MONSTERS, ITEMS } from '../shared/data.js';

const TAU = Math.PI * 2;

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function makeRng(seed) {
  let s = seed || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function outlineText(g, text, x, y, fill, stroke = 'rgba(10,14,20,.85)', width = 3, font = 'bold 12px "Trebuchet MS", sans-serif') {
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = width;
  g.strokeStyle = stroke;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

// ------------------------------------------------------------ hero sprite

const HERO_IMG_PATHS = {
  warrior: 'assets/warrior.png',
  mage: 'assets/mage.png',
  thief: 'assets/thief.png',
  priest: 'assets/priest.png'
};

// Which way each class art faces by default: 1 = right, -1 = left.
const HERO_ART_FACING = { warrior: 1, mage: -1, thief: -1, priest: 1 };

const HERO_IMGS = {};
function getHeroImg(id) {
  const path = HERO_IMG_PATHS[id];
  if (!path) return null;
  if (!HERO_IMGS[id]) {
    const img = new Image();
    img.src = path;
    HERO_IMGS[id] = img;
  }
  const img = HERO_IMGS[id];
  return (img.complete && img.naturalWidth > 0) ? img : null;
}

export function drawHero(g, x, y, def, opts = {}) {
  const t = opts.time || 0;
  const moving = !!opts.moving;
  const dx = opts.dx ?? 0;
  const dead = !!opts.dead;
  const bob = moving ? Math.abs(Math.sin(t * 9)) * 2.2 : Math.sin(t * 2 + x * 0.01) * 0.6;
  const swing = moving ? Math.sin(t * 9) * 4 : 0;
  const face = dx < -0.15 ? -1 : 1;

  g.save();
  g.translate(x, y);
  if (dead) g.globalAlpha = 0.45;

  // shadow
  g.fillStyle = 'rgba(0,0,0,.28)';
  g.beginPath(); g.ellipse(0, 0, 13, 5.5, 0, 0, TAU); g.fill();

  // Draw the class art if available (falls back to procedural for NPCs or while loading)
  const img = getHeroImg(def.id);
  if (img) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const targetH = 68;
    const sc = targetH / ih;
    const dw = iw * sc, dh = ih * sc;
    const tilt = moving ? Math.sin(t * 9) * 0.05 : 0;

    const native = HERO_ART_FACING[def.id] || 1;
    g.save();
    g.translate(0, -bob);
    g.scale(face * native, 1);
    g.rotate(tilt);
    g.drawImage(img, -dw / 2, -dh + 4, dw, dh);
    g.restore();

    g.restore();
    return;
  }

  // legs
  g.fillStyle = '#3a3346';
  rr(g, -8 + swing * 0.6, -12, 6.5, 12, 3); g.fill();
  rr(g, 1.5 - swing * 0.6, -12, 6.5, 12, 3); g.fill();
  // boots
  g.fillStyle = '#2a2533';
  rr(g, -9 + swing * 0.6, -4, 8.5, 4.5, 2); g.fill();
  rr(g, 0.5 - swing * 0.6, -4, 8.5, 4.5, 2); g.fill();

  // body
  g.save();
  g.translate(0, -bob);
  g.fillStyle = def.cloth;
  g.beginPath();
  g.moveTo(-11, -12); g.lineTo(-8, -34); g.lineTo(8, -34); g.lineTo(11, -12);
  g.quadraticCurveTo(0, -8, -11, -12);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(20,16,30,.45)'; g.lineWidth = 1.2; g.stroke();
  // accent sash
  g.fillStyle = def.accent;
  rr(g, -10, -21, 20, 4.5, 2); g.fill();
  // collar
  g.fillStyle = def.accent;
  g.beginPath(); g.moveTo(-6, -34); g.lineTo(0, -27); g.lineTo(6, -34); g.closePath(); g.fill();

  // arms
  g.fillStyle = def.cloth;
  g.beginPath(); g.arc(-11, -24 + swing * 0.3, 4.2, 0, TAU); g.fill();
  g.beginPath(); g.arc(11, -24 - swing * 0.3, 4.2, 0, TAU); g.fill();
  g.fillStyle = def.skin;
  g.beginPath(); g.arc(-11.5, -20 + swing * 0.3, 2.6, 0, TAU); g.fill();
  g.beginPath(); g.arc(11.5, -20 - swing * 0.3, 2.6, 0, TAU); g.fill();

  // weapon
  g.save();
  g.translate(13 * face, -23);
  g.rotate(face * 0.55 + (moving ? Math.sin(t * 9) * 0.12 : 0));
  if (def.id === 'warrior') {
    g.fillStyle = '#e3e8ef'; rr(g, -2, -22, 4.5, 22, 2); g.fill();
    g.fillStyle = '#f0c15a'; rr(g, -5, 0, 10, 3.5, 1.5); g.fill();
    g.fillStyle = '#7a4a2b'; rr(g, -2, 3, 4, 7, 1.5); g.fill();
  } else if (def.id === 'mage') {
    g.fillStyle = '#7a4a2b'; rr(g, -2, -26, 4, 34, 2); g.fill();
    g.fillStyle = def.accent; g.beginPath(); g.arc(0, -27, 6, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(-2, -29, 2, 0, TAU); g.fill();
  } else if (def.id === 'thief') {
    g.fillStyle = '#dfe6ee';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(9, -13); g.lineTo(3, 1); g.closePath(); g.fill();
    g.fillStyle = '#8a5a2b'; rr(g, -6, -2, 7, 3, 1.5); g.fill();
  } else {
    g.fillStyle = '#8a5a2b'; rr(g, -2, -24, 4, 30, 2); g.fill();
    g.fillStyle = '#ffe08a'; g.beginPath();
    g.arc(0, -28, 6, 0, TAU); g.fill();
    g.strokeStyle = '#fff6c9'; g.lineWidth = 1.4; g.stroke();
  }
  g.restore();

  // head
  g.fillStyle = def.skin;
  g.beginPath(); g.arc(0, -44, 11, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(20,16,30,.4)'; g.lineWidth = 1.1; g.stroke();
  // hair
  g.fillStyle = def.hair;
  g.beginPath();
  g.arc(0, -46, 11.6, Math.PI * 1.02, Math.PI * 1.98);
  g.quadraticCurveTo(9, -40, 6 * face, -39);
  g.quadraticCurveTo(2, -45, -7 * face, -38);
  g.quadraticCurveTo(-11, -40, -11.4, -44);
  g.closePath(); g.fill();
  // hair bang
  g.beginPath(); g.moveTo(-3, -55); g.quadraticCurveTo(4 * face, -52, 8 * face, -46); g.quadraticCurveTo(2, -47, -3, -49); g.closePath(); g.fill();
  // eyes
  g.fillStyle = '#2a2333';
  g.beginPath(); g.ellipse(-4 + face * 1.2, -43, 1.7, 2.2, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(4 + face * 1.2, -43, 1.7, 2.2, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath(); g.arc(-4.5 + face * 1.2, -43.8, 0.6, 0, TAU); g.fill();
  g.beginPath(); g.arc(3.5 + face * 1.2, -43.8, 0.6, 0, TAU); g.fill();
  // blush
  g.fillStyle = 'rgba(240,130,130,.35)';
  g.beginPath(); g.ellipse(-7 + face * 1, -40, 2.2, 1.2, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(7 + face * 1, -40, 2.2, 1.2, 0, 0, TAU); g.fill();
  // priest halo
  if (def.id === 'priest') {
    g.strokeStyle = 'rgba(255,224,138,.9)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, -60, 10, 3.4, 0, 0, TAU); g.stroke();
  }
  g.restore();
  g.restore();
}

function drawNpc(g, npc, time) {
  const def = { id: 'npc', cloth: npc.color, accent: '#ffe2a8', hair: npc.hair, skin: '#f2c9a0' };
  const bob = Math.sin(time * 1.8 + npc.x * 0.03) * 0.8;
  g.save();
  g.translate(0, bob);
  drawHero(g, npc.x, npc.y, def, { time, moving: false, dx: 0 });
  g.restore();
}

// ------------------------------------------------------------ monsters

const MONSTER_IMG_PATHS = {
  slime: 'assets/slime.png',
  imp: 'assets/imp.png',
  wolf: 'assets/wolf.png',
  bat: 'assets/bat.png',
  warden: 'assets/warden.png',
  hollow_king: 'assets/hollow_king.png'
};

const MONSTER_IMGS = {};
function getMonsterImg(id) {
  const path = MONSTER_IMG_PATHS[id];
  if (!path) return null;
  if (!MONSTER_IMGS[id]) {
    const img = new Image();
    img.src = path;
    MONSTER_IMGS[id] = img;
  }
  const img = MONSTER_IMGS[id];
  return (img.complete && img.naturalWidth > 0) ? img : null;
}

function drawMonster(g, m, def, time, opts = {}) {
  const t = time;
  const x = opts.x ?? m.x, y = opts.y ?? m.y;
  const s = def.size;
  const dead = !!opts.dead;
  g.save();
  g.translate(x, y);
  if (dead) g.globalAlpha = 0.35;
  // shadow
  g.fillStyle = 'rgba(0,0,0,.28)';
  g.beginPath(); g.ellipse(0, 2, s * 0.95, s * 0.42, 0, 0, TAU); g.fill();

  // Draw the monster art if available
  const img = getMonsterImg(def.id);
  if (img) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const scaleH = def.id === 'wolf' ? s * 2.75 : def.id === 'imp' ? s * 2.65 : s * 2.35;
    const sc = scaleH / ih;
    const dw = iw * sc, dh = ih * sc;

    let sx = 1, sy = 1, oy = 0;
    if (def.id === 'slime') {
      const wob = Math.sin(t * 3.5 + x * 0.02);
      sx = 1 + wob * 0.05;
      sy = 1 - wob * 0.05;
    } else if (def.id === 'imp') {
      oy = Math.sin(t * 4 + x * 0.02) * 2.5;
    } else if (def.id === 'wolf') {
      oy = -Math.abs(Math.sin(t * 7 + x * 0.02)) * 2.2;
      sx = 1 + Math.sin(t * 7 + x * 0.02) * 0.025;
    }

    g.scale(sx, sy);
    g.drawImage(img, -dw / 2, -dh + oy + 4, dw, dh);
    g.restore();
    return;
  }

  if (def.id === 'slime') {
    const wob = Math.sin(t * 3.5 + x * 0.02) * 2;
    g.fillStyle = def.color;
    g.beginPath();
    g.moveTo(-s, 0);
    g.quadraticCurveTo(-s * 1.05, -s * 1.7 - wob, 0, -s * 1.6 - wob);
    g.quadraticCurveTo(s * 1.05, -s * 1.7 - wob, s, 0);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(20,60,60,.5)'; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath(); g.ellipse(-s * 0.35, -s * 1.15, s * 0.22, s * 0.12, -0.5, 0, TAU); g.fill();
    g.fillStyle = '#22313a';
    g.beginPath(); g.arc(-s * 0.35, -s * 0.8, 2.4, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.35, -s * 0.8, 2.4, 0, TAU); g.fill();
  } else if (def.id === 'imp') {
    const bob = Math.sin(t * 4 + x) * 1.5;
    g.fillStyle = def.color;
    rr(g, -s * 0.7, -s * 1.8 + bob, s * 1.4, s * 1.8, s * 0.5); g.fill();
    // horns
    g.fillStyle = '#5d3a22';
    g.beginPath(); g.moveTo(-s * 0.55, -s * 1.8 + bob); g.lineTo(-s * 0.85, -s * 2.4 + bob); g.lineTo(-s * 0.25, -s * 1.95 + bob); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(s * 0.55, -s * 1.8 + bob); g.lineTo(s * 0.85, -s * 2.4 + bob); g.lineTo(s * 0.25, -s * 1.95 + bob); g.closePath(); g.fill();
    g.fillStyle = '#ffe08a';
    g.beginPath(); g.arc(-s * 0.3, -s * 1.25 + bob, 2.6, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.3, -s * 1.25 + bob, 2.6, 0, TAU); g.fill();
    g.fillStyle = '#3a2014';
    g.beginPath(); g.arc(-s * 0.3, -s * 1.25 + bob, 1.2, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.3, -s * 1.25 + bob, 1.2, 0, TAU); g.fill();
  } else if (def.id === 'wolf') {
    const step = Math.sin(t * 8 + x) * 2.5;
    g.fillStyle = def.color;
    g.beginPath(); g.ellipse(0, -s * 0.8, s * 1.15, s * 0.62, 0, 0, TAU); g.fill();
    // legs
    g.fillStyle = '#56704a';
    rr(g, -s * 0.85 + step, -s * 0.45, 5, s * 0.5, 2); g.fill();
    rr(g, s * 0.45 - step, -s * 0.45, 5, s * 0.5, 2); g.fill();
    // tail
    g.strokeStyle = def.color; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-s * 1.05, -s * 1.05); g.quadraticCurveTo(-s * 1.7, -s * 1.5, -s * 1.55, -s * 0.75); g.stroke();
    // head
    g.fillStyle = def.color;
    g.beginPath(); g.arc(s * 0.95, -s * 1.35, s * 0.62, 0, TAU); g.fill();
    // ears
    g.beginPath(); g.moveTo(s * 0.6, -s * 1.85); g.lineTo(s * 0.68, -s * 2.3); g.lineTo(s * 0.95, -s * 1.92); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(s * 1.05, -s * 1.92); g.lineTo(s * 1.3, -s * 2.3); g.lineTo(s * 1.38, -s * 1.8); g.closePath(); g.fill();
    // snout
    g.fillStyle = '#c9d8b8';
    g.beginPath(); g.ellipse(s * 1.45, -s * 1.2, s * 0.32, s * 0.24, 0, 0, TAU); g.fill();
    g.fillStyle = '#2a2333'; g.beginPath(); g.arc(s * 1.68, -s * 1.25, 2, 0, TAU); g.fill();
    // eye
    g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(s * 1.08, -s * 1.5, 2.4, 0, TAU); g.fill();
    g.fillStyle = '#2a2333'; g.beginPath(); g.arc(s * 1.14, -s * 1.5, 1.1, 0, TAU); g.fill();
  } else if (def.id === 'bat') {
    const flap = Math.sin(t * 12 + x) * 0.5;
    const fy = -s * 1.5 + Math.sin(t * 3 + x) * 3;
    g.fillStyle = def.color;
    // wings
    g.beginPath(); g.moveTo(0, fy);
    g.quadraticCurveTo(-s * 1.2, fy - s * (0.9 + flap), -s * 1.8, fy + s * 0.15);
    g.quadraticCurveTo(-s * 1.1, fy + s * 0.2, -s * 0.7, fy + s * 0.5);
    g.quadraticCurveTo(-s * 0.5, fy + s * 0.2, 0, fy + s * 0.3);
    g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, fy);
    g.quadraticCurveTo(s * 1.2, fy - s * (0.9 + flap), s * 1.8, fy + s * 0.15);
    g.quadraticCurveTo(s * 1.1, fy + s * 0.2, s * 0.7, fy + s * 0.5);
    g.quadraticCurveTo(s * 0.5, fy + s * 0.2, 0, fy + s * 0.3);
    g.closePath(); g.fill();
    // body
    g.fillStyle = '#5b3b34';
    g.beginPath(); g.arc(0, fy + s * 0.1, s * 0.5, 0, TAU); g.fill();
    // ears
    g.fillStyle = '#5b3b34';
    g.beginPath(); g.moveTo(-s * 0.35, fy - s * 0.35); g.lineTo(-s * 0.45, fy - s * 0.85); g.lineTo(-s * 0.1, fy - s * 0.45); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(s * 0.35, fy - s * 0.35); g.lineTo(s * 0.45, fy - s * 0.85); g.lineTo(s * 0.1, fy - s * 0.45); g.closePath(); g.fill();
    g.fillStyle = '#ffe08a';
    g.beginPath(); g.arc(-s * 0.2, fy, 2.3, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.2, fy, 2.3, 0, TAU); g.fill();
  } else if (def.id === 'warden') {
    const bob = Math.sin(t * 2.2 + x) * 1.5;
    g.fillStyle = def.color;
    rr(g, -s * 0.55, -s * 1.9 + bob, s * 1.1, s * 1.9, 4); g.fill();
    g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 1.2; g.stroke();
    // ribs
    g.strokeStyle = '#8f8268'; g.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.moveTo(-s * 0.35, -s * (1.45 - i * 0.28) + bob); g.lineTo(s * 0.35, -s * (1.45 - i * 0.28) + bob); g.stroke();
    }
    // skull
    g.fillStyle = '#f2ead6';
    g.beginPath(); g.arc(0, -s * 2.08 + bob, s * 0.5, 0, TAU); g.fill();
    g.fillStyle = '#2a2333';
    g.beginPath(); g.arc(-s * 0.2, -s * 2.08 + bob, 2.6, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.2, -s * 2.08 + bob, 2.6, 0, TAU); g.fill();
    // ember eyes
    g.fillStyle = '#ff9d5c';
    g.beginPath(); g.arc(-s * 0.2, -s * 2.08 + bob, 1.2, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.2, -s * 2.08 + bob, 1.2, 0, TAU); g.fill();
    // blade
    g.fillStyle = '#b9c2cc';
    rr(g, s * 0.55, -s * 1.5 + bob, 4, s * 1.5, 2); g.fill();
  } else if (def.id === 'hollow_king') {
    const float = Math.sin(t * 1.8) * 3;
    // aura
    const grad = g.createRadialGradient(0, -s * 1.2 + float, s * 0.4, 0, -s * 1.2 + float, s * 2.2);
    grad.addColorStop(0, 'rgba(160,110,255,.35)'); grad.addColorStop(1, 'rgba(160,110,255,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(0, -s * 1.2 + float, s * 2.2, 0, TAU); g.fill();
    // cloak
    g.fillStyle = '#2c2440';
    g.beginPath();
    g.moveTo(-s * 1.05, 0); g.lineTo(-s * 0.75, -s * 1.9 + float); g.lineTo(0, -s * 2.3 + float);
    g.lineTo(s * 0.75, -s * 1.9 + float); g.lineTo(s * 1.05, 0); g.closePath(); g.fill();
    g.strokeStyle = '#8a6fc9'; g.lineWidth = 2; g.stroke();
    // inner glow
    g.fillStyle = '#3d3160';
    g.beginPath(); g.ellipse(0, -s * 1.2 + float, s * 0.45, s * 0.8, 0, 0, TAU); g.fill();
    // skull head
    g.fillStyle = '#e8e0f0';
    g.beginPath(); g.arc(0, -s * 2.05 + float, s * 0.5, 0, TAU); g.fill();
    g.fillStyle = '#2a2333';
    g.beginPath(); g.ellipse(-s * 0.2, -s * 2.05 + float, 3, 4, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(s * 0.2, -s * 2.05 + float, 3, 4, 0, 0, TAU); g.fill();
    g.fillStyle = '#b48aff';
    g.beginPath(); g.arc(-s * 0.2, -s * 2.05 + float, 1.6, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.2, -s * 2.05 + float, 1.6, 0, TAU); g.fill();
    // crown
    g.fillStyle = '#ffd76b';
    g.beginPath();
    g.moveTo(-s * 0.5, -s * 2.4 + float); g.lineTo(-s * 0.62, -s * 2.8 + float); g.lineTo(-s * 0.25, -s * 2.55 + float);
    g.lineTo(0, -s * 2.9 + float); g.lineTo(s * 0.25, -s * 2.55 + float); g.lineTo(s * 0.62, -s * 2.8 + float);
    g.lineTo(s * 0.5, -s * 2.4 + float); g.closePath(); g.fill();
  }
  g.restore();
}

// ------------------------------------------------------------ renderer

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = 0; this.H = 0;
    this.zoom = 1;
    this.staticLayer = null;
    this.mapId = null;
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.W = w; this.H = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    // Also keep the whole map height visible on tall phones so no empty space shows.
    this.zoom = Math.max(0.7, Math.min(1.45, Math.max(Math.min(w, h) / 560, h / 945)));
  }

  setMap(mapId) {
    if (this.mapId === mapId && this.staticLayer) return;
    this.mapId = mapId;
    this.staticLayer = this.buildStatic(mapId);
  }

  buildStatic(mapId) {
    const map = MAPS[mapId];
    const c = document.createElement('canvas');
    c.width = map.w; c.height = map.h;
    const g = c.getContext('2d');
    const rnd = makeRng(hashStr(mapId));
    const theme = map.theme;

    if (theme === 'town') {
      g.fillStyle = '#8cbb6d'; g.fillRect(0, 0, map.w, map.h);
      // soft grass patches
      for (let i = 0; i < 90; i++) {
        const x = rnd() * map.w, y = rnd() * map.h, r = 24 + rnd() * 60;
        g.fillStyle = rnd() < 0.5 ? 'rgba(110,160,84,.25)' : 'rgba(160,205,120,.2)';
        g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, TAU); g.fill();
      }
    } else if (theme === 'wilds') {
      g.fillStyle = '#7aa85f'; g.fillRect(0, 0, map.w, map.h);
      for (let i = 0; i < 140; i++) {
        const x = rnd() * map.w, y = rnd() * map.h, r = 26 + rnd() * 70;
        g.fillStyle = rnd() < 0.5 ? 'rgba(90,140,72,.3)' : 'rgba(150,190,110,.22)';
        g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, TAU); g.fill();
      }
    } else {
      g.fillStyle = '#33304a'; g.fillRect(0, 0, map.w, map.h);
      // floor tiles
      for (let x = 0; x < map.w; x += 64) {
        for (let y = 0; y < map.h; y += 64) {
          const v = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
          g.fillStyle = `rgba(255,255,255,${0.015 + Math.abs(v) * 0.03})`;
          g.fillRect(x + 2, y + 2, 60, 60);
          g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1.5;
          g.strokeRect(x + 1.5, y + 1.5, 61, 61);
        }
      }
    }

    // paths
    for (const p of map.paths || []) {
      const col = theme === 'wilds' ? '#c4a878' : '#dcc9a0';
      g.fillStyle = col; rr(g, p.x, p.y, p.w, p.h, 10); g.fill();
      g.fillStyle = 'rgba(0,0,0,.07)';
      for (let i = 0; i < Math.max(2, (p.w * p.h) / 2600); i++) {
        const px = p.x + rnd() * p.w, py = p.y + rnd() * p.h;
        g.beginPath(); g.ellipse(px, py, 3 + rnd() * 4, 2 + rnd() * 2, rnd() * 3, 0, TAU); g.fill();
      }
    }
    if (mapId === 'town') {
      // plaza
      g.fillStyle = '#e0cda6'; g.beginPath(); g.arc(640, 560, 118, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(120,90,50,.25)'; g.lineWidth = 3;
      g.beginPath(); g.arc(640, 560, 88, 0, TAU); g.stroke();
      g.beginPath(); g.arc(640, 560, 56, 0, TAU); g.stroke();
      // fountain
      g.fillStyle = '#9fb6c9'; g.beginPath(); g.arc(640, 560, 34, 0, TAU); g.fill();
      g.fillStyle = '#6f8ea8'; g.beginPath(); g.arc(640, 560, 26, 0, TAU); g.fill();
      g.fillStyle = '#e0cda6'; g.beginPath(); g.arc(640, 560, 10, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.arc(632, 552, 6, 0, TAU); g.fill();
    }

    // grass tufts / flowers / cracks
    if (theme !== 'dungeon') {
      for (let i = 0; i < 260; i++) {
        const x = rnd() * map.w, y = rnd() * map.h;
        if (rnd() < 0.6) {
          g.strokeStyle = 'rgba(60,110,55,.5)'; g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y - 6); g.moveTo(x, y); g.lineTo(x + 3, y - 7); g.moveTo(x, y); g.lineTo(x, y - 8); g.stroke();
        } else {
          const cols = ['#fff2b0', '#ffd0dc', '#cfe4ff', '#ffe08a'];
          g.fillStyle = cols[Math.floor(rnd() * cols.length)];
          g.beginPath(); g.arc(x, y, 2.4, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,220,90,.9)'; g.beginPath(); g.arc(x, y, 1, 0, TAU); g.fill();
        }
      }
    }

    // buildings (behind trees but in static layer)
    for (const b of map.buildings) this.drawBuilding(g, b);

    // dungeon pillars and walls
    if (theme === 'dungeon') {
      for (const s of map.solids) {
        const isBorder = s.w >= map.w - 70 || s.h >= map.h - 70 || s.x === 0 || s.y === 0;
        g.fillStyle = isBorder ? '#211d33' : '#4a4468';
        rr(g, s.x, s.y, s.w, s.h, isBorder ? 4 : 8); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2; g.stroke();
        if (!isBorder) {
          g.fillStyle = 'rgba(255,255,255,.09)';
          rr(g, s.x + 4, s.y + 4, s.w - 8, 8, 4); g.fill();
          g.fillStyle = 'rgba(0,0,0,.25)';
          rr(g, s.x + 4, s.y + s.h - 10, s.w - 8, 6, 3); g.fill();
        }
      }
    }
    // rocks in wilds
    if (mapId === 'wilds') {
      for (const s of map.solids) {
        if (s.w >= map.w - 40 || s.h >= map.h - 40 || s.x === 0 || s.y === 0 || s.x === 1576 || s.w === 24) continue;
        g.fillStyle = '#9aa3ad';
        g.beginPath();
        g.moveTo(s.x, s.y + s.h); g.lineTo(s.x + s.w * 0.12, s.y + s.h * 0.3); g.lineTo(s.x + s.w * 0.45, s.y);
        g.lineTo(s.x + s.w * 0.85, s.y + s.h * 0.18); g.lineTo(s.x + s.w, s.y + s.h);
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.22)';
        g.beginPath(); g.moveTo(s.x + s.w * 0.3, s.y + s.h * 0.35); g.lineTo(s.x + s.w * 0.48, s.y + s.h * 0.1); g.lineTo(s.x + s.w * 0.62, s.y + s.h * 0.35); g.closePath(); g.fill();
      }
    }

    // trees
    for (const [tx, ty] of map.trees || []) this.drawTree(g, tx, ty, rnd);

    return c;
  }

  drawBuilding(g, b) {
    const roofH = Math.round(b.h * 0.48);
    // ground shadow
    g.fillStyle = 'rgba(0,0,0,.18)';
    rr(g, b.x + 6, b.y + b.h - 6, b.w, 16, 8); g.fill();
    // wall
    g.fillStyle = b.wall;
    rr(g, b.x, b.y, b.w, b.h, 6); g.fill();
    g.strokeStyle = 'rgba(70,45,25,.45)'; g.lineWidth = 2.5; g.stroke();
    // timber frame
    g.strokeStyle = 'rgba(110,70,40,.5)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(b.x + 10, b.y + b.h); g.lineTo(b.x + 10, b.y + roofH + 6); g.moveTo(b.x + b.w - 10, b.y + b.h); g.lineTo(b.x + b.w - 10, b.y + roofH + 6); g.stroke();
    // roof
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(b.x - 12, b.y + roofH + 6); g.lineTo(b.x + 14, b.y - 10); g.lineTo(b.x + b.w - 14, b.y - 10); g.lineTo(b.x + b.w + 12, b.y + roofH + 6);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2.5; g.stroke();
    // roof shingle lines
    g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const yy = b.y - 10 + ((roofH + 16) * i) / 4;
      g.beginPath(); g.moveTo(b.x + 4 - i * 3, yy); g.lineTo(b.x + b.w - 4 + i * 3, yy); g.stroke();
    }
    // roof highlight
    g.fillStyle = 'rgba(255,255,255,.13)';
    g.beginPath(); g.moveTo(b.x + 14, b.y - 8); g.lineTo(b.x + b.w - 14, b.y - 8); g.lineTo(b.x + b.w - 30, b.y + 8); g.lineTo(b.x + 30, b.y + 8); g.closePath(); g.fill();
    // door
    const dx = b.x + b.w / 2 - 17, dy = b.y + b.h - 44;
    g.fillStyle = '#6b4226'; rr(g, dx, dy, 34, 44, 6); g.fill();
    g.strokeStyle = 'rgba(40,24,12,.6)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#f0c15a'; g.beginPath(); g.arc(dx + 26, dy + 24, 2.6, 0, TAU); g.fill();
    // windows
    g.fillStyle = '#ffe6a8';
    const wy = b.y + roofH + 14;
    rr(g, b.x + 22, wy, 24, 22, 4); g.fill();
    rr(g, b.x + b.w - 46, wy, 24, 22, 4); g.fill();
    g.strokeStyle = 'rgba(80,50,25,.6)'; g.lineWidth = 2;
    rr(g, b.x + 22, wy, 24, 22, 4); g.stroke();
    rr(g, b.x + b.w - 46, wy, 24, 22, 4); g.stroke();
    g.beginPath(); g.moveTo(b.x + 34, wy); g.lineTo(b.x + 34, wy + 22); g.moveTo(b.x + 22, wy + 11); g.lineTo(b.x + 46, wy + 11);
    g.moveTo(b.x + b.w - 34, wy); g.lineTo(b.x + b.w - 34, wy + 22); g.moveTo(b.x + b.w - 46, wy + 11); g.lineTo(b.x + b.w - 22, wy + 11); g.stroke();
    // sign
    g.fillStyle = 'rgba(52,34,20,.9)';
    rr(g, b.x + b.w / 2 - 34, b.y + roofH + 4, 68, 20, 6); g.fill();
    g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffe2a8'; g.fillText(b.label, b.x + b.w / 2, b.y + roofH + 14.5);
  }

  drawTree(g, x, y, rnd) {
    g.fillStyle = 'rgba(0,0,0,.2)';
    g.beginPath(); g.ellipse(x + 4, y + 6, 26, 12, 0, 0, TAU); g.fill();
    g.fillStyle = '#7a5230';
    rr(g, x - 6, y - 14, 12, 26, 4); g.fill();
    g.strokeStyle = 'rgba(50,30,15,.5)'; g.lineWidth = 1.5; g.stroke();
    const greens = ['#4f8f4a', '#5aa356', '#6cb463', '#3f7f42'];
    const c1 = greens[Math.floor(rnd() * 3)], c2 = greens[3];
    g.fillStyle = c2;
    g.beginPath(); g.arc(x - 16, y - 34, 22, 0, TAU); g.arc(x + 16, y - 34, 22, 0, TAU); g.arc(x, y - 52, 24, 0, TAU); g.fill();
    g.fillStyle = c1;
    g.beginPath(); g.arc(x - 10, y - 42, 20, 0, TAU); g.arc(x + 12, y - 44, 18, 0, TAU); g.arc(x, y - 60, 19, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.16)';
    g.beginPath(); g.arc(x - 10, y - 60, 9, 0, TAU); g.fill();
    g.beginPath(); g.arc(x - 18, y - 44, 6, 0, TAU); g.fill();
  }

  // ------------------------------------------------------------ frame

  draw(st, dt, time) {
    const g = this.g;
    const mapId = st.mapId;
    const map = MAPS[mapId];
    if (!map) return;
    this.setMap(mapId);
    const zoom = this.zoom;
    const W = this.W, H = this.H;
    const viewW = W / zoom, viewH = H / zoom;
    const px = st.localPos.x, py = st.localPos.y;
    let camX = px - viewW / 2, camY = py - viewH / 2;
    camX = Math.max(0, Math.min(Math.max(0, map.w - viewW), camX));
    camY = Math.max(0, Math.min(Math.max(0, map.h - viewH), camY));
    this.cam = st.cam = { x: camX, y: camY };

    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Ground color backdrop in case the view is larger than the map.
    g.fillStyle = map.theme === 'dungeon' ? '#211d33' : '#7aa85f';
    g.fillRect(0, 0, W, H);
    g.save();
    g.scale(zoom, zoom);
    g.translate(-camX, -camY);

    // static ground
    g.drawImage(this.staticLayer, 0, 0);

    // water (animated)
    for (const w of map.water || []) {
      g.save();
      rr(g, w.x, w.y, w.w, w.h, 18); g.clip();
      g.fillStyle = '#5aa9c9'; g.fillRect(w.x, w.y, w.w, w.h);
      const grad = g.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
      grad.addColorStop(0, 'rgba(140,220,240,.45)'); grad.addColorStop(1, 'rgba(30,90,130,.35)');
      g.fillStyle = grad; g.fillRect(w.x, w.y, w.w, w.h);
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2.5; g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const yy = w.y + 18 + i * (w.h / 5.5);
        g.beginPath();
        for (let xx = w.x + 10; xx < w.x + w.w - 10; xx += 12) {
          const yv = yy + Math.sin(xx * 0.05 + time * 1.5 + i) * 3;
          xx === w.x + 10 ? g.moveTo(xx, yv) : g.lineTo(xx, yv);
        }
        g.stroke();
      }
      g.restore();
      g.strokeStyle = 'rgba(40,80,90,.55)'; g.lineWidth = 3;
      rr(g, w.x, w.y, w.w, w.h, 18); g.stroke();
    }

    // dungeon sigil
    for (const d of map.decor || []) {
      if (d.type === 'sigil') {
        const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
        g.save();
        g.strokeStyle = `rgba(180,138,255,${0.35 + pulse * 0.35})`; g.lineWidth = 4;
        g.beginPath(); g.arc(d.x, d.y, d.r, 0, TAU); g.stroke();
        g.lineWidth = 2;
        g.beginPath(); g.arc(d.x, d.y, d.r * 0.72, 0, TAU); g.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + time * 0.15;
          g.beginPath(); g.arc(d.x + Math.cos(a) * d.r * 0.86, d.y + Math.sin(a) * d.r * 0.86, 6, 0, TAU);
          g.fillStyle = `rgba(255,215,107,${0.35 + pulse * 0.3})`; g.fill();
        }
        g.restore();
      }
    }

    // portals
    for (const p of map.portals) {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.5 + cx * 0.01);
      const portalCol = map.theme === 'town' ? '#f0c15a' : (map.theme === 'wilds' ? '#9fe1ff' : '#c58aff');
      g.save();
      const grad = g.createRadialGradient(cx, cy, 4, cx, cy, 44);
      grad.addColorStop(0, 'rgba(255,255,255,.55)'); grad.addColorStop(0.45, portalCol); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.75;
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(cx, cy, 40, 34, 0, 0, TAU); g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(cx, cy, 26 + pulse * 6, 22 + pulse * 5, 0, 0, TAU); g.stroke();
      g.restore();
      // label
      const label = p.label || '';
      g.font = 'bold 11px "Trebuchet MS", sans-serif';
      const w = g.measureText(label).width + 16;
      g.fillStyle = 'rgba(14,22,32,.78)';
      rr(g, cx - w / 2, p.y - 24, w, 19, 9); g.fill();
      outlineText(g, label, cx, p.y - 14, '#ffe2a8', 'rgba(0,0,0,0)', 1, 'bold 11px "Trebuchet MS", sans-serif');
    }

    // NPCs
    for (const npc of Object.values(NPCS)) {
      if (npc.map !== mapId) continue;
      drawNpc(g, npc, time);
      outlineText(g, npc.name, npc.x, npc.y + 14, '#fff6dd', 'rgba(20,16,30,.9)', 3, 'bold 11px "Trebuchet MS", sans-serif');
      const mark = st.npcMarks && st.npcMarks[npc.id];
      if (mark) {
        const my = npc.y - 74 + Math.sin(time * 3 + npc.x) * 3;
        g.font = 'bold 22px Georgia, serif';
        outlineText(g, mark, npc.x, my, mark === '!' ? '#ffe08a' : '#9ff0a8', 'rgba(30,20,10,.95)', 5, 'bold 22px Georgia, serif');
      }
    }

    // target ring
    if (st.targetId) {
      const tm = st.monsters.get(st.targetId);
      if (tm && !tm.dead) {
        g.save();
        g.strokeStyle = 'rgba(255,120,90,.9)'; g.lineWidth = 2.5;
        const r = (MONSTERS[tm.type]?.size || 20) + 8;
        g.beginPath(); g.ellipse(tm.x, tm.y, r * 1.15, r * 0.55, 0, 0, TAU); g.stroke();
        g.restore();
      }
    }

    // monsters
    for (const m of st.monsters.values()) {
      const def = MONSTERS[m.type];
      if (!def) continue;
      const dead = m.dead;
      if (dead && time * 1000 > (m.deadAt || 0) + 2000) continue;
      if (m.x < camX - 80 || m.x > camX + viewW + 80 || m.y < camY - 80 || m.y > camY + viewH + 80) continue;
      drawMonster(g, m, def, time, { dead });
      if (!dead && (m.hp < m.maxHp || st.targetId === m.id)) {
        const w = Math.max(34, def.size * 1.8), hx = m.x - w / 2, hy = m.y - def.size * (def.id === 'hollow_king' ? 3.2 : 2.55) - 8;
        g.fillStyle = 'rgba(0,0,0,.55)'; rr(g, hx, hy, w, 6, 3); g.fill();
        g.fillStyle = def.boss ? '#c58aff' : '#ff7a6a'; rr(g, hx + 1, hy + 1, Math.max(0, (w - 2) * Math.max(0, m.hp / m.maxHp)), 4, 2); g.fill();
        if (st.targetId === m.id || def.boss) {
          outlineText(g, `${def.name}`, m.x, hy - 9, def.boss ? '#e6d4ff' : '#fff', 'rgba(20,16,30,.9)', 3, 'bold 11px "Trebuchet MS", sans-serif');
        }
      }
      if (m.slowed) {
        g.fillStyle = 'rgba(127,216,255,.22)';
        g.beginPath(); g.ellipse(m.x, m.y - 10, def.size * 1.2, def.size * 1.5, 0, 0, TAU); g.fill();
      }
      if (m.poison) {
        g.fillStyle = 'rgba(139,224,107,.8)';
        for (let i = 0; i < 3; i++) {
          const a = time * 3 + i * 2.1;
          g.beginPath(); g.arc(m.x + Math.cos(a) * def.size * 0.9, m.y - def.size * 1.4 + Math.sin(a) * 6, 2.2, 0, TAU); g.fill();
        }
      }
    }

    // other players
    for (const p of st.players.values()) {
      if (p.id === st.selfId) continue;
      const def = CLASSES[p.cls];
      if (!def) continue;
      if (p.x < camX - 80 || p.x > camX + viewW + 80 || p.y < camY - 100 || p.y > camY + viewH + 80) continue;
      drawHero(g, p.x, p.y, def, { time, moving: p.moving, dx: p.dx, dead: p.dead });
      if (p.shield && !p.dead) {
        g.strokeStyle = 'rgba(255,233,168,.75)'; g.lineWidth = 2;
        g.beginPath(); g.arc(p.x, p.y - 28, 30, 0, TAU); g.stroke();
      }
      outlineText(g, p.name, p.x, p.y + 14, p.partyId && p.partyId === st.myPartyId ? '#ffe08a' : '#f4efe2', 'rgba(20,16,30,.9)', 3, 'bold 11px "Trebuchet MS", sans-serif');
      if (!p.dead) {
        const w = 40, hx = p.x - w / 2, hy = p.y - 66;
        g.fillStyle = 'rgba(0,0,0,.55)'; rr(g, hx, hy, w, 5, 2.5); g.fill();
        g.fillStyle = '#6fd3a0'; rr(g, hx + 0.5, hy + 0.5, Math.max(0, (w - 1) * Math.max(0, p.hp / p.maxHp)), 4, 2); g.fill();
        outlineText(g, `Lv ${p.level}`, p.x, p.y + 25, '#cfe4ff', 'rgba(20,16,30,.9)', 3, 'bold 9px "Trebuchet MS", sans-serif');
      }
    }

    // self
    const self = st.self;
    if (self) {
      const def = CLASSES[self.cls];
      drawHero(g, px, py, def, { time, moving: st.selfMoving, dx: st.selfDx, dead: st.selfDead });
      if (self.id && st.shieldUntil > time) {
        g.strokeStyle = 'rgba(255,233,168,.8)'; g.lineWidth = 2.2;
        g.beginPath(); g.arc(px, py - 28, 32, 0, TAU); g.stroke();
      }
      if (st.selfDead) outlineText(g, self.name, px, py + 14, '#ffb3a6', 'rgba(20,16,30,.9)', 3, 'bold 11px "Trebuchet MS", sans-serif');
    }

    // fx
    for (const e of st.fx) {
      const k = (time * 1000 - e.t0) / e.dur;
      if (k >= 1) continue;
      this.drawFx(g, e, k, time);
    }

    // floating texts
    for (const f of st.floats) {
      const k = (time * 1000 - f.t0) / f.dur;
      if (k >= 1) continue;
      const yy = f.y - k * 34;
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      outlineText(g, f.text, f.x, yy, f.color, 'rgba(16,12,24,.9)', f.size > 13 ? 4 : 3, `bold ${f.size}px "Trebuchet MS", sans-serif`);
      g.globalAlpha = 1;
    }

    // torch light in dungeon
    g.restore();
    if (map.theme === 'dungeon') {
      const rg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
      rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(8,6,20,.55)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
  }

  drawFx(g, e, k, time) {
    const fade = 1 - k;
    switch (e.kind) {
      case 'slash':
      case 'miss': {
        const ang = Math.atan2((e.ty ?? e.y) - e.y, (e.tx ?? e.x) - e.x);
        const r = e.kind === 'miss' ? (e.range || 60) * 0.8 : 42;
        g.save();
        g.globalAlpha = fade;
        g.strokeStyle = e.kind === 'miss' ? 'rgba(255,255,255,.7)' : (e.color || '#ffe2a8');
        g.lineWidth = 6 * fade + 1;
        g.lineCap = 'round';
        g.beginPath();
        const sweep = 1.5;
        const a0 = ang - sweep / 2 + k * 0.4;
        g.arc(e.x, e.y - 22, r, a0, a0 + sweep);
        g.stroke();
        g.restore();
        break;
      }
      case 'bolt': {
        const tx = e.tx, ty = e.ty, sx = e.x, sy = e.y - 26;
        const hy = sy + (ty - 22 - sy) * k, hx = sx + (tx - sx) * k;
        const tl = 0.3;
        const k0 = Math.max(0, k - tl);
        const bx = sx + (tx - sx) * k0, by = sy + (ty - 22 - sy) * k0;
        g.save();
        g.strokeStyle = e.color || '#ffb14a';
        g.lineWidth = e.big ? 7 : 4;
        g.lineCap = 'round';
        g.globalAlpha = fade * 0.9 + 0.1;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(hx, hy); g.stroke();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(hx, hy, e.big ? 5 : 3.5, 0, TAU); g.fill();
        g.restore();
        break;
      }
      case 'aoe': {
        g.save();
        const r = e.r * (0.55 + k * 0.45);
        g.globalAlpha = fade;
        g.fillStyle = e.color || '#ffd76b';
        g.globalAlpha = fade * 0.22;
        g.beginPath(); g.arc(e.x, e.y, r, 0, TAU); g.fill();
        g.globalAlpha = fade * 0.9;
        g.strokeStyle = e.color || '#ffd76b';
        g.lineWidth = 4 * fade + 1;
        g.beginPath(); g.arc(e.x, e.y, r, 0, TAU); g.stroke();
        g.restore();
        break;
      }
      case 'death': {
        g.save();
        g.globalAlpha = fade * 0.85;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + e.x;
          const rr2 = (e.boss ? 46 : 22) * k;
          g.fillStyle = e.color || '#ccc';
          g.beginPath(); g.arc(e.x + Math.cos(a) * rr2, e.y - 16 + Math.sin(a) * rr2 * 0.7, (1 - k) * (e.boss ? 9 : 5) + 2, 0, TAU); g.fill();
        }
        g.restore();
        break;
      }
      case 'heal':
      case 'mana':
      case 'buff':
      case 'shield':
      case 'dash':
      case 'respawn':
      case 'levelup': {
        const col = e.color || (e.kind === 'mana' ? '#7fc2ff' : '#9ff0a8');
        g.save();
        g.globalAlpha = fade;
        g.strokeStyle = col; g.lineWidth = 3;
        const r = 20 + k * (e.kind === 'levelup' ? 60 : 30);
        g.beginPath(); g.arc(e.x, e.y - 20, r, 0, TAU); g.stroke();
        if (e.kind === 'levelup') {
          g.strokeStyle = '#fff2b0'; g.lineWidth = 2;
          g.beginPath(); g.arc(e.x, e.y - 20, r * 0.65, 0, TAU); g.stroke();
        }
        g.restore();
        break;
      }
    }
  }
}
