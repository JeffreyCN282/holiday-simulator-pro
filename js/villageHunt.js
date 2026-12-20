import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRNG, generateChristmasTree } from './treeGenerator.js';
import { generateChristmasLights } from './lightsGenerator.js';
import {
  createTreeTopper,
  generateOrnaments,
  generateGarland,
  createTreeSkirt,
} from './decorationsGenerator.js';
import { createFireplaceFire } from './fireEffect.js';

const RetroTileEngine = globalThis.RetroTileEngine;

// ---------- Shared Material / Geometry Caches ----------
// Reusing identical materials & box geometries removes thousands of redundant GPU resources
// and lets static building meshes be merged into a handful of draw calls.
const _matCache = new Map();
function sharedMat(params) {
  // Textured materials are unique per-use and not cached
  if (params.map || params.emissiveMap) return new THREE.MeshStandardMaterial(params);
  const key = JSON.stringify(params);
  let m = _matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(params);
    m.userData.shared = true;
    _matCache.set(key, m);
  }
  return m;
}

const _boxGeoCache = new Map();
function getBoxGeo(w, h, d) {
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}`;
  let g = _boxGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    g.userData.shared = true;
    _boxGeoCache.set(key, g);
  }
  return g;
}

// ---------- DOM References ----------
const container = document.getElementById('canvas-container');
const locationEl = document.getElementById('vh-location');
const fpsEl = document.getElementById('vh-fps');
const seedEl = document.getElementById('vh-seed');
const buildingsEl = document.getElementById('vh-buildings');
const bgLabelEl = document.getElementById('vh-bg-label');
const orbCountEl = document.getElementById('vh-orb-count');
const orbTotalEl = document.getElementById('vh-orb-total');
const ammoCountEl = document.getElementById('vh-ammo-count');
const heartsEl = document.getElementById('vh-hearts');
const stageLabelEl = document.getElementById('vh-stage-label');
const todLabelEl = document.getElementById('vh-tod-label');
const weatherLabelEl = document.getElementById('vh-weather-label');
const stageBannerEl = document.getElementById('vh-stage-banner');
const stageBannerTitleEl = document.getElementById('vh-stage-banner-title');
const damageVignetteEl = document.getElementById('vh-damage-vignette');
const gameOverEl = document.getElementById('vh-gameover');
const gameOverStatsEl = document.getElementById('vh-gameover-stats');
const retryBtn = document.getElementById('vh-retry-btn');
const mapBtn = document.getElementById('vh-map-btn');
const mapWrapEl = document.getElementById('vh-map-wrap');
const mapCanvas = document.getElementById('vh-map-canvas');
const mapCtx = mapCanvas ? mapCanvas.getContext('2d') : null;
const orbToastEl = document.getElementById('vh-orb-toast');
const detailSelectEl = document.getElementById('vh-detail-select');
const bgSelectEl = document.getElementById('vh-bg-select');
const promptEl = document.getElementById('vh-prompt');
const overlayEl = document.getElementById('vh-overlay');
const enterBtn = document.getElementById('vh-enter-btn');
const newBtn = document.getElementById('vh-new-btn');

// ---------- Renderer, Scene, Camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The village is static (only doors move), so the shadow map is refreshed on demand
// instead of re-rendering every shadow caster every frame.
renderer.shadowMap.autoUpdate = false;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#091122');
scene.fog = new THREE.FogExp2('#0c1730', 0.011);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.08, 200);
camera.rotation.order = 'YXZ';

// Sky lighting (cool moonlit snowy winter night)
const hemiLight = new THREE.HemisphereLight('#9ec5ff', '#2a3446', 0.92);
scene.add(hemiLight);

const moonLight = new THREE.DirectionalLight('#d7e6ff', 0.85);
moonLight.position.set(28, 46, -24);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024, 1024);
moonLight.shadow.camera.near = 10;
moonLight.shadow.camera.far = 130;
moonLight.shadow.camera.left = -52;
moonLight.shadow.camera.right = 52;
moonLight.shadow.camera.top = 52;
moonLight.shadow.camera.bottom = -52;
moonLight.shadow.bias = -0.0005;
scene.add(moonLight);

// Fixed pool of warm interior PointLights (constant light count -> zero shader recompile stalls)
const POOL_LIGHT_COUNT = 5;
const warmLightPool = [];
for (let i = 0; i < POOL_LIGHT_COUNT; i++) {
  const pl = new THREE.PointLight('#ffd28a', 0, 14, 1.55);
  scene.add(pl);
  warmLightPool.push(pl);
}

// ---------- Sky Stars & Moon (static across regenerations, toggled by time of day) ----------
const skyGroup = new THREE.Group();
scene.add(skyGroup);
(function buildSky() {
  const starCount = 700;
  const pos = new Float32Array(starCount * 3);
  const rng = createRNG(9001);
  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.18 + rng() * 0.82);
    const r = 135;
    pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    pos[i * 3 + 1] = Math.cos(phi) * r;
    pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#e2ecff',
    size: 0.9,
    sizeAttenuation: false,
    fog: false,
  });
  skyGroup.add(new THREE.Points(starGeo, starMat));

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(3.8, 20, 14),
    new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: false })
  );
  moon.position.set(55, 62, -92);
  skyGroup.add(moon);
})();

// ---------- Falling Snow & Rain Particles ----------
const SNOW_COUNT = 900;
const snowPos = new Float32Array(SNOW_COUNT * 3);
const snowSpeeds = new Float32Array(SNOW_COUNT);
{
  const rng = createRNG(2026);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = (rng() - 0.5) * 90;
    snowPos[i * 3 + 1] = rng() * 20;
    snowPos[i * 3 + 2] = (rng() - 0.5) * 90;
    snowSpeeds[i] = 0.65 + rng() * 1.15;
  }
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowMat = new THREE.PointsMaterial({
  color: '#f1f5f9',
  size: 0.14,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
});
const snowPoints = new THREE.Points(snowGeo, snowMat);
scene.add(snowPoints);

const RAIN_COUNT = 1100;
const rainPos = new Float32Array(RAIN_COUNT * 6);
const rainSpeeds = new Float32Array(RAIN_COUNT);
{
  const rng = createRNG(4049);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const rx = (rng() - 0.5) * 86;
    const ry = rng() * 22;
    const rz = (rng() - 0.5) * 86;
    rainPos[i * 6] = rx;
    rainPos[i * 6 + 1] = ry;
    rainPos[i * 6 + 2] = rz;
    rainPos[i * 6 + 3] = rx;
    rainPos[i * 6 + 4] = ry - 0.55;
    rainPos[i * 6 + 5] = rz;
    rainSpeeds[i] = 14 + rng() * 6;
  }
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.LineBasicMaterial({
  color: '#93c5fd',
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});
const rainLines = new THREE.LineSegments(rainGeo, rainMat);
rainLines.visible = false;
scene.add(rainLines);

// ---------- Time of Day & Weather Presets ----------
const TOD_OPTIONS = ['day', 'dusk', 'night'];
const TOD_CONFIG = {
  day: {
    label: 'Day',
    sky: '#7aa7d9',
    fog: '#9cc0e6',
    hemiSky: '#e8f3ff',
    hemiGround: '#5d6b7d',
    hemiInt: 1.25,
    dirColor: '#fff5e0',
    dirInt: 1.15,
    stars: false,
  },
  dusk: {
    label: 'Dusk',
    sky: '#3a2d54',
    fog: '#593d5a',
    hemiSky: '#f4a261',
    hemiGround: '#2b2438',
    hemiInt: 0.92,
    dirColor: '#ffbe86',
    dirInt: 0.95,
    stars: true,
  },
  night: {
    label: 'Night',
    sky: '#091122',
    fog: '#0c1730',
    hemiSky: '#9ec5ff',
    hemiGround: '#2a3446',
    hemiInt: 0.92,
    dirColor: '#d7e6ff',
    dirInt: 0.85,
    stars: true,
  },
};

const WEATHER_OPTIONS = ['clear', 'snowing', 'raining', 'foggy'];
const WEATHER_LABELS = {
  clear: 'Clear',
  snowing: 'Snowing',
  raining: 'Raining',
  foggy: 'Foggy',
};

function applyAtmosphere(todKey, weatherKey) {
  const t = TOD_CONFIG[todKey] || TOD_CONFIG.night;
  scene.background.set(t.sky);
  scene.fog.color.set(t.fog);
  hemiLight.color.set(t.hemiSky);
  hemiLight.groundColor.set(t.hemiGround);
  hemiLight.intensity = t.hemiInt;
  moonLight.color.set(t.dirColor);
  moonLight.intensity = t.dirInt;
  skyGroup.visible = t.stars && weatherKey !== 'foggy';

  snowPoints.visible = weatherKey === 'snowing';
  rainLines.visible = weatherKey === 'raining';
  scene.fog.density = weatherKey === 'foggy' ? 0.038 : weatherKey === 'raining' ? 0.017 : 0.011;

  if (todLabelEl) todLabelEl.textContent = t.label;
  if (weatherLabelEl) weatherLabelEl.textContent = WEATHER_LABELS[weatherKey] || weatherKey;
}

// ---------- Helper Textures ----------
function createSignTexture(title, bg = '#2b1b12', fg = '#fde68a', border = '#d4af37') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = fg;
  ctx.font = 'bold 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAwningTexture(c1, c2) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? c1 : c2;
    ctx.fillRect(x, 0, 32, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function createPaintingTexture(codeString) {
  const c = document.createElement('canvas');
  if (RetroTileEngine && RetroTileEngine.renderTileFromCode) {
    RetroTileEngine.renderTileFromCode(c, codeString);
  } else {
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(32, 24, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeGroup(group) {
  if (!group) return;
  scene.remove(group);
  group.traverse((o) => {
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData && m.userData.shared) continue;
        if (m.map && (!m.map.userData || !m.map.userData.shared)) m.map.dispose();
        m.dispose();
      }
    }
  });
}

// ---------- Randomized Tree Settings (reusing project generators, NO fire / village / train) ----------
const TREE_SPECIES = ['fraser-fir', 'blue-spruce', 'douglas-fir', 'scots-pine'];
const TREE_COLORS = ['forest', 'silver-blue', 'emerald', 'frosted', 'flocked', 'midnight', 'multi-branch', 'multi-needle'];
const MULTI_PALETTES = [
  ['#1d4ed8', '#38bdf8', '#e0f2fe'],
  ['#be123c', '#f43f5e', '#fde68a'],
  ['#7e22ce', '#c084fc', '#f9a8d4'],
  ['#047857', '#10b981', '#a7f3d0'],
  ['#b45309', '#f59e0b', '#fef3c7'],
];
const TOPPERS = ['star', 'finial', 'snowflake', 'disco', 'bow', 'none'];
const GARLANDS = ['none', 'gold-tinsel', 'silver-tinsel', 'red-gold-beads', 'pearls', 'popcorn-cranberry'];
const SKIRTS = ['red-velvet', 'white-fur', 'tartan', 'burlap', 'none'];
const LIGHT_TYPES = ['mini', 'c9'];
const LIGHT_PALETTES = ['warm-white', 'multicolor', 'ice-blue', 'red-green', 'candy-cane'];
const LIGHT_EFFECTS = ['steady', 'twinkle', 'sparkle', 'chase'];

function buildRandomizedLivingRoomTree(rng, treeDetail = 'low') {
  const treeHolder = new THREE.Group();

  const species = TREE_SPECIES[Math.floor(rng() * TREE_SPECIES.length)];
  const colorPreset = TREE_COLORS[Math.floor(rng() * TREE_COLORS.length)];
  const multiColors = MULTI_PALETTES[Math.floor(rng() * MULTI_PALETTES.length)];
  const treeSeed = Math.floor(rng() * 1000000);

  const treeObj = generateChristmasTree({
    species,
    colorPreset,
    multiColors,
    flocked: colorPreset === 'flocked',
    detail: treeDetail,
    seed: treeSeed,
    castShadow: false,
  });
  treeHolder.add(treeObj.group);

  // Stand
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.28, 0.22, 10),
    sharedMat({ color: '#451a03', roughness: 0.7 })
  );
  stand.position.y = 0.11;
  treeHolder.add(stand);

  // Skirt (random style, no village or train set around tree!)
  const skirtStyle = SKIRTS[Math.floor(rng() * SKIRTS.length)];
  const skirt = createTreeSkirt(skirtStyle);
  if (skirt) treeHolder.add(skirt);

  // Topper (random, never fire)
  const topperType = TOPPERS[Math.floor(rng() * TOPPERS.length)];
  const topper = createTreeTopper(topperType, treeObj.metadata.leaderTop, treeObj.metadata);
  if (topper) {
    if (topper.userData.setGlowIntensity) topper.userData.setGlowIntensity(0.85);
    treeHolder.add(topper);
  }

  // Ornaments (randomly mixed)
  const orn = generateOrnaments({
    treeMetadata: treeObj.metadata,
    glassBalls: rng() < 0.85,
    teardrops: rng() < 0.5,
    candyCanes: rng() < 0.45,
    ribbons: rng() < 0.45,
    snowflakes: rng() < 0.45,
    letters: rng() < 0.3,
    cosmicOrbs: rng() < 0.3,
    portraits: rng() < 0.25,
    seed: treeSeed + 17,
    detail: treeDetail,
    castShadow: false,
  });
  treeHolder.add(orn);

  // Garland
  const garlandStyle = GARLANDS[Math.floor(rng() * GARLANDS.length)];
  const garland = generateGarland({
    treeMetadata: treeObj.metadata,
    style: garlandStyle,
    detail: treeDetail,
  });
  treeHolder.add(garland);

  // Lights
  const lights = generateChristmasLights({
    treeMetadata: treeObj.metadata,
    lightType: LIGHT_TYPES[Math.floor(rng() * LIGHT_TYPES.length)],
    palette: LIGHT_PALETTES[Math.floor(rng() * LIGHT_PALETTES.length)],
    density: 70 + Math.floor(rng() * 55),
    seed: treeSeed + 51,
    detail: treeDetail,
    advancedLighting: false,
  });
  treeHolder.add(lights.group);

  const effect = LIGHT_EFFECTS[Math.floor(rng() * LIGHT_EFFECTS.length)];

  // Scale down to fit comfortably inside a 3.25m ceiling living room (~2.45m - 2.7m tall)
  const treeScale = 0.49 + rng() * 0.05;
  treeHolder.scale.setScalar(treeScale);

  // Strip every PointLight the tree generators add (accent / topper lights). The village uses a
  // fixed pooled light set, so the scene's light count never changes and shaders never recompile.
  const strayLights = [];
  treeHolder.traverse((o) => {
    if (o.isLight) strayLights.push(o);
  });
  for (const l of strayLights) {
    if (l.parent) l.parent.remove(l);
  }

  return {
    group: treeHolder,
    update(elapsed, dt) {
      if (lights && lights.update) lights.update(elapsed, effect, 0.9);
      if (topper && topper.userData && topper.userData.update) topper.userData.update(elapsed, dt);
      if (orn && orn.userData && orn.userData.update) orn.userData.update(elapsed, dt);
    },
  };
}

// ---------- Floating Cosmic Orbs (matching cosmic orb ornament aesthetic, scaled up) ----------
const COSMIC_ORB_PALETTE = ['#38bdf8', '#a855f7', '#ec4899', '#22d3ee', '#facc15', '#34d399', '#fb7185', '#818cf8'];
const _orbSphereGeo = new THREE.SphereGeometry(0.28, 20, 14);
const _orbCapGeo = new THREE.CylinderGeometry(0.055, 0.062, 0.075, 8);
_orbCapGeo.translate(0, 0.295, 0);
_orbSphereGeo.userData.shared = true;
_orbCapGeo.userData.shared = true;
const _orbCapMat = sharedMat({ color: '#eab308', roughness: 0.28, metalness: 0.85 });

let _orbParticleTex = null;
function getOrbParticleTex() {
  if (_orbParticleTex) return _orbParticleTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _orbParticleTex = tex;
  return tex;
}

function createFloatingCosmicOrb(worldX, baseY, worldZ, rng) {
  const orbGroup = new THREE.Group();
  orbGroup.position.set(worldX, baseY, worldZ);

  const i1 = Math.floor(rng() * COSMIC_ORB_PALETTE.length);
  let i2 = Math.floor(rng() * COSMIC_ORB_PALETTE.length);
  if (i2 === i1) i2 = (i1 + 1) % COSMIC_ORB_PALETTE.length;
  const c1 = new THREE.Color(COSMIC_ORB_PALETTE[i1]);
  const c2 = new THREE.Color(COSMIC_ORB_PALETTE[i2]);

  const glassMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor1: { value: c1 },
      uColor2: { value: c2 },
      uPulse: { value: 0.5 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor1;
      uniform vec3 uColor2;
      uniform float uPulse;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.2);
        vec3 reflectCol = mix(uColor1, uColor2, 0.5 + 0.5 * vNormal.y);
        vec3 spec = vec3(0.92, 0.97, 1.0) * pow(1.0 - ndotv, 4.5) * 0.65;
        vec3 col = reflectCol * fresnel * (0.55 + uPulse * 0.65) + spec;
        float alpha = clamp(0.18 + fresnel * 0.65, 0.18, 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const sphere = new THREE.Mesh(_orbSphereGeo, glassMat);
  const cap = new THREE.Mesh(_orbCapGeo, _orbCapMat);
  orbGroup.add(sphere, cap);

  const pCount = 24;
  const pPos = new Float32Array(pCount * 3);
  const pCol = new Float32Array(pCount * 3);
  const pMeta = [];
  for (let p = 0; p < pCount; p++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const rad = 0.28 * 0.72 * Math.cbrt(rng());
    const col = p % 2 === 0 ? c1 : c2;
    pCol[p * 3] = col.r * 2.0;
    pCol[p * 3 + 1] = col.g * 2.0;
    pCol[p * 3 + 2] = col.b * 2.0;
    pMeta.push({ rad, theta, phi, orbitSpeed: (rng() - 0.5) * 2.0, pulseSpeed: 2.0 + rng() * 2.4, phase: rng() * Math.PI * 2 });
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({
    map: getOrbParticleTex(),
    size: 0.14,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const pts = new THREE.Points(pGeo, pMat);
  orbGroup.add(pts);

  const bobPhase = rng() * Math.PI * 2;
  villageGroup.add(orbGroup);

  const orb = {
    group: orbGroup,
    worldX,
    baseY,
    worldZ,
    bobPhase,
    collected: false,
    update(elapsed) {
      if (this.collected) return;
      this.group.position.y = this.baseY + Math.sin(elapsed * 2.2 + this.bobPhase) * 0.12;
      this.group.rotation.y = elapsed * 0.55 + this.bobPhase;
      for (let p = 0; p < pCount; p++) {
        const m = pMeta[p];
        const a = m.theta + elapsed * m.orbitSpeed;
        const r = m.rad * (0.85 + 0.15 * Math.sin(elapsed * m.pulseSpeed + m.phase));
        pPos[p * 3] = r * Math.sin(m.phi) * Math.cos(a);
        pPos[p * 3 + 1] = r * Math.cos(m.phi);
        pPos[p * 3 + 2] = r * Math.sin(m.phi) * Math.sin(a);
      }
      pGeo.attributes.position.needsUpdate = true;
      glassMat.uniforms.uPulse.value = 0.4 + 0.6 * (Math.sin(elapsed * 2.6 + this.bobPhase) * 0.5 + 0.5);
    },
  };
  return orb;
}

let orbAudioCtx = null;
function playOrbCollectChime(allFound) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!orbAudioCtx) orbAudioCtx = new AudioCtx();
    if (orbAudioCtx.state === 'suspended') orbAudioCtx.resume();
    const now = orbAudioCtx.currentTime;
    const notes = allFound ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 987.77];
    notes.forEach((freq, idx) => {
      const osc = orbAudioCtx.createOscillator();
      const gain = orbAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.55);
      osc.connect(gain);
      gain.connect(orbAudioCtx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.58);
    });
  } catch {
    // Ignore audio errors
  }
}

let orbToastTimer = null;
function showOrbToast(text) {
  if (!orbToastEl) return;
  orbToastEl.textContent = text;
  orbToastEl.classList.add('visible');
  clearTimeout(orbToastTimer);
  orbToastTimer = setTimeout(() => orbToastEl.classList.remove('visible'), 2600);
}

// ---------- Perimeter 3D Background Options ----------
const BG_OPTIONS = ['mountains', 'pine-forest', 'redwood-forest', 'birch-forest', 'ocean-island'];
const BG_LABELS = {
  mountains: 'Snowy Mountains',
  'pine-forest': 'Pine Forest',
  'redwood-forest': 'Redwood Forest',
  'birch-forest': 'Birch Forest',
  'ocean-island': 'Ocean Island',
};

function buildPerimeterBackground(bgType, rng) {
  const bgGroup = new THREE.Group();
  let oceanMesh = null;
  let oceanBaseY = null;

  if (bgType === 'ocean-island') {
    const islandGeo = new THREE.CylinderGeometry(58, 63, 1.4, 48);
    const islandMat = sharedMat({ color: '#dce6f2', roughness: 0.92 });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.y = -0.695;
    island.receiveShadow = true;
    bgGroup.add(island);

    const shoreGeo = new THREE.CylinderGeometry(61.5, 67, 1.2, 48);
    const shoreMat = sharedMat({ color: '#5c6675', roughness: 0.95 });
    const shore = new THREE.Mesh(shoreGeo, shoreMat);
    shore.position.y = -1.05;
    bgGroup.add(shore);

    const oceanGeo = new THREE.PlaneGeometry(360, 360, 32, 32);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = sharedMat({
      color: '#0e3c68',
      emissive: '#071f38',
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.65,
    });
    oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.y = -0.45;
    oceanBaseY = new Float32Array(oceanGeo.attributes.position.array.length / 3);
    bgGroup.add(oceanMesh);

    return {
      group: bgGroup,
      update(elapsed) {
        const pos = oceanMesh.geometry.attributes.position;
        const arr = pos.array;
        for (let i = 0; i < oceanBaseY.length; i++) {
          const x = arr[i * 3];
          const z = arr[i * 3 + 2];
          arr[i * 3 + 1] = Math.sin(x * 0.06 + elapsed * 1.4) * 0.22 + Math.cos(z * 0.05 + elapsed * 1.1) * 0.18;
        }
        pos.needsUpdate = true;
      },
    };
  }

  const snowGround = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    sharedMat({ color: '#dce6f2', roughness: 0.92 })
  );
  snowGround.rotation.x = -Math.PI / 2;
  snowGround.receiveShadow = true;
  bgGroup.add(snowGround);

  const dummy = new THREE.Object3D();

  if (bgType === 'mountains') {
    const peakCount = 34;
    const baseGeo = new THREE.ConeGeometry(18, 38, 6);
    const capGeo = new THREE.ConeGeometry(8.2, 16, 6);
    const rockMat = sharedMat({ color: '#3b4a61', roughness: 0.92, flatShading: true });
    const snowMat = sharedMat({ color: '#e8f0fa', roughness: 0.85, flatShading: true });
    const rocks = new THREE.InstancedMesh(baseGeo, rockMat, peakCount);
    const caps = new THREE.InstancedMesh(capGeo, snowMat, peakCount);
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const dist = 76 + rng() * 26;
      const sx = 0.8 + rng() * 0.9;
      const sy = 0.75 + rng() * 0.95;
      dummy.position.set(Math.cos(ang) * dist, 16.5 * sy, Math.sin(ang) * dist);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);

      dummy.position.y = 26.8 * sy;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    bgGroup.add(rocks, caps);
  } else {
    const treeCount = bgType === 'redwood-forest' ? 130 : 210;
    const isRedwood = bgType === 'redwood-forest';
    const isBirch = bgType === 'birch-forest';

    const trunkGeo = isRedwood
      ? new THREE.CylinderGeometry(0.65, 1.05, 18, 7)
      : isBirch
        ? new THREE.CylinderGeometry(0.18, 0.25, 9, 7)
        : new THREE.CylinderGeometry(0.24, 0.36, 3.2, 7);
    const trunkMat = sharedMat({
      color: isRedwood ? '#6b2f1f' : isBirch ? '#e2e8f0' : '#452c1e',
      roughness: isBirch ? 0.72 : 0.92,
    });
    const canopyGeo1 = isRedwood
      ? new THREE.ConeGeometry(3.8, 9.5, 7)
      : isBirch
        ? new THREE.IcosahedronGeometry(2.1, 1)
        : new THREE.ConeGeometry(2.4, 5.2, 7);
    const canopyGeo2 = isRedwood
      ? new THREE.ConeGeometry(2.7, 7.2, 7)
      : isBirch
        ? new THREE.IcosahedronGeometry(1.4, 1)
        : new THREE.ConeGeometry(1.65, 3.8, 7);
    const canopyMat1 = sharedMat({
      color: isRedwood ? '#133a27' : isBirch ? '#c7d5e5' : '#1b4332',
      roughness: 0.88,
      flatShading: true,
    });
    const canopyMat2 = sharedMat({
      color: isBirch ? '#eef4fb' : '#dce8f5',
      roughness: 0.86,
      flatShading: true,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const c1 = new THREE.InstancedMesh(canopyGeo1, canopyMat1, treeCount);
    const c2 = new THREE.InstancedMesh(canopyGeo2, canopyMat2, treeCount);

    for (let i = 0; i < treeCount; i++) {
      const ang = (i / treeCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
      const dist = 58 + rng() * 42;
      const sc = 0.8 + rng() * 0.65;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;

      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.position.set(tx, (isRedwood ? 9.0 : isBirch ? 4.5 : 1.6) * sc, tz);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, (isRedwood ? 18.0 : isBirch ? 9.4 : 4.4) * sc, tz);
      dummy.updateMatrix();
      c1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, (isRedwood ? 22.8 : isBirch ? 11.2 : 6.8) * sc, tz);
      dummy.updateMatrix();
      c2.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    c1.instanceMatrix.needsUpdate = true;
    c2.instanceMatrix.needsUpdate = true;
    bgGroup.add(trunks, c1, c2);
  }

  return { group: bgGroup, update() {} };
}

// ---------- State ----------
let currentSeed = Math.floor(Math.random() * 900000) + 100000;
let selectedDetail = 'low';
let selectedBgChoice = 'random';
let activeBgType = 'mountains';
let bgUpdater = null;
let villageGroup = null;
let buildings = [];
let doors = [];
let treeUpdaters = [];
let pendingTrees = [];
let orbs = [];
let orbsFound = 0;
let playerPos = new THREE.Vector3(0, 1.65, 10.5);
let yaw = 0;
let pitch = 0;
let bobPhase = 0;

const keys = {};
let isLocked = false;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let nearbyDoor = null;

// ---------- Building Construction Helpers ----------
function makeBox(w, h, d, mat, x, y, z, cast = false, receive = true) {
  const m = new THREE.Mesh(getBoxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// Merge all static meshes of a building into one mesh per (material, shadow flags) bucket.
// Hundreds of tiny draw calls per building collapse to a few dozen.
const _bakeMat = new THREE.Matrix4();
function bakeStaticMeshes(root, skipRoots = []) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();

  const isSkipped = (o) => {
    for (let p = o; p && p !== root; p = p.parent) {
      if (skipRoots.includes(p)) return true;
    }
    return false;
  };

  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry || Array.isArray(o.material)) return;
    if (isSkipped(o)) return;
    const geo = o.geometry;
    const attrs = geo.attributes;
    if (!attrs.position || !attrs.normal || !attrs.uv) return;

    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${geo.index ? 'i' : 'n'}`;
    let b = buckets.get(key);
    if (!b) {
      b = { material: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [], meshes: [] };
      buckets.set(key, b);
    }
    const g = geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    g.clearGroups();
    _bakeMat.multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(_bakeMat);
    b.geos.push(g);
    b.meshes.push(o);
  });

  for (const b of buckets.values()) {
    const merged = b.geos.length > 0 ? mergeGeometries(b.geos, false) : null;
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    for (const o of b.meshes) {
      if (o.parent) o.parent.remove(o);
      if (!o.geometry.userData || !o.geometry.userData.shared) o.geometry.dispose();
    }
    const mesh = new THREE.Mesh(merged, b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    root.add(mesh);
  }
}

