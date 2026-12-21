import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { generateChristmasTree, DETAIL_LEVELS } from './treeGenerator.js';
import { generateChristmasLights } from './lightsGenerator.js';
import {
  createTreeTopper,
  generateOrnaments,
  generateGarland,
  createTreeSkirt,
  generatePresents,
} from './decorationsGenerator.js';
import { createTrainSet } from './trainGenerator.js';
import { createTreeFire } from './fireEffect.js';
import { generateChristmasVillage } from './villageGenerator.js';
import {
  generateMountainVista,
  generateForestEscape,
  generateCozyLivingRoom,
  generateCozyLivingRoom2,
  generateWaffleDomicile,
  generateGradientBackground,
} from './backgroundGenerator.js';
import { DEFAULTS } from './defaults.js';
import { getRandomGiftName } from './gifts.js';

// Application State (initialized from js/defaults.js)
const state = {
  ...DEFAULTS,
  multiColors: [...DEFAULTS.multiColors],
};

const container = document.getElementById('canvas-container');

// Renderer
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, DETAIL_LEVELS[state.detail].pixelRatioCap));
renderer.shadowMap.enabled = state.shadowsEnabled;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color('#090e1a');
scene.fog = new THREE.FogExp2('#090e1a', 0.032);

// Camera
const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  220
);
camera.position.set(0, 3.3, 8.2);

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.85, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.2;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.495;
controls.autoRotate = state.autoRotate;
controls.autoRotateSpeed = 0.85;
controls.update();

// Post-processing (Bloom)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.36,
  0.34,
  0.96
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Lighting
const hemiLight = new THREE.HemisphereLight('#b8d4ff', '#1b2230', 0.45);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight('#fff5e4', 1.15);
keyLight.position.set(5, 9, 6);
keyLight.castShadow = state.shadowsEnabled;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 25;
const d = 4.5;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = 7;
keyLight.shadow.camera.bottom = -1;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#6da8ff', 0.35);
rimLight.position.set(-5, 6, -5);
scene.add(rimLight);

function updateRoomLighting(val) {
  const t = val / 100;
  hemiLight.intensity = THREE.MathUtils.lerp(0.22, 1.15, t);
  keyLight.intensity = THREE.MathUtils.lerp(0.55, 2.1, t);
  rimLight.intensity = THREE.MathUtils.lerp(0.2, 0.7, t);

  const darkBg = new THREE.Color('#060913');
  const dayBg = new THREE.Color('#1d283a');
  const bg = darkBg.lerp(dayBg, t);
  scene.background.copy(bg);
  scene.fog.color.copy(bg);

  const label = document.getElementById('room-light-val');
  if (val <= 15) label.textContent = 'Midnight';
  else if (val <= 40) label.textContent = 'Cozy Evening';
  else if (val <= 75) label.textContent = 'Soft Indoor';
  else label.textContent = 'Bright Studio';
}
updateRoomLighting(state.roomLight);

// Studio Floor & Brass Stand
let studioFloorMesh = null;
function createBaseEnvironment() {
  const envGroup = new THREE.Group();

  const floorGeo = new THREE.CircleGeometry(18, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.88,
    metalness: 0.08,
  });
  studioFloorMesh = new THREE.Mesh(floorGeo, floorMat);
  studioFloorMesh.rotation.x = -Math.PI / 2;
  studioFloorMesh.receiveShadow = true;
  envGroup.add(studioFloorMesh);

  const standGeo = new THREE.CylinderGeometry(0.2, 0.28, 0.24, 16);
  const standMat = new THREE.MeshStandardMaterial({
    color: '#b45309',
    roughness: 0.4,
    metalness: 0.75,
  });
  const stand = new THREE.Mesh(standGeo, standMat);
  stand.position.y = 0.14;
  stand.castShadow = true;
  stand.receiveShadow = true;
  envGroup.add(stand);

  scene.add(envGroup);
}
createBaseEnvironment();

// Gentle Snow Particles
const SNOW_COUNT = 450;
const snowPositions = new Float32Array(SNOW_COUNT * 3);
const snowSpeeds = new Float32Array(SNOW_COUNT);
for (let i = 0; i < SNOW_COUNT; i++) {
  snowPositions[i * 3] = (Math.random() - 0.5) * 16;
  snowPositions[i * 3 + 1] = Math.random() * 9;
  snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 16;
  snowSpeeds[i] = 0.35 + Math.random() * 0.55;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
const snowMat = new THREE.PointsMaterial({
  color: '#e2e8f0',
  size: 0.045,
  transparent: true,
  opacity: 0.65,
  depthWrite: false,
});
const snowPoints = new THREE.Points(snowGeo, snowMat);
snowPoints.visible = state.snowEnabled;
scene.add(snowPoints);

// Dynamic Scene Objects
let currentTree = null;
let currentLights = null;
let currentTopper = null;
let currentOrnaments = null;
let currentGarland = null;
let currentSkirt = null;
let currentPresents = null;
let currentTrain = null;
let currentFire = null;
let currentVillage = null;
let currentBackground = null;

function disposeMaterial(m) {
  if (!m) return;
  const texKeys = ['map', 'emissiveMap', 'roughnessMap', 'normalMap', 'alphaMap'];
  for (const k of texKeys) {
    const tex = m[k];
    if (tex && (!tex.userData || !tex.userData.shared)) {
      tex.dispose();
    }
  }
  m.dispose();
}

function disposeObject(obj) {
  if (!obj) return;
  scene.remove(obj);
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
      else disposeMaterial(o.material);
    }
  });
}

function rebuildLights() {
  if (!currentTree) return;
  if (currentLights) {
    scene.remove(currentLights.group);
    currentLights.dispose();
    currentLights = null;
  }
  if (state.lightsEnabled) {
    currentLights = generateChristmasLights({
      treeMetadata: currentTree.metadata,
      lightType: state.lightType,
      palette: state.lightPalette,
      density: state.lightDensity,
      seed: state.seed,
      detail: state.detail,
      advancedLighting: state.advancedLighting,
    });
    scene.add(currentLights.group);
  }
}

function applyAdvancedLighting() {
  // Never flood the scene with uniform RoomEnvironment ambient; keep deep shadows so local point lights pop!
  scene.environment = null;
  renderer.toneMappingExposure = 1.05;

  // Give tree needles & surrounding surfaces subtle satin sheen so point lights reflect without harsh bloom blobs
  if (currentTree) {
    currentTree.group.traverse((obj) => {
      if (obj.isMesh && obj.material && typeof obj.material.roughness === 'number') {
        if (obj.material.userData.baseRoughness === undefined) {
          obj.material.userData.baseRoughness = obj.material.roughness;
        }
        obj.material.roughness = state.advancedLighting
          ? Math.min(obj.material.userData.baseRoughness, 0.48)
          : obj.material.userData.baseRoughness;
        obj.material.needsUpdate = true;
      }
    });
  }
  if (studioFloorMesh && studioFloorMesh.material) {
    if (studioFloorMesh.material.userData.baseRoughness === undefined) {
      studioFloorMesh.material.userData.baseRoughness = studioFloorMesh.material.roughness;
    }
    studioFloorMesh.material.roughness = state.advancedLighting
      ? 0.36
      : studioFloorMesh.material.userData.baseRoughness;
  }
}

function rebuildTopper() {
  if (!currentTree) return;
  disposeObject(currentTopper);
  currentTopper = createTreeTopper(
    state.topperType,
    currentTree.metadata.leaderTop,
    currentTree.metadata
  );
  if (currentTopper) {
    if (currentTopper.userData.setGlowIntensity) {
      currentTopper.userData.setGlowIntensity(state.topperGlow / 100);
    }
    scene.add(currentTopper);
  }
}

