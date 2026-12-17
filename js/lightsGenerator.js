import * as THREE from 'three';
import { createRNG } from './treeGenerator.js';

export const LIGHT_PALETTES = {
  'warm-white': ['#ffd07b', '#ffda91', '#ffc461'],
  multicolor: ['#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#0a84ff', '#bf5af2'],
  'ice-blue': ['#b8ecff', '#5ac8fa', '#ffffff', '#70d7ff'],
  'red-green': ['#ff2d20', '#28cd41', '#ff3b30', '#30d158'],
  'candy-cane': ['#ff2d20', '#ffffff', '#ff3b30', '#f2f2f7'],
};

function createMiniBulbGeometry() {
  // Slender teardrop mini-light bulb pointing along +Y
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.013, 0.005),
    new THREE.Vector2(0.015, 0.018),
    new THREE.Vector2(0.011, 0.036),
    new THREE.Vector2(0.004, 0.048),
    new THREE.Vector2(0.0, 0.052),
  ];
  return new THREE.LatheGeometry(points, 8);
}

function createC9BulbGeometry() {
  // Classic faceted/strawberry C9 bulb pointing along +Y
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.032, 0.006),
    new THREE.Vector2(0.042, 0.025),
    new THREE.Vector2(0.038, 0.055),
    new THREE.Vector2(0.024, 0.085),
    new THREE.Vector2(0.009, 0.103),
    new THREE.Vector2(0.0, 0.108),
  ];
  // 8 radial segments gives a subtle vintage faceted look
  return new THREE.LatheGeometry(points, 8);
}

function createSocketGeometry(isC9) {
  const r = isC9 ? 0.022 : 0.009;
  const h = isC9 ? 0.032 : 0.018;
  const geo = new THREE.CylinderGeometry(r * 1.05, r * 0.85, h, 8);
  geo.translate(0, -h * 0.5, 0);
  return geo;
}