// Trees are generated one per frame (nearest first) after the village appears, instead of
// blocking load while every home's Christmas tree is built up front.
function queueTree(parent, px, py, pz, treeRng, detail, scaleMult, range) {
  const isRoot = parent === villageGroup;
  pendingTrees.push({
    parent,
    px,
    py,
    pz,
    treeRng,
    detail,
    scaleMult,
    range2: range * range,
    wx: isRoot ? px : parent.position.x,
    wz: isRoot ? pz : parent.position.z,
  });
}

function processTreeQueue() {
  if (pendingTrees.length === 0) return;
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < pendingTrees.length; i++) {
    const q = pendingTrees[i];
    const d2 = (playerPos.x - q.wx) ** 2 + (playerPos.z - q.wz) ** 2;
    if (d2 < bd) {
      bd = d2;
      bi = i;
    }
  }
  const q = pendingTrees.splice(bi, 1)[0];
  const tree = buildRandomizedLivingRoomTree(q.treeRng, q.detail);
  tree.group.position.set(q.px, q.py, q.pz);
  if (q.scaleMult !== 1) tree.group.scale.multiplyScalar(q.scaleMult);
  q.parent.add(tree.group);
  treeUpdaters.push({ tree, group: tree.group, wx: q.wx, wz: q.wz, range2: q.range2 });
}