function rebuildOrnaments() {
  if (!currentTree) return;
  disposeObject(currentOrnaments);
  currentOrnaments = generateOrnaments({
    treeMetadata: currentTree.metadata,
    glassBalls: state.ornBalls,
    candyCanes: state.ornCanes,
    ribbons: state.ornRibbons,
    snowflakes: state.ornSnowflakes,
    letters: state.ornLetters,
    cosmicOrbs: state.ornCosmic,
    portraits: state.ornPortraits,
    teardrops: state.ornTeardrops,
    seed: state.seed,
    detail: state.detail,
    castShadow: state.shadowsEnabled,
  });
  scene.add(currentOrnaments);
}

function rebuildGarland() {
  if (!currentTree) return;
  disposeObject(currentGarland);
  currentGarland = generateGarland({
    treeMetadata: currentTree.metadata,
    style: state.garlandStyle,
    detail: state.detail,
  });
  scene.add(currentGarland);
}

function rebuildDecorations() {
  if (!currentTree) return;
  rebuildTopper();
  rebuildOrnaments();
  rebuildGarland();
}

function rebuildSkirt() {
  disposeObject(currentSkirt);
  currentSkirt = createTreeSkirt(state.skirtStyle);
  scene.add(currentSkirt);
}

function rebuildPresents(fadeInPresents = false) {
  disposeObject(currentPresents);
  currentPresents = null;
  if (state.presentsEnabled) {
    currentPresents = generatePresents({
      seed: state.presentsSeed,
      castShadow: state.shadowsEnabled,
      fadeIn: fadeInPresents,
    });
    currentPresents.userData.onAllOpened = () => {
      state.presentsSeed = Math.floor(Math.random() * 1000000);
      rebuildPresents(true);
    };
    scene.add(currentPresents);
  }
}

function rebuildSkirtAndPresents(fadeInPresents = false) {
  rebuildSkirt();
  rebuildPresents(fadeInPresents);
}

function rebuildTrain() {
  if (currentTrain) {
    scene.remove(currentTrain.group);
    currentTrain.dispose();
    currentTrain = null;
  }
  if (state.trainEnabled) {
    currentTrain = createTrainSet({
      radius: 2.08,
      seed: state.trainSeed,
      castShadow: state.shadowsEnabled,
    });
    scene.add(currentTrain.group);
  }
}

function rebuildFire() {
  if (currentFire) {
    scene.remove(currentFire.group);
    currentFire.dispose();
    currentFire = null;
  }
  if (state.fireEnabled && currentTree) {
    currentFire = createTreeFire({
      treeMetadata: currentTree.metadata,
      detail: state.detail,
      extinguished: state.topperType === 'waterfall',
    });
    scene.add(currentFire.group);
  }
}

function rebuildVillage() {
  if (currentVillage) {
    scene.remove(currentVillage.group);
    currentVillage.dispose();
    currentVillage = null;
  }
  if (state.villageEnabled) {
    currentVillage = generateChristmasVillage({
      shelfHeight: state.villageHeight,
      innerRadius: state.villageDistance,
      widthPreset: state.villageWidth,
      surface: state.villageSurface,
      buildingTheme: state.villageBuildingTheme,
      treeTheme: state.villageTreeTheme,
      lightTheme: state.villageLightTheme,
      showHouses: state.villageHouses,
      showTwoStory: state.villageTwoStory,
      showShops: state.villageShops,
      showFountains: state.villageFountains,
      showTrees: state.villageTrees,
      showLamps: state.villageLamps,
      showTrain: state.villageTrain,
      showTunnel: state.villageTunnel,
      showCoaster: state.villageCoaster,
      coasterElements: {
        hills: state.coasterHills,
        loops: state.coasterLoops,
        corkscrews: state.coasterCorkscrews,
        turns: state.coasterTurns,
        helix: state.coasterHelix,
      },
      seed: state.villageSeed,
      detail: state.detail,
      castShadow: state.shadowsEnabled,
    });
    scene.add(currentVillage.group);
  }
}

function rebuildTree() {
  if (currentTree) {
    scene.remove(currentTree.group);
    currentTree.dispose();
    currentTree = null;
  }

  const det = DETAIL_LEVELS[state.detail];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, det.pixelRatioCap));
  renderer.shadowMap.enabled = state.shadowsEnabled;
  keyLight.castShadow = state.shadowsEnabled;
  if (keyLight.shadow.mapSize.width !== det.shadowMapSize) {
    keyLight.shadow.mapSize.set(det.shadowMapSize, det.shadowMapSize);
    if (keyLight.shadow.map) {
      keyLight.shadow.map.dispose();
      keyLight.shadow.map = null;
    }
  }

  currentTree = generateChristmasTree({
    species: state.species,
    colorPreset: state.colorPreset,
    multiColors: state.multiColors,
    detail: state.detail,
    seed: state.seed,
    castShadow: state.shadowsEnabled,
  });
  scene.add(currentTree.group);

  document.getElementById('instance-display').textContent =
    `${currentTree.stats.needleCount.toLocaleString()} needles`;

  rebuildLights();
  rebuildDecorations();
  rebuildSkirtAndPresents();
  rebuildTrain();
  rebuildFire();
  rebuildVillage();
  rebuildBackground();
  applyAdvancedLighting();
}

function rebuildBackground() {
  if (currentBackground) {
    scene.remove(currentBackground.group);
    currentBackground.dispose();
    currentBackground = null;
  }

  if (studioFloorMesh) {
    studioFloorMesh.visible = state.backgroundType === 'default';
  }

  if (
    state.backgroundType === 'mountain-vista' ||
    state.backgroundType === 'forest-escape' ||
    state.backgroundType === 'cozy-room' ||
    state.backgroundType === 'cozy-room-2' ||
    state.backgroundType === 'waffle-domicile'
  ) {
    if (state.backgroundType === 'mountain-vista') {
      currentBackground = generateMountainVista({
        seed: state.backgroundSeed,
        timeOfDay: state.backgroundTimeOfDay,
        weather: state.backgroundWeather,
        detail: state.detail,
        distance: state.backgroundDistance,
      });
    } else if (state.backgroundType === 'forest-escape') {
      currentBackground = generateForestEscape({
        seed: state.backgroundSeed,
        forestStyle: state.forestStyle,
        timeOfDay: state.backgroundTimeOfDay,
        weather: state.backgroundWeather,
        detail: state.detail,
        distance: state.backgroundDistance,
        showRocks: state.forestRocks,
        showLogs: state.forestLogs,
        showStumps: state.forestStumps,
        showFerns: state.forestFerns,
        showSunbeams: state.forestSunbeams,
      });
    } else if (state.backgroundType === 'cozy-room') {
      currentBackground = generateCozyLivingRoom({
        seed: state.backgroundSeed,
        distance: state.backgroundDistance,
        timeOfDay: state.backgroundTimeOfDay,
        weather: state.backgroundWeather,
        detail: state.detail,
        showFireplace: state.roomFireplace,
        showFurniture: state.roomFurniture,
        showBookshelves: state.roomBookshelves,
        showWindow: state.roomWindow,
        showLamps: state.roomLamps,
        showTwoStory: state.roomTwoStory,
        showDog: state.roomDog,
        showPlant: state.roomPlant,
        outsideMountains: state.roomOutsideMountains,
        outsideTrees: state.roomOutsideTrees,
      });
    } else if (state.backgroundType === 'cozy-room-2') {
      currentBackground = generateCozyLivingRoom2({
        seed: state.backgroundSeed,
        distance: state.backgroundDistance,
        timeOfDay: state.backgroundTimeOfDay,
        weather: state.backgroundWeather,
        detail: state.detail,
        showFireplace: state.roomFireplace,
        showFurniture: state.roomFurniture,
        showBookshelves: state.roomBookshelves,
        showWindow: state.roomWindow,
        showLamps: state.roomLamps,
        showTwoStory: state.roomTwoStory,
        showPlant: state.roomPlant,
        outsideMountains: state.roomOutsideMountains,
        outsideTrees: state.roomOutsideTrees,
      });
    } else {
      currentBackground = generateWaffleDomicile({
        seed: state.backgroundSeed,
        distance: state.backgroundDistance,
        timeOfDay: state.backgroundTimeOfDay,
        weather: state.backgroundWeather,
        detail: state.detail,
        outsideMountains: state.roomOutsideMountains,
        outsideTrees: state.roomOutsideTrees,
      });
    }
    scene.add(currentBackground.group);

    if (currentBackground.lighting) {
      const l = currentBackground.lighting;
      hemiLight.color.set(l.hemiSky);
      hemiLight.groundColor.set(l.hemiGround);
      hemiLight.intensity = l.hemiInt;
      keyLight.color.set(l.keyColor);
      keyLight.intensity = l.keyInt;
    }
    scene.fog.color.copy(currentBackground.fogColor);
    scene.fog.density = currentBackground.fogDensity;
  } else if (state.backgroundType === 'gradient') {
    currentBackground = generateGradientBackground(
      state.backgroundGradient,
      state.backgroundGradientSurface
    );
    scene.add(currentBackground.group);
    hemiLight.color.set('#b8d4ff');
    hemiLight.groundColor.set('#1b2230');
    keyLight.color.set('#fff5e4');
    updateRoomLighting(state.roomLight);
    scene.fog.color.copy(currentBackground.fogColor);
    scene.fog.density = currentBackground.fogDensity;
  } else {
    hemiLight.color.set('#b8d4ff');
    hemiLight.groundColor.set('#1b2230');
    keyLight.color.set('#fff5e4');
    scene.fog.density = 0.032;
    updateRoomLighting(state.roomLight);
  }
}

