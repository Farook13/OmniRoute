// Headless smoke test: construct all systems and simulate several seconds of
// gameplay (spawning, shooting, waves, damage, death) to catch runtime bugs.
import './stub-dom.mjs';
import * as THREE from 'three';
import { World } from '../src/world/World.js';
import { Effects } from '../src/fx/Effects.js';
import { Player } from '../src/player/Player.js';
import { WeaponSystem } from '../src/player/Weapons.js';
import { ZombieManager, Zombie } from '../src/entities/Zombie.js';
import { WaveDirector } from '../src/systems/WaveDirector.js';
import { Pickups } from '../src/systems/Pickups.js';
import { WEAPONS, PLAYER } from '../src/config.js';

const assert = (cond, msg) => {
  if (!cond) { console.error('ASSERT FAILED:', msg); process.exit(1); }
};

// --- scene & systems ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, 1.6, 0.1, 500);
scene.add(camera);

const world = new World(scene);
assert(world.colliders.length > 30, `world has colliders (${world.colliders.length})`);
assert(world.spawnPoints.length === 40, 'spawn points generated');

const fx = new Effects(scene);
const player = new Player(camera, world, null); // audio null
const zombies = new ZombieManager(scene, world, null, fx);
const weapons = new WeaponSystem({ camera, scene, world, zombies, player, audio: null, fx });
const waves = new WaveDirector(zombies, world, null);
const pickups = new Pickups(scene, world);

console.log(`world: ${world.colliders.length} colliders, ${scene.children.length} root objects`);

// --- player movement ---
player.keys.add('KeyW');
for (let i = 0; i < 60; i++) player.update(1 / 60);
assert(player.pos.z !== 6, 'player moved forward');
player.keys.clear();
console.log(`player moved to ${player.pos.x.toFixed(2)}, ${player.pos.z.toFixed(2)}`);

// --- shooting: fire pistol at a zombie placed in front ---
player.yaw = 0; // camera forward = (-sin 0, -cos 0) = (0, 0, -1)
player.pitch = 0;
const target = new THREE.Vector3(player.pos.x, 0, player.pos.z - 6);
const z1 = zombies.spawn('walker', target, 1);
assert(z1 && z1.alive, 'zombie spawned');
// aim exactly at it
camera.position.copy(player.eyePos);
camera.rotation.order = 'YXZ';
camera.rotation.set(0, 0, 0);
camera.updateMatrixWorld(true);
scene.updateMatrixWorld(true);   // no renderer here — flush matrices manually

let hitEvents = 0;
weapons.onHit = () => hitEvents++;
weapons.pressTrigger();
for (let i = 0; i < 30; i++) { camera.updateMatrixWorld(true); weapons.update(1 / 60, i / 60); }
assert(hitEvents > 0, 'bullets hit the zombie');
assert(z1.hp < z1.maxHp, `zombie took damage (${z1.hp}/${z1.maxHp})`);
console.log(`shooting: ${hitEvents} hit events, zombie hp ${z1.hp.toFixed(0)}`);

// --- kill it ---
z1.takeDamage(9999, 'head', new THREE.Vector3(0, 0, -1), fx, null);
assert(!z1.alive, 'zombie died');
for (let i = 0; i < 90; i++) zombies.update(1 / 60, player, i / 60); // death anim + corpse
assert(zombies.zombies.length === 0 || zombies.zombies[0].state === 'dead', 'death handled');

// --- waves ---
waves.playerPos = player.pos;
waves.startFirstWave();
for (let i = 0; i < 60 * 12; i++) waves.update(1 / 60);
assert(waves.wave >= 1, `wave started (${waves.wave})`);
assert(zombies.zombies.length > 0, `zombies spawned (${zombies.zombies.length})`);
console.log(`waves: wave ${waves.wave}, ${zombies.zombies.length} zombies, ${waves.toSpawn} queued`);

// --- simulate combat until wave clear (teleport-kill everything each spawn) ---
let simSeconds = 0;
while (waves.state !== 'prep' && simSeconds < 600) {
  waves.playerPos = player.pos;
  waves.update(1 / 60);
  zombies.update(1 / 60, player, simSeconds);
  player.update(1 / 60);
  weapons.update(1 / 60, simSeconds);
  for (const z of zombies.zombies) if (z.alive) z.takeDamage(1e6, 'body', new THREE.Vector3(0, 0, 1), fx, null);
  pickups.update(1 / 60, player, simSeconds);
  fx.update(1 / 60);
  simSeconds += 1 / 60;
}
assert(waves.wave === 1, 'wave 1 completed');
assert(waves.score > 0, `score awarded (${waves.score})`);
console.log(`wave 1 cleared after ${simSeconds.toFixed(1)}s sim, score ${waves.score}`);

// --- pickup collect ---
const hpBefore = player.health;
player.health = 50;
pickups.drop(player.pos.clone(), 'health');
pickups.onCollect = (type) => {
  if (type === 'health') { if (player.health >= PLAYER.maxHealth) return false; player.heal(30); }
  return true;
};
for (let i = 0; i < 30; i++) pickups.update(1 / 60, player, i / 60);
assert(player.health === 80, `health pickup collected (${player.health})`);
console.log('pickup: health collected');

// --- reload flow ---
const w = weapons.def;
weapons.ammo.mag = 0;
weapons.startReload();
for (let i = 0; i < Math.ceil(w.reload * 60) + 5; i++) weapons.update(1 / 60, i / 60);
assert(weapons.ammo.mag === w.mag, `reload completed (${weapons.ammo.mag}/${w.mag})`);
console.log('reload: complete');

// --- weapon switching (locked slots must be ignored, unlocks must work) ---
weapons.slot(2);
assert(weapons.current === 'pistol', `locked shotgun ignored (still ${weapons.current})`);
weapons.slot(3);
assert(weapons.current === 'smg', `switched to ${weapons.current}`);
assert(weapons.unlock('shotgun') === true, 'shotgun unlock succeeds');
weapons.slot(2);
assert(weapons.current === 'shotgun', `switched to unlocked ${weapons.current}`);
assert(weapons.unlock('rifle') === true, 'rifle unlock succeeds');
weapons.slot(4);
assert(weapons.current === 'rifle', `switched to ${weapons.current}`);
assert(weapons.unlock('pistol') === false, 're-unlock rejected');
console.log('weapons: switching & unlocks OK');

// --- player damage & death ---
player.takeDamage(30, null);
assert(player.health === 50, `player damaged (${player.health})`);
let died = false;
player.onDeath = () => { died = true; };
player.takeDamage(9999, null);
assert(!player.alive && died, 'player death callback');
console.log('player: damage & death OK');

// --- LOS sanity ---
const open1 = world.hasLOS(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(10, 1.5, 10));
assert(open1 === true, 'open ground LOS');
const throughWall = world.hasLOS(new THREE.Vector3(-34, 5, -60), new THREE.Vector3(-34, 5, -8));
assert(throughWall === false, 'building blocks LOS');
console.log('world: LOS checks OK');

console.log('\nSMOKE TEST PASSED');
