import * as THREE from 'three';
import { createRNG } from './treeGenerator.js';
const RetroTileEngine = globalThis.RetroTileEngine;
import { createFireplaceFire } from './fireEffect.js';

export const GRADIENT_PRESETS = {
  aurora: {
    top: '#070b1a',
    mid: '#0f3d3e',
    bottom: '#3b1d5e',
    fog: '#0c1f2c',
  },
  'sunset-glow': {
    top: '#1e1b4b',
    mid: '#9d174d',
    bottom: '#f59e0b',
    fog: '#4a1942',
  },
  'winter-frost': {
    top: '#0f172a',
    mid: '#1e40af',
    bottom: '#bae6fd',
    fog: '#1e3a5f',
  },
  'cozy-hearth': {
    top: '#1a0b0e',
    mid: '#6b1d24',
    bottom: '#d97706',
    fog: '#2c1115',
  },
  'midnight-sky': {
    top: '#020617',
    mid: '#0f172a',
    bottom: '#1e293b',
    fog: '#090e1a',
  },
};

const TIME_OF_DAY_CONFIG = {
  dawn: {
    skyTop: '#2e294e',
    skyMid: '#c06c84',
    skyBottom: '#f8b195',
    sunColor: '#ffd194',
    sunPos: new THREE.Vector3(6, 11, -50),
    hemiSky: '#f8b195',
    hemiGround: '#2e294e',
    hemiInt: 0.75,
    keyColor: '#ffbe88',
    keyInt: 1.4,
    fogColor: '#8d6278',
    cloudColor: '#e5a9a9',
    isNight: false,
  },
  day: {
    skyTop: '#1d4ed8',
    skyMid: '#60a5fa',
    skyBottom: '#dbeafe',
    sunColor: '#fffbeb',
    sunPos: new THREE.Vector3(14, 34, -42),
    hemiSky: '#bae6fd',
    hemiGround: '#334155',
    hemiInt: 0.78,
    keyColor: '#fff8e7',
    keyInt: 1.35,
    fogColor: '#93c5fd',
    cloudColor: '#f8fafc',
    isNight: false,
  },
  sunset: {
    skyTop: '#2c2747',
    skyMid: '#8a5a6e',
    skyBottom: '#f2a379',
    sunColor: '#fff1c2',
    sunPos: new THREE.Vector3(7, 13, -52),
    hemiSky: '#f4a27e',
    hemiGround: '#242038',
    hemiInt: 0.72,
    keyColor: '#ffad76',
    keyInt: 1.30,
    fogColor: '#9c7178',
    cloudColor: '#d9b5ad',
    isNight: false,
  },
  night: {
    skyTop: '#020617',
    skyMid: '#0f172a',
    skyBottom: '#1e293b',
    sunColor: '#e2e8f0',
    sunPos: new THREE.Vector3(-8, 22, -48),
    hemiSky: '#64748b',
    hemiGround: '#090d16',
    hemiInt: 0.42,
    keyColor: '#cbd5e1',
    keyInt: 0.75,
    fogColor: '#0c1322',
    cloudColor: '#334155',
    isNight: true,
  },
};

// Simple 2D value noise + FBM for procedural mountain ridges
function makeNoise2D(rng) {
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  const hash = (ix, iy) => perm[(perm[ix & 255] + iy) & 255] / 255;

  const noise = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  return (x, y, octaves = 4) => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let o = 0; o < octaves; o++) {
      // Ridged noise for crisp alpine peaks
      const n = 1 - Math.abs(noise(x * freq, y * freq) * 2 - 1);
      val += n * n * amp;
      freq *= 2.05;
      amp *= 0.5;
    }
    return val;
  };
}

function createSkyDome(topHex, midHex, bottomHex) {
  const geo = new THREE.SphereGeometry(95, 24, 16);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(topHex) },
      uMid: { value: new THREE.Color(midHex) },
      uBottom: { value: new THREE.Color(bottomHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBottom;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        float t1 = smoothstep(-0.08, 0.22, h);
        float t2 = smoothstep(0.18, 0.72, h);
        vec3 col = mix(uBottom, uMid, t1);
        col = mix(col, uTop, t2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, mat);
}

function createSimpleFloorTexture(baseHex, speckHex1, speckHex2, repeat = 10) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 800; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? speckHex1 : speckHex2;
    ctx.fillRect(x, y, 4, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function generateGradientBackground(presetName = 'aurora', surface = 'reflective') {
  const p = GRADIENT_PRESETS[presetName] || GRADIENT_PRESETS.aurora;
  const group = new THREE.Group();
  group.name = 'GradientBackground';
  group.add(createSkyDome(p.top, p.mid, p.bottom));

  // Floor Surface (no longer plain black by default!)
  const floorGeo = new THREE.CircleGeometry(52, 64);
  floorGeo.rotateX(-Math.PI / 2);
  let floorMat;
  if (surface === 'snow') {
    floorMat = new THREE.MeshStandardMaterial({
      color: '#c8d6e2',
      map: createSimpleFloorTexture('#e8f1f5', 'rgba(255,255,255,0.65)', 'rgba(186,210,226,0.45)', 12),
      roughness: 0.92,
      metalness: 0.0,
    });
  } else if (surface === 'grass') {
    floorMat = new THREE.MeshStandardMaterial({
      map: createSimpleFloorTexture('#3d5e30', 'rgba(78,118,52,0.55)', 'rgba(32,54,24,0.45)', 14),
      roughness: 0.88,
      metalness: 0.0,
    });
  } else if (surface === 'wood') {
    const wTex = createWoodPlankTexture();
    wTex.repeat.set(14, 14);
    floorMat = new THREE.MeshStandardMaterial({
      map: wTex,
      roughness: 0.68,
      metalness: 0.05,
    });
  } else if (surface === 'stone') {
    floorMat = new THREE.MeshStandardMaterial({
      map: createSimpleFloorTexture('#475569', 'rgba(100,116,139,0.5)', 'rgba(30,41,59,0.5)', 12),
      roughness: 0.84,
      metalness: 0.08,
    });
  } else if (surface === 'gradient-match') {
    floorMat = new THREE.MeshStandardMaterial({
      color: p.bottom,
      roughness: 0.55,
      metalness: 0.16,
    });
  } else if (surface === 'studio') {
    floorMat = new THREE.MeshStandardMaterial({
      color: '#0e1627',
      roughness: 0.85,
      metalness: 0.08,
    });
  } else {
    // 'reflective' (default)
    floorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.mid).lerp(new THREE.Color('#0b1220'), 0.45),
      roughness: 0.14,
      metalness: 0.78,
    });
  }

  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.02;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  return {
    group,
    lighting: null,
    fogColor: new THREE.Color(p.fog),
    fogDensity: 0.018,
    extraSnow: false,
    update() {},
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    },
  };
}

export function generateMountainVista({
  seed = 1337,
  timeOfDay = 'sunset',
  weather = 'clear',
  detail = 'high',
  distance = 16,
}) {
  const rng = createRNG(seed + 31415);
  const ridgedFBM = makeNoise2D(rng);
  const tod = TIME_OF_DAY_CONFIG[timeOfDay] || TIME_OF_DAY_CONFIG.sunset;
  const clearingRadius = THREE.MathUtils.clamp(distance, 8, 36);
  const blendEnd = clearingRadius + 8.5;
  const riverMinOffset = clearingRadius + 2.8;

  const group = new THREE.Group();
  group.name = 'MountainVistaBackground';

  // 1. 3D Sky Dome
  const skyTop = weather === 'cloudy' || weather === 'snowy' ? '#334155' : tod.skyTop;
  const skyMid = weather === 'cloudy' || weather === 'snowy' ? '#64748b' : tod.skyMid;
  const skyBottom = weather === 'foggy' ? tod.fogColor : tod.skyBottom;
  group.add(createSkyDome(skyTop, skyMid, skyBottom));

  // Night Stars
  if (tod.isNight && weather === 'clear') {
    const starCount = 350;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.15 + rng() * 0.85);
      const r = 86;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#f8fafc',
      size: 0.4,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    group.add(new THREE.Points(starGeo, starMat));
  }

  // 2. Low-Poly Sun / Moon in the valley gap
  if (weather !== 'snowy') {
    const sunMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.1, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tod.sunColor).multiplyScalar(tod.isNight ? 1.3 : 1.75),
        toneMapped: false,
      })
    );
    sunMesh.position.copy(tod.sunPos).multiplyScalar(1.25);
    group.add(sunMesh);
  }

  // River centerline function winding through the valley
  const riverPhase = rng() * Math.PI * 2;
  const getRiverX = (z) => {
    const bend = Math.sin(z * 0.055 + riverPhase) * 7.5 + Math.cos(z * 0.025) * 4.0;
    const distFromCenter = Math.hypot(bend, z);
    if (distFromCenter < riverMinOffset) {
      return bend >= 0 ? riverMinOffset : -riverMinOffset;
    }
    return bend;
  };

  // 3. Procedural Low-Poly Mountain Terrain
  const terrainSize = 160;
  const segs = detail === 'low' ? 44 : detail === 'medium' ? 62 : 84;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const rCenter = Math.hypot(x, z);

    // Flat clearing in the center for the Christmas Tree & Village
    if (rCenter < clearingRadius) {
      posAttr.setY(i, -0.02);
      continue;
    }

    const clearingBlend = THREE.MathUtils.smoothstep(rCenter, clearingRadius, blendEnd);
    const rx = getRiverX(z);
    const distToRiver = Math.abs(x - rx);

    // River valley floor vs rising mountain flanks
    let h = 0;
    if (distToRiver < 3.6) {
      h = -0.65 * (1 - distToRiver / 3.6);
    } else {
      const bankDist = distToRiver - 3.6;
      const mountainMask = THREE.MathUtils.smoothstep(bankDist, 0.0, 14.0);
      const n = ridgedFBM(x * 0.05 + 11.3, z * 0.05 + 7.1, 4);
      const foothills = ridgedFBM(x * 0.11, z * 0.11, 2) * 2.2;
      h = foothills + mountainMask * (n * 22.0 + bankDist * 0.25);
    }

    posAttr.setY(i, h * clearingBlend - 0.02 * (1 - clearingBlend));
  }

  // Convert to non-indexed so every triangle has flat low-poly shading & crisp per-face color
  const flatTerrainGeo = terrainGeo.toNonIndexed();
  terrainGeo.dispose();
  flatTerrainGeo.computeVertexNormals();

  const fPos = flatTerrainGeo.attributes.position;
  const fNorm = flatTerrainGeo.attributes.normal;
  const colors = new Float32Array(fPos.count * 3);

  const cGrass = new THREE.Color(weather === 'snowy' ? '#9bb0a5' : '#4a6b3b');
  const cDarkGrass = new THREE.Color(weather === 'snowy' ? '#7b9188' : '#2f4b28');
  const cRock = new THREE.Color('#6b5b4d');
  const cSnow = new THREE.Color('#e8f1f8');
  const cSand = new THREE.Color('#7c7258');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < fPos.count; i += 3) {
    const avgY = (fPos.getY(i) + fPos.getY(i + 1) + fPos.getY(i + 2)) / 3;
    const avgX = (fPos.getX(i) + fPos.getX(i + 1) + fPos.getX(i + 2)) / 3;
    const avgZ = (fPos.getZ(i) + fPos.getZ(i + 1) + fPos.getZ(i + 2)) / 3;
    const ny = fNorm.getY(i);
    const rCenter = Math.hypot(avgX, avgZ);

    if (rCenter < clearingRadius + 0.4) {
      tmpCol.copy(cDarkGrass).multiplyScalar(0.65);
    } else if (avgY < -0.1) {
      tmpCol.copy(cSand);
    } else if (avgY > 8.2 || (avgY > 5.8 && ny > 0.72) || (weather === 'snowy' && avgY > 2.4)) {
      tmpCol.copy(cSnow);
    } else if (avgY > 3.6 || ny < 0.62) {
      tmpCol.lerpColors(cRock, cGrass, THREE.MathUtils.clamp((ny - 0.45) * 1.5, 0, 0.55));
    } else {
      tmpCol.lerpColors(cDarkGrass, cGrass, THREE.MathUtils.clamp(avgY / 3.5, 0, 1));
    }

    const facetTint = 0.92 + ((i * 17) % 13) * 0.012;
    tmpCol.multiplyScalar(facetTint);

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmpCol.r;
      colors[(i + k) * 3 + 1] = tmpCol.g;
      colors[(i + k) * 3 + 2] = tmpCol.b;
    }
  }
  flatTerrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(flatTerrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 4. Low-Poly Winding River Surface
  const riverSegsZ = 56;
  const riverSegsX = 6;
  const riverGeo = new THREE.PlaneGeometry(8.5, terrainSize, riverSegsX, riverSegsZ);
  riverGeo.rotateX(-Math.PI / 2);
  const rPos = riverGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const localX = rPos.getX(i);
    const z = rPos.getZ(i);
    rPos.setX(i, getRiverX(z) + localX);
    rPos.setY(i, -0.22 + (rng() - 0.5) * 0.06);
  }
  const flatRiverGeo = riverGeo.toNonIndexed();
  riverGeo.dispose();
  flatRiverGeo.computeVertexNormals();

  const riverMat = new THREE.MeshStandardMaterial({
    color: tod.isNight ? '#1e3a5f' : '#3b82b8',
    roughness: 0.18,
    metalness: 0.45,
    flatShading: true,
  });
  const riverMesh = new THREE.Mesh(flatRiverGeo, riverMat);
  group.add(riverMesh);

  // 5. Low-Poly Pine Trees scattered along foothills & riverbanks
  const treeCount = detail === 'low' ? 120 : detail === 'medium' ? 210 : 310;
  const cone1 = new THREE.ConeGeometry(0.45, 1.1, 6);
  cone1.translate(0, 0.75, 0);
  const cone2 = new THREE.ConeGeometry(0.32, 0.9, 6);
  cone2.translate(0, 1.35, 0);

  const treePositions = [];
  for (let attempt = 0; attempt < treeCount * 5 && treePositions.length < treeCount; attempt++) {
    const x = (rng() - 0.5) * 132;
    const z = (rng() - 0.5) * 132;
    const rCenter = Math.hypot(x, z);
    if (rCenter < clearingRadius + 1.4) continue;

    const distToRiver = Math.abs(x - getRiverX(z));
    if (distToRiver < 4.2) continue;

    const clearingBlend = THREE.MathUtils.smoothstep(rCenter, clearingRadius, blendEnd);
    const bankDist = distToRiver - 3.6;
    const mountainMask = THREE.MathUtils.smoothstep(bankDist, 0.0, 14.0);
    const n = ridgedFBM(x * 0.05 + 11.3, z * 0.05 + 7.1, 4);
    const foothills = ridgedFBM(x * 0.11, z * 0.11, 2) * 2.2;
    const y = (foothills + mountainMask * (n * 22.0 + bankDist * 0.25)) * clearingBlend;

    if (y < 0.05 || y > 4.4) continue;
    treePositions.push({ x, y, z, scale: 0.75 + rng() * 0.95 });
  }

  if (treePositions.length > 0) {
    const foliageMat = new THREE.MeshStandardMaterial({
      color: weather === 'snowy' ? '#52796f' : '#264d2b',
      flatShading: true,
      roughness: 0.85,
    });
    const inst1 = new THREE.InstancedMesh(cone1, foliageMat, treePositions.length);
    const inst2 = new THREE.InstancedMesh(cone2, foliageMat, treePositions.length);
    const dummy = new THREE.Object3D();
    treePositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y - 0.05, tp.z);
      dummy.rotation.y = rng() * Math.PI * 2;
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      inst1.setMatrixAt(idx, dummy.matrix);
      inst2.setMatrixAt(idx, dummy.matrix);
    });
    inst1.instanceMatrix.needsUpdate = true;
    inst2.instanceMatrix.needsUpdate = true;
    group.add(inst1, inst2);
  } else {
    cone1.dispose();
    cone2.dispose();
  }

  // 6. Low-Poly Drifting Clouds
  const cloudCount = weather === 'cloudy' || weather === 'snowy' ? 14 : 6;
  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tod.cloudColor,
    flatShading: true,
    roughness: 0.92,
  });
  for (let c = 0; c < cloudCount; c++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rng() * 0.9, 1), cloudMat);
      puff.position.set((p - puffs * 0.5) * 1.4, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.8);
      puff.scale.set(1.2, 0.72, 0.9);
      cg.add(puff);
    }
    cg.position.set((rng() - 0.5) * 96, 17 + rng() * 11, -30 - rng() * 38);
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.35 + rng() * 0.45 });
  }

  const fogDensity =
    weather === 'foggy' ? 0.028 : weather === 'snowy' ? 0.02 : weather === 'cloudy' ? 0.013 : 0.008;

  return {
    group,
    lighting: {
      hemiSky: tod.hemiSky,
      hemiGround: tod.hemiGround,
      hemiInt: weather === 'cloudy' ? tod.hemiInt * 0.8 : tod.hemiInt,
      keyColor: tod.keyColor,
      keyInt: weather === 'cloudy' || weather === 'snowy' ? tod.keyInt * 0.6 : tod.keyInt,
    },
    fogColor: new THREE.Color(tod.fogColor),
    fogDensity,
    extraSnow: weather === 'snowy',
    update(dt) {
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52;
      }
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    },
  };
}


