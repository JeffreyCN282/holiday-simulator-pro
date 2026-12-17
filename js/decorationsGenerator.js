import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRNG } from './treeGenerator.js';
const RetroTileEngine = globalThis.RetroTileEngine;

// ---------- Procedural Canvas Textures (cached at module scope) ----------

let _cachedCandyCaneTex = null;
function createCandyCaneTexture() {
  if (_cachedCandyCaneTex) return _cachedCandyCaneTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#dc2626';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i + 144, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _cachedCandyCaneTex = tex;
  return tex;
}

let _cachedTartanTex = null;
function createTartanTexture() {
  if (_cachedTartanTex) return _cachedTartanTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#8b1515';
  ctx.fillRect(0, 0, 256, 256);

  // Dark green bands
  ctx.fillStyle = 'rgba(16, 72, 38, 0.72)';
  ctx.fillRect(0, 40, 256, 56);
  ctx.fillRect(40, 0, 56, 256);
  ctx.fillRect(0, 168, 256, 56);
  ctx.fillRect(168, 0, 56, 256);

  // Black accent stripes
  ctx.fillStyle = 'rgba(15, 20, 25, 0.55)';
  ctx.fillRect(0, 62, 256, 12);
  ctx.fillRect(62, 0, 12, 256);
  ctx.fillRect(0, 190, 256, 12);
  ctx.fillRect(190, 0, 12, 256);

  // Gold pinstripes
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 18, 256, 4);
  ctx.fillRect(18, 0, 4, 256);
  ctx.fillRect(0, 146, 256, 4);
  ctx.fillRect(146, 0, 4, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _cachedTartanTex = tex;
  return tex;
}

let _cachedBurlapTex = null;
function createBurlapTexture() {
  if (_cachedBurlapTex) return _cachedBurlapTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a3835a';
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(80, 58, 32, 0.25)' : 'rgba(210, 185, 145, 0.2)';
    ctx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(80, 58, 32, 0.25)' : 'rgba(210, 185, 145, 0.2)';
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _cachedBurlapTex = tex;
  return tex;
}