function syncUIFromDefaults() {
  const setSeg = (id, attr, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.querySelectorAll('button').forEach((b) =>
      b.classList.toggle('active', b.dataset[attr] === val)
    );
  };
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = String(val);
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setSeg('species-selector', 'species', state.species);
  setSeg('color-selector', 'color', state.colorPreset);
  setSeg('light-type-selector', 'lightType', state.lightType);
  setSeg('detail-preset-selector', 'detail', state.detail);
  setSeg('village-width-selector', 'villageWidth', state.villageWidth);
  setVal('bg-type-selector', state.backgroundType);

  setVal('bg-distance', state.backgroundDistance);
  const bgDistVal = document.getElementById('bg-distance-val');
  if (bgDistVal) bgDistVal.textContent = `${state.backgroundDistance} m`;
  setVal('bg-time-of-day', state.backgroundTimeOfDay);
  setVal('bg-weather', state.backgroundWeather);
  setVal('bg-gradient-preset', state.backgroundGradient);
  setVal('bg-gradient-surface', state.backgroundGradientSurface);
  setVal('bg-forest-style', state.forestStyle);
  setChk('bg-forest-rocks', state.forestRocks);
  setChk('bg-forest-logs', state.forestLogs);
  setChk('bg-forest-stumps', state.forestStumps);
  setChk('bg-forest-ferns', state.forestFerns);
  setChk('bg-forest-sunbeams', state.forestSunbeams);
  setChk('bg-room-fireplace', state.roomFireplace);
  setChk('bg-room-furniture', state.roomFurniture);
  setChk('bg-room-bookshelves', state.roomBookshelves);
  setChk('bg-room-window', state.roomWindow);
  setChk('bg-room-lamps', state.roomLamps);
  setChk('bg-room-two-story', state.roomTwoStory);
  setChk('bg-room-dog', state.roomDog);
  setChk('bg-room-plant', state.roomPlant);
  setChk('bg-room-outside-mountains', state.roomOutsideMountains);
  setChk('bg-room-outside-trees', state.roomOutsideTrees);

  updateBackgroundOptionsUI(state.backgroundType);

  setVal('topper-select', state.topperType);
  setVal('topper-glow', state.topperGlow);
  setVal('garland-select', state.garlandStyle);
  setVal('skirt-select', state.skirtStyle);
  setVal('light-palette', state.lightPalette);
  setVal('light-effect', state.lightEffect);
  setVal('light-density', state.lightDensity);
  setVal('light-glow', state.lightGlow);
  setVal('room-light', state.roomLight);
  setVal('village-height', state.villageHeight);
  setVal('village-distance', state.villageDistance);
  setVal('village-surface', state.villageSurface);
  setVal('village-building-theme', state.villageBuildingTheme);
  setVal('village-tree-theme', state.villageTreeTheme);
  setVal('village-light-theme', state.villageLightTheme);

  setChk('orn-balls', state.ornBalls);
  setChk('orn-canes', state.ornCanes);
  setChk('orn-ribbons', state.ornRibbons);
  setChk('orn-snowflakes', state.ornSnowflakes);
  setChk('orn-letters', state.ornLetters);
  setChk('orn-cosmic', state.ornCosmic);
  setChk('orn-portraits', state.ornPortraits);
  setChk('orn-teardrops', state.ornTeardrops);
  setChk('lights-enabled', state.lightsEnabled);
  setChk('presents-enabled', state.presentsEnabled);
  setChk('train-enabled', state.trainEnabled);
  setChk('snow-enabled', state.snowEnabled);
  setChk('auto-rotate', state.autoRotate);
  setChk('fire-enabled', state.fireEnabled);
  setChk('bloom-enabled', state.bloomEnabled);
  setChk('shadows-enabled', state.shadowsEnabled);
  setChk('advanced-lighting-enabled', state.advancedLighting);
  setChk('village-enabled', state.villageEnabled);
  setChk('village-houses', state.villageHouses);
  setChk('village-two-story', state.villageTwoStory);
  setChk('village-shops', state.villageShops);
  setChk('village-fountains', state.villageFountains);
  setChk('village-trees', state.villageTrees);
  setChk('village-lamps', state.villageLamps);
  setChk('village-train', state.villageTrain);
  setChk('village-tunnel', state.villageTunnel);
  setChk('village-coaster', state.villageCoaster);
  setVal('view-mode-select', state.viewMode);
  setVal('cinematic-duration-select', state.cinematicDuration);
  setChk('cinematic-scene-low-upward', state.cinematicShowLowUpward);
  setChk('cinematic-scene-detail-pan', state.cinematicShowDetailPan);
  setChk('cinematic-scene-wide-orbit', state.cinematicShowWideOrbit);
  setChk('cinematic-scene-train', state.cinematicShowTrain);
  setChk('cinematic-scene-coaster', state.cinematicShowCoaster);
  document.getElementById('cinematic-duration-row').style.display =
    state.viewMode === 'cinematic' ? 'flex' : 'none';
  document.getElementById('cinematic-scenes-row').style.display =
    state.viewMode === 'cinematic' ? 'block' : 'none';
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setText('topper-glow-val', `${state.topperGlow}%`);
  setText('light-density-val', `${state.lightDensity}%`);
  setText('light-glow-val', `${state.lightGlow}%`);
  setText('room-light-val', `${state.roomLight}%`);
  setText('village-height-val', `${Number(state.villageHeight).toFixed(2)} m`);
  setText('village-distance-val', `${Number(state.villageDistance).toFixed(2)} m`);
  setChk('coaster-hills', state.coasterHills);
  setChk('coaster-loops', state.coasterLoops);
  setChk('coaster-corkscrews', state.coasterCorkscrews);
  setChk('coaster-turns', state.coasterTurns);
  setChk('coaster-helix', state.coasterHelix);

  const mcSet = new Set(state.multiColors);
  document.querySelectorAll('#multicolor-palette input').forEach((inp) => {
    inp.checked = mcSet.has(inp.value);
  });
  const isMulti = state.colorPreset === 'multi-branch' || state.colorPreset === 'multi-needle';
  document.getElementById('multicolor-options').style.display = isMulti ? 'flex' : 'none';
  document.getElementById('lights-controls').classList.toggle('disabled', !state.lightsEnabled);
  document.getElementById('village-controls').classList.toggle('disabled', !state.villageEnabled);
  document.getElementById('village-items-controls').classList.toggle('disabled', !state.villageEnabled);
  document.getElementById('village-train-options').style.display = state.villageTrain ? 'flex' : 'none';
  document.getElementById('village-coaster-options').style.display = state.villageCoaster ? 'flex' : 'none';
}

// Initial Build
syncUIFromDefaults();
applyAdvancedLighting();
rebuildTree();

