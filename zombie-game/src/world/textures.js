// ============================================================
// NIGHTFALL — procedural canvas textures (zero external assets)
// ============================================================
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(canvas, repeat = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function rand(seed) {
  // deterministic mulberry32
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function speckle(ctx, w, h, count, colors, sizeMin, sizeMax, alpha, rng) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.3 + rng() * 0.7);
    ctx.fillStyle = colors[(rng() * colors.length) | 0];
    const s = sizeMin + rng() * (sizeMax - sizeMin);
    ctx.fillRect(rng() * w, rng() * h, s, s);
  }
  ctx.globalAlpha = 1;
}

function cracks(ctx, w, h, count, color, rng, width = 1.5) {
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = 0.25 + rng() * 0.4;
    ctx.lineWidth = width * (0.5 + rng());
    ctx.beginPath();
    let x = rng() * w, y = rng() * h;
    ctx.moveTo(x, y);
    const steps = 3 + (rng() * 6) | 0;
    for (let s = 0; s < steps; s++) {
      x += (rng() - 0.5) * 70;
      y += (rng() - 0.5) * 70;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---------- ground: dead grass / dirt ----------
export function groundTexture(seed = 7) {
  const [c, ctx] = makeCanvas(512, 512);
  const rng = rand(seed);
  ctx.fillStyle = '#2b3126';
  ctx.fillRect(0, 0, 512, 512);
  // patchy dirt
  for (let i = 0; i < 46; i++) {
    const x = rng() * 512, y = rng() * 512, r = 20 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dirt = rng() > 0.5;
    g.addColorStop(0, dirt ? 'rgba(58,50,38,0.55)' : 'rgba(38,46,32,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, 512, 512, 5200, ['#39412f', '#242a1e', '#4a4433', '#1d2118'], 1, 3, 0.5, rng);
  // dead grass tufts
  ctx.strokeStyle = '#4d5340';
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.25 + rng() * 0.5;
    ctx.lineWidth = 1;
    const x = rng() * 512, y = rng() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 5, y - 3 - rng() * 6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  cracks(ctx, 512, 512, 10, '#171a13', rng, 2);
  return toTexture(c, 26);
}

// ---------- asphalt road ----------
export function roadTexture(seed = 21) {
  const [c, ctx] = makeCanvas(512, 512);
  const rng = rand(seed);
  ctx.fillStyle = '#26282b';
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 7000, ['#1c1e21', '#303336', '#22252a', '#14161a'], 1, 3, 0.55, rng);
  cracks(ctx, 512, 512, 16, '#101113', rng, 2.4);
  // patches
  for (let i = 0; i < 8; i++) {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#191b1e';
    ctx.fillRect(rng() * 460, rng() * 460, 30 + rng() * 90, 20 + rng() * 70);
  }
  ctx.globalAlpha = 1;
  // faint lane line remnant
  ctx.strokeStyle = 'rgba(210,200,150,0.28)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 44]);
  ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.stroke();
  ctx.setLineDash([]);
  return toTexture(c, 8);
}

// ---------- concrete / plaster wall ----------
export function wallTexture(seed = 5, base = '#565c61') {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = rand(seed);
  ctx.fillStyle = base || '#565c61';
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 2600, ['#4a5055', '#656b70', '#3f4448'], 1, 4, 0.5, rng);
  cracks(ctx, 256, 256, 7, '#33373a', rng, 1.4);
  // water stains
  for (let i = 0; i < 6; i++) {
    const x = rng() * 256;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(30,32,34,0)');
    g.addColorStop(1, 'rgba(24,26,28,0.4)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 10 + rng() * 34, 256);
  }
  return toTexture(c, 3);
}

// ---------- brick ----------
export function brickTexture(seed = 11) {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = rand(seed);
  ctx.fillStyle = '#3a2f2b';
  ctx.fillRect(0, 0, 256, 256);
  const bw = 42, bh = 18;
  for (let row = 0; row < 256 / bh + 1; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < 256 / bw + 1; col++) {
      const x = col * bw + off, y = row * bh;
      const shade = 60 + (rng() * 46) | 0;
      ctx.fillStyle = `rgb(${shade + 22},${shade - 4},${shade - 12})`;
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
  }
  speckle(ctx, 256, 256, 1400, ['#00000033', '#ffffff14'], 1, 3, 0.4, rng);
  return toTexture(c, 4);
}

// ---------- rusted metal ----------
export function metalTexture(seed = 31) {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = rand(seed);
  ctx.fillStyle = '#4d5257';
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 2400, ['#5a6066', '#3d4247', '#6a6055'], 1, 4, 0.5, rng);
  // rust patches
  for (let i = 0; i < 24; i++) {
    const x = rng() * 256, y = rng() * 256, r = 6 + rng() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(120,62,30,0.55)');
    g.addColorStop(1, 'rgba(120,62,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return toTexture(c, 2);
}

// ---------- building facade with windows ----------
export function facadeTexture(seed = 3, litWindowChance = 0.16) {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  const rng = rand(seed);
  ctx.fillStyle = '#3f4448';
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, 3600, ['#363b3f', '#484e52', '#2e3236'], 1, 4, 0.5, rng);
  cracks(ctx, W, H, 8, '#26292c', rng, 1.6);

  const cols = 5, rows = 6;
  const cellW = W / cols, cellH = H / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cellW + cellW * 0.24;
      const y = r * cellH + cellH * 0.2;
      const w = cellW * 0.52, h = cellH * 0.55;
      const broken = rng() < 0.3;
      if (broken) {
        // shattered window: dark hole + jagged shards
        ctx.fillStyle = '#0a0b0d';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(150,160,170,0.5)';
        for (let s = 0; s < 6; s++) {
          ctx.beginPath();
          const sx = x + rng() * w, sy = y + rng() * h;
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + (rng() - 0.5) * 16, sy + rng() * 14);
          ctx.lineTo(sx + rng() * 14, sy + (rng() - 0.5) * 12);
          ctx.closePath(); ctx.fill();
        }
      } else if (rng() < litWindowChance) {
        // warm lit window
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#e8b464');
        g.addColorStop(1, '#a06a2c');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(40,30,20,0.85)';
        ctx.fillRect(x + w / 2 - 1.5, y, 3, h);
        ctx.fillRect(x, y + h / 2 - 1.5, w, 3);
      } else {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#161a1e');
        g.addColorStop(1, '#0d1013');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(90,100,110,0.35)';
        ctx.fillRect(x, y, w, 2);
        ctx.fillStyle = 'rgba(60,66,72,0.5)';
        ctx.fillRect(x + w / 2 - 1.5, y, 3, h);
        ctx.fillRect(x, y + h / 2 - 1.5, w, 3);
      }
      // frame
      ctx.strokeStyle = '#2a2d30';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);
    }
  }
  return toTexture(c, 1);
}