function addLocalWall(parent, colliders, w, h, d, mat, x, y, z, cast = true, floor = 'both') {
  const mesh = makeBox(w, h, d, mat, x, y, z, cast, true);
  parent.add(mesh);
  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    enabled: true,
    floor,
  });
  return mesh;
}

function addWreath(parent, x, y, z, rotY = 0) {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.y = rotY;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.065, 8, 16),
    sharedMat({ color: '#14532d', roughness: 0.85 })
  );
  const bow = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.1, 0.06),
    sharedMat({ color: '#dc2626', roughness: 0.45 })
  );
  bow.position.set(0, 0.24, 0.05);
  wg.add(ring, bow);
  parent.add(wg);
}

function addWallWindow(parent, x, y, z, w, h, rotY = 0, glassColor = '#ffe4a8') {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const frameMat = sharedMat({ color: '#f1f5f9', roughness: 0.5 });
  const glassMat = sharedMat({
    color: glassColor,
    emissive: glassColor,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.42,
    roughness: 0.15,
    side: THREE.DoubleSide,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
  g.add(glass);
  const t = 0.08;
  g.add(makeBox(w + t, t, 0.12, frameMat, 0, h / 2, 0));
  g.add(makeBox(w + t, t, 0.12, frameMat, 0, -h / 2, 0));
  g.add(makeBox(t, h + t, 0.12, frameMat, -w / 2, 0, 0));
  g.add(makeBox(t, h + t, 0.12, frameMat, w / 2, 0, 0));
  g.add(makeBox(0.05, h, 0.06, frameMat, 0, 0, 0));
  g.add(makeBox(w, 0.05, 0.06, frameMat, 0, 0, 0));
  parent.add(g);
}

function addFramedArt(parent, x, y, z, rotY, codeString) {
  const frameMat = sharedMat({ color: '#b0893e', roughness: 0.38, metalness: 0.55 });
  const artMat = sharedMat({
    map: createPaintingTexture(codeString),
    roughness: 0.6,
  });
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.add(makeBox(0.96, 0.96, 0.05, frameMat, 0, 0, 0));
  const art = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), artMat);
  art.position.z = 0.03;
  g.add(art);
  parent.add(g);
}

function addPendantLight(parent, x, yTop, color = '#ffe3a3') {
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6),
    sharedMat({ color: '#1f2937', roughness: 0.7 })
  );
  cord.position.set(x.x, yTop - 0.275, x.z);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    sharedMat({ color, emissive: color, emissiveIntensity: 1.6, roughness: 0.2 })
  );
  bulb.position.set(x.x, yTop - 0.58, x.z);
  parent.add(cord, bulb);
}

function addRoofAndTrim(parent, w, d, H, roofColor, trimColor, style) {
  const overhang = 0.55;
  const rw = w + overhang * 2;
  const rd = d + overhang * 2;
  const roofMat = sharedMat({ color: roofColor, roughness: 0.88 });
  const snowMat = sharedMat({ color: '#eef4ff', roughness: 0.82 });
  const trimMat = sharedMat({ color: trimColor, roughness: 0.65 });

  // Flat ceiling inside
  const ceil = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.1),
    sharedMat({ color: '#ede7dd', roughness: 0.9 })
  );
  ceil.position.y = H + 0.05;
  parent.add(ceil);

  if (style === 'flat-shop') {
    // Taller parapet fascia so shop signs sit cleanly above the awning with zero clipping
    parent.add(makeBox(rw, 1.05, rd, roofMat, 0, H + 0.56, 0, true));
    parent.add(makeBox(rw + 0.16, 0.14, rd + 0.16, trimMat, 0, H + 1.12, 0));
    parent.add(makeBox(rw - 0.3, 0.12, rd - 0.3, snowMat, 0, H + 1.2, 0));
    return;
  }

  // Pitched gable roof
  const peakH = style === 'chalet' ? 3.05 : style === 'victorian' ? 2.55 : 2.15;
  const shape = new THREE.Shape();
  shape.moveTo(-rw / 2, 0);
  shape.lineTo(0, peakH);
  shape.lineTo(rw / 2, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: rd, bevelEnabled: false });
  geo.translate(0, 0, -rd / 2);
  const roofMesh = new THREE.Mesh(geo, roofMat);
  roofMesh.position.y = H + 0.08;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  parent.add(roofMesh);

  // Snow blanket on both slopes
  const slopeLen = Math.hypot(rw / 2, peakH) + 0.08;
  const slopeAng = Math.atan2(peakH, rw / 2);
  const leftSnow = makeBox(slopeLen, 0.1, rd + 0.04, snowMat, -rw / 4, H + 0.14 + peakH / 2, 0);
  leftSnow.rotation.z = slopeAng;
  const rightSnow = makeBox(slopeLen, 0.1, rd + 0.04, snowMat, rw / 4, H + 0.14 + peakH / 2, 0);
  rightSnow.rotation.z = -slopeAng;
  parent.add(leftSnow, rightSnow);

  // Brick Chimney
  const chim = makeBox(0.85, 1.8, 0.85, sharedMat({ color: '#6b2f26', roughness: 0.92 }), -w * 0.28, H + peakH * 0.65, -d * 0.22, true);
  parent.add(chim);
}

// ---------- Build Enterable House ----------
const HOUSE_STYLES = [
  { label: 'Cozy Cottage', ext: '#d9c6a5', trim: '#f8fafc', roof: '#4a2b22', floor: '#7c5332', wallIn: '#efe6d5', style: 'cottage', w: 11.4, d: 9.6 },
  { label: 'Colonial Home', ext: '#7d342b', trim: '#f1f5f9', roof: '#27303f', floor: '#69442a', wallIn: '#ece7df', style: 'colonial', w: 12.2, d: 10.0 },
  { label: 'Alpine Chalet', ext: '#5c3b28', trim: '#e5d5bc', roof: '#263830', floor: '#825936', wallIn: '#e6d7c3', style: 'chalet', w: 11.8, d: 9.8 },
  { label: 'Victorian Manor', ext: '#4e675d', trim: '#fef3c7', roof: '#2f2936', floor: '#5b3924', wallIn: '#e8e2ea', style: 'victorian', w: 12.6, d: 10.4 },
];

function createBuildingShell(def, x, z, rotY, isShop, rng, wallH = 3.25) {
  const bGroup = new THREE.Group();
  bGroup.position.set(x, 0, z);
  bGroup.rotation.y = rotY;
  const H = wallH;
  const WT = 0.22;
  const w = def.w;
  const d = def.d;
  const halfW = w / 2;
  const halfD = d / 2;
  const colliders = [];

  const extMat = sharedMat({ color: def.ext, roughness: 0.85 });
  const inMat = sharedMat({ color: def.wallIn, roughness: 0.88, side: THREE.DoubleSide });
  const floorMat = sharedMat({ color: def.floor, roughness: 0.72 });
  const trimMat = sharedMat({ color: def.trim, roughness: 0.6 });

  // Foundation floor & front entry step
  bGroup.add(makeBox(w, 0.16, d, floorMat, 0, 0.0, 0, false, true));
  bGroup.add(makeBox(2.2, 0.08, 1.0, sharedMat({ color: '#64748b', roughness: 0.9 }), 0, 0.02, halfD + 0.5));

  // Exterior walls with front doorway at x=0 (width 1.3m, height 2.35m)
  const doorW = 1.32;
  const doorH = 2.35;
  const sideW = (w - doorW) / 2;
  addLocalWall(bGroup, colliders, sideW, H, WT, extMat, -(doorW / 2 + sideW / 2), H / 2 + 0.08, halfD - WT / 2);
  addLocalWall(bGroup, colliders, sideW, H, WT, extMat, doorW / 2 + sideW / 2, H / 2 + 0.08, halfD - WT / 2);
  bGroup.add(makeBox(doorW, H - doorH, WT, extMat, 0, doorH + (H - doorH) / 2 + 0.08, halfD - WT / 2));

  // Back wall, Left wall, Right wall
  addLocalWall(bGroup, colliders, w, H, WT, extMat, 0, H / 2 + 0.08, -halfD + WT / 2);
  addLocalWall(bGroup, colliders, WT, H, d, extMat, -halfW + WT / 2, H / 2 + 0.08, 0);
  addLocalWall(bGroup, colliders, WT, H, d, extMat, halfW - WT / 2, H / 2 + 0.08, 0);

  // Subtle interior wall liner panels on the 4 exterior walls for warm indoor colors
  bGroup.add(makeBox(sideW - 0.1, H - 0.1, 0.03, inMat, -(doorW / 2 + sideW / 2), H / 2 + 0.08, halfD - WT - 0.015));
  bGroup.add(makeBox(sideW - 0.1, H - 0.1, 0.03, inMat, doorW / 2 + sideW / 2, H / 2 + 0.08, halfD - WT - 0.015));
  bGroup.add(makeBox(w - 0.4, H - 0.1, 0.03, inMat, 0, H / 2 + 0.08, -halfD + WT + 0.015));
  bGroup.add(makeBox(0.03, H - 0.1, d - 0.4, inMat, -halfW + WT + 0.015, H / 2 + 0.08, 0));
  bGroup.add(makeBox(0.03, H - 0.1, d - 0.4, inMat, halfW - WT - 0.015, H / 2 + 0.08, 0));

  // Door Frame
  bGroup.add(makeBox(0.12, doorH + 0.12, 0.28, trimMat, -doorW / 2 - 0.04, doorH / 2 + 0.08, halfD - WT / 2));
  bGroup.add(makeBox(0.12, doorH + 0.12, 0.28, trimMat, doorW / 2 + 0.04, doorH / 2 + 0.08, halfD - WT / 2));
  bGroup.add(makeBox(doorW + 0.2, 0.12, 0.28, trimMat, 0, doorH + 0.12, halfD - WT / 2));

  // Windows (glowing from outside, visible from inside)
  const winW = isShop ? 2.4 : 1.5;
  const winH = isShop ? 1.85 : 1.3;
  const winY = isShop ? 1.48 : 1.68;
  addWallWindow(bGroup, -w * 0.29, winY, halfD + 0.02, winW, winH, 0);
  addWallWindow(bGroup, w * 0.29, winY, halfD + 0.02, winW, winH, 0);
  addWallWindow(bGroup, -halfW - 0.02, 1.68, d * 0.2, 1.3, 1.25, -Math.PI / 2);
  addWallWindow(bGroup, halfW + 0.02, 1.68, d * 0.2, 1.3, 1.25, Math.PI / 2);

  // Hinged Front Door
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorW / 2 + 0.02, 0.08, halfD - WT / 2);
  const doorMat = sharedMat({
    color: isShop ? '#451a03' : ['#6b1d1d', '#1e3a2f', '#3b2416', '#1e293b'][Math.floor(rng() * 4)],
    roughness: 0.55,
  });
  const doorLeaf = makeBox(doorW - 0.06, doorH - 0.04, 0.08, doorMat, (doorW - 0.06) / 2, (doorH - 0.04) / 2, 0, true);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    sharedMat({ color: '#f59e0b', metalness: 0.85, roughness: 0.25 })
  );
  knob.position.set(doorW - 0.22, 1.02, 0.07);
  const knobIn = knob.clone();
  knobIn.position.z = -0.07;
  doorPivot.add(doorLeaf, knob, knobIn);
  addWreath(doorPivot, (doorW - 0.06) / 2, 1.52, 0.07);
  bGroup.add(doorPivot);

  const doorCollider = {
    minX: -doorW / 2,
    maxX: doorW / 2,
    minZ: halfD - WT - 0.08,
    maxZ: halfD + 0.08,
    enabled: true,
    floor: 'down',
  };
  colliders.push(doorCollider);

  const doorRecord = {
    pivot: doorPivot,
    localX: 0,
    localZ: halfD - WT / 2,
    open: false,
    openFactor: 0,
    collider: doorCollider,
  };

  // Roof
  addRoofAndTrim(bGroup, w, d, H, def.roof, def.trim, def.style);

  return { bGroup, colliders, doorRecord, H, WT, w, d, halfW, halfD, inMat };
}