// UI Wiring
function bindSegmented(containerId, attr, onSelect) {
  const el = document.getElementById(containerId);
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !btn.dataset[attr]) return;
    el.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    onSelect(btn.dataset[attr]);
  });
}

bindSegmented('species-selector', 'species', (species) => {
  state.species = species;
  rebuildTree();
});

const multicolorOptionsEl = document.getElementById('multicolor-options');
const multicolorPaletteEl = document.getElementById('multicolor-palette');

function updateMulticolorVisibility() {
  const isMulti = state.colorPreset === 'multi-branch' || state.colorPreset === 'multi-needle';
  multicolorOptionsEl.style.display = isMulti ? 'flex' : 'none';
}

bindSegmented('color-selector', 'color', (color) => {
  state.colorPreset = color;
  updateMulticolorVisibility();
  rebuildTree();
});

multicolorPaletteEl.addEventListener('change', () => {
  const checked = Array.from(multicolorPaletteEl.querySelectorAll('input:checked')).map(
    (el) => el.value
  );
  state.multiColors = checked.length > 0 ? checked : ['#2d6a3e'];
  rebuildTree();
});

bindSegmented('light-type-selector', 'lightType', (type) => {
  state.lightType = type;
  rebuildLights();
});

bindSegmented('detail-preset-selector', 'detail', (detail) => {
  state.detail = detail;
  rebuildTree();
});

document.getElementById('regenerate-btn').addEventListener('click', () => {
  state.seed = Math.floor(Math.random() * 1000000);
  rebuildTree();
});

// Decorations
document.getElementById('topper-select').addEventListener('change', (e) => {
  state.topperType = e.target.value;
  rebuildTopper();
  if (currentFire && currentFire.setExtinguished) {
    currentFire.setExtinguished(state.topperType === 'waterfall');
  }
});

document.getElementById('garland-select').addEventListener('change', (e) => {
  state.garlandStyle = e.target.value;
  rebuildGarland();
});

document.getElementById('skirt-select').addEventListener('change', (e) => {
  state.skirtStyle = e.target.value;
  rebuildSkirt();
});

document.getElementById('orn-balls').addEventListener('change', (e) => {
  state.ornBalls = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-canes').addEventListener('change', (e) => {
  state.ornCanes = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-ribbons').addEventListener('change', (e) => {
  state.ornRibbons = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-snowflakes').addEventListener('change', (e) => {
  state.ornSnowflakes = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-letters').addEventListener('change', (e) => {
  state.ornLetters = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-cosmic').addEventListener('change', (e) => {
  state.ornCosmic = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-portraits').addEventListener('change', (e) => {
  state.ornPortraits = e.target.checked;
  rebuildOrnaments();
});
document.getElementById('orn-teardrops').addEventListener('change', (e) => {
  state.ornTeardrops = e.target.checked;
  rebuildOrnaments();
});

// Lights
const lightsEnabledEl = document.getElementById('lights-enabled');
const lightsControlsEl = document.getElementById('lights-controls');
lightsEnabledEl.addEventListener('change', (e) => {
  state.lightsEnabled = e.target.checked;
  lightsControlsEl.classList.toggle('disabled', !state.lightsEnabled);
  rebuildLights();
});

document.getElementById('light-palette').addEventListener('change', (e) => {
  state.lightPalette = e.target.value;
  rebuildLights();
});

document.getElementById('light-effect').addEventListener('change', (e) => {
  state.lightEffect = e.target.value;
});

const topperGlowEl = document.getElementById('topper-glow');
const topperGlowVal = document.getElementById('topper-glow-val');
topperGlowEl.addEventListener('input', (e) => {
  state.topperGlow = Number(e.target.value);
  topperGlowVal.textContent = `${state.topperGlow}%`;
  if (currentTopper && currentTopper.userData.setGlowIntensity) {
    currentTopper.userData.setGlowIntensity(state.topperGlow / 100);
  }
});

const lightDensityEl = document.getElementById('light-density');
const lightDensityVal = document.getElementById('light-density-val');
lightDensityEl.addEventListener('input', (e) => {
  state.lightDensity = Number(e.target.value);
  lightDensityVal.textContent = `${state.lightDensity}%`;
});
lightDensityEl.addEventListener('change', () => {
  rebuildLights();
});

const lightGlowEl = document.getElementById('light-glow');
const lightGlowVal = document.getElementById('light-glow-val');
lightGlowEl.addEventListener('input', (e) => {
  state.lightGlow = Number(e.target.value);
  lightGlowVal.textContent = `${state.lightGlow}%`;
});

// Scene & Special Effects
document.getElementById('presents-enabled').addEventListener('change', (e) => {
  state.presentsEnabled = e.target.checked;
  if (state.presentsEnabled) {
    state.presentsSeed = Math.floor(Math.random() * 1000000);
  }
  rebuildPresents();
});

document.getElementById('train-enabled').addEventListener('change', (e) => {
  state.trainEnabled = e.target.checked;
  if (state.trainEnabled) {
    state.trainSeed = Math.floor(Math.random() * 1000000);
  }
  rebuildTrain();
});

document.getElementById('snow-enabled').addEventListener('change', (e) => {
  state.snowEnabled = e.target.checked;
  snowPoints.visible = state.snowEnabled;
});

document.getElementById('auto-rotate').addEventListener('change', (e) => {
  state.autoRotate = e.target.checked;
  controls.autoRotate = state.autoRotate;
});

document.getElementById('fire-enabled').addEventListener('change', (e) => {
  state.fireEnabled = e.target.checked;
  rebuildFire();
});

document.getElementById('room-light').addEventListener('input', (e) => {
  state.roomLight = Number(e.target.value);
  updateRoomLighting(state.roomLight);
});

document.getElementById('bloom-enabled').addEventListener('change', (e) => {
  state.bloomEnabled = e.target.checked;
});

document.getElementById('shadows-enabled').addEventListener('change', (e) => {
  state.shadowsEnabled = e.target.checked;
  rebuildTree();
});

document.getElementById('advanced-lighting-enabled').addEventListener('change', (e) => {
  state.advancedLighting = e.target.checked;
  applyAdvancedLighting();
  rebuildLights();
});

// Panel Tabs (Tree / Village)
document.getElementById('panel-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn || !btn.dataset.tab) return;
  const tab = btn.dataset.tab;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.getElementById('tab-tree').classList.toggle('active', tab === 'tree');
  document.getElementById('tab-village').classList.toggle('active', tab === 'village');
  document.getElementById('tab-background').classList.toggle('active', tab === 'background');
  document.getElementById('tab-system').classList.toggle('active', tab === 'system');
});

// View Panel & Cinematic Crossfade System
const viewModeSelectEl = document.getElementById('view-mode-select');
const cinematicDurationRowEl = document.getElementById('cinematic-duration-row');
const cinematicDurationSelectEl = document.getElementById('cinematic-duration-select');
const cinematicScenesRowEl = document.getElementById('cinematic-scenes-row');
const viewWarningEl = document.getElementById('view-warning');
const crossfadeOverlayEl = document.getElementById('crossfade-overlay');

const villageEnabledEl = document.getElementById('village-enabled');
const villageControlsEl = document.getElementById('village-controls');
const villageItemsControlsEl = document.getElementById('village-items-controls');
const villageTrainOptionsEl = document.getElementById('village-train-options');
const villageCoasterOptionsEl = document.getElementById('village-coaster-options');

let savedCamPos = null;
let savedCamTarget = null;
let trainViewYaw = 0;
const trainLookKeys = { left: false, right: false };

// Cinematic state
const CROSSFADE_HALF_DURATION = 0.45;
let cinematicShots = ['low-upward', 'detail-pan', 'wide-orbit'];
let cinematicIdx = 0;
let cinematicTimer = 0;
let cinematicAngle = 0;
let fadePhase = 'idle'; // 'idle' | 'out' | 'in'
let fadeProgress = 0;
let pendingShotAction = null;