export function generateForestEscape({
  seed = 1337,
  forestStyle = 'sparse',
  timeOfDay = 'sunset',
  weather = 'clear',
  detail = 'high',
  distance = 16,
  showRocks = true,
  showLogs = true,
  showStumps = true,
  showFerns = true,
  showSunbeams = true,
}) {
  const isDeep = forestStyle === 'deep';
  const rng = createRNG(seed + 71828);
  const fbm = makeNoise2D(rng);
  const tod = TIME_OF_DAY_CONFIG[timeOfDay] || TIME_OF_DAY_CONFIG.sunset;
  const clearingRadius = THREE.MathUtils.clamp(distance, 8, 36);
  const blendEnd = clearingRadius + 8.0;

  const group = new THREE.Group();
  group.name = 'ForestEscapeBackground';

  // 1. 3D Sky Dome
  const skyTop = weather === 'cloudy' || weather === 'snowy' ? '#334155' : tod.skyTop;
  const skyMid = weather === 'cloudy' || weather === 'snowy' ? '#64748b' : tod.skyMid;
  const skyBottom = weather === 'foggy' ? tod.fogColor : tod.skyBottom;
  group.add(createSkyDome(skyTop, skyMid, skyBottom));

  // Night Stars
  if (tod.isNight && weather === 'clear') {
    const starCount = 300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.18 + rng() * 0.82);
      const r = 86;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    group.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: '#f8fafc',
          size: 0.38,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        })
      )
    );
  }

  // Sun / Moon visible above the distant mountain valley gap
  if (weather !== 'snowy') {
    const sunMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.8, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tod.sunColor).multiplyScalar(tod.isNight ? 1.25 : 1.65),
        toneMapped: false,
      })
    );
    sunMesh.position.copy(tod.sunPos).multiplyScalar(1.25);
    group.add(sunMesh);
  }

  // Winding dirt trail leading out from the clearing toward the distant valley
  const trailPhase = rng() * Math.PI * 2;
  const getTrailX = (z) => Math.sin(z * 0.08 + trailPhase) * 3.8 + Math.cos(z * 0.035) * 1.8;

  const getGroundHeight = (x, z) => {
    const rCenter = Math.hypot(x, z);
    if (rCenter < clearingRadius) return -0.02;
    const clearingBlend = THREE.MathUtils.smoothstep(rCenter, clearingRadius, blendEnd);

    // Keep the winding trail relatively flat & slightly recessed
    const distToTrail = Math.abs(x - getTrailX(z));
    const trailFlatten = THREE.MathUtils.smoothstep(distToTrail, 1.4, 4.5);

    // Gentle forest mounds + distant mountains at the far perimeter (r > 52)
    const rolling = fbm(x * 0.08 + 4.2, z * 0.08 + 9.7, 3) * 3.4;
    const farMountainMask = THREE.MathUtils.smoothstep(rCenter, 48, 72);
    const farPeaks = fbm(x * 0.045 + 17.1, z * 0.045 + 3.3, 4) * 18.0;
    // Leave a scenic valley gap down the trail (z < 0, |x - trailX| < 12)
    const valleyGap = z < -10 ? THREE.MathUtils.smoothstep(distToTrail, 4.0, 18.0) : 1.0;

    const h = rolling * trailFlatten + farMountainMask * farPeaks * valleyGap;
    return h * clearingBlend - 0.02 * (1 - clearingBlend);
  };

  // 2. Low-Poly Forest Floor + Distant Horizon Mountains
  const terrainSize = 160;
  const segs = detail === 'low' ? 44 : detail === 'medium' ? 62 : 84;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, getGroundHeight(x, z));
  }

  const flatTerrainGeo = terrainGeo.toNonIndexed();
  terrainGeo.dispose();
  flatTerrainGeo.computeVertexNormals();

  const fPos = flatTerrainGeo.attributes.position;
  const fNorm = flatTerrainGeo.attributes.normal;
  const colors = new Float32Array(fPos.count * 3);

  const cMoss = new THREE.Color(weather === 'snowy' ? '#8ea69b' : '#4f6d34');
  const cDeepMoss = new THREE.Color(weather === 'snowy' ? '#70867d' : '#2f4922');
  const cTrail = new THREE.Color(weather === 'snowy' ? '#9c9283' : '#8b6f47');
  const cAutumn = new THREE.Color(weather === 'snowy' ? '#959d93' : '#7a6835');
  const cDistantRock = new THREE.Color('#6a6258');
  const cDistantSnow = new THREE.Color('#dce7f2');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < fPos.count; i += 3) {
    const avgX = (fPos.getX(i) + fPos.getX(i + 1) + fPos.getX(i + 2)) / 3;
    const avgY = (fPos.getY(i) + fPos.getY(i + 1) + fPos.getY(i + 2)) / 3;
    const avgZ = (fPos.getZ(i) + fPos.getZ(i + 1) + fPos.getZ(i + 2)) / 3;
    const ny = fNorm.getY(i);
    const rCenter = Math.hypot(avgX, avgZ);
    const distToTrail = Math.abs(avgX - getTrailX(avgZ));

    if (distToTrail < 2.2 && rCenter > clearingRadius * 0.45 && rCenter < 56) {
      tmpCol.copy(cTrail);
    } else if (rCenter < clearingRadius + 0.4) {
      tmpCol.copy(cDeepMoss).multiplyScalar(0.75);
    } else if (avgY > 7.5) {
      tmpCol.copy(cDistantSnow);
    } else if (avgY > 3.6 || ny < 0.65) {
      tmpCol.lerpColors(cDistantRock, cMoss, 0.35);
    } else {
      const patch = ((Math.abs(Math.floor(avgX * 0.7 + avgZ * 0.5)) * 13) % 10) / 10;
      tmpCol.lerpColors(cDeepMoss, patch > 0.68 ? cAutumn : cMoss, THREE.MathUtils.clamp(avgY / 2.5 + 0.35, 0, 1));
    }

    const facetTint = 0.91 + ((i * 19) % 11) * 0.014;
    tmpCol.multiplyScalar(facetTint);

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmpCol.r;
      colors[(i + k) * 3 + 1] = tmpCol.g;
      colors[(i + k) * 3 + 2] = tmpCol.b;
    }
  }
  flatTerrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMesh = new THREE.Mesh(
    flatTerrainGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.03,
    })
  );
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Helper to sample valid forest placement outside clearing & trail
  const sampleForestSpot = (minR, maxR, trailClearance = 2.6, maxHeight = 4.2) => {
    for (let a = 0; a < 20; a++) {
      const ang = rng() * Math.PI * 2;
      const rad = minR + rng() * (maxR - minR);
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      if (Math.abs(x - getTrailX(z)) < trailClearance) continue;
      const y = getGroundHeight(x, z);
      if (y > maxHeight) continue;
      return { x, y, z };
    }
    return null;
  };

  // 3. Tall Canopy Trees & Evergreen Pines
  const canopyCount = isDeep
    ? detail === 'low' ? 115 : detail === 'medium' ? 190 : 270
    : detail === 'low' ? 45 : detail === 'medium' ? 80 : 120;
  const pineCount = isDeep
    ? detail === 'low' ? 75 : detail === 'medium' ? 125 : 175
    : detail === 'low' ? 60 : detail === 'medium' ? 105 : 155;

  const canopySpots = [];
  for (let i = 0; i < canopyCount; i++) {
    const spot = sampleForestSpot(
      clearingRadius + (isDeep ? 0.6 : 1.0),
      isDeep ? 46 : 52,
      isDeep ? 2.1 : 2.8,
      3.8
    );
    if (spot) canopySpots.push({ ...spot, scale: (isDeep ? 1.0 : 0.85) + rng() * 0.9 });
  }

  if (canopySpots.length > 0) {
    const trunkGeo = isDeep
      ? new THREE.CylinderGeometry(0.38, 0.72, 26.0, 7)
      : new THREE.CylinderGeometry(0.18, 0.34, 4.6, 6);
    trunkGeo.translate(0, isDeep ? 13.0 : 2.3, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#4a3222',
      flatShading: true,
      roughness: 0.92,
    });

    const crownH = isDeep ? 14.5 : 4.9;
    const crown1Geo = new THREE.IcosahedronGeometry(isDeep ? 2.4 : 1.45, 1);
    crown1Geo.translate(0, crownH, 0);
    const crown2Geo = new THREE.IcosahedronGeometry(isDeep ? 1.9 : 1.05, 1);
    crown2Geo.translate(1.1, crownH - 1.2, 0.6);
    const crown3Geo = new THREE.IcosahedronGeometry(isDeep ? 1.8 : 0.95, 1);
    crown3Geo.translate(-1.0, crownH - 0.9, -0.6);

    const crownMat = new THREE.MeshStandardMaterial({
      color: weather === 'snowy' ? '#6b8779' : isDeep ? '#355c28' : '#587d32',
      flatShading: true,
      roughness: 0.86,
    });

    const instTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, canopySpots.length);
    const instC1 = new THREE.InstancedMesh(crown1Geo, crownMat, canopySpots.length);
    const instC2 = new THREE.InstancedMesh(crown2Geo, crownMat, canopySpots.length);
    const instC3 = new THREE.InstancedMesh(crown3Geo, crownMat, canopySpots.length);
    const dummy = new THREE.Object3D();

    canopySpots.forEach((sp, idx) => {
      dummy.position.set(sp.x, sp.y - 0.08, sp.z);
      dummy.rotation.y = rng() * Math.PI * 2;
      dummy.scale.setScalar(sp.scale);
      dummy.updateMatrix();
      instTrunk.setMatrixAt(idx, dummy.matrix);
      instC1.setMatrixAt(idx, dummy.matrix);
      instC2.setMatrixAt(idx, dummy.matrix);
      instC3.setMatrixAt(idx, dummy.matrix);
    });
    instTrunk.instanceMatrix.needsUpdate = true;
    instC1.instanceMatrix.needsUpdate = true;
    instC2.instanceMatrix.needsUpdate = true;
    instC3.instanceMatrix.needsUpdate = true;
    group.add(instTrunk, instC1, instC2, instC3);
  }

  // Deep Forest Overhead Canopy Roof with intentional sky openings
  if (isDeep) {
    const openings = [
      { x: 0, z: 0, r: Math.max(5.5, clearingRadius * 0.45) }, // main skylight over tree
    ];
    for (let o = 0; o < 5; o++) {
      const ang = rng() * Math.PI * 2;
      const rad = clearingRadius + 6 + rng() * 18;
      openings.push({ x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, r: 4.5 + rng() * 3.5 });
    }

    const canopyPatches = [];
    const patchTarget = detail === 'low' ? 95 : detail === 'medium' ? 150 : 210;
    for (let a = 0; a < patchTarget * 4 && canopyPatches.length < patchTarget; a++) {
      const x = (rng() - 0.5) * 86;
      const z = (rng() - 0.5) * 86;
      let inOpening = false;
      for (const op of openings) {
        if (Math.hypot(x - op.x, z - op.z) < op.r) {
          inOpening = true;
          break;
        }
      }
      if (inOpening) continue;
      canopyPatches.push({
        x,
        y: 13.5 + rng() * 5.5,
        z,
        sx: 3.2 + rng() * 2.4,
        sy: 1.4 + rng() * 1.1,
        sz: 3.2 + rng() * 2.4,
      });
    }

    if (canopyPatches.length > 0) {
      const roofGeo = new THREE.IcosahedronGeometry(1.0, 1);
      const roofMat = new THREE.MeshStandardMaterial({
        color: weather === 'snowy' ? '#587366' : '#284920',
        flatShading: true,
        roughness: 0.9,
      });
      const instRoof = new THREE.InstancedMesh(roofGeo, roofMat, canopyPatches.length);
      const dummy = new THREE.Object3D();
      canopyPatches.forEach((cp, idx) => {
        dummy.position.set(cp.x, cp.y, cp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.set(cp.sx, cp.sy, cp.sz);
        dummy.updateMatrix();
        instRoof.setMatrixAt(idx, dummy.matrix);
      });
      instRoof.instanceMatrix.needsUpdate = true;
      group.add(instRoof);
    }
  }

  const pineSpots = [];
  for (let i = 0; i < pineCount; i++) {
    const spot = sampleForestSpot(clearingRadius + 0.8, 54, 2.5, 4.5);
    if (spot) pineSpots.push({ ...spot, scale: 0.9 + rng() * 1.1 });
  }

  if (pineSpots.length > 0) {
    const pTrunkGeo = new THREE.CylinderGeometry(0.1, 0.16, 1.2, 5);
    pTrunkGeo.translate(0, 0.6, 0);
    const pCone1 = new THREE.ConeGeometry(0.85, 2.1, 6);
    pCone1.translate(0, 1.9, 0);
    const pCone2 = new THREE.ConeGeometry(0.62, 1.7, 6);
    pCone2.translate(0, 3.0, 0);
    const pCone3 = new THREE.ConeGeometry(0.4, 1.3, 6);
    pCone3.translate(0, 3.9, 0);

    const pTrunkMat = new THREE.MeshStandardMaterial({
      color: '#3f2a1d',
      flatShading: true,
      roughness: 0.92,
    });
    const pLeafMat = new THREE.MeshStandardMaterial({
      color: weather === 'snowy' ? '#517368' : '#2b5329',
      flatShading: true,
      roughness: 0.85,
    });

    const instPT = new THREE.InstancedMesh(pTrunkGeo, pTrunkMat, pineSpots.length);
    const instP1 = new THREE.InstancedMesh(pCone1, pLeafMat, pineSpots.length);
    const instP2 = new THREE.InstancedMesh(pCone2, pLeafMat, pineSpots.length);
    const instP3 = new THREE.InstancedMesh(pCone3, pLeafMat, pineSpots.length);
    const dummy = new THREE.Object3D();

    pineSpots.forEach((sp, idx) => {
      dummy.position.set(sp.x, sp.y - 0.05, sp.z);
      dummy.rotation.y = rng() * Math.PI * 2;
      dummy.scale.setScalar(sp.scale);
      dummy.updateMatrix();
      instPT.setMatrixAt(idx, dummy.matrix);
      instP1.setMatrixAt(idx, dummy.matrix);
      instP2.setMatrixAt(idx, dummy.matrix);
      instP3.setMatrixAt(idx, dummy.matrix);
    });
    instPT.instanceMatrix.needsUpdate = true;
    instP1.instanceMatrix.needsUpdate = true;
    instP2.instanceMatrix.needsUpdate = true;
    instP3.instanceMatrix.needsUpdate = true;
    group.add(instPT, instP1, instP2, instP3);
  }

  // 4. Toggleable Forest Elements: Rocks, Logs, Stumps, Ferns, Sunbeams
  if (showRocks) {
    const rockCount = detail === 'low' ? 40 : 85;
    const rockGeo = new THREE.DodecahedronGeometry(0.48, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: weather === 'snowy' ? '#9aa3ad' : '#7b746b',
      flatShading: true,
      roughness: 0.92,
    });
    const rockSpots = [];
    for (let i = 0; i < rockCount; i++) {
      const spot = sampleForestSpot(clearingRadius * 0.72, 42, 1.3, 3.6);
      if (spot) rockSpots.push(spot);
    }
    if (rockSpots.length > 0) {
      const instRock = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
      const dummy = new THREE.Object3D();
      rockSpots.forEach((sp, idx) => {
        dummy.position.set(sp.x, sp.y + 0.14, sp.z);
        dummy.rotation.set(rng() * 1.2, rng() * Math.PI * 2, rng() * 1.2);
        dummy.scale.set(0.7 + rng() * 1.1, 0.45 + rng() * 0.65, 0.7 + rng() * 1.1);
        dummy.updateMatrix();
        instRock.setMatrixAt(idx, dummy.matrix);
      });
      instRock.instanceMatrix.needsUpdate = true;
      group.add(instRock);
    } else {
      rockGeo.dispose();
      rockMat.dispose();
    }
  }

  if (showLogs) {
    const logCount = detail === 'low' ? 14 : 28;
    const logGeo = new THREE.CylinderGeometry(0.22, 0.26, 2.3, 6);
    logGeo.rotateZ(Math.PI / 2);
    const logMat = new THREE.MeshStandardMaterial({
      color: '#523622',
      flatShading: true,
      roughness: 0.94,
    });
    const logSpots = [];
    for (let i = 0; i < logCount; i++) {
      const spot = sampleForestSpot(clearingRadius * 0.85, 38, 2.2, 3.0);
      if (spot) logSpots.push(spot);
    }
    if (logSpots.length > 0) {
      const instLog = new THREE.InstancedMesh(logGeo, logMat, logSpots.length);
      const dummy = new THREE.Object3D();
      logSpots.forEach((sp, idx) => {
        const s = 0.8 + rng() * 0.65;
        dummy.position.set(sp.x, sp.y + 0.18 * s, sp.z);
        dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        instLog.setMatrixAt(idx, dummy.matrix);
      });
      instLog.instanceMatrix.needsUpdate = true;
      group.add(instLog);
    } else {
      logGeo.dispose();
      logMat.dispose();
    }
  }

  if (showStumps) {
    const stumpCount = detail === 'low' ? 14 : 26;
    const stumpGeo = new THREE.CylinderGeometry(0.24, 0.36, 0.65, 6);
    stumpGeo.translate(0, 0.32, 0);
    const stumpCapGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.04, 6);
    stumpCapGeo.translate(0, 0.65, 0);

    const stumpMat = new THREE.MeshStandardMaterial({
      color: '#4c3220',
      flatShading: true,
      roughness: 0.92,
    });
    const stumpCapMat = new THREE.MeshStandardMaterial({
      color: '#b89468',
      flatShading: true,
      roughness: 0.88,
    });

    const stumpSpots = [];
    for (let i = 0; i < stumpCount; i++) {
      const spot = sampleForestSpot(clearingRadius * 0.82, 40, 2.1, 3.2);
      if (spot) stumpSpots.push(spot);
    }
    if (stumpSpots.length > 0) {
      const instStump = new THREE.InstancedMesh(stumpGeo, stumpMat, stumpSpots.length);
      const instCap = new THREE.InstancedMesh(stumpCapGeo, stumpCapMat, stumpSpots.length);
      const dummy = new THREE.Object3D();
      stumpSpots.forEach((sp, idx) => {
        dummy.position.set(sp.x, sp.y - 0.03, sp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(0.8 + rng() * 0.7);
        dummy.updateMatrix();
        instStump.setMatrixAt(idx, dummy.matrix);
        instCap.setMatrixAt(idx, dummy.matrix);
      });
      instStump.instanceMatrix.needsUpdate = true;
      instCap.instanceMatrix.needsUpdate = true;
      group.add(instStump, instCap);
    } else {
      stumpGeo.dispose();
      stumpCapGeo.dispose();
      stumpMat.dispose();
      stumpCapMat.dispose();
    }
  }

  if (showFerns) {
    const fernCount = detail === 'low' ? 40 : 90;
    const fernGeo = new THREE.ConeGeometry(0.42, 0.45, 5);
    fernGeo.scale(1, -0.55, 1);
    fernGeo.translate(0, 0.25, 0);
    const fernMat = new THREE.MeshStandardMaterial({
      color: weather === 'snowy' ? '#6c8777' : '#3d702a',
      flatShading: true,
      roughness: 0.88,
    });
    const fernSpots = [];
    for (let i = 0; i < fernCount; i++) {
      const spot = sampleForestSpot(clearingRadius * 0.78, 40, 1.9, 3.0);
      if (spot) fernSpots.push(spot);
    }
    if (fernSpots.length > 0) {
      const instFern = new THREE.InstancedMesh(fernGeo, fernMat, fernSpots.length);
      const dummy = new THREE.Object3D();
      fernSpots.forEach((sp, idx) => {
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(0.7 + rng() * 0.8);
        dummy.updateMatrix();
        instFern.setMatrixAt(idx, dummy.matrix);
      });
      instFern.instanceMatrix.needsUpdate = true;
      group.add(instFern);
    } else {
      fernGeo.dispose();
      fernMat.dispose();
    }
  }

  // Soft slanting Sunbeams filtering through the Deep Forest canopy
  if (isDeep && showSunbeams && !tod.isNight && weather !== 'snowy') {
    const beamMat = new THREE.MeshBasicMaterial({
      color: tod.keyColor,
      transparent: true,
      opacity: weather === 'foggy' ? 0.08 : 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (let b = 0; b < 5; b++) {
      const beamGeo = new THREE.CylinderGeometry(0.45, 2.4, 22, 8, 1, true);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(
        (b - 2) * 5.5 + (rng() - 0.5) * 3,
        8.5,
        -clearingRadius - 4 - rng() * 14
      );
      beam.rotation.z = -0.32;
      beam.rotation.x = 0.15;
      group.add(beam);
    }
  }

  // 5. Drifting Clouds
  const cloudCount = weather === 'cloudy' || weather === 'snowy' ? 12 : 5;
  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tod.cloudColor,
    flatShading: true,
    roughness: 0.92,
  });
  for (let c = 0; c < cloudCount; c++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rng() * 0.8, 1), cloudMat);
      puff.position.set((p - puffs * 0.5) * 1.4, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.7);
      puff.scale.set(1.2, 0.7, 0.9);
      cg.add(puff);
    }
    cg.position.set((rng() - 0.5) * 90, 20 + rng() * 9, -32 - rng() * 34);
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.3 + rng() * 0.4 });
  }

  const fogDensity =
    weather === 'foggy' ? 0.032 : weather === 'snowy' ? 0.022 : weather === 'cloudy' ? 0.015 : 0.011;

  return {
    group,
    lighting: {
      hemiSky: tod.hemiSky,
      hemiGround: tod.hemiGround,
      hemiInt: weather === 'cloudy' ? tod.hemiInt * 0.8 : tod.hemiInt,
      keyColor: tod.keyColor,
      keyInt: weather === 'cloudy' || weather === 'snowy' ? tod.keyInt * 0.6 : tod.keyInt,
    },
    fogColor: new THREE.Color(tod.fogColor),
    fogDensity,
    extraSnow: weather === 'snowy',
    update(dt) {
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52;
      }
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    },
  };
}


function createWoodPlankTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#6e472b';
  ctx.fillRect(0, 0, 256, 256);

  const planks = 6;
  const plankH = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = ((i * 19) % 5) * 6 - 10;
    ctx.fillStyle = `rgb(${110 + shade}, ${71 + Math.floor(shade * 0.7)}, ${43 + Math.floor(shade * 0.5)})`;
    ctx.fillRect(0, i * plankH + 1, 256, plankH - 2);
    ctx.fillStyle = 'rgba(30, 16, 8, 0.45)';
    ctx.fillRect(0, i * plankH, 256, 2);
    const jointX = ((i * 97 + 43) % 200) + 28;
    ctx.fillRect(jointX, i * plankH, 2, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGeometricRugTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c8b496';
  ctx.fillRect(0, 0, 256, 192);

  // Outer navy & terracotta borders
  ctx.strokeStyle = '#2c3e50';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 172);
  ctx.strokeStyle = '#b45338';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, 208, 144);

  // Geometric diamonds
  const drawDiamond = (cx, cy, rx, ry, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.fill();
  };

  drawDiamond(128, 96, 66, 44, '#b45338');
  drawDiamond(128, 96, 46, 30, '#2c3e50');
  drawDiamond(128, 96, 26, 16, '#d99b52');
  drawDiamond(56, 96, 22, 16, '#2c3e50');
  drawDiamond(200, 96, 22, 16, '#2c3e50');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SQUARE_PAINTING_CODE =
  'preset=painting&size=128&currentMode=highcolor&paintingScene=random&paintingHasFrame=0';

function createSquarePainting(px, py, pz, rotY, size = 1.35, frameMat) {
  const pg = new THREE.Group();
  pg.position.set(px, py, pz);
  pg.rotation.y = rotY;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(size, size, 0.08), frameMat);

  const paintCanvas = document.createElement('canvas');
  RetroTileEngine.renderTileFromCode(paintCanvas, SQUARE_PAINTING_CODE);
  const paintTex = new THREE.CanvasTexture(paintCanvas);
  paintTex.colorSpace = THREE.SRGBColorSpace;
  paintTex.magFilter = THREE.LinearFilter;

  const artPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(size - 0.18, size - 0.18),
    new THREE.MeshStandardMaterial({
      map: paintTex,
      roughness: 0.55,
      metalness: 0.04,
    })
  );
  artPlane.position.z = 0.045;
  pg.add(frame, artPlane);
  return pg;
}

