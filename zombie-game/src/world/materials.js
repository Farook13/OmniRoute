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
  leafTextures, grassTextures, chainlinkTextures, ivyTextures,
  crackedGlassTexture, enhanceWithHD,
} from './textures.js';

export function createMaterials() {
  const std = (opts) => new THREE.MeshStandardMaterial(opts);

  // ----- roads: wet asphalt + puddle roughness + grain normal -----
  const roadMap = enhanceWithHD(roadTexture(21), 'road');
  const roadRoughMap = enhanceWithHD(roadRoughnessTexture(21), 'road-rough');
  const road = std({
    map: roadMap,
    normalMap: normalFromTexture(roadMap, 1.8),
    roughnessMap: roadRoughMap,
    roughness: 1.0,
    metalness: 0.06,
    color: 0x8a8f94,
    envMapIntensity: 1.65,
  });

  // ----- ground: dead grass / dirt -----
  const groundMap = enhanceWithHD(groundTexture(7), 'ground');
  const ground = std({
    map: groundMap,
    normalMap: normalFromTexture(groundMap, 1.2),
    roughness: 1,
    metalness: 0,
    color: 0x9aa08e,
    envMapIntensity: 0.55,
  });

  // ----- plaster / concrete wall -----
  const wallMap = enhanceWithHD(wallTexture(5), 'wall');
  const wall = std({
    map: wallMap,
    normalMap: normalFromTexture(wallMap, 1.4),
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.5,
  });

  // ----- brick: real mortar relief -----
  const brickMap = enhanceWithHD(brickTexture(11), 'brick');
  const brick = std({
    map: brickMap,
    normalMap: normalFromTexture(brickMap, 2.6),
    roughness: 0.95,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });

  // ----- rusted metal: dents + rust patches -----
  const metalMap = enhanceWithHD(metalTexture(31), 'metal');
  const metal = std({
    map: metalMap,
    normalMap: normalFromTexture(metalMap, 1.2),
    roughness: 0.6,
    metalness: 0.65,
    envMapIntensity: 1.2,
  });

  // ----- facades: window frames recessed, ledges catch moonlight -----
  const facade = [facadeTexture(3, 0.14), facadeTexture(9, 0.1), facadeTexture(17, 0.2)]
    .map((t, i) => std({
      map: enhanceWithHD(t, 'facade' + i),
      normalMap: normalFromTexture(t, 2.0),
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: 0.6,
    }));

  // ----- shared smalls -----
  const roof = std({
    map: enhanceWithHD(metalTexture(77), 'roof'),
    color: 0x666c70, roughness: 0.92, metalness: 0.25, envMapIntensity: 0.5,
  });
  const wood = std({ map: enhanceWithHD(metalTexture(55), 'wood'), color: 0x9a7a58, roughness: 0.95, envMapIntensity: 0.4 });
  const stone = std({ map: enhanceWithHD(wallTexture(23), 'concrete'), color: 0x6e6960, roughness: 1, envMapIntensity: 0.45 });
  const darkMetal = std({ color: 0x22252a, roughness: 0.7, metalness: 0.5, envMapIntensity: 1.0 });

  // ----- alpha-mapped foliage & cutout surfaces (20 MB edition) -----
  // Real alphaMap + alphaTest cutout: the alpha channel is generated
  // together with the color map, so leaves/grass/fence wires clip
  // cleanly without transparent-sort artifacts or depth writes off.
  const leaf = leafTextures(41);
  enhanceWithHD(leaf.map, 'leaf');
  enhanceWithHD(leaf.alphaMap, 'leaf-alpha');
  const leafMat = std({
    map: leaf.map, alphaMap: leaf.alphaMap, color: 0xc9d4be,
    alphaTest: 0.38, side: THREE.DoubleSide,
    roughness: 1, metalness: 0, envMapIntensity: 0.45,
  });
  // solid canopy/bush blobs reuse the leaf color map at higher repeat
  const foliageMap = leaf.map.clone();
  foliageMap.repeat.set(3, 3);
  foliageMap.needsUpdate = true;
  const foliage = std({ map: foliageMap, color: 0xb2bfa2, roughness: 1, envMapIntensity: 0.45 });

  const grass = grassTextures(43);
  enhanceWithHD(grass.map, 'grass');
  enhanceWithHD(grass.alphaMap, 'grass-alpha');
  const grassMat = std({
    map: grass.map, alphaMap: grass.alphaMap, color: 0x8b987c,
    alphaTest: 0.3, side: THREE.DoubleSide,
    roughness: 1, metalness: 0, envMapIntensity: 0.3,
  });

  const chain = chainlinkTextures(47);
  enhanceWithHD(chain.map, 'chainlink');
  enhanceWithHD(chain.alphaMap, 'chainlink-alpha');
  const chainlink = std({
    map: chain.map, alphaMap: chain.alphaMap,
    alphaTest: 0.32, side: THREE.DoubleSide,
    roughness: 0.55, metalness: 0.65, envMapIntensity: 0.9,
  });

  const iv = ivyTextures(53);
  enhanceWithHD(iv.map, 'ivy');
  enhanceWithHD(iv.alphaMap, 'ivy-alpha');
  const ivy = std({
    map: iv.map, alphaMap: iv.alphaMap,
    alphaTest: 0.3, side: THREE.DoubleSide,
    roughness: 1, metalness: 0, envMapIntensity: 0.3,
  });

  const crackedGlass = std({
    map: crackedGlassTexture(59), transparent: true, alphaTest: 0.06,
    roughness: 0.12, metalness: 0.1, envMapIntensity: 1.3, depthWrite: false,
  });

  return {
    road, ground, wall, brick, metal, facade, roof, wood, stone, darkMetal,
    leaf: leafMat, foliage, grass: grassMat, chainlink, ivy, crackedGlass,
  };
}