// ---------- radial glow sprite (lights, muzzle flash, moon) ----------
export function glowSprite(inner = 'rgba(255,220,150,1)', outer = 'rgba(255,180,80,0)') {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, inner.replace(',1)', ',0.5)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- soft blob shadow ----------
export function blobShadow() {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------- sky dome gradient: see skyTexture() at end of file ----------

// ---------- blood decal ----------
export function bloodDecal(seed = 1) {
  const [c, ctx] = makeCanvas(128, 128);
  const rng = rand(seed);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(112,8,8,0.9)');
  g.addColorStop(0.55, 'rgba(84,6,6,0.65)');
  g.addColorStop(1, 'rgba(60,4,4,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(64, 64, 58, 52, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2, d = 20 + rng() * 52;
    const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
    ctx.globalAlpha = 0.3 + rng() * 0.5;
    ctx.fillStyle = '#6e0808';
    ctx.beginPath(); ctx.arc(x, y, 1.5 + rng() * 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- bullet hole ----------
export function bulletHole() {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.95)');
  g.addColorStop(0.35, 'rgba(10,10,10,0.8)');
  g.addColorStop(0.7, 'rgba(40,40,40,0.35)');
  g.addColorStop(1, 'rgba(60,60,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- road roughness: wet asphalt + puddles (dark = shiny) ----------
// white/light = rough (dry), dark = smooth (puddle). Used as roughnessMap so
// puddles pick up moon/lamp reflections from the PMREM environment.
export function roadRoughnessTexture(seed = 21) {
  const [c, ctx] = makeCanvas(512, 512);
  const rng = rand(seed + 5);
  ctx.fillStyle = '#c9c9c9';            // dry asphalt ~0.79 roughness
  ctx.fillRect(0, 0, 512, 512);
  // subtle dry variation
  speckle(ctx, 512, 512, 2400, ['#bcbcbc', '#d4d4d4', '#b2b2b2'], 2, 5, 0.5, rng);
  // puddle blobs — smooth (dark) with soft edges
  const blob = (x, y, r, tone) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, tone);
    g.addColorStop(0.35, tone);
    g.addColorStop(0.75, tone.replace('0.95', '0.5'));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.55 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < 14; i++) {
    blob(rng() * 512, rng() * 512, 26 + rng() * 60, 'rgba(18,18,20,0.95)');
  }
  // damp streaks (tire tracks / seams) — moderately smooth
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 10; i++) {
    const x = rng() * 512;
    const g = ctx.createLinearGradient(x, 0, x + 30, 0);
    g.addColorStop(0, 'rgba(90,90,95,0)');
    g.addColorStop(0.5, 'rgba(90,90,95,0.7)');
    g.addColorStop(1, 'rgba(90,90,95,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 30, 512);
  }
  ctx.globalAlpha = 1;
  return toTexture(c, 1, false); // linear data — not sRGB
}

// ---------- wooden signboard with text ----------
export function signTexture(lines) {
  const [c, ctx] = makeCanvas(256, 96);
  const rng = rand(3);
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(0, 0, 256, 96);
  // wood grain
  ctx.strokeStyle = 'rgba(40,24,12,0.5)';
  for (let i = 0; i < 26; i++) {
    ctx.globalAlpha = 0.2 + rng() * 0.3;
    ctx.lineWidth = 1 + rng() * 2;
    const y = rng() * 96;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + (rng() - 0.5) * 10, 170, y + (rng() - 0.5) * 10, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // border
  ctx.strokeStyle = '#3a2712';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 90);
  // text
  ctx.fillStyle = '#f2e6cf';
  ctx.font = 'bold 40px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillText(lines, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- sky: deeper gradient + soft cloud bands ----------
export function skyTexture() {
  const [c, ctx] = makeCanvas(256, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#010204');
  g.addColorStop(0.42, '#060b14');
  g.addColorStop(0.62, '#0b1322');
  g.addColorStop(0.78, '#142036');
  g.addColorStop(0.92, '#1b2c47');
  g.addColorStop(1.0, '#121a2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  // moonlit cloud bands (soft, horizontal)
  const rng = rand(9);
  for (let i = 0; i < 9; i++) {
    const y = 90 + rng() * 300;
    const h = 14 + rng() * 36;
    const cg = ctx.createLinearGradient(0, y - h, 0, y + h);
    const a = 0.05 + rng() * 0.10;
    cg.addColorStop(0, 'rgba(120,150,200,0)');
    cg.addColorStop(0.5, `rgba(130,160,210,${a})`);
    cg.addColorStop(1, 'rgba(120,150,200,0)');
    ctx.fillStyle = cg;
    // wavy band
    ctx.beginPath();
    ctx.moveTo(0, y - h);
    for (let x = 0; x <= 256; x += 32) {
      ctx.lineTo(x, y - h + Math.sin(x * 0.05 + i) * 6);
    }
    for (let x = 256; x >= 0; x -= 32) {
      ctx.lineTo(x, y + h + Math.sin(x * 0.04 + i * 2) * 8);
    }
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- tangent-space normal map derived from any texture above ----------
// Reads the source canvas (tex.image), runs a wrapping Sobel filter over its
// luminance and returns a LINEAR (non-sRGB) normal map aligned 1:1 with the
// color/roughness map, so bricks, cracks and window frames catch real light.
export function normalFromTexture(tex, strength = 1) {
  const src = tex.image;
  const w = src.width, h = src.height;
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(src, 0, 0);
  let data = null;
  try { data = tctx.getImageData(0, 0, w, h).data; } catch (e) { /* no readback */ }
  if (!data) return null;   // headless canvas stubs can't read pixels
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
  }
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const L = (x, y) => lum[((y % h) + h) % h * w + (((x % w) + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1)) -
                 (L(x - 1, y - 1) + 2 * L(x - 1, y) + L(x - 1, y + 1));
      const dy = (L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1)) -
                 (L(x - 1, y - 1) + 2 * L(x, y - 1) + L(x + 1, y - 1));
      let nx = -dx * strength, ny = -dy * strength;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (y * w + x) * 4;
      img.data[o]     = Math.round((nx * il * 0.5 + 0.5) * 255);
      img.data[o + 1] = Math.round((ny * il * 0.5 + 0.5) * 255);
      img.data[o + 2] = Math.round((il * 0.5 + 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  const n = new THREE.CanvasTexture(out);
  n.wrapS = n.wrapT = THREE.RepeatWrapping;
  n.repeat.copy(tex.repeat);
  n.anisotropy = 16;
  return n;   // colorSpace stays linear — correct for normal data
}

// ---------- hazard plate (loot chests, industrial signage) ----------
export function hazardTexture() {
  const [c, ctx] = makeCanvas(128, 64);
  ctx.fillStyle = '#c98a1e';
  ctx.fillRect(0, 0, 128, 64);
  // diagonal black stripes
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 44, 128, 20); ctx.clip();
  ctx.strokeStyle = '#101012';
  ctx.lineWidth = 10;
  for (let x = -20; x < 150; x += 22) {
    ctx.beginPath(); ctx.moveTo(x, 68); ctx.lineTo(x + 24, 40); ctx.stroke();
  }
  ctx.restore();
  // trefoil-ish radiation mark
  ctx.fillStyle = '#101012';
  const cx = 64, cy = 22;
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - 0.5) * 6, cy + Math.sin(a - 0.5) * 6);
    ctx.lineTo(cx + Math.cos(a) * 17, cy + Math.sin(a) * 17);
    ctx.lineTo(cx + Math.cos(a + 0.5) * 6, cy + Math.sin(a + 0.5) * 6);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#101012';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ============================================================
// ALPHA-MAPPED procedural textures (20 MB edition)
// Every alpha texture ships as a color map + a matching alphaMap
// (white shapes on black), so materials can do real alpha cutout
// (alphaTest) instead of soft transparent sorting.
// ============================================================

// one leaf path centred on the origin, pointing up (-y)
function traceLeaf(ctx, len, wid) {
  ctx.beginPath();
  ctx.moveTo(0, -len / 2);
  ctx.bezierCurveTo(wid, -len * 0.1, wid * 0.72, len * 0.34, 0, len / 2);
  ctx.bezierCurveTo(-wid * 0.72, len * 0.34, -wid, -len * 0.1, 0, -len / 2);
  ctx.closePath();
}

const LEAF_COLORS = ['#2e4423', '#26391d', '#3c5529', '#33482a', '#465f30', '#22331a'];

// ---------- leaf cluster: color + alphaMap (tree canopies, ivy, bushes) ----------
export function leafTextures(seed = 41, size = 256) {
  const rng = rand(seed);
  const leaves = [];
  for (let i = 0; i < 130; i++) {
    leaves.push({
      x: rng() * size, y: rng() * size,
      len: 20 + rng() * 26, rot: rng() * Math.PI * 2,
      color: LEAF_COLORS[(rng() * LEAF_COLORS.length) | 0],
    });
  }
  const [cc, cctx] = makeCanvas(size, size);
  const [ac, actx] = makeCanvas(size, size);
  actx.fillStyle = '#000'; actx.fillRect(0, 0, size, size);
  for (const L of leaves) {
    const wid = L.len * 0.42;
    cctx.save(); cctx.translate(L.x, L.y); cctx.rotate(L.rot);
    traceLeaf(cctx, L.len, wid);
    cctx.fillStyle = L.color; cctx.fill();
    cctx.strokeStyle = 'rgba(12,20,8,0.55)'; cctx.lineWidth = 1.4;
    cctx.beginPath(); cctx.moveTo(0, -L.len / 2); cctx.lineTo(0, L.len / 2); cctx.stroke();
    cctx.restore();
    actx.save(); actx.translate(L.x, L.y); actx.rotate(L.rot);
    traceLeaf(actx, L.len, wid);
    actx.fillStyle = '#fff'; actx.fill();
    actx.restore();
  }
  const map = toTexture(cc, 1);
  const alphaMap = toTexture(ac, 1, false);
  return { map, alphaMap };
}

// ---------- grass blades: color + alphaMap (instanced tufts) ----------
export function grassTextures(seed = 43, size = 256) {
  const rng = rand(seed);
  const blades = [];
  for (let i = 0; i < 260; i++) {
    blades.push({
      x: rng() * size, base: size - rng() * size * 0.12,
      len: size * (0.35 + rng() * 0.55), lean: (rng() - 0.5) * size * 0.35,
      w: 1.6 + rng() * 2.2,
      color: ['#2f3d24', '#43522f', '#26331c', '#57543a', '#39482a'][(rng() * 5) | 0],
    });
  }
  const [cc, cctx] = makeCanvas(size, size);
  const [ac, actx] = makeCanvas(size, size);
  actx.fillStyle = '#000'; actx.fillRect(0, 0, size, size);
  const blade = (ctx, b, style) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(b.x - b.w, b.base);
    ctx.lineTo(b.x + b.w, b.base);
    ctx.lineTo(b.x + b.lean, b.base - b.len);
    ctx.closePath(); ctx.fill();
  };
  for (const b of blades) { blade(cctx, b, b.color); blade(actx, b, '#fff'); }
  // dry seed heads
  for (const b of blades) {
    if (rng() > 0.6) continue;
    cctx.fillStyle = '#8a7c52';
    cctx.beginPath();
    cctx.ellipse(b.x + b.lean, b.base - b.len, 2.2, 5, b.lean * 0.004, 0, Math.PI * 2);
    cctx.fill();
  }
  return { map: toTexture(cc, 1), alphaMap: toTexture(ac, 1, false) };
}

// ---------- chain-link fence: diamond wire grid as alpha cutout ----------
export function chainlinkTextures(seed = 47, size = 128, repeatX = 6, repeatY = 3) {
  const [cc, cctx] = makeCanvas(size, size);
  const [ac, actx] = makeCanvas(size, size);
  actx.fillStyle = '#000'; actx.fillRect(0, 0, size, size);
  const spacing = 16, lw = 2.6;
  for (const [ctx, style] of [[cctx, '#878f96'], [actx, '#fff']]) {
    ctx.strokeStyle = style; ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    for (let o = -size; o <= size * 2; o += spacing) {
      ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o + size, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o - size, size); ctx.stroke();
    }
  }
  const map = toTexture(cc, 1); map.repeat.set(repeatX, repeatY);
  const alphaMap = toTexture(ac, 1, false); alphaMap.repeat.set(repeatX, repeatY);
  return { map, alphaMap };
}

// ---------- ivy/vine creeping up a wall: color + alphaMap ----------
export function ivyTextures(seed = 53, size = 256) {
  const rng = rand(seed);
  const stems = [];
  for (let s = 0; s < 6; s++) {
    let x = (s / 5) * size + (rng() - 0.5) * 30, y = size;
    const pts = [[x, y]];
    const top = size * (0.15 + rng() * 0.45);
    while (y > top) { y -= 14 + rng() * 20; x += (rng() - 0.5) * 26; pts.push([x, y]); }
    stems.push(pts);
  }
  const leaves = [];
  for (const pts of stems) {
    for (const [x, y] of pts) {
      const n = 2 + (rng() * 3) | 0;
      for (let i = 0; i < n; i++) {
        leaves.push({
          x: x + (rng() - 0.5) * 34, y: y + (rng() - 0.5) * 22,
          len: 12 + rng() * 16, rot: rng() * Math.PI * 2,
          color: LEAF_COLORS[(rng() * LEAF_COLORS.length) | 0],
        });
      }
    }
  }
  const [cc, cctx] = makeCanvas(size, size);
  const [ac, actx] = makeCanvas(size, size);
  actx.fillStyle = '#000'; actx.fillRect(0, 0, size, size);
  const drawStem = (ctx, style, w) => {
    ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineCap = 'round';
    for (const pts of stems) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.stroke();
    }
  };
  drawStem(cctx, '#2c2114', 3); drawStem(actx, '#fff', 3);
  for (const L of leaves) {
    const wid = L.len * 0.44;
    cctx.save(); cctx.translate(L.x, L.y); cctx.rotate(L.rot);
    traceLeaf(cctx, L.len, wid); cctx.fillStyle = L.color; cctx.fill(); cctx.restore();
    actx.save(); actx.translate(L.x, L.y); actx.rotate(L.rot);
    traceLeaf(actx, L.len, wid); actx.fillStyle = '#fff'; actx.fill(); actx.restore();
  }
  return { map: toTexture(cc, 1), alphaMap: toTexture(ac, 1, false) };
}

// ---------- cracked glass (wrecked windshields): RGBA alpha texture ----------
export function crackedGlassTexture(seed = 59, size = 128) {
  const [c, ctx] = makeCanvas(size, size);
  const rng = rand(seed);
  const cx = size * (0.38 + rng() * 0.2), cy = size * (0.42 + rng() * 0.16);
  // highlight shards
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2, d = 8 + rng() * size * 0.32;
    ctx.fillStyle = `rgba(175,200,215,${0.05 + rng() * 0.1})`;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    ctx.lineTo(cx + Math.cos(a + 0.5) * d * 0.7, cy + Math.sin(a + 0.5) * d * 0.7);
    ctx.closePath(); ctx.fill();
  }
  // radial cracks
  ctx.strokeStyle = 'rgba(215,232,242,0.85)';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rng() * 0.4;
    let x = cx, y = cy;
    ctx.lineWidth = 1 + rng() * 0.9;
    ctx.beginPath(); ctx.moveTo(x, y);
    const segs = 3 + (rng() * 3) | 0;
    for (let s = 0; s < segs; s++) {
      const d = (size * 0.09) * (0.6 + rng() * 0.8);
      x += Math.cos(a + (rng() - 0.5) * 0.7) * d;
      y += Math.sin(a + (rng() - 0.5) * 0.7) * d;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // concentric fracture rings
  for (let r = 0; r < 3; r++) {
    ctx.strokeStyle = `rgba(205,225,238,${0.5 - r * 0.12})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10 + r * 13, 8 + r * 10, rng() * 0.6, rng() * 2, 3.5 + rng() * 2.4);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- puddle alphaMap: soft irregular blob (white = puddle) ----------
export function puddleAlphaTexture(seed = 61, size = 256) {
  const [c, ctx] = makeCanvas(size, size);
  const rng = rand(seed);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  const blob = (x, y, r) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.85, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rng() * 0.3), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };
  blob(size / 2, size / 2, size * 0.34);
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2, d = size * (0.18 + rng() * 0.2);
    blob(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d * 0.8, size * (0.1 + rng() * 0.16));
  }
  return toTexture(c, 1, false);
}

// ============================================================
// HD texture pack (assets/hd/*.png, ~20 MB edition)
// When the HD file is reachable (http hosting or inside the APK)
// it replaces the procedural canvas image at the SAME repeat/
// colorSpace, so materials only get sharper. Anywhere else (the
// single-file HTML opened from disk, headless stubs) every
// candidate 404s quietly and the canvas texture is kept.
// ============================================================
export function enhanceWithHD(tex, name) {
  if (!tex || typeof window === 'undefined' || typeof Image === 'undefined') return tex;
  const bases = ['assets/hd/', './assets/hd/', 'hd/', './hd/'];
  const urls = [];
  for (const b of bases) urls.push(b + name + '.png', b + name + '.jpg');
  let i = 0;
  const loader = new THREE.TextureLoader();
  const tryNext = () => {
    if (i >= urls.length) return;
    const url = urls[i++];
    try {
      loader.load(url, (t) => {
        tex.image = t.image;
        tex.needsUpdate = true;
      }, undefined, () => tryNext());
    } catch (e) { tryNext(); }
  };
  tryNext();
  return tex;
}