function buildCinematicShots() {
  const shots = [];
  if (state.cinematicShowLowUpward) shots.push('low-upward');
  if (state.cinematicShowDetailPan) shots.push('detail-pan');
  if (state.cinematicShowWideOrbit) shots.push('wide-orbit');
  if (state.villageEnabled && state.villageTrain && state.cinematicShowTrain) shots.push('train');
  if (state.villageEnabled && state.villageCoaster && state.cinematicShowCoaster) shots.push('coaster');
  if (shots.length === 0) shots.push('wide-orbit');
  cinematicShots = shots;
  if (cinematicIdx >= cinematicShots.length) cinematicIdx = 0;
}

function triggerCrossfade(onMidpoint) {
  pendingShotAction = onMidpoint;
  fadePhase = 'out';
  fadeProgress = 0;
}

function showViewWarning(msg) {
  viewWarningEl.textContent = msg;
  viewWarningEl.classList.add('visible');
}

function clearViewWarning() {
  viewWarningEl.textContent = '';
  viewWarningEl.classList.remove('visible');
}

function applyViewMode(mode, withCrossfade = false) {
  const hasTrain = state.villageEnabled && state.villageTrain;
  const hasCoaster = state.villageEnabled && state.villageCoaster;

  if (mode === 'train' && !hasTrain) {
    showViewWarning(
      'Train is not currently enabled. You can enable it from the "Village" tab of the "Attributes Panel".'
    );
    viewModeSelectEl.value = state.viewMode;
    return;
  }
  if (mode === 'coaster' && !hasCoaster) {
    showViewWarning(
      'Roller Coaster is not currently enabled. You can enable it from the "Village" tab of the "Attributes Panel".'
    );
    viewModeSelectEl.value = state.viewMode;
    return;
  }

  clearViewWarning();

  const doSwitch = () => {
    const wasFree = state.viewMode === 'free-roam';
    state.viewMode = mode;
    viewModeSelectEl.value = mode;
    cinematicDurationRowEl.style.display = mode === 'cinematic' ? 'flex' : 'none';
    cinematicScenesRowEl.style.display = mode === 'cinematic' ? 'block' : 'none';
    if (currentVillage) currentVillage.group.visible = true;
    trainViewYaw = 0;
    trainLookKeys.left = false;
    trainLookKeys.right = false;

    if (mode === 'free-roam') {
      controls.enabled = true;
      camera.up.set(0, 1, 0);
      if (savedCamPos && savedCamTarget) {
        camera.position.copy(savedCamPos);
        controls.target.copy(savedCamTarget);
        controls.update();
        savedCamPos = null;
        savedCamTarget = null;
      }
    } else {
      if (wasFree || !savedCamPos) {
        savedCamPos = camera.position.clone();
        savedCamTarget = controls.target.clone();
      }
      controls.enabled = false;
      camera.up.set(0, 1, 0);
      if (mode === 'cinematic') {
        buildCinematicShots();
        cinematicIdx = 0;
        cinematicTimer = 0;
        cinematicAngle = 0;
      }
    }
  };

  if (withCrossfade) {
    triggerCrossfade(doSwitch);
  } else {
    doSwitch();
  }
}

viewModeSelectEl.addEventListener('change', (e) => {
  applyViewMode(e.target.value, e.target.value === 'cinematic');
});

cinematicDurationSelectEl.addEventListener('change', (e) => {
  state.cinematicDuration = Number(e.target.value) || 6.5;
  cinematicTimer = 0;
});

const bindCinematicSceneToggle = (id, key) => {
  document.getElementById(id).addEventListener('change', (e) => {
    state[key] = e.target.checked;
    const prevShot = cinematicShots[cinematicIdx];
    buildCinematicShots();
    if (state.viewMode === 'cinematic' && !cinematicShots.includes(prevShot)) {
      cinematicIdx = 0;
      cinematicTimer = 0;
    }
  });
};
bindCinematicSceneToggle('cinematic-scene-low-upward', 'cinematicShowLowUpward');
bindCinematicSceneToggle('cinematic-scene-detail-pan', 'cinematicShowDetailPan');
bindCinematicSceneToggle('cinematic-scene-wide-orbit', 'cinematicShowWideOrbit');
bindCinematicSceneToggle('cinematic-scene-train', 'cinematicShowTrain');
bindCinematicSceneToggle('cinematic-scene-coaster', 'cinematicShowCoaster');

// Presets Panel (Load from Presets/ folder, Save Current Scene JSON, Load Saved Scene JSON)
const presetSelectEl = document.getElementById('preset-select');
const saveSceneBtnEl = document.getElementById('save-scene-btn');
const loadSceneBtnEl = document.getElementById('load-scene-btn');
const loadSceneInputEl = document.getElementById('load-scene-input');

function applyScenePresetData(data) {
  if (!data || typeof data !== 'object') return;
  for (const key of Object.keys(DEFAULTS)) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      state[key] = key === 'multiColors' && Array.isArray(data[key]) ? [...data[key]] : data[key];
    }
  }
  syncUIFromDefaults();
  applyAdvancedLighting();
  controls.autoRotate = state.autoRotate;
  updateRoomLighting(state.roomLight);
  rebuildTree();
  applyViewMode(state.viewMode, false);
}

async function loadPresetsList() {
  const files = new Set();
  try {
    const res = await fetch(`Presets/manifest.json?t=${Date.now()}`);
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === 'string' && item.endsWith('.json')) files.add(item);
        }
      }
    }
  } catch (_) {}

  // Also scan directory listing when served by a local dev server
  try {
    const dirRes = await fetch(`Presets/?t=${Date.now()}`);
    if (dirRes.ok) {
      const html = await dirRes.text();
      const matches = html.matchAll(/href="([^"]+\.json)"/gi);
      for (const m of matches) {
        const fname = decodeURIComponent(m[1].split('/').pop());
        if (fname && fname.toLowerCase() !== 'manifest.json') files.add(fname);
      }
    }
  } catch (_) {}

  if (files.size === 0) files.add('Default.json');

  const sorted = Array.from(files).sort((a, b) => {
    if (a === 'Default.json') return -1;
    if (b === 'Default.json') return 1;
    return a.localeCompare(b);
  });

  presetSelectEl.innerHTML = '';
  for (const fname of sorted) {
    const opt = document.createElement('option');
    opt.value = fname;
    opt.textContent = fname.replace(/\.json$/i, '').replace(/[-_]+/g, ' ');
    presetSelectEl.appendChild(opt);
  }
}

loadPresetsList();

presetSelectEl.addEventListener('change', async (e) => {
  const fname = e.target.value;
  if (!fname) return;
  try {
    const res = await fetch(`Presets/${encodeURIComponent(fname)}?t=${Date.now()}`);
    if (res.ok) {
      const data = await res.json();
      applyScenePresetData(data);
    }
  } catch (err) {
    console.warn('Failed to load preset:', fname, err);
  }
});

saveSceneBtnEl.addEventListener('click', () => {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'holiday-scene-preset.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

loadSceneBtnEl.addEventListener('click', () => {
  loadSceneInputEl.click();
});

loadSceneInputEl.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    applyScenePresetData(data);
  } catch (err) {
    console.warn('Invalid preset JSON file:', err);
  } finally {
    loadSceneInputEl.value = '';
  }
});

villageEnabledEl.addEventListener('change', (e) => {
  state.villageEnabled = e.target.checked;
  villageControlsEl.classList.toggle('disabled', !state.villageEnabled);
  villageItemsControlsEl.classList.toggle('disabled', !state.villageEnabled);
  if (!state.villageEnabled && (state.viewMode === 'train' || state.viewMode === 'coaster')) {
    applyViewMode('free-roam');
  }
  if (state.viewMode === 'cinematic') buildCinematicShots();
  rebuildVillage();
});

bindSegmented('village-width-selector', 'villageWidth', (width) => {
  state.villageWidth = width;
  rebuildVillage();
});

document.getElementById('village-regenerate-btn').addEventListener('click', () => {
  state.villageSeed = Math.floor(Math.random() * 1000000);
  rebuildVillage();
});