function createCutoutWall(width, height, holes, material) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height);
  shape.lineTo(-width / 2, height);
  shape.closePath();

  for (const h of holes) {
    const path = new THREE.Path();
    const x0 = h.x - h.w / 2;
    const x1 = h.x + h.w / 2;
    const y0 = h.y - h.h / 2;
    const y1 = h.y + h.h / 2;
    path.moveTo(x0, y0);
    path.lineTo(x0, y1);
    path.lineTo(x1, y1);
    path.lineTo(x1, y0);
    path.closePath();
    shape.holes.push(path);
  }

  const geo = new THREE.ShapeGeometry(shape);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function generateCozyLivingRoom({
  seed = 2026,
  distance = 16,
  timeOfDay = 'night',
  weather = 'clear',
  detail = 'high',
  showFireplace = true,
  showFurniture = true,
  showBookshelves = true,
  showWindow = true,
  showLamps = true,
  showTwoStory = true,
  showDog = true,
  showPlant = true,
  outsideMountains = true,
  outsideTrees = true,
}) {
  const rng = createRNG(seed + 42424);
  const ridgedFBM = makeNoise2D(rng);
  const tod = TIME_OF_DAY_CONFIG[timeOfDay] || TIME_OF_DAY_CONFIG.night;
  const group = new THREE.Group();
  group.name = 'CozyLivingRoomBackground';

  // Keep room spacious around the tree/village (half-size 10m..18m)
  const halfW = THREE.MathUtils.clamp(distance * 0.72, 10.0, 18.0);
  const roomH = showTwoStory ? 9.2 : 6.8;

  // =========================================================================
  // 0. 3D OUTDOOR WORLD VISIBLE THROUGH THE WINDOWS
  // =========================================================================
  const skyTop = weather === 'cloudy' || weather === 'snowy' ? '#334155' : tod.skyTop;
  const skyMid = weather === 'cloudy' || weather === 'snowy' ? '#64748b' : tod.skyMid;
  const skyBottom = weather === 'foggy' ? tod.fogColor : tod.skyBottom;
  group.add(createSkyDome(skyTop, skyMid, skyBottom));

  if (tod.isNight && weather === 'clear') {
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.12 + rng() * 0.88);
      const r = 86;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    group.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: '#f8fafc',
          size: 0.4,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      )
    );
  }

  if (weather !== 'snowy') {
    const sunMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.0, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tod.sunColor).multiplyScalar(tod.isNight ? 1.3 : 1.7),
        toneMapped: false,
      })
    );
    sunMesh.position.copy(tod.sunPos).multiplyScalar(1.25);
    group.add(sunMesh);
  }

  // Outdoor Ground & 3D Mountains (outside room footprint)
  const outSize = 156;
  const outSegs = detail === 'low' ? 40 : detail === 'medium' ? 56 : 72;
  const outGeo = new THREE.PlaneGeometry(outSize, outSize, outSegs, outSegs);
  outGeo.rotateX(-Math.PI / 2);
  const outPos = outGeo.attributes.position;
  for (let i = 0; i < outPos.count; i++) {
    const x = outPos.getX(i);
    const z = outPos.getZ(i);
    // Keep terrain recessed under the room floor so it never pokes inside
    const inRoom = Math.abs(x) < halfW + 1.2 && Math.abs(z) < halfW + 1.2;
    if (inRoom) {
      outPos.setY(i, -0.5);
      continue;
    }
    const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfW);
    if (!outsideMountains || edgeDist < 12.0) {
      outPos.setY(i, -0.06);
    } else {
      const mMask = THREE.MathUtils.smoothstep(edgeDist, 12.0, 26.0);
      const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
      outPos.setY(i, -0.06 + mMask * (n * 21.0 + (edgeDist - 12.0) * 0.2));
    }
  }
  const flatOutGeo = outGeo.toNonIndexed();
  outGeo.dispose();
  flatOutGeo.computeVertexNormals();

  const oPos = flatOutGeo.attributes.position;
  const oNorm = flatOutGeo.attributes.normal;
  const oColors = new Float32Array(oPos.count * 3);
  const cOutGrass = new THREE.Color(weather === 'snowy' ? '#9bb0a5' : '#3d5c33');
  const cOutRock = new THREE.Color('#66584b');
  const cOutSnow = new THREE.Color('#e8f1f8');
  const oTmp = new THREE.Color();

  for (let i = 0; i < oPos.count; i += 3) {
    const avgY = (oPos.getY(i) + oPos.getY(i + 1) + oPos.getY(i + 2)) / 3;
    const ny = oNorm.getY(i);
    if (avgY > 7.8 || (weather === 'snowy' && avgY > 2.0)) {
      oTmp.copy(cOutSnow);
    } else if (avgY > 3.2 || ny < 0.65) {
      oTmp.lerpColors(cOutRock, cOutGrass, 0.35);
    } else {
      oTmp.copy(cOutGrass);
    }
    const tint = 0.92 + ((i * 13) % 11) * 0.014;
    oTmp.multiplyScalar(tint);
    for (let k = 0; k < 3; k++) {
      oColors[(i + k) * 3] = oTmp.r;
      oColors[(i + k) * 3 + 1] = oTmp.g;
      oColors[(i + k) * 3 + 2] = oTmp.b;
    }
  }
  flatOutGeo.setAttribute('color', new THREE.BufferAttribute(oColors, 3));
  const outTerrainMesh = new THREE.Mesh(
    flatOutGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })
  );
  group.add(outTerrainMesh);

  // 3D Outside Pine Trees
  if (outsideTrees) {
    const pCount = detail === 'low' ? 90 : detail === 'medium' ? 160 : 230;
    const outTrees = [];
    for (let a = 0; a < pCount * 5 && outTrees.length < pCount; a++) {
      const x = (rng() - 0.5) * 96;
      const z = (rng() - 0.5) * 96;
      if (Math.abs(x) < halfW + 3.2 && Math.abs(z) < halfW + 3.2) continue;
      const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfW);
      if (edgeDist > 26) continue;
      let y = -0.06;
      if (outsideMountains && edgeDist >= 12.0) {
        const mMask = THREE.MathUtils.smoothstep(edgeDist, 12.0, 26.0);
        const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
        y += mMask * (n * 21.0 + (edgeDist - 12.0) * 0.2);
      }
      if (y > 4.5) continue;
      outTrees.push({ x, y, z, scale: 1.0 + rng() * 1.2 });
    }
    if (outTrees.length > 0) {
      const c1 = new THREE.ConeGeometry(0.65, 1.8, 6);
      c1.translate(0, 1.1, 0);
      const c2 = new THREE.ConeGeometry(0.45, 1.4, 6);
      c2.translate(0, 2.0, 0);
      const pMat = new THREE.MeshStandardMaterial({
        color: weather === 'snowy' ? '#52796f' : '#254a29',
        flatShading: true,
        roughness: 0.88,
      });
      const inst1 = new THREE.InstancedMesh(c1, pMat, outTrees.length);
      const inst2 = new THREE.InstancedMesh(c2, pMat, outTrees.length);
      const dummy = new THREE.Object3D();
      outTrees.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y, tp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(tp.scale);
        dummy.updateMatrix();
        inst1.setMatrixAt(idx, dummy.matrix);
        inst2.setMatrixAt(idx, dummy.matrix);
      });
      inst1.instanceMatrix.needsUpdate = true;
      inst2.instanceMatrix.needsUpdate = true;
      group.add(inst1, inst2);
    }
  }

  // Drifting Outdoor Clouds
  const clouds = [];
  const cloudCount = weather === 'cloudy' || weather === 'snowy' ? 12 : 5;
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tod.cloudColor,
    flatShading: true,
    roughness: 0.92,
  });
  for (let c = 0; c < cloudCount; c++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rng() * 0.8, 1), cloudMat);
      puff.position.set((p - puffs * 0.5) * 1.4, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.7);
      puff.scale.set(1.2, 0.7, 0.9);
      cg.add(puff);
    }
    cg.position.set((rng() - 0.5) * 90, 17 + rng() * 10, -34 - rng() * 32);
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.3 + rng() * 0.4 });
  }

  // =========================================================================
  // 1. LIVING ROOM SHELL (Floor, Ceiling, Timber Beams, 4 Designated Walls)
  // =========================================================================
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#d8bfa0',
    roughness: 0.9,
    flatShading: true,
  });
  const trimWoodMat = new THREE.MeshStandardMaterial({
    color: '#4e321e',
    roughness: 0.85,
    flatShading: true,
  });
  const warmWoodMat = new THREE.MeshStandardMaterial({
    color: '#784c2c',
    roughness: 0.82,
    flatShading: true,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#cfe8ff',
    transparent: true,
    opacity: 0.16,
    roughness: 0.15,
    metalness: 0.1,
    depthWrite: false,
  });
  const curtainMat = new THREE.MeshStandardMaterial({
    color: '#c9b89c',
    roughness: 0.92,
    flatShading: true,
  });

  // Wood Plank Floor
  const floorTex = createWoodPlankTexture();
  const floorGeo = new THREE.PlaneGeometry(halfW * 2, halfW * 2);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.04 })
  );
  floorMesh.position.y = -0.02;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Ceiling & Timber Beams
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfW * 2),
    new THREE.MeshStandardMaterial({ color: '#c4aa8b', roughness: 0.92 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  group.add(ceiling);

  for (let b = -1; b <= 1; b++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.28, 0.34), trimWoodMat);
    beam.position.set(0, roomH - 0.14, b * (halfW * 0.48));
    group.add(beam);
  }

  // Helper to add a framed real window opening + mullions + optional curtains
  const addWindowTrim = (wx, wy, wz, rotY, winW, winH, withCurtains = true) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;

    wg.add(new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), glassMat));
    const hw = winW / 2;
    const hh = winH / 2;
    const bars = [
      [winW + 0.18, 0.14, 0.14, 0, hh, 0.02],
      [winW + 0.18, 0.16, 0.22, 0, -hh, 0.04], // sill
      [0.14, winH, 0.14, -hw, 0, 0.02],
      [0.14, winH, 0.14, hw, 0, 0.02],
      [0.07, winH, 0.08, -winW * 0.17, 0, 0.02],
      [0.07, winH, 0.08, winW * 0.17, 0, 0.02],
      [winW, 0.07, 0.08, 0, winH * 0.18, 0.02],
    ];
    for (const [w, h, d, x, y, z] of bars) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimWoodMat);
      bar.position.set(x, y, z);
      wg.add(bar);
    }

    if (withCurtains) {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, winW + 1.35, 6),
        trimWoodMat
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, hh + 0.28, 0.14);
      wg.add(rod);
      for (const side of [-1, 1]) {
        const curtain = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, winH + 0.9, 0.16),
          curtainMat
        );
        curtain.position.set(side * (hw + 0.26), -0.18, 0.13);
        wg.add(curtain);
      }
    }
    group.add(wg);
  };

  // Helper to add a perfect-square framed painting generated uniquely via tilegenengine.js
  const addPainting = (px, py, pz, rotY, size = 1.35) => {
    group.add(createSquarePainting(px, py, pz, rotY, size, trimWoodMat));
  };

  // =========================================================================
  // WALL 1: FIREPLACE WALL (-Z, Back Wall)
  // =========================================================================
  const backWinHoles = [];
  const backWinX = halfW - 2.3;
  if (showWindow && halfW >= 10.0) {
    backWinHoles.push({ x: -backWinX, y: 3.3, w: 2.3, h: 2.8 });
    backWinHoles.push({ x: backWinX, y: 3.3, w: 2.3, h: 2.8 });
    addWindowTrim(-backWinX, 3.3, -halfW + 0.03, 0, 2.3, 2.8, true);
    addWindowTrim(backWinX, 3.3, -halfW + 0.03, 0, 2.3, 2.8, true);
  }
  const backWall = createCutoutWall(halfW * 2, roomH, backWinHoles, wallMat);
  backWall.position.set(0, 0, -halfW);
  group.add(backWall);

  let fireplaceFire = null;
  let fireLight = null;
  const backZ = -halfW + 0.55;

  if (showFireplace) {
    const fpGroup = new THREE.Group();
    fpGroup.position.set(0, 0, backZ);

    const hearthMat = new THREE.MeshStandardMaterial({
      color: '#4b5058',
      flatShading: true,
      roughness: 0.9,
    });
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 1.5), hearthMat);
    hearth.position.set(0, 0.14, 0.25);
    hearth.receiveShadow = true;
    fpGroup.add(hearth);

    const surround = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.5, 1.05), hearthMat);
    surround.position.set(0, 1.4, -0.05);
    fpGroup.add(surround);

    const stoneColors = ['#595f68', '#3e434b', '#6b7078'];
    for (let s = 0; s < 26; s++) {
      const sx = (rng() - 0.5) * 4.0;
      const sy = 0.4 + rng() * 2.1;
      if (Math.abs(sx) < 1.0 && sy < 1.85) continue;
      const st = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.24 + rng() * 0.14, 0),
        new THREE.MeshStandardMaterial({
          color: stoneColors[s % stoneColors.length],
          flatShading: true,
          roughness: 0.92,
        })
      );
      st.position.set(sx, sy, 0.48);
      st.scale.set(1.2, 0.85, 0.5);
      st.rotation.set(rng(), rng(), rng());
      fpGroup.add(st);
    }

    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.6, 0.5),
      new THREE.MeshStandardMaterial({ color: '#141112', roughness: 0.95 })
    );
    firebox.position.set(0, 1.02, 0.3);
    fpGroup.add(firebox);

    const mantel = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.24, 1.25), warmWoodMat);
    mantel.position.set(0, 2.74, 0.05);
    fpGroup.add(mantel);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(3.8, roomH - 2.86, 0.85), warmWoodMat);
    chimney.position.set(0, 2.86 + (roomH - 2.86) / 2, -0.1);
    fpGroup.add(chimney);

    // Framed artwork above mantel
    addPainting(0, 3.9, backZ + 0.42, 0, 1.55);

    for (const mx of [-1.75, -1.35, 1.55]) {
      const vase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.28, 6),
        new THREE.MeshStandardMaterial({ color: '#d8cbb8', flatShading: true, roughness: 0.75 })
      );
      vase.position.set(mx, 3.0, 0.35);
      fpGroup.add(vase);
    }

    // Firewood basket next to hearth
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.28, 0.42, 7),
      new THREE.MeshStandardMaterial({ color: '#5c4028', flatShading: true, roughness: 0.9 })
    );
    basket.position.set(-2.75, 0.21, 0.35);
    fpGroup.add(basket);

    for (let l = 0; l < 3; l++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.05, 6), trimWoodMat);
      log.rotation.z = Math.PI / 2 + (l - 1) * 0.25;
      log.rotation.y = (l - 1) * 0.35;
      log.position.set((l - 1) * 0.16, 0.42 + l * 0.06, 0.46);
      fpGroup.add(log);
    }

    fireplaceFire = createFireplaceFire({ detail, width: 1.05, height: 1.05 });
    fireplaceFire.group.position.set(0, 0.36, 0.52);
    fpGroup.add(fireplaceFire.group);

    fireLight = new THREE.PointLight('#ff8c3a', 3.2, 16, 1.5);
    fireLight.position.set(0, 1.15, backZ + 1.0);
    group.add(fireLight);
    group.add(fpGroup);
  }

  // Bookshelves + Floating Wall Shelves + Paintings on Fireplace Wall
  if (showBookshelves) {
    const bookColors = ['#8c2f2f', '#2e5945', '#c88d32', '#354f6e', '#6f4a6b', '#b55635'];
    const buildBookshelf = (bx) => {
      const bs = new THREE.Group();
      bs.position.set(bx, 0, backZ + 0.1);
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.4, 0.72), trimWoodMat);
      cabinet.position.set(0, 2.2, 0);
      bs.add(cabinet);
      for (let sh = 0; sh < 4; sh++) {
        const sy = 1.15 + sh * 0.82;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.07, 0.68), warmWoodMat);
        shelf.position.set(0, sy, 0.05);
        bs.add(shelf);
        let curX = -0.9;
        for (let bk = 0; bk < 7 && curX < 0.8; bk++) {
          const bw = 0.11 + rng() * 0.08;
          const bh = 0.4 + rng() * 0.22;
          const book = new THREE.Mesh(
            new THREE.BoxGeometry(bw, bh, 0.35),
            new THREE.MeshStandardMaterial({
              color: bookColors[Math.floor(rng() * bookColors.length)],
              roughness: 0.85,
            })
          );
          book.position.set(curX + bw / 2, sy + 0.04 + bh / 2, 0.12);
          bs.add(book);
          curX += bw + 0.03 + (rng() > 0.72 ? 0.16 : 0);
        }
      }
      group.add(bs);
    };

    const shelfX = Math.min(halfW - 4.8, 4.0);
    buildBookshelf(-shelfX);
    buildBookshelf(shelfX);

    // Paintings above the bookshelves
    addPainting(-shelfX, 5.4, -halfW + 0.06, 0, 1.35);
    addPainting(shelfX, 5.4, -halfW + 0.06, 0, 1.35);
  }

  // =========================================================================
  // WALL 2: COUCH WALL (-X, Left Wall) — Couches, Lamps, End Tables, Windows (NO paintings)
  // =========================================================================
  const leftWinHoles = [];
  const leftWinSpan = Math.min(halfW * 0.44, 4.0);
  if (showWindow) {
    leftWinHoles.push({ x: -leftWinSpan, y: 3.3, w: 3.8, h: 2.9 });
    leftWinHoles.push({ x: leftWinSpan, y: 3.3, w: 3.8, h: 2.9 });
    addWindowTrim(-halfW + 0.03, 3.3, leftWinSpan, Math.PI / 2, 3.8, 2.9, true);
    addWindowTrim(-halfW + 0.03, 3.3, -leftWinSpan, Math.PI / 2, 3.8, 2.9, true);
  }
  const leftWall = createCutoutWall(halfW * 2, roomH, leftWinHoles, wallMat);
  leftWall.position.set(-halfW, 0, 0);
  leftWall.rotation.y = Math.PI / 2;
  group.add(leftWall);

  if (showFurniture) {
    const rugGeo = new THREE.PlaneGeometry(5.2, 4.6);
    rugGeo.rotateX(-Math.PI / 2);
    const rug = new THREE.Mesh(
      rugGeo,
      new THREE.MeshStandardMaterial({ map: createGeometricRugTexture(), roughness: 0.95 })
    );
    rug.position.set(-halfW + 3.2, 0.005, -0.8);
    rug.receiveShadow = true;
    group.add(rug);

    const buildCouch = (width, colorHex) => {
      const cGroup = new THREE.Group();
      const cMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        flatShading: true,
        roughness: 0.85,
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.55, 1.2), cMat);
      base.position.y = 0.42;
      const back = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 0.3), cMat);
      back.position.set(0, 0.95, -0.45);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.72, 1.2), cMat);
      armL.position.set(-width / 2 + 0.15, 0.65, 0);
      const armR = armL.clone();
      armR.position.x = width / 2 - 0.15;
      cGroup.add(base, back, armL, armR);

      const pilColors = ['#2f5233', '#d9b382'];
      for (let p = 0; p < 2; p++) {
        const pil = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 0.42, 0.18),
          new THREE.MeshStandardMaterial({ color: pilColors[p], flatShading: true, roughness: 0.9 })
        );
        pil.position.set(p === 0 ? -width * 0.33 : width * 0.33, 0.88, -0.18);
        pil.rotation.z = p === 0 ? 0.2 : -0.2;
        cGroup.add(pil);
      }

      const throwBlanket = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.48, 0.62),
        new THREE.MeshStandardMaterial({ color: '#8f3f2b', flatShading: true, roughness: 0.92 })
      );
      throwBlanket.position.set(width / 2 - 0.15, 0.78, 0.05);
      cGroup.add(throwBlanket);
      return cGroup;
    };

    // Two couches flush against the Couch Wall
    const mainSofa = buildCouch(3.8, '#c76d44');
    mainSofa.position.set(-halfW + 0.68, 0, -1.6);
    mainSofa.rotation.y = Math.PI / 2;
    group.add(mainSofa);

    const sideSofa = buildCouch(2.9, '#9e583c');
    sideSofa.position.set(-halfW + 0.68, 0, 3.2);
    sideSofa.rotation.y = Math.PI / 2;
    group.add(sideSofa);

    // Small end table between the two couches on the Couch Wall
    const endTable = new THREE.Group();
    endTable.position.set(-halfW + 0.55, 0, 0.95);
    const etTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.78), warmWoodMat);
    etTop.position.y = 0.62;
    const etBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.6, 0.56), trimWoodMat);
    etBase.position.y = 0.3;
    endTable.add(etTop, etBase);
    group.add(endTable);

    // Coffee Table in front of main sofa
    const table = new THREE.Group();
    table.position.set(-halfW + 2.85, 0, -1.4);
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 2.0), trimWoodMat);
    tTop.position.y = 0.58;
    table.add(tTop);
    for (const lx of [-0.48, 0.48]) {
      for (const lz of [-0.82, 0.82]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.08), trimWoodMat);
        leg.position.set(lx, 0.28, lz);
        table.add(leg);
      }
    }
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.06, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: '#e2d7c5', roughness: 0.7 })
    );
    mug.position.set(0.15, 0.7, -0.35);
    table.add(mug);
    group.add(table);

    // Green Armchair near the hearth
    const chair = new THREE.Group();
    chair.position.set(-halfW + 4.4, 0, -4.1);
    chair.rotation.y = Math.PI * 0.22;
    const chairMat = new THREE.MeshStandardMaterial({
      color: '#3f5e36',
      flatShading: true,
      roughness: 0.86,
    });
    const cSeat = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.5, 1.15), chairMat);
    cSeat.position.y = 0.4;
    const cBack = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.85, 0.28), chairMat);
    cBack.position.set(0, 0.92, -0.44);
    const cArmL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 1.15), chairMat);
    cArmL.position.set(-0.55, 0.6, 0);
    const cArmR = cArmL.clone();
    cArmR.position.x = 0.55;
    chair.add(cSeat, cBack, cArmL, cArmR);
    group.add(chair);
  }

  // Standing & Table Lamps on Couch Wall
  if (showLamps) {
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#ffe4b5',
      emissive: new THREE.Color('#ffb86c'),
      emissiveIntensity: 1.35,
      roughness: 0.6,
      flatShading: true,
    });

    const floorLamp = new THREE.Group();
    floorLamp.position.set(-halfW + 1.25, 0, -4.3);
    for (let l = 0; l < 3; l++) {
      const ang = (l * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 2.2, 5), trimWoodMat);
      leg.position.set(Math.cos(ang) * 0.22, 1.05, Math.sin(ang) * 0.22);
      leg.rotation.z = Math.cos(ang) * 0.16;
      leg.rotation.x = -Math.sin(ang) * 0.16;
      floorLamp.add(leg);
    }
    const fShade = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 0.62, 7), shadeMat);
    fShade.position.y = 2.35;
    floorLamp.add(fShade);
    group.add(floorLamp);

    // Table Lamp on small table between couches
    const tableLamp = new THREE.Group();
    tableLamp.position.set(-halfW + 0.55, 0.66, 0.95);
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.28, 6), warmWoodMat);
    tBase.position.y = 0.14;
    const tShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.34, 7), shadeMat);
    tShade.position.y = 0.42;
    tableLamp.add(tBase, tShade);
    group.add(tableLamp);

    const lampLight = new THREE.PointLight('#ffcc88', 2.0, 12, 1.6);
    lampLight.position.set(-halfW + 1.25, 2.3, -4.3);
    group.add(lampLight);
  }

  // =========================================================================
  // WALL 3: STAIRWALL (+X, Right Wall) — NO windows; Stairway + 2-Story Loft + Under-Stair Shelf + Door + Paintings
  // =========================================================================
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, roomH), wallMat);
  rightWall.position.set(halfW, roomH / 2, 0);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  group.add(rightWall);

  // Interior Door on Stairwall leading to implied adjoining room
  const doorX = halfW - 0.06;
  const doorZ = 5.4;
  const intDoor = new THREE.Group();
  intDoor.position.set(doorX, 0, doorZ);
  intDoor.rotation.y = -Math.PI / 2;
  const dFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.1, 0.12), trimWoodMat);
  dFrame.position.y = 1.55;
  const dPanel = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.92, 0.14), warmWoodMat);
  dPanel.position.y = 1.48;
  const dKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.7, roughness: 0.3 })
  );
  dKnob.position.set(0.52, 1.35, 0.1);
  intDoor.add(dFrame, dPanel, dKnob);
  group.add(intDoor);

  // Paintings embellishing the Stairwall
  addPainting(halfW - 0.06, 3.8, 1.8, -Math.PI / 2, 1.25);
  addPainting(halfW - 0.06, 5.1, -0.2, -Math.PI / 2, 1.25);

  if (showTwoStory) {
    const stairGroup = new THREE.Group();
    const upperY = 4.5;
    const stairX = halfW - 1.25;
    const startZ = 3.8;
    const endZ = -1.6;
    const stepCount = 13;

    // Upper Floor Mezzanine / Loft Area
    const landingLenZ = Math.max(4.4, halfW - Math.abs(endZ));
    const landingZ = -halfW + landingLenZ / 2;
    const landingW = 4.2;
    const landingX = halfW - landingW / 2;

    const landingDeck = new THREE.Mesh(
      new THREE.BoxGeometry(landingW, 0.28, landingLenZ),
      warmWoodMat
    );
    landingDeck.position.set(landingX, upperY, landingZ);
    landingDeck.receiveShadow = true;
    stairGroup.add(landingDeck);

    // Support posts under loft mezzanine
    for (const pz of [endZ, landingZ - landingLenZ * 0.35]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, upperY, 0.24), trimWoodMat);
      post.position.set(halfW - landingW + 0.16, upperY / 2, pz);
      stairGroup.add(post);
    }

    // Balcony railing along loft edge
    const balRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, landingLenZ), trimWoodMat);
    balRail.position.set(halfW - landingW + 0.16, upperY + 0.95, landingZ);
    stairGroup.add(balRail);
    for (let bp = 0; bp < 8; bp++) {
      const bz = -halfW + 0.3 + (bp / 7) * (landingLenZ - 0.5);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), trimWoodMat);
      bal.position.set(halfW - landingW + 0.16, upperY + 0.5, bz);
      stairGroup.add(bal);
    }

    // Loft Furniture: Rug, 2 Reading Chairs, Small Round Table & Loft Lamp
    const loftY = upperY + 0.14;
    const loftRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.02, 3.2),
      new THREE.MeshStandardMaterial({ color: '#8f4f38', roughness: 0.92 })
    );
    loftRug.position.set(landingX + 0.2, loftY + 0.01, landingZ);
    stairGroup.add(loftRug);

    const buildLoftChair = (cx, cz, rotY) => {
      const lc = new THREE.Group();
      lc.position.set(cx, loftY, cz);
      lc.rotation.y = rotY;
      const lMat = new THREE.MeshStandardMaterial({ color: '#4c6b53', flatShading: true, roughness: 0.85 });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.9), lMat);
      seat.position.y = 0.34;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.22), lMat);
      back.position.set(0, 0.76, -0.34);
      lc.add(seat, back);
      stairGroup.add(lc);
    };
    buildLoftChair(landingX + 0.35, landingZ - 1.1, 0.35);
    buildLoftChair(landingX + 0.35, landingZ + 1.1, Math.PI - 0.35);

    // Loft Table
    const lTable = new THREE.Group();
    lTable.position.set(landingX + 0.1, loftY, landingZ);
    const ltTop = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), trimWoodMat);
    ltTop.position.y = 0.55;
    const ltLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.55, 6), trimWoodMat);
    ltLeg.position.y = 0.275;
    lTable.add(ltTop, ltLeg);
    stairGroup.add(lTable);

    // Loft Painting on upper Stairwall
    addPainting(halfW - 0.06, upperY + 1.8, landingZ, -Math.PI / 2, 1.45);

    // Individual wooden steps ascending toward the loft
    const stepDepth = (startZ - endZ) / stepCount;
    const stepRise = upperY / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const sy = (s + 0.5) * stepRise;
      const sz = startZ - (s + 0.5) * stepDepth;
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, stepRise * 0.95, stepDepth + 0.08),
        s % 2 === 0 ? warmWoodMat : trimWoodMat
      );
      step.position.set(stairX, sy, sz);
      stairGroup.add(step);
      if (s % 2 === 0) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), trimWoodMat);
        post.position.set(stairX - 0.98, sy + 0.48, sz);
        stairGroup.add(post);
      }
    }

    const runLen = startZ - endZ;
    const railLen = Math.hypot(runLen, upperY);
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, railLen), trimWoodMat);
    handrail.position.set(stairX - 0.98, upperY / 2 + 0.95, (startZ + endZ) / 2);
    handrail.rotation.x = Math.atan2(upperY, runLen);
    stairGroup.add(handrail);

    const newel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), trimWoodMat);
    newel.position.set(stairX - 0.98, 0.58, startZ);
    stairGroup.add(newel);

    // Shelf tucked under the stairs
    const underShelf = new THREE.Group();
    underShelf.position.set(stairX + 0.1, 0, -0.35);
    const uBox = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.65, 2.2), trimWoodMat);
    uBox.position.y = 0.825;
    underShelf.add(uBox);
    stairGroup.add(underShelf);

    group.add(stairGroup);
  } else {
    // 1-Story Stairwall Console Shelf
    const consoleShelf = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 3.2), warmWoodMat);
    consoleShelf.position.set(halfW - 0.45, 0.5, 0.8);
    group.add(consoleShelf);
  }

  // =========================================================================
  // WALL 4: FRONT DOOR WALL (+Z, Front Wall)
  // Fancy Door with Glass Windows + Narrow Sidelight Windows + Shoe Rack + Cubby Shelves + Key Ring Holder
  // =========================================================================
  const frontHoles = [];
  // Sidelight windows flanking the front door
  if (showWindow) {
    frontHoles.push({ x: -1.3, y: 1.75, w: 0.6, h: 2.6 });
    frontHoles.push({ x: 1.3, y: 1.75, w: 0.6, h: 2.6 });
    addWindowTrim(-1.3, 1.75, halfW - 0.03, Math.PI, 0.6, 2.6, false);
    addWindowTrim(1.3, 1.75, halfW - 0.03, Math.PI, 0.6, 2.6, false);
    if (halfW >= 10.5) {
      frontHoles.push({ x: -5.6, y: 3.3, w: 2.4, h: 2.6 });
      frontHoles.push({ x: 5.6, y: 3.3, w: 2.4, h: 2.6 });
      addWindowTrim(-5.6, 3.3, halfW - 0.03, Math.PI, 2.4, 2.6, true);
      addWindowTrim(5.6, 3.3, halfW - 0.03, Math.PI, 2.4, 2.6, true);
    }
  }
  const frontWall = createCutoutWall(halfW * 2, roomH, frontHoles, wallMat);
  frontWall.position.set(0, 0, halfW);
  frontWall.rotation.y = Math.PI;
  group.add(frontWall);

  // Fancy Front Door (center) with windows inside the door
  const fDoor = new THREE.Group();
  fDoor.position.set(0, 0, halfW - 0.06);
  fDoor.rotation.y = Math.PI;
  const fdFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.35, 0.14), trimWoodMat);
  fdFrame.position.y = 1.675;
  const fdLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.58, 3.15, 0.16), warmWoodMat);
  fdLeaf.position.y = 1.58;
  fDoor.add(fdFrame, fdLeaf);
  // Decorative glass panes in upper half of front door
  for (const gx of [-0.34, 0.34]) {
    for (const gy of [2.1, 2.65]) {
      const dGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.42), glassMat);
      dGlass.position.set(gx, gy, 0.09);
      fDoor.add(dGlass);
    }
  }
  const fdHandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.75, roughness: 0.25 })
  );
  fdHandle.position.set(0.58, 1.4, 0.11);
  fDoor.add(fdHandle);
  group.add(fDoor);

  // Shoe Rack (left of front door)
  const shoeRack = new THREE.Group();
  shoeRack.position.set(-3.2, 0, halfW - 0.42);
  for (const sy of [0.18, 0.55]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.65), warmWoodMat);
    shelf.position.y = sy;
    shoeRack.add(shelf);
    // Little low-poly shoe pairs
    const shoeColors = ['#2c3e50', '#7f1d1d', '#4a3222'];
    for (let sh = 0; sh < 3; sh++) {
      const shoe = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.42),
        new THREE.MeshStandardMaterial({ color: shoeColors[sh], roughness: 0.85 })
      );
      shoe.position.set(-0.6 + sh * 0.6, sy + 0.1, 0);
      shoeRack.add(shoe);
    }
  }
  for (const sx of [-0.9, 0.9]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.65), trimWoodMat);
    leg.position.set(sx, 0.375, 0);
    shoeRack.add(leg);
  }
  group.add(shoeRack);

  // Cubby Hole Shelf (right of front door)
  const cubbyShelf = new THREE.Group();
  cubbyShelf.position.set(3.2, 0, halfW - 0.42);
  const cubBack = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 0.06), trimWoodMat);
  cubBack.position.set(0, 0.8, -0.28);
  cubbyShelf.add(cubBack);
  for (const cy of [0.08, 0.8, 1.56]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 0.62), warmWoodMat);
    plank.position.y = cy;
    cubbyShelf.add(plank);
  }
  for (const cx of [-0.96, -0.32, 0.32, 0.96]) {
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.54, 0.62), warmWoodMat);
    div.position.set(cx, 0.82, 0);
    cubbyShelf.add(div);
  }
  // Woven storage baskets in cubbies
  const basketMat = new THREE.MeshStandardMaterial({ color: '#b89468', flatShading: true, roughness: 0.9 });
  for (const bx of [-0.64, 0.64]) {
    const bsk = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.48), basketMat);
    bsk.position.set(bx, 0.34, 0.02);
    cubbyShelf.add(bsk);
  }
  group.add(cubbyShelf);

  // Key Ring Holder beside the Front Door
  const keyHolder = new THREE.Group();
  keyHolder.position.set(2.05, 1.75, halfW - 0.06);
  keyHolder.rotation.y = Math.PI;
  const kPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.24, 0.05), trimWoodMat);
  keyHolder.add(kPlaque);
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.75, roughness: 0.3 });
  for (const kx of [-0.16, 0, 0.16]) {
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.06, 5), brassMat);
    hook.rotation.x = Math.PI / 2;
    hook.position.set(kx, -0.02, 0.04);
    const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 8), brassMat);
    keyRing.position.set(kx, -0.08, 0.055);
    keyHolder.add(hook, keyRing);
  }
  group.add(keyHolder);

  // =========================================================================
  // SLEEPING DOG & POTTED PLANT
  // =========================================================================
  if (showDog) {
    const dogGroup = new THREE.Group();
    dogGroup.position.set(1.25, 0, backZ + 1.55);
    dogGroup.rotation.y = -0.35;
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.05, 0.85),
      new THREE.MeshStandardMaterial({ color: '#d6c3a5', roughness: 0.95 })
    );
    matMesh.position.y = 0.025;
    const furMat = new THREE.MeshStandardMaterial({
      color: '#c48f5a',
      flatShading: true,
      roughness: 0.88,
    });
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), furMat);
    body.scale.set(1.35, 0.68, 0.95);
    body.position.set(0, 0.22, 0);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), furMat);
    head.position.set(0.36, 0.2, 0.12);
    dogGroup.add(matMesh, body, head);
    group.add(dogGroup);
  }

  if (showPlant) {
    const plant = new THREE.Group();
    plant.position.set(-halfW + 1.2, 0, halfW - 1.4);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.22, 0.55, 7),
      new THREE.MeshStandardMaterial({ color: '#9c5234', flatShading: true, roughness: 0.88 })
    );
    pot.position.y = 0.275;
    plant.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#3e6b34',
      flatShading: true,
      roughness: 0.82,
    });
    for (let lf = 0; lf < 7; lf++) {
      const ang = (lf * Math.PI * 2) / 7;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 4), leafMat);
      leaf.position.set(Math.cos(ang) * 0.22, 0.78 + (lf % 2) * 0.18, Math.sin(ang) * 0.22);
      leaf.rotation.z = -Math.cos(ang) * 0.55;
      leaf.rotation.x = Math.sin(ang) * 0.55;
      plant.add(leaf);
    }
    group.add(plant);
  }

  // Outdoor Snowfall (strictly outside the living room walls so snow never falls indoors)
  let outSnowGeo = null;
  let outSnowSpeeds = null;
  const OUT_SNOW_COUNT = 1200;
  if (weather === 'snowy') {
    outSnowGeo = new THREE.BufferGeometry();
    const sPos = new Float32Array(OUT_SNOW_COUNT * 3);
    outSnowSpeeds = new Float32Array(OUT_SNOW_COUNT);
    for (let i = 0; i < OUT_SNOW_COUNT; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (rng() - 0.5) * 92;
        z = (rng() - 0.5) * 92;
      } while (Math.abs(x) < halfW + 1.5 && Math.abs(z) < halfW + 1.5);
      sPos[i * 3] = x;
      sPos[i * 3 + 1] = rng() * 20;
      sPos[i * 3 + 2] = z;
      outSnowSpeeds[i] = 1.1 + rng() * 1.3;
    }
    outSnowGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    group.add(
      new THREE.Points(
        outSnowGeo,
        new THREE.PointsMaterial({
          color: '#e8f4ff',
          size: 0.14,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      )
    );
  }

  let elapsed = 0;
  const fogDensity =
    weather === 'foggy' ? 0.018 : weather === 'snowy' ? 0.012 : 0.006;

  return {
    group,
    lighting: {
      hemiSky: tod.isNight ? '#f5cfa0' : tod.hemiSky,
      hemiGround: '#3d281a',
      hemiInt: tod.isNight ? 0.68 : tod.hemiInt * 0.85,
      keyColor: tod.isNight ? '#ffd9a8' : tod.keyColor,
      keyInt: tod.isNight ? 1.0 : tod.keyInt * 0.8,
    },
    fogColor: new THREE.Color(tod.fogColor),
    fogDensity,
    extraSnow: false, // Indoor snowPoints stays hidden; snow is strictly outside windows
    update(dt) {
      elapsed += dt;
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52;
      }
      if (outSnowGeo && outSnowSpeeds) {
        const posAttr = outSnowGeo.attributes.position;
        const snowArr = posAttr.array;
        for (let i = 0; i < OUT_SNOW_COUNT; i++) {
          const yi = i * 3 + 1;
          let y = snowArr[yi] - outSnowSpeeds[i] * dt;
          if (y < 0) y = 20;
          snowArr[yi] = y;
        }
        posAttr.needsUpdate = true;
      }
      if (fireplaceFire) {
        fireplaceFire.update(elapsed, dt);
      }
      if (fireLight) {
        fireLight.intensity = 3.0 + Math.sin(elapsed * 9.0) * 0.35 + Math.cos(elapsed * 15.0) * 0.2;
      }
    },
    dispose() {
      if (fireplaceFire) fireplaceFire.dispose();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    },
  };
}


function createQuarryTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2a1d17';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const v = ((r * 13 + c * 7) % 5) * 6;
      ctx.fillStyle = `rgb(${128 + v}, ${78 + Math.floor(v * 0.7)}, ${60 + Math.floor(v * 0.5)})`;
      ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDinerWallTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#cfc5b4';
  ctx.fillRect(0, 0, 256, 256);

  const step = 32;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const shade = ((x + y) % 64 === 0) ? 4 : 0;
      ctx.fillStyle = `rgb(${232 - shade}, ${224 - shade}, ${208 - shade})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCeilingGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, 256, 256);
  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function generateWaffleDomicile({
  seed = 2026,
  distance = 18,
  timeOfDay = 'sunset',
  weather = 'clear',
  detail = 'high',
  outsideMountains = true,
  outsideTrees = true,
}) {
  const rng = createRNG(seed + 88421);
  const ridgedFBM = makeNoise2D(rng);
  const tod = TIME_OF_DAY_CONFIG[timeOfDay] || TIME_OF_DAY_CONFIG.sunset;
  const group = new THREE.Group();
  group.name = 'WaffleDomicileBackground';

  // Map entire Room Size slider range (8..36) smoothly to diner half-width (10.5m..24.5m) with no dead zones
  const sizeT = THREE.MathUtils.clamp((distance - 8) / (36 - 8), 0, 1);
  const halfW = 10.5 + sizeT * 14.0;
  const roomH = 8.4;

  // =========================================================================
  // 0. 3D OUTDOOR WORLD VISIBLE THROUGH THE DINER WINDOWS
  // =========================================================================
  const skyTop = weather === 'cloudy' || weather === 'snowy' ? '#334155' : tod.skyTop;
  const skyMid = weather === 'cloudy' || weather === 'snowy' ? '#64748b' : tod.skyMid;
  const skyBottom = weather === 'foggy' ? tod.fogColor : tod.skyBottom;
  group.add(createSkyDome(skyTop, skyMid, skyBottom));

  if (tod.isNight && weather === 'clear') {
    const starCount = 300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.12 + rng() * 0.88);
      const r = 86;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    group.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: '#f8fafc', size: 0.4, transparent: true, opacity: 0.85, depthWrite: false })
      )
    );
  }

  if (weather !== 'snowy') {
    const sunMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.0, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tod.sunColor).multiplyScalar(tod.isNight ? 1.3 : 1.7),
        toneMapped: false,
      })
    );
    sunMesh.position.copy(tod.sunPos).multiplyScalar(1.25);
    group.add(sunMesh);
  }

  // Outdoor terrain & 3D mountains
  const outSize = 160;
  const outSegs = detail === 'low' ? 40 : detail === 'medium' ? 56 : 72;
  const outGeo = new THREE.PlaneGeometry(outSize, outSize, outSegs, outSegs);
  outGeo.rotateX(-Math.PI / 2);
  const outPos = outGeo.attributes.position;
  for (let i = 0; i < outPos.count; i++) {
    const x = outPos.getX(i);
    const z = outPos.getZ(i);
    if (Math.abs(x) < halfW + 1.4 && Math.abs(z) < halfW + 1.4) {
      outPos.setY(i, -0.5);
      continue;
    }
    const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfW);
    if (!outsideMountains || edgeDist < 12.0) {
      outPos.setY(i, -0.06);
    } else {
      const mMask = THREE.MathUtils.smoothstep(edgeDist, 12.0, 26.0);
      const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
      outPos.setY(i, -0.06 + mMask * (n * 21.0 + (edgeDist - 12.0) * 0.2));
    }
  }
  const flatOutGeo = outGeo.toNonIndexed();
  outGeo.dispose();
  flatOutGeo.computeVertexNormals();
  const oPos = flatOutGeo.attributes.position;
  const oNorm = flatOutGeo.attributes.normal;
  const oColors = new Float32Array(oPos.count * 3);
  const cOutGrass = new THREE.Color(weather === 'snowy' ? '#9bb0a5' : '#3d5c33');
  const cOutRock = new THREE.Color('#66584b');
  const cOutSnow = new THREE.Color('#e8f1f8');
  const oTmp = new THREE.Color();
  for (let i = 0; i < oPos.count; i += 3) {
    const avgY = (oPos.getY(i) + oPos.getY(i + 1) + oPos.getY(i + 2)) / 3;
    const ny = oNorm.getY(i);
    if (avgY > 7.8 || (weather === 'snowy' && avgY > 2.0)) oTmp.copy(cOutSnow);
    else if (avgY > 3.2 || ny < 0.65) oTmp.lerpColors(cOutRock, cOutGrass, 0.35);
    else oTmp.copy(cOutGrass);
    oTmp.multiplyScalar(0.92 + ((i * 13) % 11) * 0.014);
    for (let k = 0; k < 3; k++) {
      oColors[(i + k) * 3] = oTmp.r;
      oColors[(i + k) * 3 + 1] = oTmp.g;
      oColors[(i + k) * 3 + 2] = oTmp.b;
    }
  }
  flatOutGeo.setAttribute('color', new THREE.BufferAttribute(oColors, 3));
  group.add(
    new THREE.Mesh(
      flatOutGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })
    )
  );

  if (outsideTrees) {
    const pCount = detail === 'low' ? 90 : detail === 'medium' ? 150 : 210;
    const outTrees = [];
    for (let a = 0; a < pCount * 5 && outTrees.length < pCount; a++) {
      const x = (rng() - 0.5) * 100;
      const z = (rng() - 0.5) * 100;
      if (Math.abs(x) < halfW + 3.4 && Math.abs(z) < halfW + 3.4) continue;
      const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfW);
      if (edgeDist > 26) continue;
      let y = -0.06;
      if (outsideMountains && edgeDist >= 12.0) {
        const mMask = THREE.MathUtils.smoothstep(edgeDist, 12.0, 26.0);
        const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
        y += mMask * (n * 21.0 + (edgeDist - 12.0) * 0.2);
      }
      if (y > 4.5) continue;
      outTrees.push({ x, y, z, scale: 1.0 + rng() * 1.2 });
    }
    if (outTrees.length > 0) {
      const c1 = new THREE.ConeGeometry(0.65, 1.8, 6);
      c1.translate(0, 1.1, 0);
      const c2 = new THREE.ConeGeometry(0.45, 1.4, 6);
      c2.translate(0, 2.0, 0);
      const pMat = new THREE.MeshStandardMaterial({
        color: weather === 'snowy' ? '#52796f' : '#254a29',
        flatShading: true,
        roughness: 0.88,
      });
      const inst1 = new THREE.InstancedMesh(c1, pMat, outTrees.length);
      const inst2 = new THREE.InstancedMesh(c2, pMat, outTrees.length);
      const dummy = new THREE.Object3D();
      outTrees.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y, tp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(tp.scale);
        dummy.updateMatrix();
        inst1.setMatrixAt(idx, dummy.matrix);
        inst2.setMatrixAt(idx, dummy.matrix);
      });
      inst1.instanceMatrix.needsUpdate = true;
      inst2.instanceMatrix.needsUpdate = true;
      group.add(inst1, inst2);
    }
  }

  const clouds = [];
  const cloudCount = weather === 'cloudy' || weather === 'snowy' ? 12 : 5;
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tod.cloudColor,
    flatShading: true,
    roughness: 0.92,
  });
  for (let c = 0; c < cloudCount; c++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rng() * 0.8, 1), cloudMat);
      puff.position.set((p - puffs * 0.5) * 1.4, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.7);
      puff.scale.set(1.2, 0.7, 0.9);
      cg.add(puff);
    }
    cg.position.set((rng() - 0.5) * 90, 17 + rng() * 10, -34 - rng() * 32);
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.3 + rng() * 0.4 });
  }

  // =========================================================================
  // 1. DINER SHELL: QUARRY TILE FLOOR, ACOUSTIC CEILING, GLOBE LIGHTS
  // =========================================================================
  const dinerTileWallMat = new THREE.MeshStandardMaterial({
    map: createDinerWallTileTexture(),
    roughness: 0.72,
  });
  const stainlessMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.85,
    roughness: 0.25,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.9,
    roughness: 0.16,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.5,
    metalness: 0.2,
  });
  const redVinylMat = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    roughness: 0.48,
    flatShading: true,
  });
  const creamVinylMat = new THREE.MeshStandardMaterial({
    color: '#ede4d3',
    roughness: 0.55,
    flatShading: true,
  });
  const formicaMat = new THREE.MeshStandardMaterial({
    color: '#e7dfd0',
    roughness: 0.32,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#d8eeff',
    transparent: true,
    opacity: 0.16,
    roughness: 0.12,
    depthWrite: false,
  });

  // Quarry Tile Floor
  const floorGeo = new THREE.PlaneGeometry(halfW * 2, halfW * 2);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({ map: createQuarryTileTexture(), roughness: 0.75, metalness: 0.06 })
  );
  floorMesh.position.y = -0.02;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Suspended Acoustic Ceiling + Fluorescent Light Panels
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfW * 2),
    new THREE.MeshStandardMaterial({ map: createCeilingGridTexture(), roughness: 0.9 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  group.add(ceiling);

  const fluorMat = new THREE.MeshBasicMaterial({ color: '#fffbeb', toneMapped: false });
  for (const fx of [-halfW * 0.45, 0, halfW * 0.45]) {
    for (const fz of [-halfW * 0.45, halfW * 0.35]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 1.1), fluorMat);
      panel.position.set(fx, roomH - 0.03, fz);
      group.add(panel);
    }
  }

  // Hanging White Globe Pendant Lights
  const globeMat = new THREE.MeshBasicMaterial({ color: '#fff7e6', toneMapped: false });
  const addGlobeLight = (gx, gz) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.45, 6), chromeMat);
    rod.position.set(gx, roomH - 1.22, gz);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), globeMat);
    globe.position.set(gx, roomH - 2.52, gz);
    group.add(rod, globe);
  };
  for (let i = -3; i <= 3; i++) {
    addGlobeLight(i * 2.4, -halfW + 3.4); // Above bar counter
  }
  for (let i = -2; i <= 2; i++) {
    addGlobeLight(-halfW + 1.8, i * 3.8); // Above window booths
  }

  // Iconic Red/Gold Checkerboard Trim Strip helper
  const addCheckerTrim = (w, x, y, z, rotY) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.24, 0.06),
      new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.6 })
    );
    strip.position.set(x, y, z);
    strip.rotation.y = rotY;
    const redBand = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.1, 0.07),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.6 })
    );
    redBand.position.set(x, y, z);
    redBand.rotation.y = rotY;
    group.add(strip, redBand);
  };

  // =========================================================================
  // SIDE 1: COOKING SIDE (-Z, Back Wall) — Grills, Hood, Bar Counter, Stools, Cash Register
  // =========================================================================
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, roomH), dinerTileWallMat);
  backWall.position.set(0, roomH / 2, -halfW);
  backWall.receiveShadow = true;
  group.add(backWall);
  addCheckerTrim(halfW * 2, 0, 3.8, -halfW + 0.04, 0);

  // Stainless Kitchen Back-Line (Flat-Top Grill, Exhaust Hood, Plates, Commercial Fridge)
  const kitchenZ = -halfW + 0.85;
  const grillCounter = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.96, 1.3), stainlessMat);
  grillCounter.position.set(0.6, 0.48, kitchenZ);
  group.add(grillCounter);

  // Glowing Flat-Top Grill Surface
  const grillTop = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.08, 0.95),
    new THREE.MeshStandardMaterial({
      color: '#475569',
      emissive: '#f97316',
      emissiveIntensity: 0.28,
      metalness: 0.7,
      roughness: 0.35,
    })
  );
  grillTop.position.set(0.5, 1.0, kitchenZ);
  group.add(grillTop);

  // Waffle Irons on right side of grill line
  for (let w = 0; w < 3; w++) {
    const iron = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.45), chromeMat);
    iron.position.set(3.3 + w * 0.65, 1.07, kitchenZ);
    group.add(iron);
  }

  // Stainless Exhaust Hood + Stacked White Plates on Top
  const hood = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.45, 1.55), stainlessMat);
  hood.position.set(0.6, 3.35, kitchenZ + 0.1);
  group.add(hood);
  const plateMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  for (let p = 0; p < 8; p++) {
    const stackH = 0.22 + (p % 3) * 0.14;
    const plates = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, stackH, 10), plateMat);
    plates.position.set(-2.8 + p * 0.85, 2.62 + stackH / 2, kitchenZ + 0.72);
    group.add(plates);
  }

  // Commercial Stainless Fridge (left of grill)
  const fridge = new THREE.Mesh(new THREE.BoxGeometry(2.3, 3.2, 1.25), stainlessMat);
  fridge.position.set(-5.6, 1.6, kitchenZ);
  group.add(fridge);

  // Long High-Bar Counter + Cash Register Area
  const barW = Math.min(halfW * 1.4, 16.5);
  const barZ = -halfW + 3.4;
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(barW, 1.02, 0.88), blackTrimMat);
  barBase.position.set(0, 0.51, barZ);
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(barW + 0.2, 0.09, 1.15), formicaMat);
  barTop.position.set(0, 1.065, barZ);
  const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, barW, 8), chromeMat);
  footRail.rotation.z = Math.PI / 2;
  footRail.position.set(0, 0.22, barZ + 0.55);
  group.add(barBase, barTop, footRail);

  // Cash Register at Left End of Bar
  const regGroup = new THREE.Group();
  regGroup.position.set(-barW / 2 + 1.0, 1.11, barZ);
  const regBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.52), blackTrimMat);
  regBox.position.y = 0.16;
  const regScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.34, 0.08),
    new THREE.MeshStandardMaterial({ color: '#1e293b', emissive: '#38bdf8', emissiveIntensity: 0.4 })
  );
  regScreen.position.set(0, 0.45, -0.08);
  regGroup.add(regBox, regScreen);
  group.add(regGroup);

  // Condiment Caddies along the Bar
  for (let c = -2; c <= 2; c++) {
    const cx = c * 2.6 + 0.8;
    const ketchup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.05, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    ketchup.position.set(cx, 1.22, barZ - 0.15);
    const mustard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.05, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 })
    );
    mustard.position.set(cx + 0.12, 1.22, barZ - 0.12);
    group.add(ketchup, mustard);
  }

  // 7 Iconic Swivel Barstools
  const stoolCount = 7;
  for (let s = 0; s < stoolCount; s++) {
    const sx = -barW * 0.34 + (s / (stoolCount - 1)) * (barW * 0.78);
    const stool = new THREE.Group();
    stool.position.set(sx, 0, barZ + 1.05);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.72, 8), chromeMat);
    ped.position.y = 0.36;
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 10), chromeMat);
    basePlate.position.y = 0.02;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12), redVinylMat);
    seat.position.y = 0.76;
    // Curved black loop backrest
    const backLoop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 12, Math.PI), blackTrimMat);
    backLoop.position.set(0, 0.96, 0.24);
    stool.add(ped, basePlate, seat, backLoop);
    group.add(stool);
  }

  // =========================================================================
  // SIDE 2: WINDOW SIDE (-X, Left Wall) — Mostly Windows + Diner Booths + Jukebox
  // =========================================================================
  const leftWinHoles = [];
  const winCount = 3;
  const winW = (halfW * 1.65) / winCount;
  for (let w = 0; w < winCount; w++) {
    const wz = -halfW * 0.6 + w * (halfW * 0.6);
    leftWinHoles.push({ x: wz, y: 2.75, w: winW - 0.45, h: 3.6 });

    // Aluminum window frame & glass
    const wg = new THREE.Group();
    wg.position.set(-halfW + 0.03, 2.75, wz);
    wg.rotation.y = Math.PI / 2;
    wg.add(new THREE.Mesh(new THREE.PlaneGeometry(winW - 0.45, 3.6), glassMat));
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(winW - 0.4, 0.08, 0.1), chromeMat);
    mullion.position.y = 0.7;
    wg.add(mullion);
    group.add(wg);
  }
  const leftWall = createCutoutWall(halfW * 2, roomH, leftWinHoles, dinerTileWallMat);
  leftWall.position.set(-halfW, 0, 0);
  leftWall.rotation.y = Math.PI / 2;
  group.add(leftWall);

  // Row of Classic Red-and-Cream Diner Booths in front of the Windows (larger, rounded Formica tables)
  const createRoundedTableGeo = (w, d, r = 0.16, h = 0.065) => {
    const hw = w / 2;
    const hd = d / 2;
    const s = new THREE.Shape();
    s.moveTo(-hw + r, -hd);
    s.lineTo(hw - r, -hd);
    s.quadraticCurveTo(hw, -hd, hw, -hd + r);
    s.lineTo(hw, hd - r);
    s.quadraticCurveTo(hw, hd, hw - r, hd);
    s.lineTo(-hw + r, hd);
    s.quadraticCurveTo(-hw, hd, -hw, hd - r);
    s.lineTo(-hw, -hd + r);
    s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: h,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    geo.rotateX(-Math.PI / 2);
    return geo;
  };
  const boothTableGeo = createRoundedTableGeo(2.75, 1.45, 0.2, 0.075);

  const placedWindowBoxes = [];
  const canPlaceWindowProp = (cx, cz, hx, hz, pad = 0.35) => {
    if (cx - hx < -halfW + 0.05 || cx + hx > halfW - 0.05) return false;
    // Keep clear of the cooking bar counter (-Z) and front entrance wall (+Z)
    if (cz - hz < -halfW + 4.6 || cz + hz > halfW - 0.6) return false;
    for (const b of placedWindowBoxes) {
      if (Math.abs(cx - b.cx) < hx + b.hx + pad && Math.abs(cz - b.cz) < hz + b.hz + pad) {
        return false;
      }
    }
    placedWindowBoxes.push({ cx, cz, hx, hz });
    return true;
  };

  const buildBooth = (bx, bz, rotY) => {
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    bg.rotation.y = rotY;

    for (const side of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.26, 0.78), blackTrimMat);
      base.position.set(0, 0.13, side * 1.15);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.25, 0.88), redVinylMat);
      seat.position.set(0, 0.39, side * 1.15);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.26, 0.25), redVinylMat);
      trim.position.set(0, 0.65, side * 1.48);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.54, 0.22), creamVinylMat);
      back.position.set(0, 1.06, side * 1.50);
      bg.add(base, seat, trim, back);
    }

    // Larger Rounded Formica Table + Chrome Pedestal + 4-Spoke Base + Tableware
    const tTop = new THREE.Mesh(boothTableGeo, formicaMat);
    tTop.position.y = 0.84;
    const tCol = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.8, 10), chromeMat);
    tCol.position.y = 0.42;
    const tFoot1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.055, 0.14), blackTrimMat);
    tFoot1.position.y = 0.0275;
    const tFoot2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.9), blackTrimMat);
    tFoot2.position.y = 0.024;
    bg.add(tTop, tCol, tFoot1, tFoot2);

    // Ketchup, Mustard & Coffee Mugs on table
    const kBottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    kBottle.position.set(-0.92, 1.02, -0.12);
    const mBottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 })
    );
    mBottle.position.set(-0.76, 1.02, 0.06);
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.055, 0.13, 8),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    mug.position.set(0.62, 0.98, 0.26);
    bg.add(kBottle, mBottle, mug);

    group.add(bg);
  };

  // Place booths along the Window Side, skipping any that would collide
  const boothX = -halfW + 1.75;
  for (let b = 0; b < 4; b++) {
    const bz = -halfW + 6.5 + b * 4.2;
    if (canPlaceWindowProp(boothX, bz, 1.45, 1.65)) {
      buildBooth(boothX, bz, 0);
    }
  }

  // Retro Glowing Jukebox + Arcade Cabinets on the Window Side (collision-checked)
  const jukeX = -halfW + 0.95;
  const jukeZ = halfW - 5.2;
  if (canPlaceWindowProp(jukeX, jukeZ, 0.55, 0.65)) {
    const jukebox = new THREE.Group();
    jukebox.position.set(jukeX, 0, jukeZ);
    jukebox.rotation.y = Math.PI / 2;
    const jbBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.65, 0.75), blackTrimMat);
    jbBody.position.y = 0.825;
    const jbArch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.74, 12, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f97316',
        emissiveIntensity: 1.25,
        toneMapped: false,
      })
    );
    jbArch.rotation.x = Math.PI / 2;
    jbArch.rotation.z = Math.PI / 2;
    jbArch.position.y = 1.65;
    jukebox.add(jbBody, jbArch);
    group.add(jukebox);
  }

  // 3 Retro Arcade Cabinets lined up near the front-left window (removed if overlapping)
  const arcadeConfigs = [
    { z: halfW - 3.6, body: '#1e3a8a', accent: '#38bdf8', screen: '#22d3ee' },
    { z: halfW - 2.45, body: '#7f1d1d', accent: '#facc15', screen: '#fb923c' },
    { z: halfW - 1.3, body: '#3b0764', accent: '#f472b6', screen: '#a855f7' },
  ];
  for (const arc of arcadeConfigs) {
    const arcX = -halfW + 0.9;
    if (!canPlaceWindowProp(arcX, arc.z, 0.55, 0.45, 0.2)) continue;
    const ag = new THREE.Group();
    ag.position.set(arcX, 0, arc.z);
    ag.rotation.y = Math.PI / 2;

    const cabMat = new THREE.MeshStandardMaterial({ color: arc.body, roughness: 0.6, flatShading: true });
    const lowerCab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.0, 0.78), cabMat);
    lowerCab.position.y = 0.5;
    const upperCab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.58), cabMat);
    upperCab.position.set(0, 1.43, -0.1);
    const controlDeck = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.12, 0.34), blackTrimMat);
    controlDeck.position.set(0, 1.0, 0.28);

    // Joystick & colorful arcade buttons
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 6), chromeMat);
    stick.position.set(-0.18, 1.1, 0.32);
    const stickBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.3 })
    );
    stickBall.position.set(-0.18, 1.15, 0.32);
    const btn1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.3 })
    );
    btn1.position.set(0.1, 1.07, 0.32);
    const btn2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8),
      new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.3 })
    );
    btn2.position.set(0.2, 1.07, 0.3);

    // Glowing CRT Screen & Marquee Header
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.46),
      new THREE.MeshBasicMaterial({ color: arc.screen, toneMapped: false })
    );
    screen.position.set(0, 1.32, 0.205);
    screen.rotation.x = -0.22;

    const marquee = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.2, 0.06),
      new THREE.MeshStandardMaterial({
        color: arc.accent,
        emissive: arc.accent,
        emissiveIntensity: 1.2,
        toneMapped: false,
      })
    );
    marquee.position.set(0, 1.78, 0.21);
    marquee.rotation.x = 0.25;

    ag.add(lowerCab, upperCab, controlDeck, stick, stickBall, btn1, btn2, screen, marquee);
    group.add(ag);
  }

  // =========================================================================
  // SIDE 3: BATHROOM AREA / BACK ROOMS SIDE (+X, Right Wall)
  // =========================================================================
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, roomH), dinerTileWallMat);
  rightWall.position.set(halfW, roomH / 2, 0);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  group.add(rightWall);
  addCheckerTrim(halfW * 2, halfW - 0.04, 3.8, 0, -Math.PI / 2);

  // Restroom Doors (Men & Women) + Back Room / Employees Only Door
  const addDinerDoor = (dz, doorColor, signColor) => {
    const dg = new THREE.Group();
    dg.position.set(halfW - 0.06, 0, dz);
    dg.rotation.y = -Math.PI / 2;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.85, 0.12), blackTrimMat);
    frame.position.y = 1.425;
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 2.72, 0.14),
      new THREE.MeshStandardMaterial({ color: doorColor, roughness: 0.65 })
    );
    leaf.position.y = 1.36;
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.24, 0.04),
      new THREE.MeshStandardMaterial({ color: signColor, roughness: 0.4 })
    );
    plaque.position.set(0, 2.1, 0.09);
    dg.add(frame, leaf, plaque);
    group.add(dg);
  };
  addDinerDoor(-4.2, '#78350f', '#2563eb'); // Men's Restroom
  addDinerDoor(-1.6, '#78350f', '#db2777'); // Women's Restroom
  addDinerDoor(2.6, '#475569', '#dc2626'); // Employees Only / Back Rooms

  // Glowing "RESTROOMS" Overhead Sign
  const restSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.42, 2.6),
    new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#facc15',
      emissiveIntensity: 1.1,
      toneMapped: false,
    })
  );
  restSign.position.set(halfW - 0.12, 3.35, -2.9);
  group.add(restSign);

  // Yellow "Wet Floor" A-frame sign near restroom hallway
  const wetSign = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.78, 4),
    new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5, flatShading: true })
  );
  wetSign.position.set(halfW - 2.1, 0.39, -0.4);
  group.add(wetSign);

  // Square Paintings along the Bathroom / Back Rooms wall (generated via tilegenengine.js)
  const rightPaintZ = [-6.8, 0.5, 5.2, 7.4];
  for (const pz of rightPaintZ) {
    if (Math.abs(pz) < halfW - 1.6) {
      group.add(createSquarePainting(halfW - 0.06, 2.45, pz, -Math.PI / 2, 1.25, blackTrimMat));
    }
  }
  group.add(createSquarePainting(halfW - 0.06, 5.1, -4.2, -Math.PI / 2, 1.35, blackTrimMat));
  group.add(createSquarePainting(halfW - 0.06, 5.1, 2.6, -Math.PI / 2, 1.35, blackTrimMat));

  // Extra Diner Waiting Chairs sitting against the Bathroom / Back Rooms wall (clear of doors)
  const addWallChair = (cz) => {
    const cg = new THREE.Group();
    cg.position.set(halfW - 0.45, 0, cz);
    cg.rotation.y = -Math.PI / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.62), redVinylMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.12), redVinylMat);
    back.position.set(0, 0.76, -0.25);
    cg.add(seat, back);
    for (const lx of [-0.28, 0.28]) {
      for (const lz of [-0.24, 0.24]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.44, 6), chromeMat);
        leg.position.set(lx, 0.22, lz);
        cg.add(leg);
      }
    }
    group.add(cg);
  };
  for (const cz of [-7.0, -5.8, 4.6, 5.8, 7.0]) {
    if (Math.abs(cz) < halfW - 1.5 && cz > -halfW + 4.4) {
      addWallChair(cz);
    }
  }

  // Stainless Trash Bin & Wall-Mounted Fire Extinguisher on Bathroom / Back Rooms wall
  const trashBin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.55), stainlessMat);
  trashBin.position.set(halfW - 0.38, 0.425, 0.55);
  group.add(trashBin);

  const extGroup = new THREE.Group();
  extGroup.position.set(halfW - 0.14, 1.45, 1.35);
  const extCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.46, 8),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
  );
  const extNozzle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.12), blackTrimMat);
  extNozzle.position.y = 0.27;
  extGroup.add(extCyl, extNozzle);
  group.add(extGroup);

  // =========================================================================
  // SIDE 4: ENTRANCE SIDE (+Z, Front Wall) — Glass Double Doors + Sidelights + Waiting Area
  // =========================================================================
  const frontHoles = [
    { x: -5.2, y: 2.5, w: 4.4, h: 3.4 },
    { x: 0, y: 1.9, w: 3.2, h: 3.2 },
    { x: 5.2, y: 2.5, w: 4.4, h: 3.4 },
  ];
  const frontWall = createCutoutWall(halfW * 2, roomH, frontHoles, dinerTileWallMat);
  frontWall.position.set(0, 0, halfW);
  frontWall.rotation.y = Math.PI;
  group.add(frontWall);

  for (const h of frontHoles) {
    const fw = new THREE.Group();
    fw.position.set(h.x, h.y, halfW - 0.03);
    fw.rotation.y = Math.PI;
    fw.add(new THREE.Mesh(new THREE.PlaneGeometry(h.w, h.h), glassMat));
    // Aluminum frame & push bar for center double doors
    if (h.x === 0) {
      const midMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, h.h, 0.1), chromeMat);
      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(h.w - 0.3, 0.08, 0.14), chromeMat);
      pushBar.position.y = -0.35;
      fw.add(midMullion, pushBar);
    }
    group.add(fw);
  }

  // Glowing Yellow/Red Diner Sign above Entrance
  const openSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.52, 0.14),
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 1.35,
      toneMapped: false,
    })
  );
  openSign.position.set(0, 4.05, halfW - 0.12);
  group.add(openSign);

  // Outdoor Snowfall (strictly outside the building walls)
  let outSnowGeo = null;
  let outSnowSpeeds = null;
  const OUT_SNOW_COUNT = 1200;
  if (weather === 'snowy') {
    outSnowGeo = new THREE.BufferGeometry();
    const sPos = new Float32Array(OUT_SNOW_COUNT * 3);
    outSnowSpeeds = new Float32Array(OUT_SNOW_COUNT);
    for (let i = 0; i < OUT_SNOW_COUNT; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (rng() - 0.5) * 96;
        z = (rng() - 0.5) * 96;
      } while (Math.abs(x) < halfW + 1.5 && Math.abs(z) < halfW + 1.5);
      sPos[i * 3] = x;
      sPos[i * 3 + 1] = rng() * 20;
      sPos[i * 3 + 2] = z;
      outSnowSpeeds[i] = 1.1 + rng() * 1.3;
    }
    outSnowGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    group.add(
      new THREE.Points(
        outSnowGeo,
        new THREE.PointsMaterial({
          color: '#e8f4ff',
          size: 0.14,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      )
    );
  }

  const fogDensity = weather === 'foggy' ? 0.016 : weather === 'snowy' ? 0.011 : 0.005;

  return {
    group,
    lighting: {
      hemiSky: '#fff1d6',
      hemiGround: '#4a3022',
      hemiInt: 0.82,
      keyColor: '#fff4e0',
      keyInt: 1.15,
    },
    fogColor: new THREE.Color(tod.fogColor),
    fogDensity,
    extraSnow: false,
    update(dt) {
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52;
      }
      if (outSnowGeo && outSnowSpeeds) {
        const posAttr = outSnowGeo.attributes.position;
        const snowArr = posAttr.array;
        for (let i = 0; i < OUT_SNOW_COUNT; i++) {
          const yi = i * 3 + 1;
          let y = snowArr[yi] - outSnowSpeeds[i] * dt;
          if (y < 0) y = 20;
          snowArr[yi] = y;
        }
        posAttr.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    },
  };
}


function createStripedWallpaperTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9c9ae';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = 'rgba(150, 120, 80, 0.12)';
    ctx.fillRect(x, 0, 14, 256);
  }
  for (let y = 16; y < 256; y += 64) {
    for (let x = 8; x < 256; x += 32) {
      ctx.fillStyle = 'rgba(140, 40, 40, 0.18)';
      ctx.beginPath();
      ctx.arc(x + 7, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function generateCozyLivingRoom2({
  seed = 2026,
  distance = 16,
  timeOfDay = 'night',
  weather = 'clear',
  detail = 'high',
  showFireplace = true,
  showFurniture = true,
  showBookshelves = true,
  showWindow = true,
  showLamps = true,
  showTwoStory = true,
  showPlant = true,
  outsideMountains = true,
  outsideTrees = true,
}) {
  const rng = createRNG(seed + 55123);
  const ridgedFBM = makeNoise2D(rng);
  const tod = TIME_OF_DAY_CONFIG[timeOfDay] || TIME_OF_DAY_CONFIG.night;
  const group = new THREE.Group();
  group.name = 'CozyRoom2Background';

  // Scaled spaciously around our 6m Christmas tree
  const sizeT = THREE.MathUtils.clamp((distance - 8) / (36 - 8), 0, 1);
  const halfW = 9.0 + sizeT * 7.5; // 9.0m..16.5m
  const halfD = 8.0 + sizeT * 6.5; // 8.0m..14.5m
  const roomH = showTwoStory ? 9.2 : 7.0;

  // =========================================================================
  // 0. 3D OUTDOOR WORLD VISIBLE THROUGH THE WINDOW
  // =========================================================================
  const skyTop = weather === 'cloudy' || weather === 'snowy' ? '#334155' : tod.skyTop;
  const skyMid = weather === 'cloudy' || weather === 'snowy' ? '#64748b' : tod.skyMid;
  const skyBottom = weather === 'foggy' ? tod.fogColor : tod.skyBottom;
  group.add(createSkyDome(skyTop, skyMid, skyBottom));

  if (tod.isNight && weather === 'clear') {
    const starCount = 300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.12 + rng() * 0.88);
      const r = 86;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    group.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: '#f8fafc', size: 0.4, transparent: true, opacity: 0.85, depthWrite: false })
      )
    );
  }

  if (weather !== 'snowy') {
    const sunMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.0, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tod.sunColor).multiplyScalar(tod.isNight ? 1.3 : 1.7),
        toneMapped: false,
      })
    );
    sunMesh.position.copy(tod.sunPos).multiplyScalar(1.25);
    group.add(sunMesh);
  }

  // Outdoor ground + 3D mountains
  const outSize = 156;
  const outSegs = detail === 'low' ? 40 : detail === 'medium' ? 56 : 72;
  const outGeo = new THREE.PlaneGeometry(outSize, outSize, outSegs, outSegs);
  outGeo.rotateX(-Math.PI / 2);
  const outPos = outGeo.attributes.position;
  for (let i = 0; i < outPos.count; i++) {
    const x = outPos.getX(i);
    const z = outPos.getZ(i);
    if (Math.abs(x) < halfW + 1.2 && Math.abs(z) < halfD + 1.2) {
      outPos.setY(i, -0.5);
      continue;
    }
    const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfD);
    if (!outsideMountains || edgeDist < 11.0) {
      outPos.setY(i, -0.06);
    } else {
      const mMask = THREE.MathUtils.smoothstep(edgeDist, 11.0, 25.0);
      const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
      outPos.setY(i, -0.06 + mMask * (n * 21.0 + (edgeDist - 11.0) * 0.2));
    }
  }
  const flatOutGeo = outGeo.toNonIndexed();
  outGeo.dispose();
  flatOutGeo.computeVertexNormals();
  const oPos = flatOutGeo.attributes.position;
  const oNorm = flatOutGeo.attributes.normal;
  const oColors = new Float32Array(oPos.count * 3);
  const cOutGrass = new THREE.Color(weather === 'snowy' ? '#9bb0a5' : '#3d5c33');
  const cOutRock = new THREE.Color('#66584b');
  const cOutSnow = new THREE.Color('#e8f1f8');
  const oTmp = new THREE.Color();
  for (let i = 0; i < oPos.count; i += 3) {
    const avgY = (oPos.getY(i) + oPos.getY(i + 1) + oPos.getY(i + 2)) / 3;
    const ny = oNorm.getY(i);
    if (avgY > 7.8 || (weather === 'snowy' && avgY > 2.0)) oTmp.copy(cOutSnow);
    else if (avgY > 3.2 || ny < 0.65) oTmp.lerpColors(cOutRock, cOutGrass, 0.35);
    else oTmp.copy(cOutGrass);
    oTmp.multiplyScalar(0.92 + ((i * 13) % 11) * 0.014);
    for (let k = 0; k < 3; k++) {
      oColors[(i + k) * 3] = oTmp.r;
      oColors[(i + k) * 3 + 1] = oTmp.g;
      oColors[(i + k) * 3 + 2] = oTmp.b;
    }
  }
  flatOutGeo.setAttribute('color', new THREE.BufferAttribute(oColors, 3));
  group.add(
    new THREE.Mesh(
      flatOutGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })
    )
  );

  if (outsideTrees) {
    const pCount = detail === 'low' ? 90 : detail === 'medium' ? 150 : 210;
    const outTrees = [];
    for (let a = 0; a < pCount * 5 && outTrees.length < pCount; a++) {
      const x = (rng() - 0.5) * 96;
      const z = (rng() - 0.5) * 96;
      if (Math.abs(x) < halfW + 3.2 && Math.abs(z) < halfD + 3.2) continue;
      const edgeDist = Math.max(Math.abs(x) - halfW, Math.abs(z) - halfD);
      if (edgeDist > 26) continue;
      let y = -0.06;
      if (outsideMountains && edgeDist >= 11.0) {
        const mMask = THREE.MathUtils.smoothstep(edgeDist, 11.0, 25.0);
        const n = ridgedFBM(x * 0.055 + 5.2, z * 0.055 + 9.4, 4);
        y += mMask * (n * 21.0 + (edgeDist - 11.0) * 0.2);
      }
      if (y > 4.5) continue;
      outTrees.push({ x, y, z, scale: 1.0 + rng() * 1.2 });
    }
    if (outTrees.length > 0) {
      const c1 = new THREE.ConeGeometry(0.65, 1.8, 6);
      c1.translate(0, 1.1, 0);
      const c2 = new THREE.ConeGeometry(0.45, 1.4, 6);
      c2.translate(0, 2.0, 0);
      const pMat = new THREE.MeshStandardMaterial({
        color: weather === 'snowy' ? '#52796f' : '#254a29',
        flatShading: true,
        roughness: 0.88,
      });
      const inst1 = new THREE.InstancedMesh(c1, pMat, outTrees.length);
      const inst2 = new THREE.InstancedMesh(c2, pMat, outTrees.length);
      const dummy = new THREE.Object3D();
      outTrees.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y, tp.z);
        dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(tp.scale);
        dummy.updateMatrix();
        inst1.setMatrixAt(idx, dummy.matrix);
        inst2.setMatrixAt(idx, dummy.matrix);
      });
      inst1.instanceMatrix.needsUpdate = true;
      inst2.instanceMatrix.needsUpdate = true;
      group.add(inst1, inst2);
    }
  }

  const clouds = [];
  const cloudCount = weather === 'cloudy' || weather === 'snowy' ? 12 : 5;
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tod.cloudColor,
    flatShading: true,
    roughness: 0.92,
  });
  for (let c = 0; c < cloudCount; c++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rng() * 0.8, 1), cloudMat);
      puff.position.set((p - puffs * 0.5) * 1.4, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.7);
      puff.scale.set(1.2, 0.7, 0.9);
      cg.add(puff);
    }
    cg.position.set((rng() - 0.5) * 90, 17 + rng() * 10, -34 - rng() * 32);
    group.add(cg);
    clouds.push({ mesh: cg, speed: 0.3 + rng() * 0.4 });
  }

  // =========================================================================
  // 1. LIVING ROOM SHELL (Wallpaper, Cream Wainscoting, Floor, Beams, Balcony)
  // =========================================================================
  const floorTex = createWoodPlankTexture();
  floorTex.repeat.set(6, 5);
  const floorGeo = new THREE.PlaneGeometry(halfW * 2, halfD * 2);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.05 })
  );
  floorMesh.position.y = -0.02;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const wallMat = new THREE.MeshStandardMaterial({
    map: createStripedWallpaperTexture(),
    roughness: 0.9,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f3ede2', roughness: 0.6 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#3a2414', roughness: 0.7 });
  const beamMat = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#d9a63a', metalness: 0.9, roughness: 0.25 });

  // Build 4 walls (Left wall has cutout for the Night Window if enabled)
  const leftHoles = showWindow ? [{ x: -0.6, y: 2.5, w: 3.8, h: 2.6 }] : [];
  const leftWall = createCutoutWall(halfD * 2, roomH, leftHoles, wallMat);
  leftWall.position.set(-halfW, 0, 0);
  leftWall.rotation.y = Math.PI / 2;
  group.add(leftWall);

  const addSolidWall = (w, x, z, ry) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, roomH), wallMat);
    p.position.set(x, roomH / 2, z);
    p.rotation.y = ry;
    p.receiveShadow = true;
    group.add(p);
  };
  addSolidWall(halfW * 2, 0, -halfD, 0);
  addSolidWall(halfD * 2, halfW, 0, -Math.PI / 2);
  addSolidWall(halfW * 2, 0, halfD, Math.PI);

  // Cream Wainscoting, Baseboards, Chair Rail & Crown Molding on all 4 walls
  const addWallTrim = (w, x, z, ry) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, 0.05), trimMat);
    wainscot.position.set(0, 0.55, 0.025);
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.07), trimMat);
    base.position.set(0, 0.09, 0.035);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.08), trimMat);
    rail.position.set(0, 1.12, 0.04);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.12), trimMat);
    crown.position.set(0, roomH - 0.08, 0.06);
    g.add(wainscot, base, rail, crown);
    group.add(g);
  };
  addWallTrim(halfW * 2, 0, -halfD, 0);
  addWallTrim(halfD * 2, -halfW, 0, Math.PI / 2);
  addWallTrim(halfD * 2, halfW, 0, -Math.PI / 2);
  addWallTrim(halfW * 2, 0, halfD, Math.PI);

  // Cream Ceiling + Dark Timber Beams
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfD * 2),
    new THREE.MeshStandardMaterial({ color: '#efe7da', roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  group.add(ceiling);

  if (showTwoStory) {
    for (let i = -2; i <= 2; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, halfD * 2), beamMat);
      beam.position.set(i * (halfW * 0.38), roomH - 0.18, 0);
      group.add(beam);
    }

    // Two-story balcony landing along Right Wall + balusters + handrail + 3 upstairs doors + stairs
    const upperY = 4.6;
    const balcW = 2.8;
    const balcX = halfW - balcW / 2;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.24, halfD * 2), trimMat);
    slab.position.set(balcX, upperY, 0);
    slab.receiveShadow = true;
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, halfD * 2), darkWoodMat);
    railTop.position.set(halfW - balcW + 0.1, upperY + 1.15, 0);
    group.add(slab, railTop);

    const balCount = 44;
    const balGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.05, 6);
    const balInst = new THREE.InstancedMesh(balGeo, darkWoodMat, balCount);
    const bm = new THREE.Matrix4();
    for (let i = 0; i < balCount; i++) {
      const bz = -halfD + 0.35 + (i / (balCount - 1)) * (halfD * 2 - 0.7);
      bm.makeTranslation(halfW - balcW + 0.1, upperY + 0.62, bz);
      balInst.setMatrixAt(i, bm);
    }
    balInst.instanceMatrix.needsUpdate = true;
    group.add(balInst);

    // 3 upstairs doors along the upper right wall
    const doorMat = new THREE.MeshStandardMaterial({ color: '#3b1e12', roughness: 0.75 });
    for (const dz of [-halfD * 0.55, 0, halfD * 0.55]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 1.35), doorMat);
      d.position.set(halfW - 0.04, upperY + 1.52, dz);
      group.add(d);
    }

    // 16-step staircase ascending from center-front toward the right balcony
    const steps = 16;
    const startX = 0.6;
    const endX = halfW - balcW;
    const stepW = (endX - startX) / steps;
    for (let i = 0; i < steps; i++) {
      const sh = upperY * ((i + 1) / steps);
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepW + 0.04, sh, 1.15), trimMat);
      step.position.set(startX + (i + 0.5) * stepW, sh / 2, halfD - 0.65);
      group.add(step);
    }
  }

  // =========================================================================
  // 2. WHITE-MANTEL FIREPLACE + PINE GARLAND + GOLD FRAME + ANIMATED FIRE
  // =========================================================================
  let fireplaceFire = null;
  let fireLight = null;
  if (showFireplace) {
    const fp = new THREE.Group();
    fp.position.set(0, 0, -halfD + 0.35);

    const hearthMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92, flatShading: true });
    const mantelBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 0.62), trimMat);
    mantelBody.position.set(0, 1.1, 0);
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 1.35, 0.2),
      new THREE.MeshStandardMaterial({ color: '#0b0807', roughness: 1.0 })
    );
    firebox.position.set(0, 0.72, 0.24);
    const mantelShelf = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.14, 0.8), trimMat);
    mantelShelf.position.set(0, 2.26, 0.08);
    const hearthSlab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.1, 1.35), hearthMat);
    hearthSlab.position.set(0, 0.05, 0.42);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(3.1, roomH - 2.34, 0.52), trimMat);
    chimney.position.set(0, 2.34 + (roomH - 2.34) / 2, -0.04);
    fp.add(mantelBody, firebox, mantelShelf, hearthSlab, chimney);

    // Scalloped evergreen pine garland draped across the white mantel
    const mg = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      mg.push(new THREE.Vector3(-1.95 + 3.9 * u, 2.35 - 0.18 * Math.abs(Math.sin(u * Math.PI * 4)), 0.46));
    }
    fp.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mg), 100, 0.075, 7),
        new THREE.MeshStandardMaterial({ color: '#1d4a2a', roughness: 0.9 })
      )
    );

    // Gold-framed square painting above the mantel
    group.add(createSquarePainting(0, 3.45, -halfD + 0.64, 0, 1.45, goldMat));

    // Realistic FBM shader flames & embers inside firebox (matching Tree on Fire style)
    fireplaceFire = createFireplaceFire({ detail, width: 1.05, height: 1.0 });
    fireplaceFire.group.position.set(0, 0.12, 0.38);
    fp.add(fireplaceFire.group);

    fireLight = new THREE.PointLight('#ff8a3a', 3.4, 15, 1.5);
    fireLight.position.set(0, 0.95, -halfD + 1.15);
    group.add(fireLight, fp);
  }

  // =========================================================================
  // 3. CURTAINED NIGHT WINDOW ON LEFT WALL + BLUE MOONLIGHT
  // =========================================================================
  if (showWindow) {
    const win = new THREE.Group();
    win.position.set(-halfW + 0.04, 2.5, 0.6);
    win.rotation.y = Math.PI / 2;

    const glassMat = new THREE.MeshStandardMaterial({
      color: '#cfe8ff',
      transparent: true,
      opacity: 0.16,
      roughness: 0.15,
      depthWrite: false,
    });
    win.add(new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.6), glassMat));

    // White window frame, mullions & sill
    const bars = [
      [4.0, 0.14, 0.16, 0, 1.35, 0.04],
      [4.0, 0.14, 0.16, 0, -1.35, 0.04],
      [0.14, 2.84, 0.16, -1.94, 0, 0.04],
      [0.14, 2.84, 0.16, 1.94, 0, 0.04],
      [0.07, 2.6, 0.08, 0, 0, 0.04],
      [3.8, 0.07, 0.08, 0, 0.4, 0.04],
      [4.2, 0.12, 0.36, 0, -1.44, 0.14], // sill
    ];
    for (const [w, h, d, x, y, z] of bars) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
      b.position.set(x, y, z);
      win.add(b);
    }

    // Crimson velvet curtains + gold rod
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#7b1018', roughness: 0.92, flatShading: true });
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.72, 3.4, 0.12), curtainMat);
      c.position.set(side * 2.35, 0.1, 0.14);
      win.add(c);
    }
    const rod = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.1, 0.1), goldMat);
    rod.position.set(0, 1.88, 0.16);
    win.add(rod);
    group.add(win);
  }

  // =========================================================================
  // 4. NAVY VELVET SOFA, RUG & COFFEE TABLE (Front Area)
  // =========================================================================
  if (showFurniture) {
    const rugZ = halfD - 3.8;
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.4),
      new THREE.MeshStandardMaterial({ map: createGeometricRugTexture(), roughness: 0.95 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-1.4, 0.006, rugZ);
    rug.receiveShadow = true;
    group.add(rug);

    // Navy Blue Velvet Sofa
    const so = new THREE.Group();
    const velMat = new THREE.MeshStandardMaterial({ color: '#2f4a6b', roughness: 0.85, flatShading: true });
    const cuMat = new THREE.MeshStandardMaterial({ color: '#3a5a80', roughness: 0.9, flatShading: true });
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.6, 1.3), velMat);
    sBase.position.set(0, 0.3, 0);
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.9, 0.32), velMat);
    sBack.position.set(0, 0.9, -0.49);
    const sArmL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 1.3), velMat);
    sArmL.position.set(-1.59, 0.45, 0);
    const sArmR = sArmL.clone();
    sArmR.position.x = 1.59;
    so.add(sBase, sBack, sArmL, sArmR);
    for (const cx of [-0.96, 0, 0.96]) {
      const cu = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.98), cuMat);
      cu.position.set(cx, 0.69, 0.08);
      so.add(cu);
    }
    for (const [px, col] of [[-1.15, '#b3141f'], [1.15, '#0f5c2e']]) {
      const pil = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.42, 0.15),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })
      );
      pil.position.set(px, 0.94, -0.22);
      pil.rotation.set(-0.2, 0, px > 0 ? -0.15 : 0.15);
      so.add(pil);
    }
    so.position.set(-1.4, 0, halfD - 1.15);
    so.rotation.y = Math.PI;
    group.add(so);

    // Coffee Table with Cream Mug & Wreath
    const ct = new THREE.Group();
    const ctTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.88), darkWoodMat);
    ctTop.position.y = 0.6;
    ct.add(ctTop);
    for (const lx of [-0.75, 0.75]) {
      for (const lz of [-0.34, 0.34]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.08), darkWoodMat);
        leg.position.set(lx, 0.29, lz);
        ct.add(leg);
      }
    }
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.08, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.5 })
    );
    mug.position.set(0.42, 0.72, 0);
    const wreath = new THREE.Mesh(
      new THREE.TorusGeometry(0.15, 0.048, 8, 16),
      new THREE.MeshStandardMaterial({ color: '#1d4a2a', roughness: 0.9 })
    );
    wreath.rotation.x = Math.PI / 2;
    wreath.position.set(-0.35, 0.67, 0);
    ct.add(mug, wreath);
    ct.position.set(-1.4, 0, rugZ);
    group.add(ct);
  }

  // =========================================================================
  // 5. TWO DARK-WOOD BOOKSHELVES ON RIGHT WALL
  // =========================================================================
  if (showBookshelves) {
    const bookColors = ['#7b1018', '#0f4d2c', '#1d3fbf', '#b8863b', '#4a2a5a', '#d8cfc0', '#2a2a2a', '#a3501f'];
    for (const zc of [-halfD + 2.2, -halfD + 4.4]) {
      const bg = new THREE.Group();
      bg.position.set(halfW - 0.35, 0, zc);
      bg.rotation.y = -Math.PI / 2;

      const sL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 0.52), darkWoodMat);
      sL.position.set(-0.96, 1.6, 0);
      const sR = sL.clone();
      sR.position.x = 0.96;
      const sTop = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.52), darkWoodMat);
      sTop.position.set(0, 3.2, 0);
      const sBack = new THREE.Mesh(new THREE.BoxGeometry(1.92, 3.2, 0.04), darkWoodMat);
      sBack.position.set(0, 1.6, -0.24);
      bg.add(sL, sR, sTop, sBack);

      for (let s = 0; s < 5; s++) {
        const sy = 0.12 + s * 0.62;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.05, 0.48), darkWoodMat);
        shelf.position.set(0, sy, 0);
        bg.add(shelf);
        let bx = -0.86;
        while (bx < 0.78) {
          const bw = 0.05 + rng() * 0.065;
          const bh = 0.34 + rng() * 0.16;
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(bw, bh, 0.34),
            new THREE.MeshStandardMaterial({
              color: bookColors[Math.floor(rng() * bookColors.length)],
              roughness: 0.8,
            })
          );
          bk.position.set(bx + bw / 2, sy + 0.025 + bh / 2, 0.04);
          if (rng() < 0.08) bk.rotation.z = 0.18;
          bg.add(bk);
          bx += bw + 0.015;
        }
      }
      group.add(bg);
    }
  }

  // =========================================================================
  // 6. THREE COZY FLOOR LAMPS + POTTED PLANT
  // =========================================================================
  if (showLamps) {
    const blkMat = new THREE.MeshStandardMaterial({ color: '#16171a', metalness: 0.5, roughness: 0.5 });
    const shMat = new THREE.MeshStandardMaterial({
      color: '#f3e2c0',
      roughness: 0.8,
      side: THREE.DoubleSide,
      emissive: '#ffcf8a',
      emissiveIntensity: 1.0,
    });
    const addFloorLamp = (lx, lz, h = 2.1) => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0, lz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 16), blkMat);
      base.position.y = 0.025;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, h, 8), blkMat);
      pole.position.y = h / 2;
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.4, 0.46, 18, 1, true), shMat);
      shade.position.y = h + 0.06;
      const pl = new THREE.PointLight('#ffc88a', 2.2, 9, 1.7);
      pl.position.y = h;
      lg.add(base, pole, shade, pl);
      group.add(lg);
    };
    addFloorLamp(-3.8, halfD - 1.1, 2.05);
    addFloorLamp(1.0, halfD - 1.1, 2.05);
    addFloorLamp(-halfW + 2.2, -halfD + 1.6, 2.2);
  }

  if (showPlant) {
    const pg = new THREE.Group();
    pg.position.set(-halfW + 1.1, 0, -halfD + 1.1);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.28, 0.68, 16),
      new THREE.MeshStandardMaterial({ color: '#a5552e', roughness: 0.9 })
    );
    pot.position.y = 0.34;
    pg.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f6b2a', roughness: 0.6, side: THREE.DoubleSide });
    for (let s = 0; s < 3; s++) {
      const a = s * 2.1;
      const h = 1.3 + s * 0.35;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, h, 6), darkWoodMat);
      stem.position.set(Math.cos(a) * 0.07, 0.65 + h / 2, Math.sin(a) * 0.07);
      stem.rotation.set(Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15);
      pg.add(stem);
      for (let k = 0; k < 6; k++) {
        const y = 0.95 + (k / 6) * h;
        const la = a + k * 2.3;
        const lf = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), leafMat);
        lf.scale.set(0.18, 0.028, 0.28);
        lf.position.set(Math.cos(la) * 0.22 + Math.cos(a) * 0.07, y, Math.sin(la) * 0.22 + Math.sin(a) * 0.07);
        lf.rotation.set(0.5, -la, 0);
        pg.add(lf);
      }
    }
    group.add(pg);
  }

  // Outdoor-only snow (never inside the room)
  let outSnowGeo = null;
  let outSnowSpeeds = null;
  const OUT_SNOW_COUNT = 1200;
  if (weather === 'snowy') {
    outSnowGeo = new THREE.BufferGeometry();
    const sPos = new Float32Array(OUT_SNOW_COUNT * 3);
    outSnowSpeeds = new Float32Array(OUT_SNOW_COUNT);
    for (let i = 0; i < OUT_SNOW_COUNT; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (rng() - 0.5) * 92;
        z = (rng() - 0.5) * 92;
      } while (Math.abs(x) < halfW + 1.5 && Math.abs(z) < halfD + 1.5);
      sPos[i * 3] = x;
      sPos[i * 3 + 1] = rng() * 20;
      sPos[i * 3 + 2] = z;
      outSnowSpeeds[i] = 1.1 + rng() * 1.3;
    }
    outSnowGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    group.add(
      new THREE.Points(
        outSnowGeo,
        new THREE.PointsMaterial({ color: '#e8f4ff', size: 0.14, transparent: true, opacity: 0.85, depthWrite: false })
      )
    );
  }

  let elapsed = 0;
  const fogDensity = weather === 'foggy' ? 0.016 : weather === 'snowy' ? 0.011 : 0.005;

  return {
    group,
    lighting: {
      hemiSky: tod.isNight ? '#ffe2c0' : tod.hemiSky,
      hemiGround: '#2a1a10',
      hemiInt: tod.isNight ? 0.72 : tod.hemiInt * 0.85,
      keyColor: tod.isNight ? '#ffd7a0' : tod.keyColor,
      keyInt: tod.isNight ? 1.05 : tod.keyInt * 0.85,
    },
    fogColor: new THREE.Color(tod.fogColor),
    fogDensity,
    extraSnow: false,
    update(dt) {
      elapsed += dt;
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52;
      }
      if (outSnowGeo && outSnowSpeeds) {
        const posAttr = outSnowGeo.attributes.position;
        const snowArr = posAttr.array;
        for (let i = 0; i < OUT_SNOW_COUNT; i++) {
          const yi = i * 3 + 1;
          let y = snowArr[yi] - outSnowSpeeds[i] * dt;
          if (y < 0) y = 20;
          snowArr[yi] = y;
        }
        posAttr.needsUpdate = true;
      }
      if (fireplaceFire) {
        fireplaceFire.update(elapsed, dt);
      }
      if (fireLight) {
        fireLight.intensity = 3.2 + Math.sin(elapsed * 13.0) * 0.45 + Math.sin(elapsed * 7.3) * 0.55;
      }
    },
    dispose() {
      if (fireplaceFire) fireplaceFire.dispose();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    },
  };
}
