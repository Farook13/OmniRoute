// ============================================================
// gen-hd-textures.mjs — regenerate the >100 MB HD texture pack
// (zombie-game/assets/hd/*.png) with seeded procedural fBm.
//
// Runs in headless Chromium (same harness as the E2E probes):
//   node zombie-game/tools/gen-hd-textures.mjs
// Requires puppeteer-core + @sparticuz/chromium at /tmp/etest
// (see createRequire below). Output files are git-ignored:
// they are large, generated artifacts — the APK/zip builders
// copy them in when present and the game falls back to runtime
// canvas textures when they are absent.
// ============================================================
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const require2 = createRequire('/tmp/etest/package.json');
const puppeteer = require2('puppeteer-core');
const chromiumMod = require2('@sparticuz/chromium');
const chromium = chromiumMod.default || chromiumMod;

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'hd');
fs.mkdirSync(OUT, { recursive: true });

// ---- color/absorbance texture generator (runs in the page) ----
const GENERATOR = (spec) => {
  const { size, seed, palette, octaves, patches, speckle, cracksN, crackColor, kind, lit, grain } = spec;
  const OX = spec.ox || 0, OY = spec.oy || 0, FULL = spec.full || size;
  let a = seed >>> 0;
  const rng = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash2 = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 974634211) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const smooth = (t) => t * t * (3 - 2 * t);
  function vnoise(u, v, period, s) {
    const ix = Math.floor(u), iy = Math.floor(v);
    const fx = smooth(u - ix), fy = smooth(v - iy);
    const x0 = ((ix % period) + period) % period, x1 = (x0 + 1) % period;
    const y0 = ((iy % period) + period) % period, y1 = (y0 + 1) % period;
    const v00 = hash2(x0, y0, s), v10 = hash2(x1, y0, s), v01 = hash2(x0, y1, s), v11 = hash2(x1, y1, s);
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
  }
  function fbm(u, v, s) {
    let sum = 0, amp = 0.55, norm = 0, period = 4;
    for (let o = 0; o < octaves; o++) { sum += amp * vnoise(u * period, v * period, period, s + o * 131); norm += amp; amp *= 0.55; period *= 2; }
    return sum / norm;
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const pal = palette.map(hex);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');

  if (kind === 'brick') {
    ctx.fillStyle = '#241d1a'; ctx.fillRect(0, 0, size, size);
    const bw = size / 6, bh = size / 15;
    for (let row = 0; row < size / bh + 1; row++) {
      const off = (row % 2) * bw / 2;
      for (let col = -1; col < size / bw + 1; col++) {
        const x = col * bw + off, y = row * bh;
        const n = fbm(((col + 20) / 9) % 1 + row * 0.013, (row + 9) / 15 % 1, seed);
        const base = pal[0].map((v) => Math.round(v * (0.72 + n * 0.62)));
        ctx.fillStyle = 'rgb(' + base.join(',') + ')';
        ctx.fillRect(x + size * 0.003, y + size * 0.003, bw - size * 0.006, bh - size * 0.006);
        const g = ctx.createLinearGradient(x, y, x, y + bh);
        g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = g; ctx.fillRect(x + size * 0.003, y + size * 0.003, bw - size * 0.006, bh - size * 0.006);
      }
    }
  } else {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = fbm((OX + x) / FULL, (OY + y) / FULL, seed);
        const m = fbm((OX + x) / FULL + 0.37, (OY + y) / FULL + 0.61, seed + 777);
        const t = Math.min(1, Math.max(0, n * 0.72 + m * 0.42 - 0.06));
        const seg = Math.min(pal.length - 2, Math.floor(t * (pal.length - 1)));
        const ft = t * (pal.length - 1) - seg;
        const i = (y * size + x) * 4;
const gr = grain ? (hash2((OX + x) * 3 + seed, (OY + y) * 3, seed ^ 31337) - 0.5) * grain : 0;
        for (let k = 0; k < 3; k++) { const v = Math.round(pal[seg][k] * (1 - ft) + pal[seg + 1][k] * ft + gr); d[i + k] = v < 0 ? 0 : v > 255 ? 255 : v; }
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // facade windows (HD twins of facadeTexture, 6x8 grid)
  if (kind === 'facade') {
    const cols = 6, rows = 8, cellW = size / cols, cellH = size / rows;
    const litChance = lit ?? 0.15;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cellW + cellW * 0.24, y = r * cellH + cellH * 0.2;
        const w = cellW * 0.52, h = cellH * 0.55;
        if (rng() < 0.3) {
          ctx.fillStyle = '#0a0b0d'; ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(150,160,170,0.5)';
          for (let sLine = 0; sLine < 8; sLine++) {
            const sx = x + rng() * w, sy = y + rng() * h;
            ctx.beginPath(); ctx.moveTo(sx, sy);
            ctx.lineTo(sx + (rng() - 0.5) * w * 0.3, sy + rng() * h * 0.3);
            ctx.lineTo(sx + rng() * w * 0.3, sy + (rng() - 0.5) * h * 0.25);
            ctx.closePath(); ctx.fill();
          }
        } else if (rng() < litChance) {
          const g = ctx.createLinearGradient(x, y, x, y + h);
          g.addColorStop(0, '#e8b464'); g.addColorStop(1, '#9a6528');
          ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(40,30,20,0.85)';
          ctx.fillRect(x + w / 2 - size * 0.002, y, size * 0.004, h);
          ctx.fillRect(x, y + h / 2 - size * 0.002, w, size * 0.004);
        } else {
          const g = ctx.createLinearGradient(x, y, x, y + h);
          g.addColorStop(0, '#171b20'); g.addColorStop(1, '#0c0f12');
          ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(95,108,122,0.4)'; ctx.fillRect(x, y, w, size * 0.003);
          ctx.fillStyle = 'rgba(60,66,72,0.55)';
          ctx.fillRect(x + w / 2 - size * 0.002, y, size * 0.004, h);
          ctx.fillRect(x, y + h / 2 - size * 0.002, w, size * 0.004);
        }
        ctx.strokeStyle = '#232628'; ctx.lineWidth = Math.max(2, size * 0.004);
        ctx.strokeRect(x, y, w, h);
      }
    }
  }

  // painterly patches
  if (patches) {
    for (let i = 0; i < patches.count; i++) {
      const x = rng() * size, y = rng() * size, r = size * (0.02 + rng() * 0.09);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, patches.colors[(rng() * patches.colors.length) | 0]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // vertical water stains (wall / concrete)
  if (kind === 'wall') {
    for (let i = 0; i < 30; i++) {
      const x = rng() * size;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(22,24,26,0)'); g.addColorStop(1, 'rgba(18,20,22,0.5)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, size * (0.008 + rng() * 0.03), size);
    }
  }

  // corrugation shading bands (roof)
  if (kind === 'roof') {
    const band = size / 26;
    for (let x = 0; x < size; x += band) {
      const g = ctx.createLinearGradient(x, 0, x + band, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.22)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.26)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, band, size);
    }
  }

  // planks + grain (wood)
  if (kind === 'wood') {
    ctx.strokeStyle = 'rgba(18,10,4,0.6)'; ctx.lineWidth = Math.max(2, size * 0.005);
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath(); ctx.moveTo(0, (i * size) / 6); ctx.lineTo(size, (i * size) / 6); ctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(30,18,8,0.28)' : 'rgba(196,150,96,0.20)';
      ctx.lineWidth = Math.max(1, size * 0.0012);
      const y = rng() * size, x = rng() * size, len = size * (0.05 + rng() * 0.3);
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y + (rng() - 0.5) * size * 0.01, x + len * 0.7, y + (rng() - 0.5) * size * 0.01, x + len, y);
      ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      const x = rng() * size, y = rng() * size, r = size * (0.006 + rng() * 0.012);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(24,12,4,0.75)'); g.addColorStop(0.6, 'rgba(60,38,16,0.5)'); g.addColorStop(1, 'rgba(60,38,16,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // lane marking remnant + patch rects (road)
  if (kind === 'road') {
    if (!spec.tile) { ctx.strokeStyle = 'rgba(205,195,145,0.30)'; ctx.lineWidth = size * 0.011;
    ctx.setLineDash([size * 0.066, size * 0.086]);
    ctx.beginPath(); ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size); ctx.stroke();
    ctx.setLineDash([]); }
    for (let i = 0; i < 16; i++) {
      ctx.globalAlpha = 0.16; ctx.fillStyle = '#141518';
      ctx.fillRect(rng() * size * 0.9, rng() * size * 0.9, size * (0.03 + rng() * 0.09), size * (0.02 + rng() * 0.06));
    }
    ctx.globalAlpha = 1;
  }

  // speckle grain
  if (speckle) {
    for (let i = 0; i < speckle.count; i++) {
      ctx.globalAlpha = speckle.alpha * (0.35 + rng() * 0.65);
      ctx.fillStyle = speckle.colors[(rng() * speckle.colors.length) | 0];
      const s = size * (0.0006 + rng() * 0.0018);
      ctx.fillRect(rng() * size, rng() * size, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // grass strokes (ground)
  if (spec.grassStrokes) {
    ctx.strokeStyle = '#454f36'; ctx.lineWidth = Math.max(1, size * 0.0006);
    for (let i = 0; i < spec.grassStrokes; i++) {
      ctx.globalAlpha = 0.2 + rng() * 0.45;
      const x = rng() * size, y = rng() * size;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * size * 0.004, y - size * (0.003 + rng() * 0.006));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // cracks: random-walk polylines
  ctx.strokeStyle = crackColor || 'rgba(10,10,12,0.55)';
  for (let i = 0; i < (cracksN || 0); i++) {
    ctx.globalAlpha = 0.3 + rng() * 0.45;
    ctx.lineWidth = Math.max(1, size * (0.0005 + rng() * 0.0012));
    let x = rng() * size, y = rng() * size;
    ctx.beginPath(); ctx.moveTo(x, y);
    const steps = 4 + (rng() * 7) | 0;
    for (let sLine = 0; sLine < steps; sLine++) {
      x += (rng() - 0.5) * size * 0.05; y += (rng() - 0.5) * size * 0.05;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return c.toDataURL('image/png');
};

// ---- alpha-pair generator: same shapes, color or alpha mode ----
const ALPHA_GENERATOR = (spec) => {
  const { size, seed, kind, alpha } = spec;
  let a = seed >>> 0;
  const rng = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const LEAF = ['#2e4423', '#26391d', '#3c5529', '#33482a', '#465f30', '#22331a'];
  const traceLeaf = (len, wid) => {
    ctx.beginPath();
    ctx.moveTo(0, -len / 2);
    ctx.bezierCurveTo(wid, -len * 0.1, wid * 0.72, len * 0.34, 0, len / 2);
    ctx.bezierCurveTo(-wid * 0.72, len * 0.34, -wid, -len * 0.1, 0, -len / 2);
    ctx.closePath();
  };
  if (alpha) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size); }
  if (kind === 'leaf' || kind === 'ivy') {
    const leaves = [];
    if (kind === 'leaf') {
      for (let i = 0; i < 850; i++) leaves.push({ x: rng() * size, y: rng() * size, len: size * (0.06 + rng() * 0.07), rot: rng() * Math.PI * 2, color: LEAF[(rng() * 6) | 0] });
    } else {
      const stems = [];
      for (let sLine = 0; sLine < 8; sLine++) {
        let x = (sLine / 7) * size + (rng() - 0.5) * size * 0.1, y = size;
        const pts = [[x, y]];
        const top = size * (0.1 + rng() * 0.4);
        while (y > top) { y -= size * (0.05 + rng() * 0.08); x += (rng() - 0.5) * size * 0.1; pts.push([x, y]); }
        stems.push(pts);
        for (const [px, py] of pts) {
          const n = 3 + (rng() * 4) | 0;
          for (let i = 0; i < n; i++) leaves.push({ x: px + (rng() - 0.5) * size * 0.13, y: py + (rng() - 0.5) * size * 0.09, len: size * (0.04 + rng() * 0.05), rot: rng() * Math.PI * 2, color: LEAF[(rng() * 6) | 0] });
        }
      }
      ctx.strokeStyle = alpha ? '#fff' : '#2c2114'; ctx.lineWidth = Math.max(2, size * 0.01); ctx.lineCap = 'round';
      for (const pts of stems) {
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (const [px, py] of pts) ctx.lineTo(px, py);
        ctx.stroke();
      }
    }
    for (const L of leaves) {
      ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(L.rot);
      traceLeaf(L.len, L.len * 0.42);
      ctx.fillStyle = alpha ? '#fff' : L.color; ctx.fill();
      if (!alpha) {
        ctx.strokeStyle = 'rgba(12,20,8,0.5)'; ctx.lineWidth = Math.max(1, size * 0.002);
        ctx.beginPath(); ctx.moveTo(0, -L.len / 2); ctx.lineTo(0, L.len / 2); ctx.stroke();
      }
      ctx.restore();
    }
  } else if (kind === 'grass') {
    const cols = ['#2f3d24', '#43522f', '#26331c', '#57543a', '#39482a'];
    for (let i = 0; i < 1600; i++) {
      const x = rng() * size, base = size - rng() * size * 0.12;
      const len = size * (0.35 + rng() * 0.55), lean = (rng() - 0.5) * size * 0.35, w = size * (0.006 + rng() * 0.009);
      ctx.fillStyle = alpha ? '#fff' : cols[(rng() * 5) | 0];
      ctx.beginPath();
      ctx.moveTo(x - w, base); ctx.lineTo(x + w, base); ctx.lineTo(x + lean, base - len);
      ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'chainlink') {
    const spacing = size / 16;
    ctx.strokeStyle = alpha ? '#fff' : '#878f96';
    ctx.lineWidth = Math.max(2, size * 0.02); ctx.lineCap = 'round';
    for (let o = -size; o <= size * 2; o += spacing) {
      ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o + size, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o - size, size); ctx.stroke();
    }
  }
  return c.toDataURL('image/png');
};

const SPECS = [
  { name: 'ground', size: 8192, tile: true, seed: 7001, octaves: 9, palette: ['#232a1d', '#2e3626', '#3a3527', '#465036', '#2b2f22'],
    patches: { count: 280, colors: ['rgba(64,54,38,0.5)', 'rgba(34,42,30,0.55)'] },
    speckle: { count: 1040000, colors: ['#39412f', '#1d2118', '#4d4634', '#171b13'], alpha: 0.55 },
    cracksN: 60, crackColor: 'rgba(16,18,12,0.6)', kind: 'ground', grassStrokes: 120000, grain: 15 },
  { name: 'road', size: 8192, tile: true, seed: 7021, octaves: 8, palette: ['#1b1d20', '#26282c', '#2f3235', '#22252a', '#191b1e'],
    patches: { count: 100, colors: ['rgba(20,21,24,0.5)', 'rgba(48,50,54,0.35)'] },
    speckle: { count: 1120000, colors: ['#14161a', '#33373c', '#101113', '#3d4147'], alpha: 0.55 },
    cracksN: 96, crackColor: 'rgba(8,9,10,0.65)', kind: 'road', grain: 11 },
  { name: 'wall', size: 4096, seed: 7005, octaves: 8, palette: ['#43484d', '#565c61', '#61676c', '#3b4045'],
    patches: { count: 120, colors: ['rgba(30,32,34,0.4)', 'rgba(100,104,108,0.3)'] },
    speckle: { count: 800000, colors: ['#33373b', '#6a7075', '#2b2f33'], alpha: 0.5 },
    cracksN: 52, crackColor: 'rgba(28,30,33,0.6)', kind: 'wall', grain: 9 },
  { name: 'brick', size: 4096, seed: 7011, octaves: 4, palette: ['#6b4a3a', '#7d5540', '#5d4034'],
    patches: { count: 80, colors: ['rgba(20,14,10,0.45)'] },
    speckle: { count: 480000, colors: ['rgba(0,0,0,0.5)', 'rgba(255,235,210,0.35)'], alpha: 0.4 },
    cracksN: 36, crackColor: 'rgba(16,10,8,0.55)', kind: 'brick' },
  { name: 'metal', size: 4096, seed: 7031, octaves: 6, palette: ['#3d4247', '#4d5257', '#5f5648', '#4a4d45'],
    patches: { count: 260, colors: ['rgba(124,62,28,0.55)', 'rgba(96,46,20,0.5)'] },
    speckle: { count: 240000, colors: ['#5a6066', '#2f3337', '#6d5b43'], alpha: 0.5 },
    cracksN: 16, crackColor: 'rgba(20,18,16,0.5)', kind: 'metal' },
  { name: 'roof', size: 4096, seed: 7077, octaves: 5, palette: ['#2c2f33', '#3a3e42', '#4c4a44', '#33302e'],
    patches: { count: 180, colors: ['rgba(110,58,26,0.45)', 'rgba(24,24,26,0.5)'] },
    speckle: { count: 200000, colors: ['#22252a', '#55534c'], alpha: 0.5 },
    cracksN: 12, crackColor: 'rgba(14,14,16,0.5)', kind: 'roof' },
  { name: 'facade0', size: 4096, seed: 7103, octaves: 5, palette: ['#3a3f44', '#454b50', '#32373c', '#4d5359'],
    patches: { count: 52, colors: ['rgba(24,26,28,0.45)'] },
    speckle: { count: 240000, colors: ['#2b2f33', '#565d63'], alpha: 0.45 },
    cracksN: 28, crackColor: 'rgba(20,22,25,0.6)', kind: 'facade', lit: 0.16 },
  { name: 'facade1', size: 4096, seed: 7109, octaves: 5, palette: ['#3a3f44', '#454b50', '#32373c', '#4d5359'],
    patches: { count: 52, colors: ['rgba(24,26,28,0.45)'] },
    speckle: { count: 240000, colors: ['#2b2f33', '#565d63'], alpha: 0.45 },
    cracksN: 28, crackColor: 'rgba(20,22,25,0.6)', kind: 'facade', lit: 0.10 },
  { name: 'facade2', size: 4096, seed: 7117, octaves: 5, palette: ['#3a3f44', '#454b50', '#32373c', '#4d5359'],
    patches: { count: 52, colors: ['rgba(24,26,28,0.45)'] },
    speckle: { count: 240000, colors: ['#2b2f33', '#565d63'], alpha: 0.45 },
    cracksN: 28, crackColor: 'rgba(20,22,25,0.6)', kind: 'facade', lit: 0.22 },
  { name: 'road-rough', size: 4096, seed: 7121, octaves: 6, palette: ['#8f8f8f', '#a8a8a8', '#c9c9c9', '#9a9a9a'],
    patches: { count: 160, colors: ['rgba(14,14,16,0.95)', 'rgba(32,32,36,0.85)'] },
    speckle: { count: 200000, colors: ['#7d7d7d', '#d4d4d4'], alpha: 0.4 },
    cracksN: 10, crackColor: 'rgba(230,230,230,0.5)', kind: 'rough' },
  { name: 'concrete', size: 4096, seed: 7123, octaves: 6, palette: ['#41403c', '#54524c', '#605e55', '#3a3935'],
    patches: { count: 100, colors: ['rgba(26,25,22,0.45)', 'rgba(110,106,94,0.3)'] },
    speckle: { count: 280000, colors: ['#2e2d29', '#6b6860'], alpha: 0.5 },
    cracksN: 40, crackColor: 'rgba(18,18,16,0.6)', kind: 'wall' },
  { name: 'wood', size: 2048, seed: 7129, octaves: 5, palette: ['#4d3822', '#5d4430', '#6b4a2c', '#42301e'],
    patches: { count: 40, colors: ['rgba(20,12,6,0.4)'] },
    speckle: { count: 120000, colors: ['#3a2812', '#7d5c36'], alpha: 0.45 },
    cracksN: 8, crackColor: 'rgba(16,10,4,0.6)', kind: 'wood' },
];

const ALPHA_SPECS = [
  { name: 'leaf', size: 2048, seed: 4100, kind: 'leaf', alpha: false },
  { name: 'leaf-alpha', size: 2048, seed: 4100, kind: 'leaf', alpha: true },
  { name: 'grass', size: 2048, seed: 4300, kind: 'grass', alpha: false },
  { name: 'grass-alpha', size: 2048, seed: 4300, kind: 'grass', alpha: true },
  { name: 'ivy', size: 2048, seed: 5300, kind: 'ivy', alpha: false },
  { name: 'ivy-alpha', size: 2048, seed: 5300, kind: 'ivy', alpha: true },
  { name: 'chainlink', size: 1024, seed: 4700, kind: 'chainlink', alpha: false },
  { name: 'chainlink-alpha', size: 1024, seed: 4700, kind: 'chainlink', alpha: true },
];

const browser = await puppeteer.launch({
  args: [...chromium.args, '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  executablePath: await chromium.executablePath(), headless: 'shell',
});
const page = await browser.newPage();
page.setDefaultTimeout(3600000);
await page.goto('about:blank');
let total = 0;
const only = process.argv[2] ? process.argv[2].split(',') : null;
const specs = only ? SPECS.filter((s) => only.includes(s.name)) : SPECS;
const alphaSpecs = only ? ALPHA_SPECS.filter((s) => only.includes(s.name)) : ALPHA_SPECS;
for (const spec of specs) {
  const t0 = Date.now();
  if (spec.tile) {
    fs.mkdirSync('/tmp/tiles', { recursive: true });
    const T = 4096;
    for (const oy of [0, spec.size - T]) {
      for (const ox of [0, spec.size - T]) {
        const tt = Date.now();
        const sub = { ...spec, size: T, full: spec.size, ox, oy, tile: true };
        const du = await page.evaluate(GENERATOR, sub);
        fs.writeFileSync(`/tmp/tiles/${spec.name}_t${ox}_${oy}.png`, Buffer.from(du.split(',')[1], 'base64'));
        console.log(`${spec.name} tile ${ox},${oy} (${((Date.now() - tt) / 1000).toFixed(1)}s)`);
      }
    }
    console.log(`${spec.name} TILES done (${((Date.now() - t0) / 1000).toFixed(1)}s) — composite at 8192 with Pillow`);
    continue;
  }
  const dataUrl = await page.evaluate(GENERATOR, spec);
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  fs.writeFileSync(path.join(OUT, spec.name + '.png'), buf);
  total += buf.length;
  console.log(`${spec.name}.png ${buf.length.toLocaleString()} B (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
for (const spec of alphaSpecs) {
  const t0 = Date.now();
  const dataUrl = await page.evaluate(ALPHA_GENERATOR, spec);
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  fs.writeFileSync(path.join(OUT, spec.name + '.png'), buf);
  total += buf.length;
  console.log(`${spec.name}.png ${buf.length.toLocaleString()} B (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
console.log('HD TOTAL', total.toLocaleString(), 'bytes');
await browser.close();
