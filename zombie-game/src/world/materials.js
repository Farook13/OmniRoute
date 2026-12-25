// ============================================================
// NIGHTFALL — PBR material library
// Every surface is a full MeshStandardMaterial with procedurally
// derived normal maps (sobel of the source canvas), so brick,
// asphalt, plaster and rust react to light instead of reading flat.
// ============================================================
import * as THREE from 'three';
import {
  groundTexture, roadTexture, wallTexture, brickTexture, metalTexture,
  facadeTexture, roadRoughnessTexture, normalFromTexture,
} from './textures.js';

export function createMaterials() {
  const std = (opts) => new THREE.MeshStandardMaterial(opts);

  // ----- roads: wet asphalt + puddle roughness + grain normal -----
  const roadMap = roadTexture(21);
  const road = std({
    map: roadMap,
    normalMap: normalFromTexture(roadMap, 1.8),
    roughnessMap: roadRoughnessTexture(21),
    roughness: 1.0,
    metalness: 0.06,
    color: 0x8a8f94,
    envMapIntensity: 1.1,
  });

  // ----- ground: dead grass / dirt -----
  const groundMap = groundTexture(7);
  const ground = std({
    map: groundMap,
    normalMap: normalFromTexture(groundMap, 1.2),
    roughness: 1,
    metalness: 0,
    color: 0x9aa08e,
    envMapIntensity: 0.35,
  });

  // ----- plaster / concrete wall -----
  const wallMap = wallTexture(5);
  const wall = std({
    map: wallMap,
    normalMap: normalFromTexture(wallMap, 1.4),
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.5,
  });

  // ----- brick: real mortar relief -----
  const brickMap = brickTexture(11);
  const brick = std({
    map: brickMap,
    normalMap: normalFromTexture(brickMap, 2.6),
    roughness: 0.95,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });

  // ----- rusted metal: dents + rust patches -----
  const metalMap = metalTexture(31);
  const metal = std({
    map: metalMap,
    normalMap: normalFromTexture(metalMap, 1.2),
    roughness: 0.6,
    metalness: 0.65,
    envMapIntensity: 1.2,
  });

  // ----- facades: window frames recessed, ledges catch moonlight -----
  const facade = [facadeTexture(3, 0.14), facadeTexture(9, 0.1), facadeTexture(17, 0.2)]
    .map((t) => std({
      map: t,
      normalMap: normalFromTexture(t, 2.0),
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: 0.6,
    }));

  // ----- shared smalls -----
  const roof = std({ color: 0x1c1f22, roughness: 0.95, envMapIntensity: 0.4 });
  const wood = std({ color: 0x54402a, roughness: 0.95, envMapIntensity: 0.4 });
  const stone = std({ color: 0x4a4a48, roughness: 1, envMapIntensity: 0.4 });
  const darkMetal = std({ color: 0x22252a, roughness: 0.7, metalness: 0.5, envMapIntensity: 1.0 });

  return { road, ground, wall, brick, metal, facade, roof, wood, stone, darkMetal };
}
