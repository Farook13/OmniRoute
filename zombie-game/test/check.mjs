// Import-check every game module (with DOM stub) to catch syntax and
// top-level runtime errors without a browser.
import './stub-dom.mjs';
import { existsSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Ensure `import 'three'` resolves in Node: point node_modules/three at lib/.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const threeDir = join(root, 'node_modules', 'three');
if (!existsSync(join(threeDir, 'package.json'))) {
  mkdirSync(threeDir, { recursive: true });
  writeFileSync(join(threeDir, 'package.json'),
    '{"name":"three","version":"0.188.0","type":"module","exports":{".":"./three.module.js"}}');
  for (const f of ['three.module.js', 'three.core.js']) {
    const link = join(threeDir, f);
    try { symlinkSync(join('..', '..', 'lib', f), link); } catch { /* exists */ }
  }
  console.log('(created node_modules/three stub → lib/)');
}

const modules = [
  '../src/config.js',
  '../src/world/textures.js',
  '../src/world/World.js',
  '../src/audio/AudioSystem.js',
  '../src/fx/Effects.js',
  '../src/player/Player.js',
  '../src/player/Weapons.js',
  '../src/entities/Zombie.js',
  '../src/systems/WaveDirector.js',
  '../src/systems/Pickups.js',
  '../src/ui/UI.js',
  '../src/input/TouchControls.js',
  '../src/fx/Weather.js',
  '../src/fx/Environment.js',
  '../src/world/materials.js',
];

let failed = 0;
for (const m of modules) {
  try {
    await import(m);
    console.log('OK  ', m);
  } catch (e) {
    failed++;
    console.log('FAIL', m, '—', e.message);
  }
}
console.log(failed === 0 ? '\nAll modules OK' : `\n${failed} module(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