const villageHeightEl = document.getElementById('village-height');
const villageHeightVal = document.getElementById('village-height-val');
villageHeightEl.addEventListener('input', (e) => {
  state.villageHeight = Number(e.target.value);
  villageHeightVal.textContent = `${state.villageHeight.toFixed(2)} m`;
  rebuildVillage();
});

const villageDistanceEl = document.getElementById('village-distance');
const villageDistanceVal = document.getElementById('village-distance-val');
villageDistanceEl.addEventListener('input', (e) => {
  state.villageDistance = Number(e.target.value);
  villageDistanceVal.textContent = `${state.villageDistance.toFixed(2)} m`;
  rebuildVillage();
});

document.getElementById('village-surface').addEventListener('change', (e) => {
  state.villageSurface = e.target.value;
  rebuildVillage();
});

document.getElementById('village-building-theme').addEventListener('change', (e) => {
  state.villageBuildingTheme = e.target.value;
  rebuildVillage();
});

document.getElementById('village-tree-theme').addEventListener('change', (e) => {
  state.villageTreeTheme = e.target.value;
  rebuildVillage();
});

document.getElementById('village-light-theme').addEventListener('change', (e) => {
  state.villageLightTheme = e.target.value;
  rebuildVillage();
});

document.getElementById('village-houses').addEventListener('change', (e) => {
  state.villageHouses = e.target.checked;
  rebuildVillage();
});
document.getElementById('village-two-story').addEventListener('change', (e) => {
  state.villageTwoStory = e.target.checked;
  rebuildVillage();
});
document.getElementById('village-shops').addEventListener('change', (e) => {
  state.villageShops = e.target.checked;
  rebuildVillage();
});
document.getElementById('village-fountains').addEventListener('change', (e) => {
  state.villageFountains = e.target.checked;
  rebuildVillage();
});
document.getElementById('village-trees').addEventListener('change', (e) => {
  state.villageTrees = e.target.checked;
  rebuildVillage();
});
document.getElementById('village-lamps').addEventListener('change', (e) => {
  state.villageLamps = e.target.checked;
  rebuildVillage();
});

document.getElementById('village-train').addEventListener('change', (e) => {
  state.villageTrain = e.target.checked;
  villageTrainOptionsEl.style.display = state.villageTrain ? 'flex' : 'none';
  if (!state.villageTrain && state.viewMode === 'train') {
    applyViewMode('free-roam');
  }
  if (state.viewMode === 'cinematic') buildCinematicShots();
  rebuildVillage();
});

document.getElementById('village-tunnel').addEventListener('change', (e) => {
  state.villageTunnel = e.target.checked;
  rebuildVillage();
});

document.getElementById('village-coaster').addEventListener('change', (e) => {
  state.villageCoaster = e.target.checked;
  villageCoasterOptionsEl.style.display = state.villageCoaster ? 'flex' : 'none';
  if (!state.villageCoaster && state.viewMode === 'coaster') {
    applyViewMode('free-roam');
  }
  if (state.viewMode === 'cinematic') buildCinematicShots();
  rebuildVillage();
});

[
  ['coaster-hills', 'coasterHills'],
  ['coaster-loops', 'coasterLoops'],
  ['coaster-corkscrews', 'coasterCorkscrews'],
  ['coaster-turns', 'coasterTurns'],
  ['coaster-helix', 'coasterHelix'],
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    state[key] = e.target.checked;
    rebuildVillage();
  });
});

// Background Controls
function updateBackgroundOptionsUI(bgType) {
  const isEnvBg =
    bgType === 'mountain-vista' ||
    bgType === 'forest-escape' ||
    bgType === 'cozy-room' ||
    bgType === 'cozy-room-2' ||
    bgType === 'waffle-domicile';
  const isBuilding =
    bgType === 'cozy-room' || bgType === 'cozy-room-2' || bgType === 'waffle-domicile';
  const bgEnvOptionsEl = document.getElementById('bg-env-options');
  const bgEnvTitleEl = document.getElementById('bg-env-title');
  const bgDistLabelEl = document.getElementById('bg-distance-label');
  const bgTodRowEl = document.getElementById('bg-tod-row');
  const bgWeatherRowEl = document.getElementById('bg-weather-row');
  const bgForestElementsEl = document.getElementById('bg-forest-elements');
  const bgRoomElementsEl = document.getElementById('bg-room-elements');
  const bgOutsideOptionsEl = document.getElementById('bg-outside-options');
  const bgGradientOptionsEl = document.getElementById('bg-gradient-options');
  const bgSimpleSnowEl = document.getElementById('bg-simple-snow');

  if (bgEnvOptionsEl) bgEnvOptionsEl.style.display = isEnvBg ? 'block' : 'none';
  if (bgSimpleSnowEl) bgSimpleSnowEl.style.display = isEnvBg ? 'none' : 'block';
  if (bgTodRowEl) bgTodRowEl.style.display = isEnvBg ? 'flex' : 'none';
  if (bgWeatherRowEl) bgWeatherRowEl.style.display = isEnvBg ? 'flex' : 'none';
  if (bgForestElementsEl) bgForestElementsEl.style.display = bgType === 'forest-escape' ? 'block' : 'none';
  const sunbeamsPill = document.getElementById('bg-forest-sunbeams-pill');
  if (sunbeamsPill) sunbeamsPill.style.display = state.forestStyle === 'deep' ? 'inline-flex' : 'none';
  if (bgRoomElementsEl) {
    bgRoomElementsEl.style.display =
      bgType === 'cozy-room' || bgType === 'cozy-room-2' ? 'block' : 'none';
  }
  if (bgOutsideOptionsEl) bgOutsideOptionsEl.style.display = isBuilding ? 'block' : 'none';
  if (bgGradientOptionsEl) bgGradientOptionsEl.style.display = bgType === 'gradient' ? 'block' : 'none';
  if (bgDistLabelEl) bgDistLabelEl.textContent = isBuilding ? 'Room Size' : 'Background Distance';
  if (bgEnvTitleEl) {
    if (bgType === 'forest-escape') bgEnvTitleEl.textContent = 'Forest Escape';
    else if (bgType === 'cozy-room') bgEnvTitleEl.textContent = 'Cozy Living Room';
    else if (bgType === 'cozy-room-2') bgEnvTitleEl.textContent = 'Cozy Room 2';
    else if (bgType === 'waffle-domicile') bgEnvTitleEl.textContent = 'Waffle Domicile';
    else bgEnvTitleEl.textContent = 'Mountain Vista';
  }
}

document.getElementById('bg-type-selector').addEventListener('change', (e) => {
  state.backgroundType = e.target.value;
  updateBackgroundOptionsUI(state.backgroundType);
  rebuildBackground();
});

const bgDistanceEl = document.getElementById('bg-distance');
const bgDistanceVal = document.getElementById('bg-distance-val');
bgDistanceEl.addEventListener('input', (e) => {
  state.backgroundDistance = Number(e.target.value);
  bgDistanceVal.textContent = `${state.backgroundDistance} m`;
});
bgDistanceEl.addEventListener('change', () => {
  rebuildBackground();
});

document.getElementById('bg-regenerate-btn').addEventListener('click', () => {
  state.backgroundSeed = Math.floor(Math.random() * 1000000);
  rebuildBackground();
});

document.getElementById('bg-time-of-day').addEventListener('change', (e) => {
  state.backgroundTimeOfDay = e.target.value;
  rebuildBackground();
});

document.getElementById('bg-weather').addEventListener('change', (e) => {
  state.backgroundWeather = e.target.value;
  rebuildBackground();
});