let _cachedSparkTex = null;
function getPresentSparkTexture() {
  if (_cachedSparkTex) return _cachedSparkTex;
  const sparkCanvas = document.createElement('canvas');
  sparkCanvas.width = 32;
  sparkCanvas.height = 32;
  const sCtx = sparkCanvas.getContext('2d');
  const sGrad = sCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
  sGrad.addColorStop(0, 'rgba(255,255,255,1)');
  sGrad.addColorStop(0.4, 'rgba(255,230,150,0.75)');
  sGrad.addColorStop(1, 'rgba(255,200,100,0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(sparkCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  _cachedSparkTex = tex;
  return tex;
}

// ---------- Tree Toppers ----------

function addTwoSidedGlow(group, color, intensity, distance, yOffset) {
  const front = new THREE.PointLight(color, intensity, distance, 2.0);
  front.position.set(0, yOffset, 0.16);
  const back = new THREE.PointLight(color, intensity, distance, 2.0);
  back.position.set(0, yOffset, -0.16);
  group.add(front, back);
}

function createWaterDropletTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.45,
    1,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(186, 230, 253, 0.8)');
  grad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarburstTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Soft outer glow
  const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.46);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point primary starburst spikes + 45-deg secondary spikes
  const drawSpike = (angle, length, width, alpha) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const sg = ctx.createLinearGradient(-length, 0, length, 0);
    sg.addColorStop(0.0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    sg.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawSpike(0, size * 0.48, 3.2, 0.95);
  drawSpike(Math.PI / 2, size * 0.48, 3.2, 0.95);
  drawSpike(Math.PI / 4, size * 0.3, 1.8, 0.6);
  drawSpike(-Math.PI / 4, size * 0.3, 1.8, 0.6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTreeTopper(type, position, treeMetadata = null) {
  if (type === 'none') return null;

  const group = new THREE.Group();
  group.position.copy(position);

  const mountGeo = new THREE.ConeGeometry(0.055, 0.18, 12, 1, true);
  const mountMat = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    roughness: 0.35,
    metalness: 0.8,
  });
  const mount = new THREE.Mesh(mountGeo, mountMat);
  mount.position.y = -0.02;
  group.add(mount);

  if (type === 'star') {
    const outerR = 0.34;
    const innerR = 0.14;
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    extrudeGeo.center();
    const starMat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#ffb703',
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.7,
      toneMapped: false,
    });
    const starMesh = new THREE.Mesh(extrudeGeo, starMat);
    starMesh.position.y = 0.22;
    group.add(starMesh);

    addTwoSidedGlow(group, '#ffd166', 1.8, 3.8, 0.22);
  } else if (type === 'finial') {
    // Classic glass spire finial
    const points = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.065, 0.04),
      new THREE.Vector2(0.11, 0.14),
      new THREE.Vector2(0.075, 0.24),
      new THREE.Vector2(0.025, 0.32),
      new THREE.Vector2(0.05, 0.38),
      new THREE.Vector2(0.015, 0.52),
      new THREE.Vector2(0.002, 0.68),
    ];
    const geo = new THREE.LatheGeometry(points, 20);
    const mat = new THREE.MeshStandardMaterial({
      color: '#e11d48',
      emissive: '#be123c',
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.75,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.04;
    group.add(mesh);

    addTwoSidedGlow(group, '#fda4af', 1.3, 3.2, 0.22);
  } else if (type === 'snowflake') {
    const parts = [];
    for (let i = 0; i < 6; i++) {
      const arm = new THREE.BoxGeometry(0.028, 0.54, 0.022);
      arm.rotateZ((i / 6) * Math.PI);
      parts.push(arm);

      const branch = new THREE.BoxGeometry(0.018, 0.16, 0.018);
      branch.translate(0, 0.15, 0);
      branch.rotateZ((i / 6) * Math.PI + 0.55);
      parts.push(branch);
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());

    const mat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#7dd3fc',
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.5,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.position.y = 0.26;
    group.add(mesh);

    addTwoSidedGlow(group, '#7dd3fc', 1.6, 3.8, 0.26);
  } else if (type === 'waterfall') {
    // Glowing crystal fountain basin at the crown
    const basinGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.04, 0.0),
        new THREE.Vector2(0.14, 0.06),
        new THREE.Vector2(0.18, 0.14),
        new THREE.Vector2(0.16, 0.16),
        new THREE.Vector2(0.06, 0.1),
      ],
      20
    );
    const basinMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: '#38bdf8',
      emissiveIntensity: 1.25,
      roughness: 0.15,
      metalness: 0.6,
      toneMapped: false,
    });
    const basin = new THREE.Mesh(basinGeo, basinMat);
    basin.position.y = 0.04;
    group.add(basin);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0f2fe').multiplyScalar(1.8), toneMapped: false })
    );
    orb.position.y = 0.21;
    group.add(orb);

    addTwoSidedGlow(group, '#38bdf8', 1.8, 4.2, 0.22);

    // Water particles pouring down from the topper along the tree contour
    const dropCount = 420;
    const dropPos = new Float32Array(dropCount * 3);
    const dropMeta = [];
    const dropSpanY = treeMetadata ? treeMetadata.height - treeMetadata.startY + 0.5 : 5.5;

    for (let i = 0; i < dropCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const progress = Math.random(); // 0 at top -> 1 at bottom
      dropMeta.push({
        angle,
        progress,
        speed: 0.24 + Math.random() * 0.16,
        radialJitter: (Math.random() - 0.3) * 0.14,
        swirlSpeed: (Math.random() - 0.5) * 0.35,
      });
    }

    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
    const dropTex = createWaterDropletTexture();
    const dropMat = new THREE.PointsMaterial({
      map: dropTex,
      color: new THREE.Color('#bae6fd').multiplyScalar(1.45),
      size: 0.11,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const waterPoints = new THREE.Points(dropGeo, dropMat);
    waterPoints.frustumCulled = false;
    group.add(waterPoints);

    group.userData.update = (elapsed, dt) => {
      for (let i = 0; i < dropCount; i++) {
        const d = dropMeta[i];
        d.progress += d.speed * dt;
        if (d.progress > 1.0) {
          d.progress = 0.0;
          d.angle = Math.random() * Math.PI * 2;
        }
        // Local Y relative to topper position (which is at leaderTop)
        const localY = 0.16 - d.progress * dropSpanY;
        const worldY = position.y + localY;
        const contourR = treeMetadata
          ? Math.max(0.12, treeMetadata.getContourRadiusAtY(worldY))
          : 0.15 + d.progress * 1.9;
        const r = d.progress < 0.06 ? 0.14 : contourR * 1.04 + d.radialJitter;
        const a = d.angle + elapsed * d.swirlSpeed;

        dropPos[i * 3] = Math.cos(a) * r;
        dropPos[i * 3 + 1] = localY;
        dropPos[i * 3 + 2] = Math.sin(a) * r;
      }
      dropGeo.attributes.position.needsUpdate = true;
    };
  } else if (type === 'disco') {
    // Mirrored tile texture for the faceted disco ball
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 256;
    tileCanvas.height = 128;
    const tCtx = tileCanvas.getContext('2d');
    tCtx.fillStyle = '#1e293b';
    tCtx.fillRect(0, 0, 256, 128);
    const cols = 16;
    const rows = 8;
    const cw = 256 / cols;
    const ch = 128 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = 200 + ((r * 7 + c * 13) % 5) * 12;
        tCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${Math.min(255, shade + 10)})`;
        tCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
      }
    }
    const discoTex = new THREE.CanvasTexture(tileCanvas);
    discoTex.colorSpace = THREE.SRGBColorSpace;

    const discoGeo = new THREE.SphereGeometry(0.24, 16, 10);
    const discoMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      map: discoTex,
      emissive: '#94a3b8',
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.92,
      flatShading: true,
    });
    const discoMesh = new THREE.Mesh(discoGeo, discoMat);
    discoMesh.position.y = 0.27;
    group.add(discoMesh);

    // Sparkling orbiting disco flecks
    const sparkCount = 48;
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkCols = new Float32Array(sparkCount * 3);
    const sparkColors = ['#38bdf8', '#f472b6', '#facc15', '#a78bfa', '#34d399', '#fb7185'];
    const cTmp = new THREE.Color();
    for (let s = 0; s < sparkCount; s++) {
      const theta = (s / sparkCount) * Math.PI * 2;
      const phi = (s % 5) * 0.45 - 0.9;
      const r = 0.34 + (s % 3) * 0.14;
      sparkPos[s * 3] = Math.cos(theta) * Math.cos(phi) * r;
      sparkPos[s * 3 + 1] = Math.sin(phi) * r;
      sparkPos[s * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
      cTmp.set(sparkColors[s % sparkColors.length]).multiplyScalar(1.6);
      sparkCols[s * 3] = cTmp.r;
      sparkCols[s * 3 + 1] = cTmp.g;
      sparkCols[s * 3 + 2] = cTmp.b;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCols, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    sparkPoints.position.y = 0.27;
    group.add(sparkPoints);

    addTwoSidedGlow(group, '#e0e7ff', 1.5, 3.6, 0.27);

    group.userData.update = (elapsed, dt) => {
      discoMesh.rotation.y += dt * 1.15;
      sparkPoints.rotation.y += dt * 0.65;
      sparkPoints.rotation.x = Math.sin(elapsed * 0.9) * 0.12;
    };
  } else if (type === 'bow') {
    const bowGeo = createBowGeometry(0.22);
    const bowMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      roughness: 0.42,
      metalness: 0.18,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(bowGeo, bowMat);
    mesh.position.y = 0.16;
    group.add(mesh);
  }

  // Record base glow values so the Topper Glow slider can adjust them dynamically
  const glowTargets = [];
  group.traverse((obj) => {
    if (obj.isPointLight) {
      glowTargets.push({ kind: 'light', obj, base: obj.intensity });
    } else if (obj.material) {
      if (obj.material.emissiveIntensity !== undefined && obj.material.emissiveIntensity > 0) {
        glowTargets.push({ kind: 'emissive', mat: obj.material, base: obj.material.emissiveIntensity });
      } else if (obj.material.isMeshBasicMaterial || obj.material.isPointsMaterial) {
        glowTargets.push({ kind: 'color', mat: obj.material, baseColor: obj.material.color.clone() });
      }
    }
  });

  group.userData.setGlowIntensity = (factor) => {
    for (const t of glowTargets) {
      if (t.kind === 'light') t.obj.intensity = t.base * factor;
      else if (t.kind === 'emissive') t.mat.emissiveIntensity = t.base * factor;
      else if (t.kind === 'color') t.mat.color.copy(t.baseColor).multiplyScalar(factor);
    }
  };

  return group;
}

// ---------- Ornaments (Glass Balls, Candy Canes, Ribbons) ----------

function createBowGeometry(scale = 0.08) {
  const parts = [];
  // Two loops
  for (const sign of [-1, 1]) {
    const loop = new THREE.TorusGeometry(scale, scale * 0.26, 8, 16);
    loop.scale(1.25, 0.65, 0.6);
    loop.rotateZ(sign * 0.22);
    loop.translate(sign * scale * 0.95, scale * 0.2, 0);
    parts.push(loop);
  }
  // Center knot
  const knot = new THREE.SphereGeometry(scale * 0.34, 8, 8);
  knot.translate(0, scale * 0.12, 0);
  parts.push(knot);

  // Two hanging ribbon tails
  for (const sign of [-1, 1]) {
    const tail = new THREE.BoxGeometry(scale * 0.42, scale * 1.6, scale * 0.08);
    tail.translate(0, -scale * 0.75, 0);
    tail.rotateZ(sign * 0.28);
    parts.push(tail);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createCandyCaneGeometry() {
  const pts = [
    new THREE.Vector3(0, -0.14, 0),
    new THREE.Vector3(0, 0.04, 0),
    new THREE.Vector3(0.015, 0.085, 0),
    new THREE.Vector3(0.048, 0.098, 0),
    new THREE.Vector3(0.075, 0.072, 0),
    new THREE.Vector3(0.075, 0.035, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 20, 0.014, 8, false);
}

function createUniqueSnowflakeGeometry(rng) {
  const parts = [];
  const armLen = 0.085 + rng() * 0.03;
  const armW = 0.007 + rng() * 0.004;
  const depth = 0.008;

  // 2 to 4 randomized dendritic branch pairs per arm
  const branchCount = 2 + Math.floor(rng() * 3);
  const branches = [];
  for (let b = 0; b < branchCount; b++) {
    branches.push({
      pos: 0.28 + (b / branchCount) * 0.52 + rng() * 0.08,
      len: (0.22 + rng() * 0.28) * armLen * (1 - b * 0.14),
      angle: 0.48 + rng() * 0.45,
      thick: armW * (0.65 + rng() * 0.25),
    });
  }

  // Optional center hexagon plate
  if (rng() > 0.35) {
    const hex = new THREE.CylinderGeometry(armLen * 0.22, armLen * 0.22, depth * 1.1, 6);
    hex.rotateX(Math.PI / 2);
    parts.push(hex);
  }

  // Build 6 symmetrical arms
  for (let s = 0; s < 6; s++) {
    const rot = (s / 6) * Math.PI * 2;

    const mainArm = new THREE.BoxGeometry(armW, armLen, depth);
    mainArm.translate(0, armLen * 0.5, 0);
    mainArm.rotateZ(rot);
    parts.push(mainArm);

    for (const br of branches) {
      for (const sign of [-1, 1]) {
        const sub = new THREE.BoxGeometry(br.thick, br.len, depth * 0.85);
        sub.translate(0, br.len * 0.5, 0);
        sub.rotateZ(sign * br.angle);
        sub.translate(0, br.pos * armLen, 0);
        sub.rotateZ(rot);
        parts.push(sub);
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createSerifLetterTexture(letter, fillColor, isWood) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 96px Georgia, "Times New Roman", Times, serif';

  // Subtle dark wood/shadow outline for 3D depth
  ctx.lineWidth = 7;
  ctx.strokeStyle = isWood ? '#5c3a1e' : 'rgba(15, 23, 42, 0.55)';
  ctx.strokeText(letter, size * 0.5, size * 0.53);

  ctx.fillStyle = fillColor;
  ctx.fillText(letter, size * 0.5, size * 0.53);

  if (isWood) {
    // Subtle wood grain lines clipped to the letter
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = 'rgba(92, 58, 30, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 16; y < size; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + 3);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function generateOrnaments({
  treeMetadata,
  glassBalls = true,
  teardrops = false,
  candyCanes = false,
  ribbons = false,
  snowflakes = false,
  letters = false,
  cosmicOrbs = false,
  portraits = false,
  seed = 1337,
  detail = 'high',
  castShadow = true,
}) {
  const group = new THREE.Group();
  group.name = 'Ornaments';

  if (
    !glassBalls &&
    !teardrops &&
    !candyCanes &&
    !ribbons &&
    !snowflakes &&
    !letters &&
    !cosmicOrbs &&
    !portraits
  ) {
    return group;
  }

  const rng = createRNG(seed + 4242);
  const startY = treeMetadata.startY + 0.25;
  const endY = treeMetadata.height - 0.55;
  const ySpan = endY - startY;
  const detailMult = detail === 'low' ? 0.5 : detail === 'medium' ? 0.78 : 1.0;

  const dummy = new THREE.Object3D();

  // Per-ornament swing & unique piano note tracking
  let nextNoteIdx = 0;
  const instancedEntries = new Map();
  const groupEntries = new Map();
  const activeSwings = new Set();
  const _pivotVec = new THREE.Vector3();
  const _swingEuler = new THREE.Euler();

  const registerInstanced = (meshes, idx, pos, rot, scale, pivotOffset = new THREE.Vector3(0, 0.098, 0)) => {
    const pivotLocal = pivotOffset.clone();
    const anchorWorld = pivotLocal.clone().multiplyScalar(scale).applyEuler(rot).add(pos);
    const entry = {
      kind: 'instanced',
      meshes,
      idx,
      basePos: pos.clone(),
      baseRot: rot.clone(),
      baseScale: scale,
      pivotLocal,
      anchorWorld,
      noteIdx: nextNoteIdx++,
      t: 0,
      amp: 0,
    };
    for (const m of meshes) {
      let arr = instancedEntries.get(m);
      if (!arr) {
        arr = [];
        instancedEntries.set(m, arr);
      }
      arr[idx] = entry;
      m.userData.isOrnament = true;
    }
  };

  const registerGroup = (obj, pivotOffset = new THREE.Vector3(0, 0.098, 0)) => {
    const pivotLocal = pivotOffset.clone();
    const scale = obj.scale.x;
    const anchorWorld = pivotLocal.clone().multiplyScalar(scale).applyEuler(obj.rotation).add(obj.position);
    const entry = {
      kind: 'group',
      obj,
      basePos: obj.position.clone(),
      baseRot: obj.rotation.clone(),
      baseScale: scale,
      pivotLocal,
      anchorWorld,
      noteIdx: nextNoteIdx++,
      t: 0,
      amp: 0,
    };
    groupEntries.set(obj, entry);
    obj.traverse((o) => {
      if (o.isMesh) {
        o.userData.isOrnament = true;
        o.userData.ornamentRoot = obj;
      }
    });
  };

  // 1. Glass Balls
  if (glassBalls) {
    const count = Math.round(56 * detailMult);
    const ballGeo = new THREE.SphereGeometry(0.082, 16, 12);
    const capGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.025, 8);
    capGeo.translate(0, 0.085, 0);

    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.72,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.3,
      metalness: 0.85,
    });

    const ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, count);
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, count);
    ballMesh.castShadow = castShadow;

    const ballColors = ['#dc2626', '#eab308', '#e2e8f0', '#2563eb', '#059669', '#db2777'].map(
      (c) => new THREE.Color(c)
    );

    let golden = 0;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.3 + rng() * 0.4) / count;
      const y = startY + t * ySpan;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.86 + rng() * 0.14);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.45;

      dummy.position.set(Math.cos(angle) * r, y - 0.05, Math.sin(angle) * r);
      dummy.rotation.set((rng() - 0.5) * 0.15, angle, (rng() - 0.5) * 0.15);
      const s = (0.78 + rng() * 0.42) * (1 - t * 0.28);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();

      ballMesh.setMatrixAt(i, dummy.matrix);
      capMesh.setMatrixAt(i, dummy.matrix);
      ballMesh.setColorAt(i, ballColors[i % ballColors.length]);
      registerInstanced([ballMesh, capMesh], i, dummy.position, dummy.rotation, s, new THREE.Vector3(0, 0.098, 0));
    }
    ballMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    ballMesh.computeBoundingBox();
    ballMesh.computeBoundingSphere();
    capMesh.computeBoundingBox();
    capMesh.computeBoundingSphere();
    if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
    group.add(ballMesh, capMesh);
  }

  // 1b. Glass Teardrops
  if (teardrops) {
    const count = Math.round(36 * detailMult);
    const dropGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.155),
        new THREE.Vector2(0.014, -0.115),
        new THREE.Vector2(0.044, -0.065),
        new THREE.Vector2(0.064, -0.015),
        new THREE.Vector2(0.056, 0.032),
        new THREE.Vector2(0.032, 0.066),
        new THREE.Vector2(0.015, 0.085),
        new THREE.Vector2(0.0, 0.088),
      ],
      18
    );
    const capGeo = new THREE.CylinderGeometry(0.015, 0.017, 0.022, 8);
    capGeo.translate(0, 0.095, 0);

    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.1,
      metalness: 0.78,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.3,
      metalness: 0.85,
    });

    const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, count);
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, count);
    dropMesh.castShadow = castShadow;

    const dropColors = ['#dc2626', '#eab308', '#0ea5e9', '#059669', '#9333ea', '#f1f5f9'].map(
      (c) => new THREE.Color(c)
    );

    let golden = 0.9;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.3 + rng() * 0.4) / count;
      const y = startY + t * ySpan * 0.94;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.9 + rng() * 0.11);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.42;

      dummy.position.set(Math.cos(angle) * r, y - 0.06, Math.sin(angle) * r);
      dummy.rotation.set((rng() - 0.5) * 0.12, angle, (rng() - 0.5) * 0.12);
      const s = (0.85 + rng() * 0.35) * (1 - t * 0.24);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();

      dropMesh.setMatrixAt(i, dummy.matrix);
      capMesh.setMatrixAt(i, dummy.matrix);
      dropMesh.setColorAt(i, dropColors[i % dropColors.length]);
      registerInstanced([dropMesh, capMesh], i, dummy.position, dummy.rotation, s, new THREE.Vector3(0, 0.106, 0));
    }
    dropMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    dropMesh.computeBoundingBox();
    dropMesh.computeBoundingSphere();
    capMesh.computeBoundingBox();
    capMesh.computeBoundingSphere();
    if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
    group.add(dropMesh, capMesh);
  }

  // 2. Candy Canes
  if (candyCanes) {
    const count = Math.round(28 * detailMult);
    const caneGeo = createCandyCaneGeometry();
    const caneTex = createCandyCaneTexture();
    const caneMat = new THREE.MeshStandardMaterial({
      map: caneTex,
      roughness: 0.25,
      metalness: 0.05,
    });
    const caneMesh = new THREE.InstancedMesh(caneGeo, caneMat, count);
    caneMesh.castShadow = castShadow;

    let golden = 1.2;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.4 + rng() * 0.3) / count;
      const y = startY + t * ySpan * 0.92;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.9 + rng() * 0.08);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.4;

      dummy.position.set(Math.cos(angle) * r, y - 0.06, Math.sin(angle) * r);
      dummy.rotation.set(0, -angle + Math.PI / 2, (rng() - 0.5) * 0.22);
      const s = (0.85 + rng() * 0.25) * (1 - t * 0.22);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      caneMesh.setMatrixAt(i, dummy.matrix);
      registerInstanced([caneMesh], i, dummy.position, dummy.rotation, s, new THREE.Vector3(0.045, 0.098, 0));
    }
    caneMesh.instanceMatrix.needsUpdate = true;
    caneMesh.computeBoundingBox();
    caneMesh.computeBoundingSphere();
    group.add(caneMesh);
  }

  // 3. Satin Ribbons / Bows
  if (ribbons) {
    const count = Math.round(30 * detailMult);
    const bowGeo = createBowGeometry(0.075);
    const bowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    const bowMesh = new THREE.InstancedMesh(bowGeo, bowMat, count);
    const ribbonColors = ['#dc2626', '#eab308', '#f8fafc'].map((c) => new THREE.Color(c));

    let golden = 0.6;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.35 + rng() * 0.35) / count;
      const y = startY + t * ySpan * 0.95;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.93 + rng() * 0.06);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.35;

      dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      dummy.rotation.set(0.15, -angle + Math.PI / 2, (rng() - 0.5) * 0.2);
      const s = (0.85 + rng() * 0.3) * (1 - t * 0.25);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      bowMesh.setMatrixAt(i, dummy.matrix);
      bowMesh.setColorAt(i, ribbonColors[i % ribbonColors.length]);
      registerInstanced([bowMesh], i, dummy.position, dummy.rotation, s, new THREE.Vector3(0, 0.06, 0));
    }
    bowMesh.instanceMatrix.needsUpdate = true;
    bowMesh.computeBoundingBox();
    bowMesh.computeBoundingSphere();
    if (bowMesh.instanceColor) bowMesh.instanceColor.needsUpdate = true;
    group.add(bowMesh);
  }

  // 4. Procedurally Generated Unique Snowflakes
  if (snowflakes) {
    const count = Math.round(28 * detailMult);
    const flakeMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#38bdf8',
      emissiveIntensity: 0.3,
      roughness: 0.22,
      metalness: 0.45,
    });

    let golden = 1.9;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.35 + rng() * 0.35) / count;
      const y = startY + t * ySpan * 0.94;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.91 + rng() * 0.08);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.4;

      // Each snowflake gets its own unique procedural geometry
      const flakeGeo = createUniqueSnowflakeGeometry(rng);
      const mesh = new THREE.Mesh(flakeGeo, flakeMat);
      mesh.position.set(Math.cos(angle) * r, y - 0.03, Math.sin(angle) * r);
      mesh.rotation.set((rng() - 0.5) * 0.25, -angle + Math.PI / 2, rng() * Math.PI * 0.3);
      const s = (0.85 + rng() * 0.3) * (1 - t * 0.2);
      mesh.scale.setScalar(s);
      mesh.castShadow = castShadow;
      registerGroup(mesh, new THREE.Vector3(0, 0.11, 0));
      group.add(mesh);
    }
  }

  // 5. Serif Letter Ornaments (Random Wooden or Festive Colored Letters)
  if (letters) {
    const count = Math.round(26 * detailMult);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const letterStyles = [
      { color: '#d4a373', isWood: true },
      { color: '#c89b6e', isWood: true },
      { color: '#dc2626', isWood: false },
      { color: '#16a34a', isWood: false },
      { color: '#eab308', isWood: false },
      { color: '#2563eb', isWood: false },
      { color: '#f8fafc', isWood: false },
    ];
    const planeGeo = new THREE.PlaneGeometry(0.26, 0.26);

    let golden = 0.25;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.3 + rng() * 0.4) / count;
      const y = startY + t * ySpan * 0.92;
      const r = treeMetadata.getContourRadiusAtY(y) * (1.04 + rng() * 0.06);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.38;

      const ch = alphabet[Math.floor(rng() * alphabet.length)];
      const style = letterStyles[Math.floor(rng() * letterStyles.length)];
      const tex = createSerifLetterTexture(ch, style.color, style.isWood);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.4,
        roughness: style.isWood ? 0.78 : 0.42,
        metalness: style.isWood ? 0.05 : 0.2,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.position.set(Math.cos(angle) * r, y - 0.03, Math.sin(angle) * r);
      mesh.rotation.set(0.08, -angle + Math.PI / 2, (rng() - 0.5) * 0.22);
      const s = (0.95 + rng() * 0.28) * (1 - t * 0.18);
      mesh.scale.setScalar(s);
      registerGroup(mesh, new THREE.Vector3(0, 0.11, 0));
      group.add(mesh);
    }
  }

  // 6. Cosmic Orbs (Clear glass sphere with 2-color pulsing particles + faint glassy reflection)
  const orbUpdaters = [];
  if (cosmicOrbs) {
    const orbCount = Math.round(22 * detailMult);
    const particlesPerOrb =
      detail === 'low' ? 10 : detail === 'medium' ? 18 : detail === 'high' ? 32 : 50;

    const orbRadius = 0.105;
    const sphereGeo = new THREE.SphereGeometry(orbRadius, 20, 14);
    const capGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.026, 8);
    capGeo.translate(0, orbRadius + 0.005, 0);
    const capMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.28,
      metalness: 0.85,
    });

    const cosmicPalette = [
      '#38bdf8',
      '#a855f7',
      '#ec4899',
      '#22d3ee',
      '#facc15',
      '#34d399',
      '#fb7185',
      '#818cf8',
    ];

    const isStarburst = detail === 'high' || detail === 'ultra';
    const particleTex = isStarburst ? createStarburstTexture() : createWaterDropletTexture();
    let golden = 2.1;

    for (let i = 0; i < orbCount; i++) {
      const t = (i + 0.3 + rng() * 0.4) / orbCount;
      const y = startY + t * ySpan * 0.92;
      const r = treeMetadata.getContourRadiusAtY(y) * (0.98 + rng() * 0.06);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.4;

      const orbGroup = new THREE.Group();
      orbGroup.position.set(Math.cos(angle) * r, y - 0.05, Math.sin(angle) * r);
      const s = (0.9 + rng() * 0.3) * (1 - t * 0.2);
      orbGroup.scale.setScalar(s);

      // Pick 2 distinct random colors for this orb's particles
      const idx1 = Math.floor(rng() * cosmicPalette.length);
      let idx2 = Math.floor(rng() * cosmicPalette.length);
      if (idx2 === idx1) idx2 = (idx1 + 1) % cosmicPalette.length;
      const c1 = new THREE.Color(cosmicPalette[idx1]);
      const c2 = new THREE.Color(cosmicPalette[idx2]);

      // Clear glass sphere with faint internal reflection tinted by the 2 particle colors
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
            float fresnel = pow(1.0 - ndotv, 2.4);
            // Faint specular highlight + faint inner particle reflection along glass rim
            vec3 reflectCol = mix(uColor1, uColor2, 0.5 + 0.5 * vNormal.y);
            vec3 spec = vec3(0.9, 0.96, 1.0) * pow(1.0 - ndotv, 5.0) * 0.55;
            vec3 col = reflectCol * fresnel * (0.35 + uPulse * 0.45) + spec;
            float alpha = clamp(0.12 + fresnel * 0.58, 0.12, 0.72);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
      });

      const glassSphere = new THREE.Mesh(sphereGeo, glassMat);
      const cap = new THREE.Mesh(capGeo, capMat);
      orbGroup.add(glassSphere, cap);

      // Pulsing cosmic particles inside the sphere
      const pPos = new Float32Array(particlesPerOrb * 3);
      const pColors = new Float32Array(particlesPerOrb * 3);
      const pMeta = [];
      for (let p = 0; p < particlesPerOrb; p++) {
        // Random point inside sphere (radius <= 0.72 * orbRadius)
        const u = rng();
        const v = rng();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const rad = orbRadius * 0.72 * Math.cbrt(rng());

        const col = p % 2 === 0 ? c1 : c2;
        pColors[p * 3] = col.r * 2.1;
        pColors[p * 3 + 1] = col.g * 2.1;
        pColors[p * 3 + 2] = col.b * 2.1;

        pMeta.push({
          rad,
          theta,
          phi,
          baseCol: col,
          orbitSpeed: (rng() - 0.5) * 1.8,
          pulseSpeed: 2.2 + rng() * 2.5,
          twinkleSpeed: 5.5 + rng() * 6.5,
          phase: rng() * Math.PI * 2,
        });
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
      const pMat = new THREE.PointsMaterial({
        map: particleTex,
        size: isStarburst ? 0.078 : 0.06,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const points = new THREE.Points(pGeo, pMat);
      orbGroup.add(points);

      const orbPhase = rng() * Math.PI * 2;
      orbUpdaters.push((elapsed) => {
        let pulseAccum = 0;
        for (let p = 0; p < particlesPerOrb; p++) {
          const m = pMeta[p];
          const a = m.theta + elapsed * m.orbitSpeed;
          const rPulse = m.rad * (0.85 + 0.15 * Math.sin(elapsed * m.pulseSpeed + m.phase));
          pPos[p * 3] = rPulse * Math.sin(m.phi) * Math.cos(a);
          pPos[p * 3 + 1] = rPulse * Math.cos(m.phi);
          pPos[p * 3 + 2] = rPulse * Math.sin(m.phi) * Math.sin(a);
          pulseAccum += Math.sin(elapsed * m.pulseSpeed + m.phase) * 0.5 + 0.5;

          if (isStarburst) {
            const tw = Math.sin(elapsed * m.twinkleSpeed + m.phase) * 0.5 + 0.5;
            const boost = 1.25 + Math.pow(tw, 2.0) * 2.2;
            pColors[p * 3] = m.baseCol.r * boost;
            pColors[p * 3 + 1] = m.baseCol.g * boost;
            pColors[p * 3 + 2] = m.baseCol.b * boost;
          }
        }
        pGeo.attributes.position.needsUpdate = true;
        if (isStarburst) pGeo.attributes.color.needsUpdate = true;
        const avgPulse = pulseAccum / particlesPerOrb;
        pMat.size = isStarburst ? 0.068 + avgPulse * 0.032 : 0.052 + avgPulse * 0.026;
        glassMat.uniforms.uPulse.value = 0.4 + 0.6 * (Math.sin(elapsed * 2.8 + orbPhase) * 0.5 + 0.5);
      });

      registerGroup(orbGroup, new THREE.Vector3(0, 0.123, 0));
      group.add(orbGroup);
    }
  }

  // 7. Portrait Ornaments (Flat square framed photos generated via tilegenengine.js)
  if (portraits) {
    const count = Math.round(22 * detailMult);
    const codeString =
      detail === 'low'
        ? 'preset=portrait&size=32'
        : detail === 'medium'
          ? 'preset=portrait&currentMode=highcolor'
          : 'preset=portrait&size=128&currentMode=highcolor';

    const frameGeo = new THREE.BoxGeometry(0.175, 0.175, 0.014);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.32,
      metalness: 0.78,
    });
    const loopGeo = new THREE.TorusGeometry(0.016, 0.0035, 6, 12);
    const photoGeo = new THREE.PlaneGeometry(0.145, 0.145);

    let golden = 1.45;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.3 + rng() * 0.4) / count;
      const y = startY + t * ySpan * 0.92;
      const r = treeMetadata.getContourRadiusAtY(y) * (1.02 + rng() * 0.06);
      golden += 2.39996;
      const angle = golden + (rng() - 0.5) * 0.38;

      const canvas = document.createElement('canvas');
      RetroTileEngine.renderTileFromCode(canvas, codeString);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = detail === 'low' ? THREE.NearestFilter : THREE.LinearFilter;

      const photoMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.42,
        metalness: 0.05,
      });

      const ornament = new THREE.Group();
      ornament.position.set(Math.cos(angle) * r, y - 0.04, Math.sin(angle) * r);
      ornament.rotation.set(0.06, -angle + Math.PI / 2, (rng() - 0.5) * 0.16);
      const s = (0.9 + rng() * 0.25) * (1 - t * 0.18);
      ornament.scale.setScalar(s);

      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.castShadow = castShadow;
      ornament.add(frame);

      const loop = new THREE.Mesh(loopGeo, frameMat);
      loop.position.y = 0.095;
      ornament.add(loop);

      const frontPhoto = new THREE.Mesh(photoGeo, photoMat);
      frontPhoto.position.z = 0.008;
      ornament.add(frontPhoto);

      const backPhoto = new THREE.Mesh(photoGeo, photoMat);
      backPhoto.position.z = -0.008;
      backPhoto.rotation.y = Math.PI;
      ornament.add(backPhoto);

      registerGroup(ornament, new THREE.Vector3(0, 0.111, 0));
      group.add(ornament);
    }
  }

  group.userData.tapOrnament = (hitObj, instanceId) => {
    let entry = null;
    if (hitObj && hitObj.isInstancedMesh && instanceId !== undefined) {
      const arr = instancedEntries.get(hitObj);
      if (arr) entry = arr[instanceId];
    } else if (hitObj) {
      const root = hitObj.userData.ornamentRoot || hitObj;
      entry = groupEntries.get(root) || null;
    }
    if (!entry) return null;

    entry.t = 0;
    entry.amp = 0.48;
    activeSwings.add(entry);
    return entry.noteIdx;
  };

  group.userData.update = (elapsed, dt = 0.016) => {
    if (orbUpdaters.length > 0) {
      for (const fn of orbUpdaters) fn(elapsed);
    }
    if (activeSwings.size > 0) {
      for (const entry of activeSwings) {
        entry.t += dt;
        const decay = Math.exp(-1.15 * entry.t);
        const swingAng = entry.amp * decay * Math.sin(5.8 * entry.t);

        _swingEuler.set(
          entry.baseRot.x + swingAng * 0.45,
          entry.baseRot.y,
          entry.baseRot.z + swingAng
        );
        _pivotVec
          .copy(entry.pivotLocal)
          .multiplyScalar(entry.baseScale)
          .applyEuler(_swingEuler);

        if (entry.kind === 'instanced') {
          dummy.position.copy(entry.anchorWorld).sub(_pivotVec);
          dummy.rotation.copy(_swingEuler);
          dummy.scale.setScalar(entry.baseScale);
          dummy.updateMatrix();
          for (const m of entry.meshes) {
            m.setMatrixAt(entry.idx, dummy.matrix);
            m.instanceMatrix.needsUpdate = true;
          }
        } else {
          entry.obj.position.copy(entry.anchorWorld).sub(_pivotVec);
          entry.obj.rotation.copy(_swingEuler);
        }

        if (entry.amp * decay < 0.002) {
          if (entry.kind === 'instanced') {
            dummy.position.copy(entry.basePos);
            dummy.rotation.copy(entry.baseRot);
            dummy.scale.setScalar(entry.baseScale);
            dummy.updateMatrix();
            for (const m of entry.meshes) {
              m.setMatrixAt(entry.idx, dummy.matrix);
              m.instanceMatrix.needsUpdate = true;
            }
          } else {
            entry.obj.position.copy(entry.basePos);
            entry.obj.rotation.copy(entry.baseRot);
          }
          activeSwings.delete(entry);
        }
      }
    }
  };

  return group;
}

// ---------- Garland ----------

export function generateGarland({
  treeMetadata,
  style = 'none',
  detail = 'high',
}) {
  const group = new THREE.Group();
  group.name = 'Garland';
  if (style === 'none') return group;

  const rng = createRNG(4042);
  const startY = treeMetadata.startY + 0.18;
  const endY = treeMetadata.height - 0.42;
  const ySpan = endY - startY;
  const K = 22;
  const subSteps = 16;
  const turns = 3.6;

  // Scalloped swag path wrapping around the tree contour (ported from kellyvillage.html)
  const pts = [];
  for (let k = 0; k < K; k++) {
    const t0 = k / K;
    const t1 = (k + 1) / K;
    for (let s = 0; s < subSteps; s++) {
      const u = s / subSteps;
      const t = t0 + (t1 - t0) * u;
      const y = startY + t * ySpan;
      const r = treeMetadata.getContourRadiusAtY(y) * 0.99 + 0.025;
      const angle = t * turns * Math.PI * 2 + 1.0;
      const droop = (0.09 + 0.12 * (1 - t)) * Math.sin(Math.PI * u);
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y - droop, Math.sin(angle) * r));
    }
  }

  const isTinsel = style === 'gold-tinsel' || style === 'silver-tinsel';
  const isPopcorn = style === 'popcorn-cranberry';
  const isPearls = style === 'pearls';

  const spacing = isTinsel ? 0.0095 : isPopcorn ? 0.045 : 0.038;
  const samples = [];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = pts[i].distanceTo(pts[i - 1]);
    acc += seg;
    while (acc >= spacing) {
      acc -= spacing;
      samples.push(pts[i].clone().lerp(pts[i - 1], acc / seg));
    }
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();

  if (isTinsel) {
    const densMult = detail === 'low' ? 1.5 : detail === 'medium' ? 2.2 : detail === 'ultra' ? 3.5 : 2.8;
    const per = Math.max(1, Math.round(densMult));
    const total = samples.length * per;
    const geo = new THREE.PlaneGeometry(0.0085, 0.095);
    const mat = new THREE.MeshStandardMaterial({
      color: style === 'gold-tinsel' ? '#e9b949' : '#dfe5ec',
      metalness: 0.95,
      roughness: 0.24,
      side: THREE.DoubleSide,
    });
    const im = new THREE.InstancedMesh(geo, mat, total);
    let idx = 0;
    for (const p of samples) {
      for (let j = 0; j < per; j++) {
        e.set(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2);
        q.setFromEuler(e);
        sc.setScalar(0.7 + rng() * 0.6);
        m.compose(p, q, sc);
        im.setMatrixAt(idx++, m);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  } else {
    const n = samples.length;
    const geo = isPopcorn
      ? new THREE.IcosahedronGeometry(0.022, 0)
      : new THREE.SphereGeometry(0.021, 10, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: isPopcorn ? 0.88 : 0.16,
      metalness: style === 'red-gold-beads' ? 0.65 : 0.12,
    });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const p = samples[i];
      const pop = isPopcorn && i % 4 !== 3;
      e.set(rng() * Math.PI * 2, rng() * Math.PI * 2, 0);
      q.setFromEuler(e);
      sc.setScalar(pop ? 1.0 + rng() * 0.45 : 1.0);
      m.compose(p, q, sc);
      im.setMatrixAt(i, m);

      if (style === 'red-gold-beads') {
        tmpCol.set(i % 3 === 0 ? '#e9b949' : '#c0101c');
      } else if (isPearls) {
        tmpCol.set('#f4efe6');
      } else {
        tmpCol.set(pop ? '#fff3d6' : '#a3001a');
      }
      im.setColorAt(i, tmpCol);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  return group;
}

// ---------- Tree Skirt ----------

export function createTreeSkirt(style = 'red-velvet') {
  const group = new THREE.Group();
  group.name = 'TreeSkirt';
  if (style === 'none') return group;

  const skirtGeo = new THREE.CylinderGeometry(0.45, 1.5, 0.06, 48);
  let skirtMat;
  let trimColor = '#f5efe6';

  if (style === 'red-velvet') {
    skirtMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.92 });
    trimColor = '#f5efe6';
  } else if (style === 'white-fur') {
    skirtMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.98 });
    trimColor = '#cbd5e1';
  } else if (style === 'tartan') {
    skirtMat = new THREE.MeshStandardMaterial({ map: createTartanTexture(), roughness: 0.85 });
    trimColor = '#14532d';
  } else {
    // burlap
    skirtMat = new THREE.MeshStandardMaterial({ map: createBurlapTexture(), roughness: 0.95 });
    trimColor = '#fef3c7';
  }

  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.y = 0.03;
  skirt.receiveShadow = true;
  group.add(skirt);

  const trimGeo = new THREE.TorusGeometry(1.5, 0.036, 10, 48);
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.9 });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.025;
  trim.receiveShadow = true;
  group.add(trim);

  return group;
}

// ---------- Presents Under the Tree ----------

export function generatePresents({ seed = 1337, castShadow = true, fadeIn = false }) {
  const group = new THREE.Group();
  group.name = 'Presents';

  const rng = createRNG(seed + 7777);
  const wraps = ['#dc2626', '#15803d', '#1d4ed8', '#d97706', '#f1f5f9', '#7e22ce'];
  const ribbons = ['#facc15', '#f8fafc', '#dc2626', '#16a34a'];
  const confettiPalette = ['#facc15', '#ef4444', '#22c55e', '#3b82f6', '#ec4899', '#f8fafc'];

  const activeBursts = [];
  const activeLids = [];
  const gifts = [];
  const fadeMaterials = [];
  let fadeProgress = fadeIn ? 0.0 : 1.0;

  let poofPhase = 'idle'; // 'idle' | 'waiting' | 'poofing' | 'done'
  let poofTimer = 0;
  let poofGeo = null;
  let poofMat = null;
  let poofPos = null;
  let poofVel = null;

  // Shared soft glow texture for light particles bursting from opened presents
  const sparkTex = getPresentSparkTexture();

  const count = 9 + Math.floor(rng() * 5);
  const angleOffset = rng() * Math.PI * 2;
  // Pre-allocated PointLight pool (constant light count -> zero shader recompile on click)
  const MAX_INNER_LIGHTS = 3;
  const innerLightPool = [];
  const innerLightOwners = new Array(MAX_INNER_LIGHTS).fill(null);
  for (let l = 0; l < MAX_INNER_LIGHTS; l++) {
    const pt = new THREE.PointLight('#ffd166', 0, 2.2, 2.0);
    group.add(pt);
    innerLightPool.push(pt);
  }
  let nextLightIdx = 0;

  // Shared confetti & spark geometries/materials pre-created at generation time
  const confCount = 56;
  const sharedConfGeo = new THREE.PlaneGeometry(0.03, 0.018);
  const sharedConfMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  const sparkCount = 40;
  const sharedSparkMat = new THREE.PointsMaterial({
    map: sparkTex,
    color: new THREE.Color('#ffe599').multiplyScalar(1.6),
    size: 0.085,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  for (let i = 0; i < count; i++) {
    const angle = angleOffset + (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const dist = 0.8 + rng() * 0.68;
    const w = 0.22 + rng() * 0.26;
    const h = 0.14 + rng() * 0.24;
    const d = 0.2 + rng() * 0.24;
    const lidH = Math.min(0.052, h * 0.34);

    const gift = new THREE.Group();
    gift.position.set(Math.cos(angle) * dist, h * 0.5 + 0.055, Math.sin(angle) * dist);
    gift.rotation.y = rng() * Math.PI;

    const wrapColor = wraps[Math.floor(rng() * wraps.length)];
    const boxMat = new THREE.MeshStandardMaterial({
      color: wrapColor,
      roughness: 0.55,
      metalness: 0.08,
      transparent: fadeIn,
      opacity: fadeIn ? 0 : 1,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: '#1a110b',
      roughness: 0.9,
      side: THREE.DoubleSide,
      transparent: fadeIn,
      opacity: fadeIn ? 0 : 1,
    });
    if (fadeIn) fadeMaterials.push(boxMat, innerMat);

    // Hollow open-top base box (4 walls + bottom + dark interior)
    const wallT = 0.014;
    const baseGroup = new THREE.Group();
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(w, wallT, d), boxMat);
    bottom.position.y = -h * 0.5 + wallT * 0.5;
    const wallF = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), boxMat);
    wallF.position.z = d * 0.5 - wallT * 0.5;
    const wallB = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), boxMat);
    wallB.position.z = -d * 0.5 + wallT * 0.5;
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d - wallT * 2), boxMat);
    wallL.position.x = -w * 0.5 + wallT * 0.5;
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d - wallT * 2), boxMat);
    wallR.position.x = w * 0.5 - wallT * 0.5;
    const innerPad = new THREE.Mesh(new THREE.PlaneGeometry(w - wallT * 2, d - wallT * 2), innerMat);
    innerPad.rotation.x = -Math.PI / 2;
    innerPad.position.y = -h * 0.5 + wallT + 0.002;
    baseGroup.add(bottom, wallF, wallB, wallL, wallR, innerPad);

    const rColor = ribbons[Math.floor(rng() * ribbons.length)];
    const ribMat = new THREE.MeshStandardMaterial({
      color: rColor,
      roughness: 0.3,
      metalness: 0.35,
      transparent: fadeIn,
      opacity: fadeIn ? 0 : 1,
    });
    if (fadeIn) fadeMaterials.push(ribMat);

    // Side ribbons on the base box (stopping at rim so top stays open)
    const ribF = new THREE.Mesh(new THREE.BoxGeometry(0.032, h, 0.006), ribMat);
    ribF.position.z = d * 0.5 + 0.003;
    const ribB = ribF.clone();
    ribB.position.z = -d * 0.5 - 0.003;
    const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.006, h, 0.032), ribMat);
    ribL.position.x = -w * 0.5 - 0.003;
    const ribR = ribL.clone();
    ribR.position.x = w * 0.5 + 0.003;
    baseGroup.add(ribF, ribB, ribL, ribR);

    for (const wall of [bottom, wallF, wallB, wallL, wallR]) {
      wall.castShadow = castShadow;
      wall.receiveShadow = castShadow;
    }
    innerPad.receiveShadow = castShadow;
    for (const rib of [ribF, ribB, ribL, ribR]) {
      rib.receiveShadow = castShadow;
    }
    gift.add(baseGroup);

    // Separate Lid Group (cap + lid ribbons + bow)
    const lidGroup = new THREE.Group();
    const lidW = w + 0.022;
    const lidD = d + 0.022;
    lidGroup.position.set(0, h * 0.5 - lidH * 0.25, 0);

    const lidCap = new THREE.Mesh(new THREE.BoxGeometry(lidW, lidH, lidD), boxMat);
    const lidR1 = new THREE.Mesh(new THREE.BoxGeometry(lidW + 0.006, lidH + 0.006, 0.032), ribMat);
    const lidR2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, lidH + 0.006, lidD + 0.006), ribMat);
    const bow = new THREE.Mesh(createBowGeometry(0.045), ribMat);
    bow.position.y = lidH * 0.5 + 0.01;
    bow.rotation.x = -Math.PI / 2;
    lidCap.castShadow = castShadow;
    lidCap.receiveShadow = castShadow;
    lidR1.receiveShadow = castShadow;
    lidR2.receiveShadow = castShadow;
    bow.receiveShadow = castShadow;
    lidGroup.add(lidCap, lidR1, lidR2, bow);
    gift.add(lidGroup);

    // Tag all meshes so raycasting any part identifies this present
    gift.userData.isPresent = true;
    gift.userData.opened = false;
    gift.userData.lid = lidGroup;
    gift.userData.boxHeight = h;
    gift.userData.lidHeight = lidH;
    gift.userData.baseRadius = Math.max(w, d) * 0.65;
    gift.traverse((o) => {
      o.userData.presentGroup = gift;
    });

    // Pre-allocate confetti InstancedMesh & spark Points (count=0 / drawRange=0 until opened)
    const confInst = new THREE.InstancedMesh(sharedConfGeo, sharedConfMat, confCount);
    const tmpCol = new THREE.Color();
    for (let c = 0; c < confCount; c++) {
      tmpCol.set(confettiPalette[c % confettiPalette.length]);
      confInst.setColorAt(c, tmpCol);
    }
    if (confInst.instanceColor) confInst.instanceColor.needsUpdate = true;
    confInst.count = 0;
    confInst.frustumCulled = false;
    gift.add(confInst);

    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    sparkGeo.setDrawRange(0, 0);
    const sparkMat = sharedSparkMat.clone();
    const sparkPts = new THREE.Points(sparkGeo, sparkMat);
    sparkPts.frustumCulled = false;
    gift.add(sparkPts);

    gift.userData.confInst = confInst;
    gift.userData.sparkPos = sparkPos;
    gift.userData.sparkGeo = sparkGeo;
    gift.userData.sparkMat = sparkMat;

    gifts.push(gift);
    group.add(gift);
  }

  group.userData.openPresent = (gift) => {
    if (!gift || gift.userData.opened) return false;
    gift.userData.opened = true;

    const lid = gift.userData.lid;
    const h = gift.userData.boxHeight;
    const lidH = gift.userData.lidHeight;
    const sideAng = Math.random() * Math.PI * 2;
    const throwSpeed = 0.75 + Math.random() * 0.55;

    activeLids.push({
      lid,
      floorY: -h * 0.5 + lidH * 0.5 - 0.02,
      vx: Math.cos(sideAng) * throwSpeed,
      vy: 2.35 + Math.random() * 0.55,
      vz: Math.sin(sideAng) * throwSpeed,
      vrx: (Math.random() - 0.5) * 7.5,
      vrz: (Math.random() - 0.5) * 7.5,
      settled: false,
      bounced: false,
    });

    // Reuse pooled PointLight (avoids dynamic light count change & shader recompile)
    const lightSlot = nextLightIdx;
    nextLightIdx = (nextLightIdx + 1) % innerLightPool.length;
    if (innerLightOwners[lightSlot]) {
      innerLightOwners[lightSlot].innerLight = null;
    }
    const innerLight = innerLightPool[lightSlot];
    innerLight.position.set(gift.position.x, gift.position.y + h * 0.35, gift.position.z);
    innerLight.intensity = 2.4;

    // 1. Confetti Burst (56 colorful tumbling confetti pieces)
    const confInst = gift.userData.confInst;
    const confItems = [];
    for (let c = 0; c < confCount; c++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.35 + Math.random() * 1.15;
      confItems.push({
        x: (Math.random() - 0.5) * 0.1,
        y: h * 0.45,
        z: (Math.random() - 0.5) * 0.1,
        vx: Math.cos(a) * sp,
        vy: 1.9 + Math.random() * 1.9,
        vz: Math.sin(a) * sp,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 12,
        vry: (Math.random() - 0.5) * 12,
        vrz: (Math.random() - 0.5) * 12,
      });
    }
    confInst.count = confCount;

    // 2. Glowing Light Particles Shower (40 additive sparks)
    const sparkPos = gift.userData.sparkPos;
    const sparkGeo = gift.userData.sparkGeo;
    const sparkMat = gift.userData.sparkMat;
    const sparkVel = [];
    for (let s = 0; s < sparkCount; s++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.25 + Math.random() * 0.95;
      sparkPos[s * 3] = 0;
      sparkPos[s * 3 + 1] = h * 0.45;
      sparkPos[s * 3 + 2] = 0;
      sparkVel.push({
        vx: Math.cos(a) * sp,
        vy: 1.6 + Math.random() * 1.8,
        vz: Math.sin(a) * sp,
      });
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.setDrawRange(0, sparkCount);
    sparkMat.opacity = 1.0;

    const burst = {
      confInst,
      confItems,
      confettiSettled: false,
      sparkGeo,
      sparkMat,
      sparkPos,
      sparkVel,
      floorY: -h * 0.5 - 0.01,
      age: 0,
      innerLight,
    };
    innerLightOwners[lightSlot] = burst;
    activeBursts.push(burst);

    // Check if all presents are now opened
    if (poofPhase === 'idle' && gifts.every((g) => g.userData.opened)) {
      poofPhase = 'waiting';
      poofTimer = 0;
    }

    return true;
  };

  const dummy = new THREE.Object3D();
  group.userData.gifts = gifts;
  group.userData.update = (dt) => {
    // Smooth fade-in when newly regenerated
    if (fadeProgress < 1.0) {
      fadeProgress = Math.min(1.0, fadeProgress + dt * 1.1);
      for (const m of fadeMaterials) {
        m.opacity = fadeProgress;
        if (fadeProgress >= 1.0) {
          m.transparent = false;
          m.needsUpdate = true;
        }
      }
    }

    // All-opened poof into sparkles -> regenerate new seed
    if (poofPhase === 'waiting') {
      poofTimer += dt;
      if (poofTimer >= 1.05) {
        poofPhase = 'poofing';
        poofTimer = 0;

        // Hide all opened present boxes & lids as they poof into sparkles
        for (const g of gifts) {
          g.visible = false;
        }

        const perGift = 26;
        const total = gifts.length * perGift;
        poofPos = new Float32Array(total * 3);
        const poofCol = new Float32Array(total * 3);
        poofVel = [];
        const pc = new THREE.Color();

        gifts.forEach((g, gi) => {
          for (let k = 0; k < perGift; k++) {
            const idx = gi * perGift + k;
            const a = Math.random() * Math.PI * 2;
            const sp = 0.5 + Math.random() * 1.4;
            poofPos[idx * 3] = g.position.x + (Math.random() - 0.5) * 0.16;
            poofPos[idx * 3 + 1] = g.position.y + (Math.random() - 0.5) * 0.12;
            poofPos[idx * 3 + 2] = g.position.z + (Math.random() - 0.5) * 0.16;
            poofVel.push({
              vx: Math.cos(a) * sp,
              vy: 0.75 + Math.random() * 1.65,
              vz: Math.sin(a) * sp,
            });
            pc.set(confettiPalette[(gi + k) % confettiPalette.length]).multiplyScalar(1.6);
            poofCol[idx * 3] = pc.r;
            poofCol[idx * 3 + 1] = pc.g;
            poofCol[idx * 3 + 2] = pc.b;
          }
        });

        poofGeo = new THREE.BufferGeometry();
        poofGeo.setAttribute('position', new THREE.BufferAttribute(poofPos, 3));
        poofGeo.setAttribute('color', new THREE.BufferAttribute(poofCol, 3));
        poofMat = new THREE.PointsMaterial({
          map: sparkTex,
          size: 0.12,
          vertexColors: true,
          transparent: true,
          opacity: 1.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const poofPts = new THREE.Points(poofGeo, poofMat);
        poofPts.frustumCulled = false;
        group.add(poofPts);
      }
    } else if (poofPhase === 'poofing') {
      poofTimer += dt;
      if (poofGeo && poofVel && poofPos) {
        for (let i = 0; i < poofVel.length; i++) {
          const v = poofVel[i];
          v.vy -= 1.5 * dt;
          poofPos[i * 3] += v.vx * dt;
          poofPos[i * 3 + 1] = Math.max(0.04, poofPos[i * 3 + 1] + v.vy * dt);
          poofPos[i * 3 + 2] += v.vz * dt;
        }
        poofGeo.attributes.position.needsUpdate = true;
        poofMat.opacity = Math.max(0, 1 - poofTimer / 0.9);
      }
      if (poofTimer >= 0.95) {
        poofPhase = 'done';
        if (group.userData.onAllOpened) {
          group.userData.onAllOpened();
        }
      }
    }

    // Animate flying/falling lids
    for (const item of activeLids) {
      if (item.settled) continue;
      item.vy -= 8.2 * dt;
      item.lid.position.x += item.vx * dt;
      item.lid.position.y += item.vy * dt;
      item.lid.position.z += item.vz * dt;
      item.lid.rotation.x += item.vrx * dt;
      item.lid.rotation.z += item.vrz * dt;

      if (item.lid.position.y <= item.floorY) {
        item.lid.position.y = item.floorY;
        if (!item.bounced) {
          item.bounced = true;
          item.vy = 0.75;
          item.vx *= 0.45;
          item.vz *= 0.45;
          item.vrx *= 0.35;
          item.vrz *= 0.35;
        } else {
          item.settled = true;
          item.lid.rotation.x = Math.round(item.lid.rotation.x / Math.PI) * Math.PI;
          item.lid.rotation.z = Math.round(item.lid.rotation.z / Math.PI) * Math.PI;
        }
      }
    }

    // Animate confetti & glowing light particles
    for (const b of activeBursts) {
      b.age += dt;
      if (b.innerLight) {
        b.innerLight.intensity = 1.1 + Math.max(0, 1.8 * (1 - b.age / 1.8));
      }

      if (!b.confettiSettled) {
        let anyMoving = false;
        for (let i = 0; i < b.confItems.length; i++) {
          const c = b.confItems[i];
          if (c.y > b.floorY) {
            anyMoving = true;
            c.vy -= 4.4 * dt;
            c.vx *= 1 - 0.9 * dt;
            c.vz *= 1 - 0.9 * dt;
            c.x += c.vx * dt;
            c.y += c.vy * dt;
            c.z += c.vz * dt;
            c.rx += c.vrx * dt;
            c.ry += c.vry * dt;
            c.rz += c.vrz * dt;
            if (c.y <= b.floorY) c.y = b.floorY;
          }
          dummy.position.set(c.x, c.y, c.z);
          dummy.rotation.set(c.rx, c.ry, c.rz);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          b.confInst.setMatrixAt(i, dummy.matrix);
        }
        b.confInst.instanceMatrix.needsUpdate = true;
        if (!anyMoving) {
          b.confettiSettled = true;
        }
      }

      if (b.age < 3.5) {
        for (let s = 0; s < b.sparkVel.length; s++) {
          const v = b.sparkVel[s];
          v.vy -= 2.8 * dt;
          b.sparkPos[s * 3] += v.vx * dt;
          b.sparkPos[s * 3 + 1] = Math.max(b.floorY, b.sparkPos[s * 3 + 1] + v.vy * dt);
          b.sparkPos[s * 3 + 2] += v.vz * dt;
        }
        b.sparkGeo.attributes.position.needsUpdate = true;
        b.sparkMat.opacity = Math.max(0, 1 - b.age / 3.2);
      } else if (b.sparkMat.opacity > 0) {
        b.sparkMat.opacity = 0;
        b.sparkGeo.setDrawRange(0, 0);
      }
    }
  };

  return group;
}