function buildHouse(styleDef, x, z, rotY, rng, idx) {
  const isTwoStory =
    styleDef.style === 'colonial' ||
    styleDef.style === 'victorian' ||
    (styleDef.style === 'chalet' && rng() < 0.55);
  const floorH = 3.25;
  const totalH = isTwoStory ? floorH * 2 : floorH;
  const { bGroup, colliders, doorRecord, H, WT, w, d, halfW, halfD, inMat } = createBuildingShell(
    styleDef,
    x,
    z,
    rotY,
    false,
    rng,
    totalH
  );
  const stairZones = [];
  const upperFloorY = floorH + 0.08;
  const upperStyle = isTwoStory ? (rng() < 0.5 ? 'loft' : 'bedrooms') : 'none';

  // Second-story exterior windows
  if (isTwoStory) {
    addWallWindow(bGroup, -w * 0.29, floorH + 1.65, halfD + 0.02, 1.45, 1.25, 0);
    addWallWindow(bGroup, w * 0.29, floorH + 1.65, halfD + 0.02, 1.45, 1.25, 0);
    addWallWindow(bGroup, -halfW - 0.02, floorH + 1.65, 0.2, 1.3, 1.2, -Math.PI / 2);
    addWallWindow(bGroup, halfW + 0.02, floorH + 1.65, 0.2, 1.3, 1.2, Math.PI / 2);
  }

  // Porch pillars on Colonial / Victorian
  if (styleDef.style === 'colonial' || styleDef.style === 'victorian') {
    const pMat = sharedMat({ color: styleDef.trim, roughness: 0.55 });
    bGroup.add(makeBox(0.16, 2.55, 0.16, pMat, -1.25, 1.35, halfD + 0.85, true));
    bGroup.add(makeBox(0.16, 2.55, 0.16, pMat, 1.25, 1.35, halfD + 0.85, true));
    bGroup.add(makeBox(3.1, 0.18, 1.2, pMat, 0, 2.66, halfD + 0.52));
  }

  // Interior Partition Walls (Ground Floor): Front Living Room | Back-Left Kitchen/Dining | Back-Right Bedroom
  const partZ = -0.35;
  const archW = 2.0;
  const pSideW = (w - archW) / 2;
  addLocalWall(bGroup, colliders, pSideW, floorH, 0.16, inMat, -(archW / 2 + pSideW / 2), floorH / 2 + 0.08, partZ, false, 'down');
  if (isTwoStory) {
    // Leave a wide open stairwell on the right side (x > halfW - 2.05) so the stairs never hit a wall
    const stairOpenW = 2.05;
    const rightWallW = Math.max(0.8, pSideW - stairOpenW);
    addLocalWall(bGroup, colliders, rightWallW, floorH, 0.16, inMat, archW / 2 + rightWallW / 2, floorH / 2 + 0.08, partZ, false, 'down');
  } else {
    addLocalWall(bGroup, colliders, pSideW, floorH, 0.16, inMat, archW / 2 + pSideW / 2, floorH / 2 + 0.08, partZ, false, 'down');
  }
  bGroup.add(makeBox(archW, 0.8, 0.16, inMat, 0, floorH - 0.32, partZ));

  // Divider between Kitchen (left) and Bedroom (right), leaving a 2.0m gap behind the archway
  const divLen = (halfD - 2.35) > 0.5 ? halfD - 2.35 : 2.2;
  addLocalWall(bGroup, colliders, 0.16, floorH, divLen, inMat, 0, floorH / 2 + 0.08, -halfD + WT + divLen / 2, false, 'down');

  // ----- LIVING ROOM (Front Half) -----
  // On 2-story houses, keep fireplace on the LEFT wall so the right-side stairs stay completely unobstructed!
  const treeSide = isTwoStory ? 1 : (rng() < 0.5 ? -1 : 1);
  const treeX = isTwoStory ? halfW - 2.35 : treeSide * (halfW - 1.95);
  const treeZ = isTwoStory ? halfD - 1.65 : halfD - 2.05;
  queueTree(bGroup, treeX, 0.08, treeZ, createRNG(Math.floor(rng() * 1e9)), selectedDetail, 1, 26);
  colliders.push({
    minX: treeX - 0.82,
    maxX: treeX + 0.82,
    minZ: treeZ - 0.82,
    maxZ: treeZ + 0.82,
    enabled: true,
    floor: 'down',
  });

  // Opposite side: cozy fireplace (NOT tree fire!) + rug + sofa + coffee table
  const fpSide = -treeSide;
  const fpX = fpSide * (halfW - WT - 0.35);
  const fpZ = 2.05;
  const brickMat = sharedMat({ color: '#6b3428', roughness: 0.92 });
  const woodMat = sharedMat({ color: '#4e2f1d', roughness: 0.65 });
  bGroup.add(makeBox(0.65, 1.35, 1.85, brickMat, fpX, 0.75, fpZ));
  bGroup.add(makeBox(0.75, 0.14, 2.05, woodMat, fpX, 1.46, fpZ));
  const hearthBack = makeBox(0.32, 0.55, 0.95, sharedMat({ color: '#1a0e09', roughness: 0.95 }), fpX - fpSide * 0.22, 0.42, fpZ);
  bGroup.add(hearthBack);
  const fpFire = createFireplaceFire({ detail: 'low', width: 0.78, height: 0.56 });
  fpFire.group.position.set(fpX - fpSide * 0.34, 0.16, fpZ);
  fpFire.group.rotation.y = fpSide > 0 ? -Math.PI / 2 : Math.PI / 2;
  bGroup.add(fpFire.group);
  fireplaceUpdaters.push({ fire: fpFire, wx: x, wz: z });
  addFramedArt(bGroup, fpX - fpSide * 0.35, 2.25, fpZ, fpSide > 0 ? -Math.PI / 2 : Math.PI / 2, 'preset=landscape&size=64&currentMode=highcolor');

  // Living Room Rug
  const rugColors = ['#7f1d1d', '#1e3a5f', '#14532d', '#581c87'];
  const rug = makeBox(3.4, 0.025, 2.6, sharedMat({ color: rugColors[idx % rugColors.length], roughness: 0.95 }), fpSide * 2.4, 0.09, fpZ);
  bGroup.add(rug);

  // Sofa facing fireplace
  const sofaColor = ['#991b1b', '#334155', '#166534', '#78350f'][Math.floor(rng() * 4)];
  const sofaMat = sharedMat({ color: sofaColor, roughness: 0.85 });
  const sofaX = fpSide * 1.45;
  bGroup.add(makeBox(0.85, 0.48, 2.1, sofaMat, sofaX, 0.32, fpZ));
  bGroup.add(makeBox(0.24, 0.52, 2.1, sofaMat, sofaX - fpSide * 0.32, 0.72, fpZ));
  bGroup.add(makeBox(0.85, 0.45, 0.22, sofaMat, sofaX, 0.56, fpZ - 0.98));
  bGroup.add(makeBox(0.85, 0.45, 0.22, sofaMat, sofaX, 0.56, fpZ + 0.98));
  colliders.push({
    minX: sofaX - 0.48,
    maxX: sofaX + 0.48,
    minZ: fpZ - 1.1,
    maxZ: fpZ + 1.1,
    enabled: true,
  });

  // Coffee Table
  const tblX = fpSide * 2.65;
  bGroup.add(makeBox(0.7, 0.08, 1.35, woodMat, tblX, 0.48, fpZ));
  bGroup.add(makeBox(0.55, 0.38, 1.1, woodMat, tblX, 0.26, fpZ));
  colliders.push({
    minX: tblX - 0.38,
    maxX: tblX + 0.38,
    minZ: fpZ - 0.7,
    maxZ: fpZ + 0.7,
    enabled: true,
  });

  addPendantLight(bGroup, { x: 0, z: 2.2 }, H);

  // ----- KITCHEN & DINING (Back-Left Room) -----
  const kFloor = makeBox(halfW - WT, 0.02, halfD + partZ - WT, sharedMat({ color: '#d6d3cd', roughness: 0.55 }), -halfW / 2, 0.085, (partZ - halfD) / 2);
  bGroup.add(kFloor);
  const counterMat = sharedMat({ color: '#f1f5f9', roughness: 0.45 });
  const cabMat = sharedMat({ color: '#475569', roughness: 0.65 });
  bGroup.add(makeBox(3.4, 0.88, 0.75, cabMat, -halfW + 2.1, 0.52, -halfD + WT + 0.45));
  bGroup.add(makeBox(3.48, 0.07, 0.82, counterMat, -halfW + 2.1, 0.99, -halfD + WT + 0.45));
  colliders.push({
    minX: -halfW + 0.35,
    maxX: -halfW + 3.85,
    minZ: -halfD + WT,
    maxZ: -halfD + WT + 0.9,
    enabled: true,
  });
  // Fridge
  bGroup.add(makeBox(0.85, 2.05, 0.8, sharedMat({ color: '#cbd5e1', metalness: 0.4, roughness: 0.35 }), -halfW + WT + 0.5, 1.1, -halfD + WT + 1.55));
  // Dining Table & Chairs
  const dtX = -halfW * 0.5;
  const dtZ = -2.25;
  bGroup.add(makeBox(1.8, 0.08, 1.0, woodMat, dtX, 0.78, dtZ));
  bGroup.add(makeBox(0.12, 0.7, 0.12, woodMat, dtX - 0.72, 0.43, dtZ - 0.36));
  bGroup.add(makeBox(0.12, 0.7, 0.12, woodMat, dtX + 0.72, 0.43, dtZ - 0.36));
  bGroup.add(makeBox(0.12, 0.7, 0.12, woodMat, dtX - 0.72, 0.43, dtZ + 0.36));
  bGroup.add(makeBox(0.12, 0.7, 0.12, woodMat, dtX + 0.72, 0.43, dtZ + 0.36));
  colliders.push({
    minX: dtX - 0.95,
    maxX: dtX + 0.95,
    minZ: dtZ - 0.55,
    maxZ: dtZ + 0.55,
    enabled: true,
  });
  addPendantLight(bGroup, { x: dtX, z: dtZ }, H);

  // ----- BEDROOM (Back-Right Room) -----
  const bX = halfW - 2.15;
  const bZ = -halfD + WT + 1.45;
  const quiltColor = ['#b91c1c', '#1d4ed8', '#15803d', '#6d28d9'][Math.floor(rng() * 4)];
  bGroup.add(makeBox(1.75, 0.42, 2.15, woodMat, bX, 0.29, bZ));
  bGroup.add(makeBox(1.66, 0.26, 2.02, sharedMat({ color: '#f8fafc', roughness: 0.9 }), bX, 0.58, bZ));
  bGroup.add(makeBox(1.68, 0.18, 1.4, sharedMat({ color: quiltColor, roughness: 0.85 }), bX, 0.65, bZ + 0.28));
  bGroup.add(makeBox(0.62, 0.15, 0.42, sharedMat({ color: '#fef9c3', roughness: 0.9 }), bX - 0.4, 0.76, bZ - 0.72));
  bGroup.add(makeBox(0.62, 0.15, 0.42, sharedMat({ color: '#fef9c3', roughness: 0.9 }), bX + 0.4, 0.76, bZ - 0.72));
  bGroup.add(makeBox(1.8, 1.05, 0.14, woodMat, bX, 0.72, bZ - 1.05));
  colliders.push({
    minX: bX - 0.9,
    maxX: bX + 0.9,
    minZ: bZ - 1.15,
    maxZ: bZ + 1.1,
    enabled: true,
  });
  // Dresser & Painting
  bGroup.add(makeBox(1.4, 0.92, 0.52, woodMat, halfW - WT - 1.1, 0.54, -1.65));
  addFramedArt(bGroup, bX, 2.0, -halfD + WT + 0.05, 0, 'preset=portrait&size=64&currentMode=highcolor');
  addPendantLight(bGroup, { x: halfW * 0.52, z: -2.4 }, H);

  // Spawn 1 hidden cosmic orb inside each house (including upstairs on 2-story homes!)
  const orbSpots = [
    { x: -treeSide * 1.4, z: 0.75, y: 1.25 },
    { x: -halfW + 1.5, z: -halfD + 2.3, y: 1.25 },
    { x: halfW - 1.4, z: -1.45, y: 1.25 },
  ];

  // Build 2nd Story with Walkable Staircase (Loft OR Upper Hallway + Extra Bedrooms)
  if (isTwoStory) {
    const slabMat = sharedMat({ color: styleDef.floor, roughness: 0.72 });
    const railMat = sharedMat({ color: '#4e2f1d', roughness: 0.65 });
    const stairX = halfW - 1.15;
    const stairStartZ = 1.65;
    const stairEndZ = -1.95;
    const stairW = 1.32;
    const stepCount = 12;

    // Solid wooden stairs rising from z = +1.65 (y = 0.08) to z = -1.95 (y = upperFloorY)
    const stepD = Math.abs(stairEndZ - stairStartZ) / stepCount + 0.04;
    for (let s = 0; s < stepCount; s++) {
      const frac = (s + 0.5) / stepCount;
      const sz = stairStartZ + (stairEndZ - stairStartZ) * frac;
      const sy = 0.08 + (upperFloorY - 0.08) * frac;
      const treadH = sy - 0.08;
      bGroup.add(makeBox(stairW, Math.max(0.14, treadH), stepD, woodMat, stairX, 0.08 + Math.max(0.14, treadH) / 2, sz));
    }
    stairZones.push({
      minX: stairX - 0.72,
      maxX: stairX + 0.72,
      minZ: stairEndZ - 0.4,
      maxZ: stairStartZ + 0.3,
      startZ: stairStartZ,
      endZ: stairEndZ,
      startY: 0.08,
      endY: upperFloorY,
    });

    // Main upstairs floor slab (leaving stairwell opening on right side x > halfW - 1.9, z in [-2.0, 1.7])
    const mainSlabW = w - 2.0;
    const slabZStart = upperStyle === 'loft' ? -halfD : -halfD;
    const slabZEnd = upperStyle === 'loft' ? 0.35 : halfD;
    const slabLen = slabZEnd - slabZStart;
    bGroup.add(makeBox(mainSlabW, 0.14, slabLen, slabMat, -1.0, upperFloorY - 0.07, (slabZStart + slabZEnd) / 2));
    // Back landing behind top of stairs
    const backLen = halfD + stairEndZ;
    bGroup.add(makeBox(2.2, 0.14, backLen, slabMat, stairX, upperFloorY - 0.07, -halfD + backLen / 2));

    if (upperStyle === 'loft') {
      // Open loft railing overlooking the living room
      const railZ = slabZEnd - 0.08;
      bGroup.add(makeBox(mainSlabW, 0.08, 0.08, railMat, -1.0, upperFloorY + 0.92, railZ));
      addLocalWall(bGroup, colliders, mainSlabW, 0.9, 0.12, railMat, -1.0, upperFloorY + 0.45, railZ, false, 'up');
      // Cozy loft rug, armchair & lamp
      bGroup.add(makeBox(3.6, 0.025, 2.4, sharedMat({ color: '#1e3a5f', roughness: 0.95 }), -2.2, upperFloorY + 0.015, -1.9));
      bGroup.add(makeBox(1.1, 0.72, 1.0, sharedMat({ color: '#7c2d12', roughness: 0.85 }), -2.2, upperFloorY + 0.36, -2.6));
      addPendantLight(bGroup, { x: -2.2, z: -1.8 }, totalH);
      orbSpots.push({ x: -2.5, z: -1.6, y: upperFloorY + 1.15 });
    } else {
      // Upper Hallway + 2 Additional Bedrooms
      const hallZ = -0.35;
      addLocalWall(bGroup, colliders, mainSlabW - 2.0, floorH - 0.15, 0.16, inMat, -2.0, upperFloorY + (floorH - 0.15) / 2, hallZ, false, 'up');
      // Two bedroom dividers on left & center
      addLocalWall(bGroup, colliders, 0.16, floorH - 0.15, halfD - 1.8, inMat, -0.5, upperFloorY + (floorH - 0.15) / 2, -halfD + (halfD - 1.8) / 2, false, 'up');
      // Extra Bedroom 1 (Front-left upstairs)
      const ub1X = -halfW + 2.2;
      const ub1Z = 2.4;
      bGroup.add(makeBox(1.6, 0.42, 2.0, woodMat, ub1X, upperFloorY + 0.21, ub1Z));
      bGroup.add(makeBox(1.52, 0.2, 1.35, sharedMat({ color: '#1d4ed8', roughness: 0.85 }), ub1X, upperFloorY + 0.48, ub1Z + 0.2));
      addFramedArt(bGroup, ub1X, upperFloorY + 1.9, halfD - WT - 0.05, Math.PI, 'preset=landscape&size=64&currentMode=highcolor');
      // Extra Bedroom 2 (Back-left upstairs)
      const ub2X = -halfW + 2.2;
      const ub2Z = -halfD + 1.6;
      bGroup.add(makeBox(1.6, 0.42, 2.0, woodMat, ub2X, upperFloorY + 0.21, ub2Z));
      bGroup.add(makeBox(1.52, 0.2, 1.35, sharedMat({ color: '#991b1b', roughness: 0.85 }), ub2X, upperFloorY + 0.48, ub2Z + 0.2));
      addPendantLight(bGroup, { x: -2.0, z: -2.4 }, totalH);
      addPendantLight(bGroup, { x: -2.0, z: 2.2 }, totalH);
      orbSpots.push({ x: -halfW + 1.5, z: 2.8, y: upperFloorY + 1.15 });
      orbSpots.push({ x: -halfW + 1.6, z: -halfD + 2.4, y: upperFloorY + 1.15 });
    }
  }

  const oSpot = orbSpots[Math.floor(rng() * orbSpots.length)];
  const hCos = Math.cos(rotY);
  const hSin = Math.sin(rotY);
  orbs.push(
    createFloatingCosmicOrb(
      x + (oSpot.x * hCos + oSpot.z * hSin),
      oSpot.y,
      z + (-oSpot.x * hSin + oSpot.z * hCos),
      rng
    )
  );

  bakeStaticMeshes(bGroup, [doorRecord.pivot, fpFire.group]);
  villageGroup.add(bGroup);

  const interiorLights = [
    new THREE.Vector3(0, 2.5, 2.2),
    new THREE.Vector3(dtX, 2.5, dtZ),
    new THREE.Vector3(halfW * 0.52, 2.5, -2.4),
  ];

  const record = {
    name: `${styleDef.label}${isTwoStory ? ' (2F)' : ''} #${idx + 1}`,
    type: 'house',
    isTwoStory,
    upperStyle,
    upperFloorY,
    stairZones,
    group: bGroup,
    x,
    z,
    rotY,
    halfW,
    halfD,
    colliders,
    door: doorRecord,
    interiorLights,
  };
  doorRecord.building = record;
  doors.push(doorRecord);
  buildings.push(record);
}