const bindToggleRebuild = (id, key) => {
  document.getElementById(id).addEventListener('change', (e) => {
    state[key] = e.target.checked;
    rebuildBackground();
  });
};
bindToggleRebuild('bg-forest-rocks', 'forestRocks');
bindToggleRebuild('bg-forest-logs', 'forestLogs');
bindToggleRebuild('bg-forest-stumps', 'forestStumps');
bindToggleRebuild('bg-forest-ferns', 'forestFerns');
bindToggleRebuild('bg-forest-sunbeams', 'forestSunbeams');
bindToggleRebuild('bg-room-fireplace', 'roomFireplace');
bindToggleRebuild('bg-room-furniture', 'roomFurniture');
bindToggleRebuild('bg-room-bookshelves', 'roomBookshelves');
bindToggleRebuild('bg-room-window', 'roomWindow');
bindToggleRebuild('bg-room-lamps', 'roomLamps');
bindToggleRebuild('bg-room-two-story', 'roomTwoStory');
bindToggleRebuild('bg-room-dog', 'roomDog');
bindToggleRebuild('bg-room-plant', 'roomPlant');
bindToggleRebuild('bg-room-outside-mountains', 'roomOutsideMountains');
bindToggleRebuild('bg-room-outside-trees', 'roomOutsideTrees');

document.getElementById('bg-forest-style').addEventListener('change', (e) => {
  state.forestStyle = e.target.value;
  updateBackgroundOptionsUI(state.backgroundType);
  rebuildBackground();
});

document.getElementById('bg-gradient-preset').addEventListener('change', (e) => {
  state.backgroundGradient = e.target.value;
  rebuildBackground();
});

document.getElementById('bg-gradient-surface').addEventListener('change', (e) => {
  state.backgroundGradientSurface = e.target.value;
  rebuildBackground();
});

// Full Screen & UI-Hidden Mode
let toastTimer = null;
const toastEl = document.getElementById('fullscreen-toast');

function setFullScreenUI(hidden) {
  document.body.classList.toggle('ui-hidden', hidden);

  if (hidden) {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2800);
  } else {
    toastEl.classList.remove('visible');
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
}

document.getElementById('fullscreen-btn').addEventListener('click', () => {
  setFullScreenUI(!document.body.classList.contains('ui-hidden'));
});

window.addEventListener('keydown', (e) => {
  if ((state.viewMode === 'train' || state.viewMode === 'coaster') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    if (e.key === 'ArrowLeft') trainLookKeys.left = true;
    if (e.key === 'ArrowRight') trainLookKeys.right = true;
    return;
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'f' || e.key === 'F') {
    setFullScreenUI(!document.body.classList.contains('ui-hidden'));
  } else if (e.key === 'Escape' && document.body.classList.contains('ui-hidden')) {
    setFullScreenUI(false);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft') trainLookKeys.left = false;
  if (e.key === 'ArrowRight') trainLookKeys.right = false;
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && document.body.classList.contains('ui-hidden')) {
    document.body.classList.remove('ui-hidden');
  }
});

// Mobile / Collapse toggle
const rightDock = document.getElementById('right-dock');
document.getElementById('toggle-panel-btn').addEventListener('click', () => {
  rightDock.classList.toggle('collapsed');
});

// Resize Handler
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
});

// Animation Loop & FPS Counter
const clock = new THREE.Clock();
let frameCount = 0;
let fpsAccum = 0;
const fpsDisplay = document.getElementById('fps-display');

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const elapsed = clock.elapsedTime;

  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    const fps = Math.round(frameCount / fpsAccum);
    fpsDisplay.textContent = `${fps} FPS`;
    frameCount = 0;
    fpsAccum = 0;
  }

  if (currentLights) {
    currentLights.update(elapsed, state.lightEffect, state.lightGlow / 100);
  }

  if (currentTopper && currentTopper.userData.update) {
    currentTopper.userData.update(elapsed, dt);
  }

  if (currentOrnaments && currentOrnaments.userData.update) {
    currentOrnaments.userData.update(elapsed, dt);
  }

  if (currentPresents && currentPresents.userData.update) {
    currentPresents.userData.update(dt);
  }

  if (currentTrain) {
    currentTrain.update(dt);
  }

  if (currentVillage) {
    currentVillage.update(dt);
  }

  // Crossfade Overlay Update
  if (fadePhase === 'out') {
    fadeProgress += dt / CROSSFADE_HALF_DURATION;
    if (fadeProgress >= 1) {
      fadeProgress = 1;
      crossfadeOverlayEl.style.opacity = '1';
      if (pendingShotAction) {
        pendingShotAction();
        pendingShotAction = null;
      }
      fadePhase = 'in';
      fadeProgress = 0;
    } else {
      crossfadeOverlayEl.style.opacity = String(fadeProgress);
    }
  } else if (fadePhase === 'in') {
    fadeProgress += dt / CROSSFADE_HALF_DURATION;
    if (fadeProgress >= 1) {
      crossfadeOverlayEl.style.opacity = '0';
      fadePhase = 'idle';
      fadeProgress = 0;
    } else {
      crossfadeOverlayEl.style.opacity = String(1 - fadeProgress);
    }
  }

  // Camera View Mode Update
  if (state.viewMode === 'train' && currentVillage && state.villageTrain) {
    const lookSpeed = 1.45;
    if (trainLookKeys.left) trainViewYaw += lookSpeed * dt;
    if (trainLookKeys.right) trainViewYaw -= lookSpeed * dt;
    const maxYaw = Math.PI / 4;
    trainViewYaw = THREE.MathUtils.clamp(trainViewYaw, -maxYaw, maxYaw);
    const pose = currentVillage.getTrainCameraPose(trainViewYaw);
    if (pose) {
      camera.up.set(0, 1, 0);
      camera.position.copy(pose.position);
      camera.lookAt(pose.target);
    }
  } else if (state.viewMode === 'coaster' && currentVillage && state.villageCoaster) {
    const lookSpeed = 1.45;
    if (trainLookKeys.left) trainViewYaw += lookSpeed * dt;
    if (trainLookKeys.right) trainViewYaw -= lookSpeed * dt;
    const maxYaw = Math.PI / 4;
    trainViewYaw = THREE.MathUtils.clamp(trainViewYaw, -maxYaw, maxYaw);
    const pose = currentVillage.getCoasterCameraPose(trainViewYaw);
    if (pose) {
      camera.up.copy(pose.up);
      camera.position.copy(pose.position);
      camera.lookAt(pose.target);
    }
  } else if (state.viewMode === 'cinematic') {
    const shotDuration = state.cinematicDuration || 6.5;
    const shot = cinematicShots[cinematicIdx] || 'low-upward';

    // Hide the whole village only during the low-angle upward shot
    if (currentVillage) {
      currentVillage.group.visible = shot !== 'low-upward';
    }

    cinematicTimer += dt;
    // Calm, slower rotation during the downward detail pan
    cinematicAngle += dt * (shot === 'detail-pan' ? 0.035 : 0.2);

    if (cinematicTimer >= shotDuration && fadePhase === 'idle') {
      triggerCrossfade(() => {
        cinematicTimer = 0;
        buildCinematicShots();
        cinematicIdx = (cinematicIdx + 1) % cinematicShots.length;
        cinematicAngle = Math.random() * Math.PI * 2;
      });
    }

    if (shot === 'train' && currentVillage && state.villageTrain) {
      const pose = currentVillage.getTrainCameraPose(0);
      if (pose) {
        camera.up.set(0, 1, 0);
        camera.position.copy(pose.position);
        camera.lookAt(pose.target);
      }
    } else if (shot === 'coaster' && currentVillage && state.villageCoaster) {
      const pose = currentVillage.getCoasterCameraPose(0);
      if (pose) {
        camera.up.copy(pose.up);
        camera.position.copy(pose.position);
        camera.lookAt(pose.target);
      }
    } else if (shot === 'low-upward') {
      camera.up.set(0, 1, 0);
      const r = 4.6;
      camera.position.set(Math.cos(cinematicAngle) * r, 0.88, Math.sin(cinematicAngle) * r);
      camera.lookAt(0, 3.85, 0);
    } else if (shot === 'detail-pan') {
      camera.up.set(0, 1, 0);
      // Very slow ~28s downward pan; eases smoothly to a stop at the bottom without resetting
      const rawT = THREE.MathUtils.clamp(cinematicTimer / 28.0, 0, 1);
      const frac =
        rawT < 0.75
          ? rawT
          : 0.75 + 0.25 * Math.sin(((rawT - 0.75) / 0.25) * (Math.PI / 2));
      const y = THREE.MathUtils.lerp(4.45, 1.85, frac);
      const r = THREE.MathUtils.lerp(2.2, 2.9, frac);
      camera.position.set(Math.cos(cinematicAngle) * r, y, Math.sin(cinematicAngle) * r);
      camera.lookAt(0, y - 0.12, 0);
    } else {
      // wide-orbit
      camera.up.set(0, 1, 0);
      const r = state.villageEnabled ? 11.2 : 9.4;
      camera.position.set(Math.cos(cinematicAngle) * r, 3.85, Math.sin(cinematicAngle) * r);
      camera.lookAt(0, 2.7, 0);
    }
  } else {
    if (currentVillage && !currentVillage.group.visible) {
      currentVillage.group.visible = true;
    }
    controls.update();
  }

  if (currentFire) {
    currentFire.update(elapsed, dt);
  }

  if (currentBackground && currentBackground.update) {
    currentBackground.update(dt);
  }

  const isEnvBg =
    state.backgroundType === 'mountain-vista' ||
    state.backgroundType === 'forest-escape' ||
    state.backgroundType === 'cozy-room' ||
    state.backgroundType === 'cozy-room-2' ||
    state.backgroundType === 'waffle-domicile';
  const showSnow = isEnvBg
    ? Boolean(currentBackground && currentBackground.extraSnow)
    : state.snowEnabled;
  snowPoints.visible = showSnow;
  if (showSnow) {
    const posAttr = snowGeo.attributes.position;
    const arr = posAttr.array;
    const speedStep = (currentBackground && currentBackground.extraSnow ? 1.85 : 1.0) * dt;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const idx = i * 3 + 1;
      let y = arr[idx] - snowSpeeds[i] * speedStep;
      if (y < 0) y = 9;
      arr[idx] = y;
    }
    posAttr.needsUpdate = true;
  }

  if (state.bloomEnabled) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

