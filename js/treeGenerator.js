import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Seeded PRNG (Mulberry32)
export function createRNG(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DETAIL_LEVELS = {
  low: {
    whorls: 10,
    branchesPerWhorl: 5,
    subBranches: 2,
    needlesPerUnit: 8,
    branchSegments: 4,
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
  },
  medium: {
    whorls: 15,
    branchesPerWhorl: 6,
    subBranches: 4,
    needlesPerUnit: 14,
    branchSegments: 5,
    pixelRatioCap: 1.5,
    shadowMapSize: 1024,
  },
  high: {
    whorls: 20,
    branchesPerWhorl: 7,
    subBranches: 5,
    needlesPerUnit: 22,
    branchSegments: 6,
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
  },
  ultra: {
    whorls: 25,
    branchesPerWhorl: 8,
    subBranches: 6,
    needlesPerUnit: 32,
    branchSegments: 6,
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
  },
};

export const COLOR_PRESETS = {
  'classic-green': {
    inner: new THREE.Color('#13381f'),
    mid: new THREE.Color('#1f542f'),
    tip: new THREE.Color('#327844'),
    roughness: 0.62,
    metalness: 0.04,
  },
  'blue-spruce': {
    inner: new THREE.Color('#1d4147'),
    mid: new THREE.Color('#346970'),
    tip: new THREE.Color('#6ca3ab'),
    roughness: 0.52,
    metalness: 0.08,
  },
  'deep-emerald': {
    inner: new THREE.Color('#092415'),
    mid: new THREE.Color('#124227'),
    tip: new THREE.Color('#1e663d'),
    roughness: 0.55,
    metalness: 0.05,
  },
  frosted: {
    inner: new THREE.Color('#1c4232'),
    mid: new THREE.Color('#2f634c'),
    tip: new THREE.Color('#d8e8e6'),
    frostedMix: true,
    roughness: 0.7,
    metalness: 0.02,
  },
  'flocked-white': {
    inner: new THREE.Color('#8da6a3'),
    mid: new THREE.Color('#cbd9d7'),
    tip: new THREE.Color('#f2f7f7'),
    frostedMix: true,
    roughness: 0.85,
    metalness: 0.0,
  },
  'midnight-pine': {
    inner: new THREE.Color('#0a1714'),
    mid: new THREE.Color('#132c25'),
    tip: new THREE.Color('#214a3e'),
    roughness: 0.58,
    metalness: 0.06,
  },
};

const SPECIES_CONFIG = {
  'fraser-fir': {
    height: 5.8,
    baseRadius: 1.95,
    startY: 0.78,
    conePower: 0.92,
    droop: -0.08, // slightly upturned tips
    upturn: 0.22,
    whorlJitter: 0.12,
    barkColor: '#4a3525',
    needleMode: 'flat-spray',
    needleLength: 0.16,
    needleWidth: 0.032,
  },
  'blue-spruce': {
    height: 5.9,
    baseRadius: 2.05,
    startY: 0.72,
    conePower: 0.88,
    droop: 0.06, // stiff horizontal whorls
    upturn: 0.05,
    whorlJitter: 0.08,
    barkColor: '#463830',
    needleMode: 'sharp-radial',
    needleLength: 0.17,
    needleWidth: 0.024,
  },
  'douglas-fir': {
    height: 6.0,
    baseRadius: 2.15,
    startY: 0.74,
    conePower: 0.96,
    droop: 0.28, // graceful sweeping/drooping boughs
    upturn: 0.12,
    whorlJitter: 0.16,
    barkColor: '#453022',
    needleMode: 'soft-bottlebrush',
    needleLength: 0.19,
    needleWidth: 0.028,
  },
  'scots-pine': {
    height: 5.7,
    baseRadius: 2.05,
    startY: 0.95,
    conePower: 0.82,
    droop: 0.1,
    upturn: 0.26,
    whorlJitter: 0.26, // more organic, open, irregular tiering
    barkColor: '#7a452b', // warm reddish-brown bark
    needleMode: 'paired-fascicle',
    needleLength: 0.27,
    needleWidth: 0.022,
    sparseFactor: 0.78,
  },
};

/**
 * Creates species-specific needle geometry centered at its base (0,0,0) growing along +Y.
 */
function createNeedleGeometry(species, cfg) {
  const len = cfg.needleLength;
  const w = cfg.needleWidth;

  if (cfg.needleMode === 'flat-spray' || cfg.needleMode === 'soft-bottlebrush') {
    // Curved flat needle blade with 2 length segments for subtle natural arch
    const geo = new THREE.PlaneGeometry(w, len, 1, 2);
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / len;
      // Taper tip
      if (t > 0.75) {
        pos.setX(i, pos.getX(i) * (1 - (t - 0.75) * 2.6));
      }
      // Gentle forward/backward arch
      pos.setZ(i, Math.sin(t * Math.PI) * (len * 0.08));
    }
    geo.computeVertexNormals();
    return geo;
  }

  if (cfg.needleMode === 'sharp-radial') {
    // Rigid 4-sided tapered prism needle (Blue Spruce)
    const geo = new THREE.ConeGeometry(w * 0.65, len, 4, 1);
    geo.translate(0, len * 0.5, 0);
    return geo;
  }

  // 'paired-fascicle': Two long slender pine needles diverging in a V-tuft (Scots Pine)
  const makeSingle = (angleZ) => {
    const g = new THREE.ConeGeometry(w * 0.52, len, 3, 1);
    g.translate(0, len * 0.5, 0);
    g.rotateZ(angleZ);
    return g;
  };
  const n1 = makeSingle(0.19);
  const n2 = makeSingle(-0.19);
  const merged = mergeGeometries([n1, n2], false);
  n1.dispose();
  n2.dispose();
  return merged;
}