// ---------- Build Enterable Shop ----------
const SHOP_DEFS = [
  { name: 'Sweet Hearth Bakery', kind: 'bakery', ext: '#f0dfca', trim: '#7c2d12', roof: '#451a03', floor: '#8c6b4f', wallIn: '#fdf3e7', awningA: '#dc2626', awningB: '#fef9c3', style: 'flat-shop', w: 11.2, d: 9.6 },
  { name: 'Tinsel & Toys', kind: 'toys', ext: '#991b1b', trim: '#fde68a', roof: '#1e293b', floor: '#6d4c33', wallIn: '#fef2f2', awningA: '#15803d', awningB: '#f8fafc', style: 'flat-shop', w: 11.4, d: 9.8 },
  { name: 'Fireside Books & Brew', kind: 'books', ext: '#1f4037', trim: '#d6c3a5', roof: '#1e293b', floor: '#5b3a29', wallIn: '#efe7db', awningA: '#92400e', awningB: '#fde68a', style: 'flat-shop', w: 11.0, d: 9.4 },
  { name: 'Evergreen Gift Market', kind: 'gifts', ext: '#274c5e', trim: '#e2e8f0', roof: '#334155', floor: '#735338', wallIn: '#eef4f7', awningA: '#be123c', awningB: '#f1f5f9', style: 'flat-shop', w: 11.2, d: 9.6 },
];

function buildShop(def, x, z, rotY, rng) {
  const { bGroup, colliders, doorRecord, H, WT, w, d, halfW, halfD, inMat } = createBuildingShell(
    def,
    x,
    z,
    rotY,
    true,
    rng
  );

  // Shop Sign mounted cleanly on the front face of the roof parapet fascia (never clipped!)
  const signTex = createSignTexture(def.name, '#1e1610', '#fde68a', '#d4af37');
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 0.86),
    sharedMat({ map: signTex, emissive: '#593b12', emissiveMap: signTex, emissiveIntensity: 0.42, roughness: 0.42 })
  );
  signMesh.position.set(0, H + 0.56, halfD + 0.58);
  bGroup.add(signMesh);

  const awnTex = createAwningTexture(def.awningA, def.awningB);
  const awning = makeBox(w - 0.8, 0.1, 1.35, sharedMat({ map: awnTex, roughness: 0.8 }), 0, 2.58, halfD + 0.62);
  awning.rotation.x = 0.28;
  bGroup.add(awning);

  // Back room partition with wide archway at x=0
  const partZ = -1.15;
  const archW = 2.1;
  const pSideW = (w - archW) / 2;
  addLocalWall(bGroup, colliders, pSideW, H, 0.16, inMat, -(archW / 2 + pSideW / 2), H / 2 + 0.08, partZ, false);
  addLocalWall(bGroup, colliders, pSideW, H, 0.16, inMat, archW / 2 + pSideW / 2, H / 2 + 0.08, partZ, false);
  bGroup.add(makeBox(archW, 0.78, 0.16, inMat, 0, H - 0.31, partZ));

  const woodMat = sharedMat({ color: '#5c3a21', roughness: 0.65 });
  const counterTopMat = sharedMat({ color: '#f1f5f9', roughness: 0.35 });

  // Main storefront counter along the left side
  const cntX = -halfW + 1.55;
  bGroup.add(makeBox(0.9, 0.96, 3.8, woodMat, cntX, 0.56, 1.8));
  bGroup.add(makeBox(0.98, 0.07, 3.9, counterTopMat, cntX, 1.07, 1.8));
  colliders.push({ minX: cntX - 0.5, maxX: cntX + 0.5, minZ: -0.15, maxZ: 3.75, enabled: true });

  // Display items by shop type
  if (def.kind === 'bakery') {
    const cakeColors = ['#f9a8d4', '#fef3c7', '#78350f', '#fca5a5'];
    for (let i = 0; i < 4; i++) {
      const cake = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12),
        sharedMat({ color: cakeColors[i], roughness: 0.6 })
      );
      cake.position.set(cntX, 1.18, 0.5 + i * 0.85);
      bGroup.add(cake);
    }
    // Café table on right side
    bGroup.add(makeBox(1.1, 0.07, 1.1, woodMat, halfW - 2.1, 0.78, 1.9));
    bGroup.add(makeBox(0.14, 0.7, 0.14, woodMat, halfW - 2.1, 0.43, 1.9));
    // Back room ovens
    bGroup.add(makeBox(2.2, 1.8, 0.9, sharedMat({ color: '#334155', metalness: 0.6, roughness: 0.35 }), -halfW + 2.4, 0.98, -halfD + 0.8));
    bGroup.add(makeBox(2.4, 0.85, 1.0, woodMat, halfW - 2.5, 0.5, -halfD + 1.8));
  } else if (def.kind === 'toys') {
    const toyColors = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#a855f7'];
    for (let s = 0; s < 3; s++) {
      const zPos = 0.6 + s * 1.1;
      const box = makeBox(0.32, 0.32, 0.32, sharedMat({ color: toyColors[s % toyColors.length], roughness: 0.45 }), cntX, 1.27, zPos);
      bGroup.add(box);
    }
    // Shelving unit on right wall
    bGroup.add(makeBox(0.55, 2.2, 3.6, woodMat, halfW - WT - 0.35, 1.18, 1.7));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        bGroup.add(makeBox(0.28, 0.28, 0.28, sharedMat({ color: toyColors[(r + c) % toyColors.length], roughness: 0.4 }), halfW - WT - 0.55, 0.6 + r * 0.65, 0.4 + c * 0.82));
      }
    }
    // Back stockroom shelves
    bGroup.add(makeBox(3.4, 2.1, 0.7, woodMat, 0, 1.12, -halfD + 0.7));
  } else if (def.kind === 'books') {
    const bookColors = ['#7f1d1d', '#1e3a8a', '#14532d', '#b45309', '#4c1d95'];
    // Floor-to-ceiling bookcase along right wall
    bGroup.add(makeBox(0.5, 2.6, 4.2, woodMat, halfW - WT - 0.35, 1.38, 1.7));
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 7; c++) {
        bGroup.add(makeBox(0.22, 0.32, 0.14, sharedMat({ color: bookColors[(r + c) % bookColors.length], roughness: 0.85 }), halfW - WT - 0.55, 0.45 + r * 0.56, 0.1 + c * 0.52));
      }
    }
    // Espresso machine on counter
    bGroup.add(makeBox(0.55, 0.55, 0.45, sharedMat({ color: '#94a3b8', metalness: 0.8, roughness: 0.25 }), cntX, 1.38, 1.5));
    // Back reading lounge armchairs
    const chairMat = sharedMat({ color: '#7c2d12', roughness: 0.88 });
    bGroup.add(makeBox(0.95, 0.75, 0.95, chairMat, -2.5, 0.45, -halfD + 1.8));
    bGroup.add(makeBox(0.95, 0.75, 0.95, chairMat, 2.5, 0.45, -halfD + 1.8));
  } else {
    // Gift Market: colorful gift stacks on display table & counter
    const giftColors = ['#dc2626', '#16a34a', '#2563eb', '#eab308', '#db2777'];
    for (let i = 0; i < 6; i++) {
      const col = giftColors[i % giftColors.length];
      bGroup.add(makeBox(0.36, 0.28, 0.36, sharedMat({ color: col, roughness: 0.45 }), halfW - 2.1 + (i % 2) * 0.55, 0.98 + Math.floor(i / 2) * 0.29, 1.8));
    }
    bGroup.add(makeBox(1.6, 0.08, 1.2, woodMat, halfW - 1.85, 0.8, 1.8));
    // Back wrapping table
    bGroup.add(makeBox(3.2, 0.86, 1.1, woodMat, 0, 0.5, -halfD + 1.3));
  }

  addPendantLight(bGroup, { x: 0, z: 2.0 }, H);
  addPendantLight(bGroup, { x: 0, z: -2.8 }, H);

  // Spawn 1 hidden cosmic orb inside each shop (back room or behind counter)
  const sSpots = [
    { x: -halfW + 1.5, z: -halfD + 2.2 },
    { x: halfW - 1.5, z: -halfD + 2.2 },
    { x: -halfW + 0.95, z: 2.8 },
  ];
  const ss = sSpots[Math.floor(rng() * sSpots.length)];
  const sCos = Math.cos(rotY);
  const sSin = Math.sin(rotY);
  orbs.push(
    createFloatingCosmicOrb(
      x + (ss.x * sCos + ss.z * sSin),
      1.3,
      z + (-ss.x * sSin + ss.z * sCos),
      rng
    )
  );

  bakeStaticMeshes(bGroup, [doorRecord.pivot]);
  villageGroup.add(bGroup);

  const interiorLights = [
    new THREE.Vector3(0, 2.5, 2.0),
    new THREE.Vector3(0, 2.5, -2.8),
  ];

  const record = {
    name: def.name,
    type: 'shop',
    group: bGroup,
    x,
    z,
    rotY,
    halfW,
    halfD,
    colliders,
    door: doorRecord,
    interiorLights,
  };
  doorRecord.building = record;
  doors.push(doorRecord);
  buildings.push(record);
}

// Perimeter background uses its own RNG stream so switching backgrounds never reshuffles the
// village layout, and can be swapped without rebuilding the whole village.
function applyPerimeterBackground(seed) {
  if (bgUpdater && bgUpdater.group) {
    villageGroup.remove(bgUpdater.group);
    disposeGroup(bgUpdater.group);
  }
  const bgRng = createRNG((seed ^ 0x9e3779b1) >>> 0);
  activeBgType =
    selectedBgChoice === 'random'
      ? BG_OPTIONS[Math.floor(bgRng() * BG_OPTIONS.length)]
      : selectedBgChoice;
  bgUpdater = buildPerimeterBackground(activeBgType, bgRng);
  villageGroup.add(bgUpdater.group);
  if (bgLabelEl) bgLabelEl.textContent = BG_LABELS[activeBgType] || activeBgType;
}