// Interactive Present & Ornament Clicking (Raycasting + Piano Synth)
const presentRaycaster = new THREE.Raycaster();
const presentPointer = new THREE.Vector2();
let pointerDownScreen = null;
let pianoCtx = null;

function playPianoNote(noteIdx) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!pianoCtx) pianoCtx = new AudioCtx();
    if (pianoCtx.state === 'suspended') pianoCtx.resume();

    const now = pianoCtx.currentTime;
    // 36 distinct piano keys spanning C3 (MIDI 48) to B5 (MIDI 83)
    const midi = 48 + (noteIdx % 36);
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    const masterGain = pianoCtx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.24, now + 0.008);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

    const filter = pianoCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4200, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.45);

    filter.connect(masterGain);
    masterGain.connect(pianoCtx.destination);

    const partials = [
      { mult: 1.0, type: 'triangle', gain: 0.65 },
      { mult: 2.0, type: 'sine', gain: 0.28 },
      { mult: 3.0, type: 'sine', gain: 0.14 },
      { mult: 4.0, type: 'sine', gain: 0.06 },
    ];
    for (const p of partials) {
      const osc = pianoCtx.createOscillator();
      const g = pianoCtx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, now);
      g.gain.setValueAtTime(p.gain, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 1.5);
    }
  } catch (_) {}
}

function pickPresentAt(clientX, clientY) {
  if (!currentPresents || !state.presentsEnabled) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  presentPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  presentPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  camera.updateMatrixWorld();
  presentRaycaster.far = Infinity;
  presentRaycaster.setFromCamera(presentPointer, camera);
  const hits = presentRaycaster.intersectObject(currentPresents, true);
  for (const h of hits) {
    const gift = h.object.userData && h.object.userData.presentGroup;
    if (gift && !gift.userData.opened) return gift;
  }
  return null;
}

function pickOrnamentAt(clientX, clientY) {
  if (!currentOrnaments) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  presentPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  presentPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  camera.updateMatrixWorld();
  presentRaycaster.far = Infinity;
  presentRaycaster.setFromCamera(presentPointer, camera);
  const hits = presentRaycaster.intersectObject(currentOrnaments, true);
  const camXZLen = Math.hypot(camera.position.x, camera.position.z) || 1;
  const camDirX = camera.position.x / camXZLen;
  const camDirZ = camera.position.z / camXZLen;

  for (const h of hits) {
    if (!h.object || !h.object.userData || !h.object.userData.isOrnament) continue;
    // Ignore ornaments on the far back side of the tree relative to the camera
    const ornXZLen = Math.hypot(h.point.x, h.point.z);
    if (ornXZLen > 0.15) {
      const dot = (h.point.x / ornXZLen) * camDirX + (h.point.z / ornXZLen) * camDirZ;
      if (dot < -0.25) continue;
    }
    return h;
  }
  return null;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  // A second touch starts a camera gesture, not a tap.
  pointerDownScreen = e.isPrimary && e.button === 0
    ? { id: e.pointerId, x: e.clientX, y: e.clientY }
    : null;
});

function isSceneTap(e) {
  return pointerDownScreen && e.pointerId === pointerDownScreen.id &&
    Math.hypot(e.clientX - pointerDownScreen.x, e.clientY - pointerDownScreen.y) <= 6;
}

renderer.domElement.addEventListener('pointercancel', () => {
  pointerDownScreen = null;
});

let lastHoverCheck = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  if (pointerDownScreen && !isSceneTap(e)) pointerDownScreen = null;
  if (e.buttons !== 0) {
    if (renderer.domElement.style.cursor) renderer.domElement.style.cursor = '';
    return;
  }
  const now = performance.now();
  if (now - lastHoverCheck < 50) return;
  lastHoverCheck = now;
  const hovered = pickPresentAt(e.clientX, e.clientY) || pickOrnamentAt(e.clientX, e.clientY);
  renderer.domElement.style.cursor = hovered ? 'pointer' : '';
});

const presentAudioPool = Array.from({ length: 3 }, () => {
  const a = new Audio('sounds/grand_collect.wav');
  a.preload = 'auto';
  a.volume = 0.7;
  a.load();
  return a;
});
let nextPresentAudioIdx = 0;

function playPresentCollectSound() {
  const sfx = presentAudioPool[nextPresentAudioIdx];
  nextPresentAudioIdx = (nextPresentAudioIdx + 1) % presentAudioPool.length;
  sfx.currentTime = 0;
  sfx.play().catch(() => {});
}

let giftToastTimer = null;
const giftToastEl = document.getElementById('gift-unwrap-toast');
const giftToastNameEl = document.getElementById('gift-unwrap-name');

function showUnwrappedGiftMessage() {
  if (!giftToastEl || !giftToastNameEl) return;
  giftToastNameEl.textContent = getRandomGiftName();
  giftToastEl.classList.remove('active');
  void giftToastEl.offsetWidth;
  giftToastEl.classList.add('active');
  clearTimeout(giftToastTimer);
  giftToastTimer = setTimeout(() => {
    giftToastEl.classList.remove('active');
  }, 3650);
}

renderer.domElement.addEventListener('pointerup', (e) => {
  const tap = isSceneTap(e);
  pointerDownScreen = null;
  if (!tap) return;
  const gift = pickPresentAt(e.clientX, e.clientY);
  if (gift && currentPresents && currentPresents.userData.openPresent) {
    if (currentPresents.userData.openPresent(gift)) {
      playPresentCollectSound();
      showUnwrappedGiftMessage();
    }
    return;
  }
  const ornHit = pickOrnamentAt(e.clientX, e.clientY);
  if (ornHit && currentOrnaments && currentOrnaments.userData.tapOrnament) {
    const noteIdx = currentOrnaments.userData.tapOrnament(ornHit.object, ornHit.instanceId);
    if (noteIdx !== null && noteIdx !== undefined) {
      playPianoNote(noteIdx);
    }
  }
});

// Pre-compile scene shaders upfront so interactions (like opening presents) never stutter
renderer.compile(scene, camera);

animate();