export function generateChristmasLights({
  treeMetadata,
  lightType = 'mini',
  palette = 'multicolor',
  density = 100, // 40..160
  seed = 1337,
  detail = 'high',
  advancedLighting = false,
}) {
  const group = new THREE.Group();
  group.name = 'ChristmasLights';

  const isC9 = lightType === 'c9';
  const rng = createRNG(seed + 999);
  const colorsHex = LIGHT_PALETTES[palette] || LIGHT_PALETTES.multicolor;
  const paletteColors = colorsHex.map((h) => new THREE.Color(h));

  const startY = treeMetadata.startY + 0.15;
  const endY = treeMetadata.height - 0.35;
  const ySpan = endY - startY;

  // Number of spiral turns scales with density
  const densityFactor = density / 100;
  const turns = (isC9 ? 7.5 : 11.5) * (0.65 + 0.35 * densityFactor);
  const curveSteps = detail === 'low' ? 140 : detail === 'medium' ? 220 : 320;

  const spiralPoints = [];
  for (let i = 0; i <= curveSteps; i++) {
    const t = i / curveSteps;
    const y = startY + t * ySpan;
    const baseR = treeMetadata.getContourRadiusAtY(y);
    // Scalloped drape between branches
    const drape = Math.sin(t * turns * Math.PI * 2 * 3) * 0.045 * (1 - t * 0.6);
    const r = Math.max(0.08, baseR * 0.98 + (rng() - 0.5) * 0.04);
    const angle = t * turns * Math.PI * 2;

    spiralPoints.push(
      new THREE.Vector3(
        Math.cos(angle) * r,
        y - Math.abs(drape),
        Math.sin(angle) * r
      )
    );
  }

  const curve = new THREE.CatmullRomCurve3(spiralPoints);

  // 1. Dark green wire cord
  const wireRadius = isC9 ? 0.0085 : 0.0045;
  const wireSegs = detail === 'low' ? 120 : detail === 'medium' ? 200 : 280;
  const wireGeo = new THREE.TubeGeometry(curve, wireSegs, wireRadius, 5, false);
  const wireMat = new THREE.MeshStandardMaterial({
    color: '#0f2417',
    roughness: 0.85,
    metalness: 0.05,
  });
  const wireMesh = new THREE.Mesh(wireGeo, wireMat);
  group.add(wireMesh);

  // 2. Bulbs & Sockets along the curve
  const baseBulbCount = isC9 ? 95 : 220;
  const detailScale = detail === 'low' ? 0.6 : detail === 'medium' ? 0.85 : 1.0;
  const bulbCount = Math.max(20, Math.round(baseBulbCount * densityFactor * detailScale));

  const bulbGeo = isC9 ? createC9BulbGeometry() : createMiniBulbGeometry();
  const socketGeo = createSocketGeometry(isC9);

  // HDR-ready unlit material so bloom makes bulbs glow vibrantly
  const bulbMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });

  const socketMat = new THREE.MeshStandardMaterial({
    color: '#12291a',
    roughness: 0.75,
    metalness: 0.1,
  });

  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
  const socketMesh = new THREE.InstancedMesh(socketGeo, socketMat, bulbCount);

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);

  const bulbData = []; // Stores base color, phase, speed, normalized position for animations
  const tmpColor = new THREE.Color();

  for (let i = 0; i < bulbCount; i++) {
    const t = i / (bulbCount - 1);
    const pos = curve.getPointAt(t);

    // Orient bulb outward + slightly upward/downward organically
    const outward = new THREE.Vector3(pos.x, 0, pos.z).normalize();
    const tiltY = isC9 ? -0.35 + (rng() - 0.5) * 0.45 : 0.25 + (rng() - 0.5) * 0.7;
    const dir = outward
      .clone()
      .add(new THREE.Vector3((rng() - 0.5) * 0.35, tiltY, (rng() - 0.5) * 0.35))
      .normalize();

    dummy.position.copy(pos);
    dummy.quaternion.setFromUnitVectors(up, dir);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();

    bulbMesh.setMatrixAt(i, dummy.matrix);
    socketMesh.setMatrixAt(i, dummy.matrix);

    const baseColor = paletteColors[i % paletteColors.length];
    const lum = 0.2126 * baseColor.r + 0.7152 * baseColor.g + 0.0722 * baseColor.b;
    // Normalize luminance so red, blue, cyan, and purple bulbs all trigger bloom equally
    const lumBoost = Math.min(2.8, 0.95 / Math.max(0.18, lum));
    const glowColor = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.14);

    bulbData.push({
      t,
      pos: pos.clone(),
      baseColor: glowColor,
      lumBoost,
      phase: rng() * Math.PI * 2,
      speed: 1.5 + rng() * 2.5,
    });

    tmpColor.copy(glowColor).multiplyScalar(2.1 * lumBoost);
    bulbMesh.setColorAt(i, tmpColor);
  }

  bulbMesh.instanceMatrix.needsUpdate = true;
  socketMesh.instanceMatrix.needsUpdate = true;
  if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

  group.add(wireMesh);
  group.add(socketMesh);
  group.add(bulbMesh);

  // Accent / Real-Time Dynamic Bounce Lights
  const accentLights = [];
  const dynamicLightClusters = [];
  const bulbInstantRGB = new Float32Array(bulbCount * 3);

  if (advancedLighting) {
    // 10 well-spaced local tree-branch lights nestled along the tree tiers (balanced shader cost)
    const tiers = [
      { frac: 0.18, count: 4, rMult: 0.94, range: 3.6, baseInt: 1.9 },
      { frac: 0.48, count: 3, rMult: 0.90, range: 3.2, baseInt: 1.75 },
      { frac: 0.78, count: 3, rMult: 0.86, range: 2.8, baseInt: 1.55 },
    ];
    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      const y = startY + tier.frac * ySpan;
      const r = Math.max(0.35, treeMetadata.getContourRadiusAtY(y) * tier.rMult + 0.12);
      for (let a = 0; a < tier.count; a++) {
        const ang = (a / tier.count) * Math.PI * 2 + ti * 0.65;
        const pl = new THREE.PointLight('#ffffff', 0.5, tier.range, 2.0);
        pl.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
        group.add(pl);

        // Track only the 3 closest bulbs so local flashes/twinkles create crisp real-time light pockets
        const nearest = bulbData
          .map((bd, idx) => ({ idx, distSq: bd.pos.distanceToSquared(pl.position) }))
          .sort((u, v) => u.distSq - v.distSq)
          .slice(0, 3)
          .map((item) => item.idx);

        dynamicLightClusters.push({ light: pl, nearest, baseInt: tier.baseInt });
      }
    }
  } else if (detail !== 'low') {
    const numPointLights = detail === 'medium' ? 2 : 3;
    for (let i = 0; i < numPointLights; i++) {
      const frac = 0.25 + (i / numPointLights) * 0.55;
      const avgColor = paletteColors[i % paletteColors.length];
      const pl = new THREE.PointLight(avgColor, 1.4, 4.5, 1.8);
      pl.position.set(
        Math.cos(i * 2.1) * 0.65,
        startY + frac * ySpan,
        Math.sin(i * 2.1) * 0.65
      );
      group.add(pl);
      accentLights.push(pl);
    }
  }

  const _tmpColor = new THREE.Color();
  let lastSteadyGlow = -1;

  return {
    group,
    bulbCount,
    update(time, effect = 'twinkle', glowIntensity = 1.0) {
      if (effect === 'steady') {
        if (lastSteadyGlow === glowIntensity) return;
        lastSteadyGlow = glowIntensity;
      } else {
        lastSteadyGlow = -1;
      }

      for (let i = 0; i < bulbCount; i++) {
        const d = bulbData[i];
        let intensity = 2.0;

        if (effect === 'steady') {
          intensity = 2.05;
        } else if (effect === 'twinkle') {
          const wave = Math.sin(time * d.speed + d.phase);
          intensity = 1.15 + (wave * 0.5 + 0.5) * 1.45;
        } else if (effect === 'sparkle') {
          const s1 = Math.sin(time * (d.speed * 1.8) + d.phase);
          const flash = s1 > 0.88 ? 2.6 : 0.0;
          intensity = 1.0 + flash + (Math.sin(time + d.phase) * 0.5 + 0.5) * 0.4;
        } else if (effect === 'chase') {
          const wave = Math.sin(d.t * 28 - time * 5.0);
          intensity = wave > 0 ? 0.85 + wave * 2.1 : 0.45;
        }

        const scalar = intensity * d.lumBoost * glowIntensity;
        _tmpColor.copy(d.baseColor).multiplyScalar(scalar);
        bulbMesh.setColorAt(i, _tmpColor);

        if (advancedLighting) {
          bulbInstantRGB[i * 3] = d.baseColor.r * intensity;
          bulbInstantRGB[i * 3 + 1] = d.baseColor.g * intensity;
          bulbInstantRGB[i * 3 + 2] = d.baseColor.b * intensity;
        }
      }
      if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

      if (advancedLighting) {
        for (const cl of dynamicLightClusters) {
          let rSum = 0;
          let gSum = 0;
          let bSum = 0;
          const n = cl.nearest.length || 1;
          for (let k = 0; k < cl.nearest.length; k++) {
            const bi = cl.nearest[k] * 3;
            rSum += bulbInstantRGB[bi];
            gSum += bulbInstantRGB[bi + 1];
            bSum += bulbInstantRGB[bi + 2];
          }
          const avgR = rSum / n;
          const avgG = gSum / n;
          const avgB = bSum / n;
          const peak = Math.max(0.001, avgR, avgG, avgB);
          cl.light.color.setRGB(avgR / peak, avgG / peak, avgB / peak);
          // Balanced high-contrast curve: dark when local bulbs dim, rich colored bounce when bright
          const localNorm = THREE.MathUtils.clamp((avgR + avgG + avgB) / 2.4, 0, 1.25);
          cl.light.intensity = cl.baseInt * (0.04 + Math.pow(localNorm, 1.65)) * glowIntensity;
        }
      } else {
        for (const pl of accentLights) {
          pl.intensity = 1.4 * glowIntensity;
        }
      }
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    },
  };
}

/**
 * Creates a classic 3D 5-pointed star topper with warm golden glow.
 */
export function createStarTopper(position) {
  const group = new THREE.Group();
  group.position.copy(position);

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
    emissiveIntensity: 1.6,
    roughness: 0.25,
    metalness: 0.7,
    toneMapped: false,
  });

  const starMesh = new THREE.Mesh(extrudeGeo, starMat);
  starMesh.position.y = 0.2;
  group.add(starMesh);

  // Spiral wire base mount
  const mountGeo = new THREE.ConeGeometry(0.06, 0.18, 12, 1, true);
  const mountMat = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    roughness: 0.35,
    metalness: 0.8,
  });
  const mount = new THREE.Mesh(mountGeo, mountMat);
  mount.position.y = -0.04;
  group.add(mount);

  const starLight = new THREE.PointLight('#ffd166', 1.8, 3.5, 2.0);
  starLight.position.set(0, 0.2, 0.15);
  group.add(starLight);

  return group;
}