// ---------- Game State (Stages, Lives, Weapons, Enemies, Portal) ----------
let stageNum = 1;
let lives = 4;
let invincibilityTimer = 0;
let isGameOver = false;
let snowballAmmo = 0;
let totalOrbsCollectedRun = 0;
let currentTod = 'night';
let currentWeather = 'snowing';
let fireplaceUpdaters = [];
let enemies = [];
let snowballPickups = [];
let projectiles = [];
let activePortal = null;
let stageBannerTimer = null;

function formatStage(n) {
  return `Stage ${String(n).padStart(2, '0')}`;
}

function updateHeartsUI() {
  if (!heartsEl) return;
  const spans = heartsEl.querySelectorAll('.vh-heart');
  spans.forEach((sp, i) => sp.classList.toggle('lost', i >= lives));
}

function updateAmmoUI() {
  if (ammoCountEl) ammoCountEl.textContent = String(snowballAmmo);
}

function showStageBanner(n) {
  if (!stageBannerEl || !stageBannerTitleEl) return;
  stageBannerTitleEl.textContent = formatStage(n);
  stageBannerEl.classList.add('visible');
  clearTimeout(stageBannerTimer);
  stageBannerTimer = setTimeout(() => {
    stageBannerEl.classList.remove('visible');
  }, 3600);
}

function playGameSfx(kind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!orbAudioCtx) orbAudioCtx = new AudioCtx();
    if (orbAudioCtx.state === 'suspended') orbAudioCtx.resume();
    const now = orbAudioCtx.currentTime;
    const osc = orbAudioCtx.createOscillator();
    const gain = orbAudioCtx.createGain();
    if (kind === 'throw') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    } else if (kind === 'hit') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.15);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    } else if (kind === 'hurt') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.35);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    } else if (kind === 'pickup') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(1120, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    } else if (kind === 'portal') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.45);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    }
    osc.connect(gain);
    gain.connect(orbAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  } catch {
    // Ignore audio errors
  }
}

// ---------- Swirling Portal ----------
function spawnPortal() {
  if (activePortal) return;
  const px = 0;
  const pz = -8.5;
  const pGroup = new THREE.Group();
  pGroup.position.set(px, 2.35, pz);

  const ringMat = new THREE.MeshStandardMaterial({
    color: '#c084fc',
    emissive: '#a855f7',
    emissiveIntensity: 1.9,
    roughness: 0.2,
    metalness: 0.6,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.2, 16, 48), ringMat);
  pGroup.add(outerRing);

  const swirlMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float a = atan(p.y, p.x);
        float swirl = sin(a * 5.0 + r * 10.0 - uTime * 4.5) * 0.5 + 0.5;
        float swirl2 = sin(a * 3.0 - r * 7.0 + uTime * 3.0) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.18, 0.45, 0.98), vec3(0.76, 0.24, 0.98), swirl);
        col = mix(col, vec3(0.35, 0.96, 0.92), swirl2 * 0.45 * (1.0 - r));
        float alpha = smoothstep(1.0, 0.72, r) * (0.72 + 0.25 * swirl);
        gl_FragColor = vec4(col * 1.4, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.68, 40), swirlMat);
  pGroup.add(disc);
  villageGroup.add(pGroup);

  activePortal = { group: pGroup, outerRing, swirlMat, x: px, z: pz };
  playGameSfx('portal');
  showOrbToast('🌀 All orbs found! A giant portal has opened in Town Square!');
}

// ---------- Enemies: Evil Robots & Evil Snowmen ----------
function createRobotEnemy(x, z, rng) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const bodyMat = sharedMat({ color: '#475569', metalness: 0.75, roughness: 0.35 });
  const darkMat = sharedMat({ color: '#1e293b', metalness: 0.6, roughness: 0.45 });
  const eyeMat = sharedMat({ color: '#ff3b30', emissive: '#ef4444', emissiveIntensity: 2.2, roughness: 0.2 });

  g.add(makeBox(0.8, 0.95, 0.55, bodyMat, 0, 1.05, 0, true));
  g.add(makeBox(0.62, 0.52, 0.52, bodyMat, 0, 1.82, 0, true));
  g.add(makeBox(0.46, 0.14, 0.08, eyeMat, 0, 1.86, 0.26));
  g.add(makeBox(0.18, 0.62, 0.18, darkMat, -0.52, 1.15, 0));
  g.add(makeBox(0.18, 0.62, 0.18, darkMat, 0.52, 1.15, 0));
  g.add(makeBox(0.22, 0.58, 0.22, darkMat, -0.22, 0.29, 0));
  g.add(makeBox(0.22, 0.58, 0.22, darkMat, 0.22, 0.29, 0));
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), darkMat);
  ant.position.set(0, 2.24, 0);
  const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat);
  antTip.position.set(0, 2.44, 0);
  g.add(ant, antTip);

  villageGroup.add(g);
  const angle = rng() * Math.PI * 2;
  return {
    kind: 'robot',
    group: g,
    x,
    z,
    vx: Math.cos(angle),
    vz: Math.sin(angle),
    speed: 3.1,
    dirTimer: 2.0 + rng() * 2.5,
    hp: 2,
    hitFlash: 0,
    alive: true,
    radius: 0.65,
    hitHeight: 1.35,
  };
}

function createSnowmanEnemy(x, z, rng) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const snowMat = sharedMat({ color: '#eef4fb', roughness: 0.85 });
  const coalMat = sharedMat({ color: '#0f172a', roughness: 0.7 });
  const eyeMat = sharedMat({ color: '#ff2e2e', emissive: '#dc2626', emissiveIntensity: 2.4, roughness: 0.2 });
  const carrotMat = sharedMat({ color: '#f97316', roughness: 0.65 });

  const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), snowMat);
  s1.position.y = 0.56;
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), snowMat);
  s2.position.y = 1.36;
  const s3 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), snowMat);
  s3.position.y = 1.98;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
  eyeL.position.set(-0.11, 2.06, 0.27);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 7), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.98, 0.36);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 12), coalMat);
  brim.position.y = 2.26;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.42, 12), coalMat);
  hat.position.y = 2.48;
  g.add(s1, s2, s3, eyeL, eyeR, nose, brim, hat);

  villageGroup.add(g);
  const angle = rng() * Math.PI * 2;
  return {
    kind: 'snowman',
    group: g,
    x,
    z,
    vx: Math.cos(angle),
    vz: Math.sin(angle),
    speed: 2.35,
    chaseSpeed: 3.85,
    dirTimer: 2.5 + rng() * 2.5,
    hp: 1,
    hitFlash: 0,
    alive: true,
    radius: 0.65,
    hitHeight: 1.45,
  };
}

// ---------- Floating Glowing Snowball Weapon Pickups & Projectiles ----------
const _snowballGeo = new THREE.SphereGeometry(0.18, 12, 10);
const _snowballPickupMat = new THREE.MeshStandardMaterial({
  color: '#e0f2fe',
  emissive: '#38bdf8',
  emissiveIntensity: 1.3,
  roughness: 0.2,
});
_snowballGeo.userData.shared = true;
_snowballPickupMat.userData.shared = true;

function spawnSnowballPickup(x, y, z, rng) {
  const m = new THREE.Mesh(_snowballGeo, _snowballPickupMat);
  m.position.set(x, y, z);
  villageGroup.add(m);
  snowballPickups.push({ mesh: m, x, baseY: y, z, phase: rng() * Math.PI * 2, collected: false });
}

function throwSnowball() {
  if (isGameOver || snowballAmmo <= 0) return;
  snowballAmmo--;
  updateAmmoUI();
  playGameSfx('throw');

  const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
  const m = new THREE.Mesh(_snowballGeo, _snowballPickupMat);
  m.scale.setScalar(0.85);
  m.position.set(
    camera.position.x + dir.x * 0.6,
    camera.position.y + dir.y * 0.6 - 0.08,
    camera.position.z + dir.z * 0.6
  );
  villageGroup.add(m);
  projectiles.push({
    mesh: m,
    vx: dir.x * 22,
    vy: dir.y * 22 + 2.2,
    vz: dir.z * 22,
    life: 2.2,
  });
}

function damagePlayer() {
  if (isGameOver || invincibilityTimer > 0) return;
  lives = Math.max(0, lives - 1);
  invincibilityTimer = 2.6;
  updateHeartsUI();
  playGameSfx('hurt');
  if (damageVignetteEl) damageVignetteEl.classList.add('pulsing');

  if (lives <= 0) {
    isGameOver = true;
    mouseLookActive = false;
    if (isLocked && document.exitPointerLock) document.exitPointerLock();
    if (gameOverStatsEl) {
      gameOverStatsEl.textContent = `You reached ${formatStage(stageNum)} and collected ${totalOrbsCollectedRun} Cosmic Orbs.`;
    }
    if (gameOverEl) gameOverEl.classList.remove('hidden');
  }
}