/**
 * Generates a tapered limb segment between start and end points.
 */
function createLimbSegment(start, end, rBottom, rTop, radialSegs) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();
  if (length < 0.001) return null;

  const geo = new THREE.CylinderGeometry(rTop, rBottom, length, radialSegs, 1);
  geo.translate(0, length * 0.5, 0);

  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );
  const mat = new THREE.Matrix4().compose(start, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

export function generateChristmasTree({
  species = 'fraser-fir',
  colorPreset = 'classic-green',
  multiColors = ['#2d6a3e'],
  flocked = false,
  detail = 'high',
  seed = 1337,
  castShadow = true,
}) {
  const cfg = SPECIES_CONFIG[species] || SPECIES_CONFIG['fraser-fir'];
  const palette = COLOR_PRESETS[colorPreset] || COLOR_PRESETS['classic-green'];
  const multiPalette = (multiColors && multiColors.length > 0 ? multiColors : ['#2d6a3e']).map(
    (c) => new THREE.Color(c)
  );
  const isMultiBranch = colorPreset === 'multi-branch';
  const isMultiNeedle = colorPreset === 'multi-needle';
  const det = DETAIL_LEVELS[detail] || DETAIL_LEVELS.high;
  const rng = createRNG(seed);

  const group = new THREE.Group();
  group.name = 'ChristmasTree';

  const woodGeometries = [];
  const needleMatrices = [];
  const needleColors = [];
  const branchTips = []; // Used to guide lights placement

  // 1. Main Trunk (segmented with slight organic sway)
  const trunkSegs = 10;
  const trunkTopY = cfg.height;
  let prevPt = new THREE.Vector3(0, 0.15, 0);
  const trunkPoints = [prevPt.clone()];

  for (let i = 1; i <= trunkSegs; i++) {
    const t = i / trunkSegs;
    const y = 0.15 + t * (trunkTopY - 0.15);
    const swayX = (rng() - 0.5) * 0.04 * (1 - t * 0.5);
    const swayZ = (rng() - 0.5) * 0.04 * (1 - t * 0.5);
    const pt = new THREE.Vector3(swayX, y, swayZ);
    trunkPoints.push(pt);

    const rB = THREE.MathUtils.lerp(0.14, 0.015, (i - 1) / trunkSegs);
    const rT = THREE.MathUtils.lerp(0.14, 0.015, t);
    const seg = createLimbSegment(prevPt, pt, rB, rT, Math.max(5, det.branchSegments));
    if (seg) woodGeometries.push(seg);
    prevPt = pt;
  }

  // Helper to get trunk center at height y
  const getTrunkCenter = (y) => {
    const t = THREE.MathUtils.clamp((y - 0.15) / (trunkTopY - 0.15), 0, 1);
    const idx = Math.min(trunkSegs - 1, Math.floor(t * trunkSegs));
    const localT = t * trunkSegs - idx;
    return new THREE.Vector3().lerpVectors(trunkPoints[idx], trunkPoints[idx + 1], localT);
  };

  // Helper to add needles along a shoot segment
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpColor = new THREE.Color();

  const populateNeedlesAlongShoot = (
    p0,
    p1,
    radialFraction,
    heightFraction,
    densityMult = 1.0,
    branchColor = null
  ) => {
    const shootDir = new THREE.Vector3().subVectors(p1, p0);
    const shootLen = shootDir.length();
    if (shootLen < 0.04) return;
    shootDir.normalize();

    // Build orthonormal basis around shootDir
    const refUp = Math.abs(shootDir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : upVec;
    const side = new THREE.Vector3().crossVectors(shootDir, refUp).normalize();
    const localUp = new THREE.Vector3().crossVectors(side, shootDir).normalize();

    const sparse = cfg.sparseFactor || 1.0;
    const count = Math.max(
      2,
      Math.round(shootLen * det.needlesPerUnit * sparse * densityMult)
    );

    for (let i = 0; i < count; i++) {
      const along = 0.08 + 0.92 * (i / count) + (rng() - 0.5) * (0.5 / count);
      const pos = new THREE.Vector3().lerpVectors(p0, p1, THREE.MathUtils.clamp(along, 0, 1));

      // Species-specific needle orientation
      const needleDir = new THREE.Vector3();
      if (cfg.needleMode === 'flat-spray') {
        // Two-ranked flat spray + slight upper rank
        const lr = rng() > 0.5 ? 1 : -1;
        const spread = 0.65 + rng() * 0.45;
        const lift = 0.18 + rng() * 0.35;
        needleDir
          .copy(shootDir)
          .multiplyScalar(0.65)
          .addScaledVector(side, lr * spread)
          .addScaledVector(localUp, lift)
          .normalize();
      } else if (cfg.needleMode === 'sharp-radial') {
        // Stiff radial 360 around twig, angled forward ~50 deg
        const theta = rng() * Math.PI * 2;
        const rad = 0.78 + rng() * 0.25;
        needleDir
          .copy(shootDir)
          .multiplyScalar(0.62)
          .addScaledVector(side, Math.cos(theta) * rad)
          .addScaledVector(localUp, Math.sin(theta) * rad)
          .normalize();
      } else if (cfg.needleMode === 'soft-bottlebrush') {
        // Lush full radial around shoot
        const theta = rng() * Math.PI * 2;
        const rad = 0.85 + rng() * 0.3;
        needleDir
          .copy(shootDir)
          .multiplyScalar(0.55)
          .addScaledVector(side, Math.cos(theta) * rad)
          .addScaledVector(localUp, Math.sin(theta) * rad)
          .normalize();
      } else {
        // paired-fascicle (Scots Pine): clustered mostly toward outer 65% of shoot
        if (along < 0.28 && rng() > 0.35) continue;
        const theta = rng() * Math.PI * 2;
        const rad = 0.7 + rng() * 0.35;
        needleDir
          .copy(shootDir)
          .multiplyScalar(0.68)
          .addScaledVector(side, Math.cos(theta) * rad)
          .addScaledVector(localUp, Math.sin(theta) * rad)
          .normalize();
      }

      dummy.position.copy(pos);
      dummy.quaternion.setFromUnitVectors(upVec, needleDir);
      dummy.rotateY(rng() * Math.PI * 2);

      const scaleVar = (0.78 + rng() * 0.42) * (flocked ? 1.08 : 1.0);
      const tipScale = 1.0 - along * 0.15;
      dummy.scale.set(scaleVar, scaleVar * tipScale, scaleVar);
      dummy.updateMatrix();
      needleMatrices.push(dummy.matrix.clone());

      // Compute needle color (blends inner -> mid -> tip based on radial exposure & randomness)
      const exposure = THREE.MathUtils.clamp(
        radialFraction * 0.55 + along * 0.45 + (rng() - 0.5) * 0.22,
        0,
        1
      );
      if (isMultiNeedle) {
        const picked = multiPalette[Math.floor(rng() * multiPalette.length)];
        tmpColor.copy(picked);
        tmpColor.multiplyScalar(0.75 + exposure * 0.35);
      } else if (isMultiBranch && branchColor) {
        tmpColor.copy(branchColor);
        tmpColor.multiplyScalar(0.68 + exposure * 0.42);
      } else if (palette.frostedMix) {
        if (exposure < 0.52) {
          tmpColor.lerpColors(palette.inner, palette.mid, exposure / 0.52);
        } else {
          tmpColor.lerpColors(palette.mid, palette.tip, (exposure - 0.52) / 0.48);
        }
      } else {
        if (exposure < 0.5) {
          tmpColor.lerpColors(palette.inner, palette.mid, exposure * 2);
        } else {
          tmpColor.lerpColors(palette.mid, palette.tip, (exposure - 0.5) * 2);
        }
      }
      // Apply heavy snow flocking on outer & upward-angled needles when enabled
      if (flocked) {
        const upBias = THREE.MathUtils.clamp(needleDir.y * 0.5 + 0.5, 0, 1);
        const flockAmount = THREE.MathUtils.clamp(
          (exposure * 0.65 + upBias * 0.45 - 0.15) * 1.35,
          0.12,
          0.96
        );
        tmpColor.lerp(new THREE.Color('#eef5f6'), flockAmount);
      }
      // Subtle vertical brightness gradient
      tmpColor.offsetHSL(0, 0, (heightFraction - 0.3) * 0.03);
      needleColors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 2. Whorls of Branches
  const whorlCount = det.whorls;
  const heightSpan = cfg.height - 0.35 - cfg.startY;
  let goldenAngle = 0;

  for (let w = 0; w < whorlCount; w++) {
    const hFrac = w / Math.max(1, whorlCount - 1); // 0 at bottom, 1 near top
    const whorlY = cfg.startY + hFrac * heightSpan;
    const trunkPos = getTrunkCenter(whorlY);

    // Conical radius envelope
    const envelope = Math.pow(1 - hFrac * 0.92, cfg.conePower);
    const maxBranchLen = cfg.baseRadius * envelope * (0.9 + rng() * 0.2);

    // Fewer branches near very top
    const numBranches = Math.max(
      3,
      Math.round(det.branchesPerWhorl * (1 - hFrac * 0.45))
    );

    goldenAngle += 2.39996; // Golden angle offset between whorls

    for (let b = 0; b < numBranches; b++) {
      const az =
        goldenAngle +
        (b / numBranches) * Math.PI * 2 +
        (rng() - 0.5) * cfg.whorlJitter * 1.4;

      const branchY = whorlY + (rng() - 0.5) * cfg.whorlJitter * 0.25;
      const bLen = maxBranchLen * (0.82 + rng() * 0.34);

      const dirX = Math.cos(az);
      const dirZ = Math.sin(az);

      // 3-segment curved primary branch (base -> mid -> tip)
      const p0 = new THREE.Vector3(trunkPos.x, branchY, trunkPos.z);

      const midDist = bLen * 0.52;
      const midDrop = -bLen * cfg.droop * 0.55 + hFrac * 0.12;
      const p1 = new THREE.Vector3(
        p0.x + dirX * midDist,
        p0.y + midDrop,
        p0.z + dirZ * midDist
      );

      const tipDrop = -bLen * cfg.droop * 0.45 + bLen * cfg.upturn + hFrac * 0.18;
      const p2 = new THREE.Vector3(
        p0.x + dirX * bLen,
        p0.y + tipDrop,
        p0.z + dirZ * bLen
      );

      const rBase = THREE.MathUtils.lerp(0.042, 0.012, hFrac);
      const rMid = rBase * 0.62;
      const rTip = 0.006;

      const seg1 = createLimbSegment(p0, p1, rBase, rMid, det.branchSegments);
      const seg2 = createLimbSegment(p1, p2, rMid, rTip, Math.max(4, det.branchSegments - 1));
      if (seg1) woodGeometries.push(seg1);
      if (seg2) woodGeometries.push(seg2);

      branchTips.push({ pos: p2.clone(), hFrac, radius: bLen });

      const branchColor = isMultiBranch
        ? multiPalette[Math.floor(rng() * multiPalette.length)]
        : null;

      // Needles on outer primary branch
      populateNeedlesAlongShoot(p0, p1, 0.35, hFrac, 0.65, branchColor);
      populateNeedlesAlongShoot(p1, p2, 0.85, hFrac, 1.15, branchColor);

      // Secondary lateral sub-branches
      const subCount = Math.max(1, Math.round(det.subBranches * (1 - hFrac * 0.55)));
      for (let s = 0; s < subCount; s++) {
        const tAttach = 0.22 + (s / Math.max(1, subCount)) * 0.66;
        const attachPt =
          tAttach < 0.52
            ? new THREE.Vector3().lerpVectors(p0, p1, tAttach / 0.52)
            : new THREE.Vector3().lerpVectors(p1, p2, (tAttach - 0.52) / 0.48);

        const sideSign = s % 2 === 0 ? 1 : -1;
        const subAz = az + sideSign * (0.45 + rng() * 0.35);
        const subLen = bLen * (0.48 - tAttach * 0.25) * (0.8 + rng() * 0.4);
        const subYOffset = -subLen * cfg.droop * 0.2 + subLen * cfg.upturn * 0.5;

        const subEnd = new THREE.Vector3(
          attachPt.x + Math.cos(subAz) * subLen,
          attachPt.y + subYOffset,
          attachPt.z + Math.sin(subAz) * subLen
        );

        const subGeo = createLimbSegment(
          attachPt,
          subEnd,
          rMid * 0.65,
          0.004,
          4
        );
        if (subGeo) woodGeometries.push(subGeo);

        populateNeedlesAlongShoot(attachPt, subEnd, 0.72, hFrac, 1.05, branchColor);
      }
    }
  }

  // 3. Leader shoot at the very top
  const leaderBase = getTrunkCenter(cfg.height - 0.45);
  const leaderTop = new THREE.Vector3(leaderBase.x, cfg.height + 0.12, leaderBase.z);
  const leaderColor = isMultiBranch
    ? multiPalette[Math.floor(rng() * multiPalette.length)]
    : null;
  populateNeedlesAlongShoot(leaderBase, leaderTop, 1.0, 1.0, 1.3, leaderColor);

  // Merge all wooden branch geometries into 1 mesh
  if (woodGeometries.length > 0) {
    const mergedWood = mergeGeometries(woodGeometries, false);
    woodGeometries.forEach((g) => g.dispose());

    const barkMat = new THREE.MeshStandardMaterial({
      color: cfg.barkColor,
      roughness: 0.92,
      metalness: 0.02,
    });
    const woodMesh = new THREE.Mesh(mergedWood, barkMat);
    woodMesh.castShadow = castShadow;
    woodMesh.receiveShadow = castShadow;
    group.add(woodMesh);
  }

  // Create InstancedMesh for all needles
  const needleGeo = createNeedleGeometry(species, cfg);
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: flocked ? Math.max(palette.roughness, 0.86) : palette.roughness,
    metalness: flocked ? 0.0 : palette.metalness,
    side: cfg.needleMode === 'flat-spray' || cfg.needleMode === 'soft-bottlebrush'
      ? THREE.DoubleSide
      : THREE.FrontSide,
  });

  const needleCount = needleMatrices.length;
  const instancedNeedles = new THREE.InstancedMesh(needleGeo, needleMat, needleCount);
  instancedNeedles.castShadow = castShadow;
  instancedNeedles.receiveShadow = castShadow;

  const c = new THREE.Color();
  for (let i = 0; i < needleCount; i++) {
    instancedNeedles.setMatrixAt(i, needleMatrices[i]);
    c.setRGB(needleColors[i * 3], needleColors[i * 3 + 1], needleColors[i * 3 + 2]);
    instancedNeedles.setColorAt(i, c);
  }
  instancedNeedles.instanceMatrix.needsUpdate = true;
  if (instancedNeedles.instanceColor) instancedNeedles.instanceColor.needsUpdate = true;
  group.add(instancedNeedles);

  // Contour helper for lights & ornaments
  const getContourRadiusAtY = (y) => {
    const hFrac = THREE.MathUtils.clamp((y - cfg.startY) / heightSpan, 0, 1);
    return cfg.baseRadius * Math.pow(1 - hFrac * 0.92, cfg.conePower) * 0.96;
  };

  return {
    group,
    stats: {
      needleCount,
      branchTipsCount: branchTips.length,
    },
    metadata: {
      height: cfg.height,
      startY: cfg.startY,
      baseRadius: cfg.baseRadius,
      getContourRadiusAtY,
      leaderTop,
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    },
  };
}