// ---------- Build Village Environment (Streets, Plaza, Lamp Posts, Trees) ----------
function buildVillage(seed) {
  disposeGroup(villageGroup);
  villageGroup = new THREE.Group();
  buildings = [];
  doors = [];
  treeUpdaters = [];
  fireplaceUpdaters = [];
  pendingTrees = [];
  bgUpdater = null;
  orbs = [];
  orbsFound = 0;
  enemies = [];
  snowballPickups = [];
  projectiles = [];
  activePortal = null;
  nearbyDoor = null;

  const rng = createRNG(seed);
  seedEl.textContent = `Seed #${seed}`;
  if (stageLabelEl) stageLabelEl.textContent = formatStage(stageNum);

  // Randomize Time of Day & Weather per stage
  currentTod = TOD_OPTIONS[Math.floor(rng() * TOD_OPTIONS.length)];
  currentWeather = WEATHER_OPTIONS[Math.floor(rng() * WEATHER_OPTIONS.length)];
  applyAtmosphere(currentTod, currentWeather);

  applyPerimeterBackground(seed);

  // Streets & Sidewalks
  const roadMat = sharedMat({ color: '#273142', roughness: 0.88 });
  const sidewalkMat = sharedMat({ color: '#94a3b8', roughness: 0.85 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });

  // Main Street (East-West)
  villageGroup.add(makeBox(110, 0.03, 9.0, roadMat, 0, 0.015, 0, false, true));
  villageGroup.add(makeBox(110, 0.07, 2.1, sidewalkMat, 0, 0.035, -5.55, false, true));
  villageGroup.add(makeBox(110, 0.07, 2.1, sidewalkMat, 0, 0.035, 5.55, false, true));

  // Evergreen Ave (North-South)
  villageGroup.add(makeBox(9.0, 0.032, 92, roadMat, 0, 0.016, 0, false, true));
  villageGroup.add(makeBox(2.1, 0.072, 92, sidewalkMat, -5.55, 0.036, 0, false, true));
  villageGroup.add(makeBox(2.1, 0.072, 92, sidewalkMat, 5.55, 0.036, 0, false, true));

  // Dashed lane lines
  for (let x = -48; x <= 48; x += 6) {
    if (Math.abs(x) < 7) continue;
    villageGroup.add(makeBox(2.6, 0.01, 0.16, stripeMat, x, 0.035, 0));
  }
  for (let z = -42; z <= 42; z += 6) {
    if (Math.abs(z) < 7) continue;
    villageGroup.add(makeBox(0.16, 0.01, 2.6, stripeMat, 0, 0.036, z));
  }

  // Central Town Square roundabout feature (small stone planter + festive lamp sculpture)
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.4, 0.14, 24),
    sharedMat({ color: '#cbd5e1', roughness: 0.8 })
  );
  plaza.position.set(0, 0.07, 0);
  villageGroup.add(plaza);

  queueTree(villageGroup, 0, 0.14, 0, createRNG(Math.floor(rng() * 1e9)), 'low', 1.95, 70);

  // Shuffle house styles per seed for fresh neighborhoods every time
  const lots = [
    // North-West block
    { kind: 'shop', shopIdx: 0, x: -20, z: -15.5, rotY: 0 },
    { kind: 'house', x: -37, z: -16.0, rotY: 0 },
    { kind: 'house', x: -13.5, z: -30.5, rotY: Math.PI / 2 },
    // North-East block
    { kind: 'shop', shopIdx: 1, x: 20, z: -15.5, rotY: 0 },
    { kind: 'house', x: 37, z: -16.0, rotY: 0 },
    { kind: 'house', x: 13.5, z: -30.5, rotY: -Math.PI / 2 },
    // South-West block
    { kind: 'shop', shopIdx: 2, x: -20, z: 15.5, rotY: Math.PI },
    { kind: 'house', x: -37, z: 16.0, rotY: Math.PI },
    { kind: 'house', x: -13.5, z: 30.5, rotY: Math.PI / 2 },
    // South-East block
    { kind: 'shop', shopIdx: 3, x: 20, z: 15.5, rotY: Math.PI },
    { kind: 'house', x: 37, z: 16.0, rotY: Math.PI },
    { kind: 'house', x: 13.5, z: 30.5, rotY: -Math.PI / 2 },
  ];

  // Rotate which shop goes where slightly based on seed
  const shopOffset = Math.floor(rng() * SHOP_DEFS.length);
  let houseCounter = 0;
  for (const lot of lots) {
    if (lot.kind === 'shop') {
      const def = SHOP_DEFS[(lot.shopIdx + shopOffset) % SHOP_DEFS.length];
      buildShop(def, lot.x, lot.z, lot.rotY, rng);
    } else {
      const hDef = HOUSE_STYLES[Math.floor(rng() * HOUSE_STYLES.length)];
      buildHouse(hDef, lot.x, lot.z, lot.rotY, rng, houseCounter++);
    }
  }

  // Lamp Posts along Main Street & Evergreen Ave
  const lampPostPositions = [];
  for (let x = -42; x <= 42; x += 14) {
    if (Math.abs(x) < 6) continue;
    lampPostPositions.push([x, -5.8], [x, 5.8]);
  }
  for (let z = -36; z <= 36; z += 14) {
    if (Math.abs(z) < 6) continue;
    lampPostPositions.push([-5.8, z], [5.8, z]);
  }

  const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8);
  const poleMat = sharedMat({ color: '#111827', metalness: 0.7, roughness: 0.4 });
  const globeGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const globeMat = sharedMat({ color: '#fff3c4', emissive: '#ffcf66', emissiveIntensity: 1.65, roughness: 0.2 });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPostPositions.length);
  const globes = new THREE.InstancedMesh(globeGeo, globeMat, lampPostPositions.length);
  const dummy = new THREE.Object3D();
  lampPostPositions.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 1.8, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 3.72, lz);
    dummy.updateMatrix();
    globes.setMatrixAt(i, dummy.matrix);
  });
  poles.instanceMatrix.needsUpdate = true;
  globes.instanceMatrix.needsUpdate = true;
  villageGroup.add(poles, globes);

  // Outdoor Snowy Pine Trees (instanced for high performance)
  const treeCoords = [];
  for (let i = 0; i < 95; i++) {
    const tx = (rng() - 0.5) * 104;
    const tz = (rng() - 0.5) * 86;
    if (Math.abs(tz) < 8.5 || Math.abs(tx) < 8.5) continue;
    let blocked = false;
    for (const b of buildings) {
      if (Math.abs(tx - b.x) < b.halfW + 3.2 && Math.abs(tz - b.z) < b.halfD + 3.2) {
        blocked = true;
        break;
      }
    }
    if (!blocked) treeCoords.push([tx, tz, 0.8 + rng() * 0.65]);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.2, 7);
  const cone1Geo = new THREE.ConeGeometry(1.5, 2.8, 7);
  const cone2Geo = new THREE.ConeGeometry(1.05, 2.2, 7);
  const trunkMat = sharedMat({ color: '#452c1e', roughness: 0.9 });
  const pineMat = sharedMat({ color: '#1b4332', roughness: 0.85 });
  const snowConeMat = sharedMat({ color: '#dce8f5', roughness: 0.88 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const c1 = new THREE.InstancedMesh(cone1Geo, pineMat, treeCoords.length);
  const c2 = new THREE.InstancedMesh(cone2Geo, snowConeMat, treeCoords.length);

  treeCoords.forEach(([tx, tz, sc], i) => {
    dummy.scale.setScalar(sc);
    dummy.position.set(tx, 0.6 * sc, tz);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.2 * sc, tz);
    dummy.updateMatrix();
    c1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 3.6 * sc, tz);
    dummy.updateMatrix();
    c2.setMatrixAt(i, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  c1.instanceMatrix.needsUpdate = true;
  c2.instanceMatrix.needsUpdate = true;
  villageGroup.add(trunks, c1, c2);

  // Spawn 5 outdoor hidden cosmic orbs in random village locations
  for (let i = 0; i < 5; i++) {
    let ox = 0;
    let oz = 0;
    for (let attempt = 0; attempt < 25; attempt++) {
      ox = (rng() - 0.5) * 78;
      oz = (rng() - 0.5) * 68;
      if (Math.hypot(ox, oz) < 6) continue;
      let hit = false;
      for (const b of buildings) {
        if (Math.abs(ox - b.x) < b.halfW + 1.8 && Math.abs(oz - b.z) < b.halfD + 1.8) {
          hit = true;
          break;
        }
      }
      if (!hit) break;
    }
    orbs.push(createFloatingCosmicOrb(ox, 1.32, oz, rng));
  }

  if (orbCountEl) orbCountEl.textContent = '0';
  if (orbTotalEl) orbTotalEl.textContent = String(orbs.length);

  // Spawn abundant floating glowing snowball pickups (26 outdoors across the village)
  for (let i = 0; i < 26; i++) {
    let sx = 0;
    let sz = 0;
    for (let attempt = 0; attempt < 25; attempt++) {
      sx = (rng() - 0.5) * 78;
      sz = (rng() - 0.5) * 68;
      if (Math.hypot(sx, sz) < 4.5) continue;
      let hit = false;
      for (const b of buildings) {
        if (Math.abs(sx - b.x) < b.halfW + 1.5 && Math.abs(sz - b.z) < b.halfD + 1.5) {
          hit = true;
          break;
        }
      }
      if (!hit) break;
    }
    spawnSnowballPickup(sx, 1.05, sz, rng);
  }

  // Spawn enemies (Evil Robots & Evil Snowmen — grows as stageNum increases!)
  const robotCount = 1 + stageNum;
  const snowmanCount = 1 + stageNum;
  const findOpenSpot = () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const ex = (rng() - 0.5) * 68;
      const ez = (rng() - 0.5) * 58;
      if (Math.hypot(ex - (-8.5), ez - 2.5) < 13) continue;
      if (Math.hypot(ex, ez) < 5) continue;
      if (!isEnemyBlocked(ex, ez)) return [ex, ez];
    }
    return [16, 2.0];
  };
  for (let r = 0; r < robotCount; r++) {
    const [rx, rz] = findOpenSpot();
    enemies.push(createRobotEnemy(rx, rz, rng));
  }
  for (let s = 0; s < snowmanCount; s++) {
    const [sx, sz] = findOpenSpot();
    enemies.push(createSnowmanEnemy(sx, sz, rng));
  }

  scene.add(villageGroup);
  buildingsEl.textContent = `${buildings.length} buildings`;

  // Pre-compute each door's world position once (used every frame for the interaction prompt)
  for (const d of doors) {
    const b = d.building;
    const cos = Math.cos(b.rotY);
    const sin = Math.sin(b.rotY);
    d.wx = b.x + (d.localX * cos + d.localZ * sin);
    d.wz = b.z + (-d.localX * sin + d.localZ * cos);
  }

  // Static scene: render the shadow map once for the new layout
  renderer.shadowMap.needsUpdate = true;

  // Spawn player on Main Street facing the plaza & north shops
  playerPos.set(-8.5, 1.65, 2.5);
  yaw = -0.35;
  pitch = 0.0;
}

// ---------- Collision Check (World -> Building Local Space) ----------
const PLAYER_RADIUS = 0.36;

function worldToLocal(b, wx, wz) {
  const dx = wx - b.x;
  const dz = wz - b.z;
  const cos = Math.cos(b.rotY);
  const sin = Math.sin(b.rotY);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

function isEnemyBlocked(nx, nz) {
  if (Math.abs(nx) > 54 || Math.abs(nz) > 46) return true;
  if (Math.hypot(nx, nz) < 1.55) return true;
  for (const b of buildings) {
    const dx = nx - b.x;
    const dz = nz - b.z;
    if (dx * dx + dz * dz > (b.halfW + b.halfD + 2.0) ** 2) continue;
    const { lx, lz } = worldToLocal(b, nx, nz);
    // Keep enemies strictly outside every building footprint (even when doors are open)
    if (Math.abs(lx) < b.halfW + 0.72 && Math.abs(lz) < b.halfD + 0.72) {
      return true;
    }
  }
  return false;
}

function getFloorHeightAt(wx, wz, currentFootY) {
  for (const b of buildings) {
    if (!b.isTwoStory) continue;
    const dx = wx - b.x;
    const dz = wz - b.z;
    if (dx * dx + dz * dz > (b.halfW + b.halfD + 1.5) ** 2) continue;
    const { lx, lz } = worldToLocal(b, wx, wz);
    if (Math.abs(lx) > b.halfW || Math.abs(lz) > b.halfD) continue;
    // Check walkable staircase interpolation
    for (const sz of b.stairZones) {
      if (lx >= sz.minX && lx <= sz.maxX && lz >= sz.minZ && lz <= sz.maxZ) {
        const t = THREE.MathUtils.clamp((lz - sz.startZ) / (sz.endZ - sz.startZ), 0, 1);
        return sz.startY + (sz.endY - sz.startY) * t;
      }
    }
    // Keep player on 2nd floor when already upstairs
    if (currentFootY > 1.8) {
      return b.upperFloorY;
    }
  }
  return 0.08;
}

function isBlocked(nx, nz) {
  if (Math.abs(nx) > 54 || Math.abs(nz) > 46) return true;
  // Plaza center tree
  if (Math.hypot(nx, nz) < 1.35) return true;

  const isUpstairs = (playerPos.y - 1.65) > 2.0;

  for (const b of buildings) {
    const dx = nx - b.x;
    const dz = nz - b.z;
    // Quick radius reject
    if (dx * dx + dz * dz > (b.halfW + b.halfD + 1.5) ** 2) continue;
    const { lx, lz } = worldToLocal(b, nx, nz);
    for (const c of b.colliders) {
      if (!c.enabled) continue;
      if (c.floor === 'up' && !isUpstairs) continue;
      if (c.floor === 'down' && isUpstairs) continue;
      if (
        lx > c.minX - PLAYER_RADIUS &&
        lx < c.maxX + PLAYER_RADIUS &&
        lz > c.minZ - PLAYER_RADIUS &&
        lz < c.maxZ + PLAYER_RADIUS
      ) {
        return true;
      }
    }
  }
  return false;
}

function getCurrentLocationLabel() {
  for (const b of buildings) {
    const { lx, lz } = worldToLocal(b, playerPos.x, playerPos.z);
    if (Math.abs(lx) < b.halfW - 0.1 && Math.abs(lz) < b.halfD - 0.1) {
      const fl = b.isTwoStory && (playerPos.y - 1.65) > 1.8 ? ' • 2F' : '';
      return `Inside • ${b.name}${fl}`;
    }
  }
  if (Math.hypot(playerPos.x, playerPos.z) < 7.5) return 'Outdoor • Town Square';
  if (Math.abs(playerPos.z) < 6.8) return 'Outdoor • Main Street';
  if (Math.abs(playerPos.x) < 6.8) return 'Outdoor • Evergreen Ave';
  return 'Outdoor • Snowy Neighborhood';
}

function renderMinimap() {
  if (!mapCtx || !mapWrapEl || mapWrapEl.classList.contains('hidden')) return;
  const cw = mapCanvas.width;
  const ch = mapCanvas.height;
  const scaleX = cw / 112;
  const scaleZ = ch / 94;
  const toX = (wx) => cw / 2 + wx * scaleX;
  const toY = (wz) => ch / 2 + wz * scaleZ;

  mapCtx.clearRect(0, 0, cw, ch);
  mapCtx.fillStyle = '#0f1b2d';
  mapCtx.fillRect(0, 0, cw, ch);

  // Streets
  mapCtx.fillStyle = '#2b3a4f';
  mapCtx.fillRect(toX(-55), toY(-4.5), 110 * scaleX, 9 * scaleZ);
  mapCtx.fillRect(toX(-4.5), toY(-46), 9 * scaleX, 92 * scaleZ);

  // Town Square
  mapCtx.fillStyle = '#475569';
  mapCtx.beginPath();
  mapCtx.arc(toX(0), toY(0), 3.4 * scaleX, 0, Math.PI * 2);
  mapCtx.fill();

  // Buildings
  for (const b of buildings) {
    mapCtx.save();
    mapCtx.translate(toX(b.x), toY(b.z));
    mapCtx.rotate(-b.rotY);
    mapCtx.fillStyle = b.type === 'shop' ? '#0f766e' : b.isTwoStory ? '#4f46e5' : '#334155';
    mapCtx.strokeStyle = 'rgba(255,255,255,0.28)';
    mapCtx.lineWidth = 1;
    mapCtx.fillRect(-b.halfW * scaleX, -b.halfD * scaleZ, b.halfW * 2 * scaleX, b.halfD * 2 * scaleZ);
    mapCtx.strokeRect(-b.halfW * scaleX, -b.halfD * scaleZ, b.halfW * 2 * scaleX, b.halfD * 2 * scaleZ);
    mapCtx.restore();
  }

  // Uncollected Cosmic Orbs (bright pulsing purple/gold dots)
  for (const orb of orbs) {
    if (orb.collected) continue;
    const ox = toX(orb.worldX);
    const oy = toY(orb.worldZ);
    mapCtx.fillStyle = 'rgba(192, 132, 252, 0.35)';
    mapCtx.beginPath();
    mapCtx.arc(ox, oy, 5.2, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.fillStyle = orb.baseY > 3.0 ? '#fde047' : '#d8b4fe';
    mapCtx.beginPath();
    mapCtx.arc(ox, oy, 2.8, 0, Math.PI * 2);
    mapCtx.fill();
  }

  // Active Portal
  if (activePortal) {
    mapCtx.strokeStyle = '#38bdf8';
    mapCtx.lineWidth = 2;
    mapCtx.beginPath();
    mapCtx.arc(toX(activePortal.x), toY(activePortal.z), 6.5, 0, Math.PI * 2);
    mapCtx.stroke();
  }

  // Enemies
  mapCtx.fillStyle = '#ef4444';
  for (const e of enemies) {
    if (!e.alive) continue;
    mapCtx.beginPath();
    mapCtx.arc(toX(e.x), toY(e.z), 2.4, 0, Math.PI * 2);
    mapCtx.fill();
  }

  // Player arrow
  const px = toX(playerPos.x);
  const py = toY(playerPos.z);
  mapCtx.save();
  mapCtx.translate(px, py);
  mapCtx.rotate(-yaw);
  mapCtx.fillStyle = '#34d399';
  mapCtx.beginPath();
  mapCtx.moveTo(0, -5.5);
  mapCtx.lineTo(4, 4.5);
  mapCtx.lineTo(-4, 4.5);
  mapCtx.closePath();
  mapCtx.fill();
  mapCtx.restore();
}

function findNearestDoor() {
  let best = null;
  let bestDist2 = 3.5 * 3.5;
  for (const d of doors) {
    const dx = playerPos.x - d.wx;
    const dz = playerPos.z - d.wz;
    const dist2 = dx * dx + dz * dz;
    if (dist2 < bestDist2) {
      bestDist2 = dist2;
      best = d;
    }
  }
  return best;
}

// ---------- Controls & Events ----------
if (detailSelectEl) {
  detailSelectEl.addEventListener('change', (e) => {
    selectedDetail = e.target.value;
    buildVillage(currentSeed);
  });
}

if (bgSelectEl) {
  bgSelectEl.addEventListener('change', (e) => {
    selectedBgChoice = e.target.value;
    applyPerimeterBackground(currentSeed);
  });
}

let mouseLookActive = false;

function engageMouseLook(clientX, clientY) {
  mouseLookActive = true;
  if (typeof clientX === 'number') lastMouseX = clientX;
  if (typeof clientY === 'number') lastMouseY = clientY;
  if (renderer.domElement.requestPointerLock) {
    try {
      const res = renderer.domElement.requestPointerLock();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {
      // Non-pointer-lock free mouse-look fallback stays active
    }
  }
}

enterBtn.addEventListener('click', () => {
  overlayEl.classList.add('hidden');
  engageMouseLook();
  showStageBanner(stageNum);
});

if (retryBtn) {
  retryBtn.addEventListener('click', () => {
    lives = 4;
    invincibilityTimer = 0;
    isGameOver = false;
    snowballAmmo = 0;
    stageNum = 1;
    totalOrbsCollectedRun = 0;
    if (damageVignetteEl) damageVignetteEl.classList.remove('pulsing');
    if (gameOverEl) gameOverEl.classList.add('hidden');
    updateHeartsUI();
    updateAmmoUI();
    currentSeed = Math.floor(Math.random() * 900000) + 100000;
    buildVillage(currentSeed);
    engageMouseLook();
    showStageBanner(stageNum);
  });
}

newBtn.addEventListener('click', () => {
  stageNum = 1;
  lives = 4;
  snowballAmmo = 0;
  isGameOver = false;
  invincibilityTimer = 0;
  if (damageVignetteEl) damageVignetteEl.classList.remove('pulsing');
  if (gameOverEl) gameOverEl.classList.add('hidden');
  updateHeartsUI();
  updateAmmoUI();
  currentSeed = Math.floor(Math.random() * 900000) + 100000;
  buildVillage(currentSeed);
  showStageBanner(stageNum);
});

document.addEventListener('pointerlockchange', () => {
  isLocked = document.pointerLockElement === renderer.domElement;
  if (isLocked) {
    mouseLookActive = true;
    overlayEl.classList.add('hidden');
  } else {
    mouseLookActive = false;
  }
});

renderer.domElement.addEventListener('click', (e) => {
  if (isGameOver || !overlayEl.classList.contains('hidden')) return;
  if (isLocked || mouseLookActive) {
    throwSnowball();
  } else {
    engageMouseLook(e.clientX, e.clientY);
  }
});

renderer.domElement.addEventListener('mousedown', (e) => {
  isDragging = true;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});
window.addEventListener('mouseup', () => {
  isDragging = false;
});
window.addEventListener('mousemove', (e) => {
  const sens = 0.0024;
  if (isLocked) {
    yaw -= e.movementX * sens;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * sens, -1.25, 1.25);
  } else if (mouseLookActive) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    // Ignore huge jump when first entering mouseLookActive without initial coordinates
    if (Math.abs(dx) < 250 && Math.abs(dy) < 250) {
      yaw -= dx * sens * 1.4;
      pitch = THREE.MathUtils.clamp(pitch - dy * sens * 1.4, -1.25, 1.25);
    }
  } else if (isDragging) {
    yaw -= (e.clientX - lastMouseX) * sens * 1.4;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - lastMouseY) * sens * 1.4, -1.25, 1.25);
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    if (nearbyDoor) {
      nearbyDoor.open = !nearbyDoor.open;
    }
  }
  if (e.code === 'KeyF' && !isGameOver && overlayEl.classList.contains('hidden')) {
    throwSnowball();
  }
  if (e.code === 'KeyM' && mapWrapEl) {
    mapWrapEl.classList.toggle('hidden');
  }
  if (e.code === 'Escape') {
    if (isLocked && document.exitPointerLock) {
      document.exitPointerLock();
    } else if (mouseLookActive) {
      mouseLookActive = false;
    } else {
      overlayEl.classList.toggle('hidden');
    }
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// A key released in another window won't send us a keyup event.
window.addEventListener('blur', () => {
  for (const code of Object.keys(keys)) keys[code] = false;
});

if (mapBtn && mapWrapEl) {
  mapBtn.addEventListener('click', () => {
    mapWrapEl.classList.toggle('hidden');
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Build Initial Village & Loop ----------
buildVillage(currentSeed);

const clock = new THREE.Clock();
let frameCount = 0;
let fpsAccum = 0;
const _tmpVec = new THREE.Vector3();
let lastPromptState = null;
let lastLocationLabel = '';

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.08);
  const elapsed = clock.elapsedTime;

  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    fpsEl.textContent = `${Math.round(frameCount / fpsAccum)} FPS`;
    frameCount = 0;
    fpsAccum = 0;
  }

  // Invincibility timer & red vignette pulse
  if (invincibilityTimer > 0) {
    invincibilityTimer = Math.max(0, invincibilityTimer - dt);
    if (invincibilityTimer === 0 && damageVignetteEl) {
      damageVignetteEl.classList.remove('pulsing');
    }
  }

  // First-person movement (frozen during Game Over)
  const forward = isGameOver ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const strafe = isGameOver ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 8.2 : 4.6) * dt;

  let moving = false;
  if (forward !== 0 || strafe !== 0) {
    const len = Math.hypot(forward, strafe);
    const nf = forward / len;
    const ns = strafe / len;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const dx = (-sinY * nf + cosY * ns) * speed;
    const dz = (-cosY * nf - sinY * ns) * speed;
    if (!isBlocked(playerPos.x + dx, playerPos.z)) playerPos.x += dx;
    if (!isBlocked(playerPos.x, playerPos.z + dz)) playerPos.z += dz;
    moving = true;
  }

  bobPhase = moving ? bobPhase + dt * (keys.ShiftLeft || keys.ShiftRight ? 13 : 9.5) : bobPhase;
  const targetFloorY = getFloorHeightAt(playerPos.x, playerPos.z, playerPos.y - 1.65);
  playerPos.y = THREE.MathUtils.lerp(playerPos.y, targetFloorY + 1.65, Math.min(1, dt * 16));
  camera.position.set(playerPos.x, playerPos.y + (moving ? Math.sin(bobPhase) * 0.045 : 0), playerPos.z);
  camera.rotation.set(pitch, yaw, 0);

  // Smooth door animations
  for (const d of doors) {
    const target = d.open ? 1 : 0;
    if (Math.abs(d.openFactor - target) > 0.005) {
      d.openFactor += (target - d.openFactor) * Math.min(1, dt * 7.5);
      d.pivot.rotation.y = d.openFactor * Math.PI * 0.52;
      d.collider.enabled = d.openFactor < 0.52;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  // Nearest door prompt
  nearbyDoor = findNearestDoor();
  const promptState = nearbyDoor ? (nearbyDoor.open ? 'close' : 'open') : '';
  if (promptState !== lastPromptState) {
    lastPromptState = promptState;
    if (nearbyDoor) {
      promptEl.innerHTML = `Press <kbd>Space</kbd> to ${promptState} door`;
      promptEl.classList.add('visible');
    } else {
      promptEl.classList.remove('visible');
    }
  }

  // Location label (DOM only touched when it changes)
  const locLabel = getCurrentLocationLabel();
  if (locLabel !== lastLocationLabel) {
    lastLocationLabel = locLabel;
    locationEl.textContent = locLabel;
  }

  // Dynamic pooled interior lights attached to nearest building
  let nearestB = null;
  let nearestDistSq = Infinity;
  for (const b of buildings) {
    const dSq = (playerPos.x - b.x) ** 2 + (playerPos.z - b.z) ** 2;
    if (dSq < nearestDistSq) {
      nearestDistSq = dSq;
      nearestB = b;
    }
  }
  for (let i = 0; i < warmLightPool.length; i++) {
    const pl = warmLightPool[i];
    if (nearestB && i < nearestB.interiorLights.length) {
      const lLocal = nearestB.interiorLights[i];
      const cos = Math.cos(nearestB.rotY);
      const sin = Math.sin(nearestB.rotY);
      _tmpVec.set(
        nearestB.x + (lLocal.x * cos + lLocal.z * sin),
        lLocal.y,
        nearestB.z + (-lLocal.x * sin + lLocal.z * cos)
      );
      pl.position.copy(_tmpVec);
      pl.intensity = 2.6;
    } else if (i === POOL_LIGHT_COUNT - 1) {
      // One subtle warm plaza glow around the central square tree
      pl.position.set(0, 3.8, 0);
      pl.intensity = 2.2;
    } else {
      pl.intensity = 0;
    }
  }

  // Build at most one pending Christmas tree per frame (nearest first)
  processTreeQueue();

  // Only animate (and draw) trees near the player
  for (const te of treeUpdaters) {
    const tdx = playerPos.x - te.wx;
    const tdz = playerPos.z - te.wz;
    const near = tdx * tdx + tdz * tdz < te.range2;
    if (te.group.visible !== near) te.group.visible = near;
    if (near) te.tree.update(elapsed, dt);
  }

  // Animate fireplace flames inside nearby houses
  for (const fp of fireplaceUpdaters) {
    const fdx = playerPos.x - fp.wx;
    const fdz = playerPos.z - fp.wz;
    const near = fdx * fdx + fdz * fdz < 676;
    if (fp.fire.group.visible !== near) fp.fire.group.visible = near;
    if (near) fp.fire.update(elapsed, dt);
  }

  // Animate background (e.g. ocean waves)
  if (bgUpdater && bgUpdater.update) {
    bgUpdater.update(elapsed, dt);
  }

  // Animate & collect floating Cosmic Orbs
  for (const orb of orbs) {
    if (orb.collected) continue;
    const odx = playerPos.x - orb.worldX;
    const odz = playerPos.z - orb.worldZ;
    const od2 = odx * odx + odz * odz;
    if (od2 < 2025) orb.update(elapsed);
    if (!isGameOver && od2 < 2.4025 && Math.abs(playerPos.y - orb.baseY) < 2.2) {
      orb.collected = true;
      orb.group.visible = false;
      orbsFound++;
      totalOrbsCollectedRun++;
      if (orbCountEl) orbCountEl.textContent = String(orbsFound);
      const allFound = orbsFound >= orbs.length;
      playOrbCollectChime(allFound);
      if (allFound) {
        spawnPortal();
      } else {
        showOrbToast(`✨ Found a Cosmic Orb! (${orbsFound} / ${orbs.length})`);
      }
    }
  }

  // Animate swirling portal & advance to next stage on entry
  if (activePortal) {
    activePortal.outerRing.rotation.z = elapsed * 1.4;
    activePortal.swirlMat.uniforms.uTime.value = elapsed;
    if (!isGameOver && Math.hypot(playerPos.x - activePortal.x, playerPos.z - activePortal.z) < 2.1) {
      stageNum++;
      currentSeed = Math.floor(Math.random() * 900000) + 100000;
      buildVillage(currentSeed);
      showStageBanner(stageNum);
    }
  }

  // Animate & collect glowing Snowball pickups
  for (const sp of snowballPickups) {
    if (sp.collected) continue;
    sp.mesh.position.y = sp.baseY + Math.sin(elapsed * 2.8 + sp.phase) * 0.1;
    if (!isGameOver && (playerPos.x - sp.x) ** 2 + (playerPos.z - sp.z) ** 2 < 2.25) {
      sp.collected = true;
      sp.mesh.visible = false;
      snowballAmmo++;
      updateAmmoUI();
      playGameSfx('pickup');
    }
  }

  // Update thrown snowball projectiles & enemy hits
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.vy -= 9.5 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    let remove = p.life <= 0 || p.mesh.position.y < 0.05;
    if (!remove) {
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(p.mesh.position.x - e.x, p.mesh.position.z - e.z);
        if (d < e.radius + 0.3 && Math.abs(p.mesh.position.y - e.hitHeight) < 1.2) {
          e.hp--;
          e.hitFlash = 0.2;
          playGameSfx('hit');
          if (e.hp <= 0) {
            e.alive = false;
            e.group.visible = false;
          }
          remove = true;
          break;
        }
      }
    }
    if (remove) {
      villageGroup.remove(p.mesh);
      projectiles.splice(i, 1);
    }
  }

  // Update enemies (Evil Robots wander & bounce; Evil Snowmen chase within range)
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) {
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.group.scale.setScalar(1 + e.hitFlash * 0.45);
    } else if (e.group.scale.x !== 1) {
      e.group.scale.setScalar(1);
    }

    const toPlayerX = playerPos.x - e.x;
    const toPlayerZ = playerPos.z - e.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

    let moveSpeed = e.speed;
    if (e.kind === 'snowman' && distToPlayer < 14 && distToPlayer > 0.1 && !isGameOver) {
      e.vx = toPlayerX / distToPlayer;
      e.vz = toPlayerZ / distToPlayer;
      moveSpeed = e.chaseSpeed;
    } else {
      e.dirTimer -= dt;
      if (e.dirTimer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        e.vx = Math.cos(ang);
        e.vz = Math.sin(ang);
        e.dirTimer = 2.0 + Math.random() * 2.5;
      }
    }

    const nx = e.x + e.vx * moveSpeed * dt;
    const nz = e.z + e.vz * moveSpeed * dt;
    if (isEnemyBlocked(nx, nz)) {
      const ang = Math.random() * Math.PI * 2;
      e.vx = Math.cos(ang);
      e.vz = Math.sin(ang);
      e.dirTimer = 1.5 + Math.random() * 2.0;
    } else {
      e.x = nx;
      e.z = nz;
      e.group.position.set(e.x, 0, e.z);
      e.group.rotation.y = Math.atan2(e.vx, e.vz);
    }

    if (!isGameOver && playerPos.y < 3.0 && distToPlayer < e.radius + PLAYER_RADIUS + 0.25) {
      damagePlayer();
    }
  }

  // Falling snow or rain
  if (snowPoints.visible) {
    const sArr = snowGeo.attributes.position.array;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const yi = i * 3 + 1;
      let y = sArr[yi] - snowSpeeds[i] * dt;
      if (y < 0) y = 20;
      sArr[yi] = y;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }
  if (rainLines.visible) {
    const rArr = rainGeo.attributes.position.array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const i6 = i * 6;
      let y = rArr[i6 + 1] - rainSpeeds[i] * dt;
      if (y < 0) y = 22;
      rArr[i6 + 1] = y;
      rArr[i6 + 4] = y - 0.55;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  renderMinimap();
  renderer.render(scene, camera);
}

animate();
