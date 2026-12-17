import * as THREE from 'three';
import { createRNG } from './treeGenerator.js';

function addWheels(carGroup, length, castShadow) {
  const wheelGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.4,
    metalness: 0.75,
  });

  const zOffsets = [-length * 0.3, length * 0.3];
  const xOffsets = [-0.075, 0.075];

  for (const z of zOffsets) {
    for (const x of xOffsets) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, 0.048, z);
      carGroup.add(w);
    }
  }
}

function buildLocomotive(primaryColor, accentColor, castShadow) {
  const g = new THREE.Group();
  const len = 0.46;

  // Chassis
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.04, len),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6, metalness: 0.5 })
  );
  chassis.position.y = 0.08;
  chassis.castShadow = castShadow;
  g.add(chassis);

  // Boiler
  const boiler = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.27, 14),
    new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.35, metalness: 0.45 })
  );
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 0.16, 0.07);
  boiler.castShadow = castShadow;
  g.add(boiler);

  // Cab
  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(0.165, 0.17, 0.14),
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45, metalness: 0.25 })
  );
  cab.position.set(0, 0.185, -0.14);
  cab.castShadow = castShadow;
  g.add(cab);

  // Cab Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(0.185, 0.02, 0.16),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5 })
  );
  roof.position.set(0, 0.275, -0.14);
  g.add(roof);

  // Smokestack
  const stack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.018, 0.09, 10),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5, metalness: 0.6 })
  );
  stack.position.set(0, 0.255, 0.16);
  g.add(stack);

  // Headlight
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 8, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde68a').multiplyScalar(2.2), toneMapped: false })
  );
  lamp.position.set(0, 0.18, 0.21);
  g.add(lamp);

  // Cowcatcher
  const catcher = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.09, 4),
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4, metalness: 0.5 })
  );
  catcher.rotation.x = Math.PI / 2;
  catcher.rotation.y = Math.PI / 4;
  catcher.position.set(0, 0.07, 0.25);
  g.add(catcher);

  addWheels(g, len * 0.85, castShadow);
  return { group: g, length: len };
}

function buildTender(primaryColor, castShadow) {
  const g = new THREE.Group();
  const len = 0.28;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.11, len),
    new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.45, metalness: 0.3 })
  );
  body.position.y = 0.135;
  body.castShadow = castShadow;
  g.add(body);

  const coal = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.03, len * 0.8),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.95 })
  );
  coal.position.y = 0.195;
  g.add(coal);

  addWheels(g, len, castShadow);
  return { group: g, length: len };
}

function buildBoxcar(color, stripeColor, castShadow) {
  const g = new THREE.Group();
  const len = 0.36;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.15, len),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15 })
  );
  body.position.y = 0.155;
  body.castShadow = castShadow;
  g.add(body);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(0.172, 0.02, len + 0.01),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65 })
  );
  roof.position.y = 0.238;
  g.add(roof);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.166, 0.11, 0.1),
    new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.45 })
  );
  door.position.y = 0.15;
  g.add(door);

  addWheels(g, len, castShadow);
  return { group: g, length: len };
}

function buildPassengerCar(color, castShadow) {
  const g = new THREE.Group();
  const len = 0.4;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.15, len),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 })
  );
  body.position.y = 0.155;
  body.castShadow = castShadow;
  g.add(body);

  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, len + 0.01, 10, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 })
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 0.23;
  g.add(roof);

  // Lit windows
  const winMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fef08a').multiplyScalar(1.6),
    toneMapped: false,
  });
  for (let i = -1; i <= 1; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.055, 0.07), winMat);
    win.position.set(0, 0.17, i * 0.11);
    g.add(win);
  }

  addWheels(g, len, castShadow);
  return { group: g, length: len };
}

function buildFlatcarWithGift(flatColor, giftColor, castShadow) {
  const g = new THREE.Group();
  const len = 0.32;

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.03, len),
    new THREE.MeshStandardMaterial({ color: flatColor, roughness: 0.7 })
  );
  deck.position.y = 0.095;
  deck.castShadow = castShadow;
  g.add(deck);

  const gift = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.1, 0.16),
    new THREE.MeshStandardMaterial({ color: giftColor, roughness: 0.45 })
  );
  gift.position.y = 0.16;
  gift.castShadow = castShadow;
  g.add(gift);

  addWheels(g, len, castShadow);
  return { group: g, length: len };
}

function buildCaboose(color, castShadow) {
  const g = new THREE.Group();
  const len = 0.32;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.13, len * 0.84),
    new THREE.MeshStandardMaterial({ color, roughness: 0.45 })
  );
  body.position.y = 0.145;
  body.castShadow = castShadow;
  g.add(body);

  const cupola = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.06, 0.1),
    new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.45 })
  );
  cupola.position.y = 0.24;
  g.add(cupola);

  addWheels(g, len, castShadow);
  return { group: g, length: len };
}

export function createTrainSet({
  radius = 2.08,
  seed = 1337,
  castShadow = true,
  tunnelConfig = null,
}) {
  const group = new THREE.Group();
  group.name = 'TrainSet';
  const rng = createRNG(seed + 5150);

  // 1. Track (2 steel rails + instanced wooden ties)
  const railMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.3,
    metalness: 0.85,
  });
  const trackWidth = 0.15;
  for (const offset of [-trackWidth * 0.5, trackWidth * 0.5]) {
    const railGeo = new THREE.TorusGeometry(radius + offset, 0.008, 6, 96);
    railGeo.rotateX(Math.PI / 2);
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.y = 0.018;
    group.add(rail);
  }

  const tieCount = 72;
  const tieGeo = new THREE.BoxGeometry(0.24, 0.014, 0.036);
  const tieMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.9 });
  const ties = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
  ties.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tieCount; i++) {
    const a = (i / tieCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * radius, 0.008, Math.sin(a) * radius);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
  }
  ties.instanceMatrix.needsUpdate = true;
  group.add(ties);

  // 2. Procedurally generate train consist (locomotive + varied cars)
  const carPalette = ['#b91c1c', '#15803d', '#1d4ed8', '#d97706', '#7e22ce', '#0f766e'];
  const pickColor = () => carPalette[Math.floor(rng() * carPalette.length)];

  const cars = [];
  const locoColor = pickColor();
  cars.push(buildLocomotive(locoColor, '#eab308', castShadow));
  cars.push(buildTender(locoColor, castShadow));

  const middleCount = 3 + Math.floor(rng() * 2); // 3 or 4 middle cars
  for (let i = 0; i < middleCount; i++) {
    const roll = rng();
    if (roll < 0.35) {
      cars.push(buildBoxcar(pickColor(), '#f8fafc', castShadow));
    } else if (roll < 0.7) {
      cars.push(buildPassengerCar(pickColor(), castShadow));
    } else {
      cars.push(buildFlatcarWithGift('#78350f', pickColor(), castShadow));
    }
  }
  cars.push(buildCaboose('#dc2626', castShadow));

  cars.forEach((c) => group.add(c.group));

  // 3. Locomotive Smokestack Smoke Particles
  const smokeCount = 48;
  const smokePos = new Float32Array(smokeCount * 3);
  const smokeSize = new Float32Array(smokeCount);
  const smokeAlpha = new Float32Array(smokeCount);
  const smokeMeta = [];
  for (let i = 0; i < smokeCount; i++) {
    smokeMeta.push({
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0.35,
      vz: 0,
      age: (i / smokeCount) * 1.4,
      maxLife: 1.4,
      active: false,
    });
  }

  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const sCtx = smokeCanvas.getContext('2d');
  const sGrad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(241, 245, 249, 0.9)');
  sGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.45)');
  sGrad.addColorStop(1, 'rgba(148, 163, 184, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 64, 64);
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);
  smokeTex.colorSpace = THREE.SRGBColorSpace;

  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(smokeSize, 1));
  smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(smokeAlpha, 1));
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTexture: { value: smokeTex },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      uniform float uPixelRatio;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (220.0 / -mvPos.z);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexture;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(tex.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  group.add(smokePoints);

  let headAngle = 0;
  const speed = 0.42; // radians per second
  const stackLocal = new THREE.Vector3(0, 0.31, 0.16);

  function update(dt) {
    headAngle += speed * dt;
    let accumArc = 0;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (i > 0) {
        accumArc += (cars[i - 1].length * 0.5 + car.length * 0.5 + 0.05);
      }
      const a = headAngle - accumArc / radius;
      car.group.position.set(Math.cos(a) * radius, 0.01, Math.sin(a) * radius);
      // Orient +Z along tangent direction of increasing angle
      car.group.rotation.y = -a;
    }

    // Emit & update smokestack puffs from locomotive (cars[0]) in TrainSet-local space
    const loco = cars[0].group;
    loco.updateMatrix();
    const stackPos = stackLocal.clone().applyMatrix4(loco.matrix);

    for (let i = 0; i < smokeCount; i++) {
      const m = smokeMeta[i];
      m.age += dt;
      if (m.age >= m.maxLife || !m.active) {
        m.age = m.active ? 0 : m.age % m.maxLife;
        m.active = true;
        m.dead = false;
        m.x = stackPos.x + (Math.random() - 0.5) * 0.015;
        m.y = stackPos.y;
        m.z = stackPos.z + (Math.random() - 0.5) * 0.015;
        m.vx = (Math.random() - 0.5) * 0.05;
        m.vy = 0.28 + Math.random() * 0.14;
        m.vz = (Math.random() - 0.5) * 0.05;
      } else if (!m.dead) {
        let inTunnel = false;
        if (tunnelConfig) {
          let ang = Math.atan2(m.z, m.x);
          if (ang < 0) ang += Math.PI * 2;
          inTunnel =
            ang >= tunnelConfig.startAngle &&
            ang <= tunnelConfig.startAngle + tunnelConfig.arcAngle;
        }

        m.x += (inTunnel ? m.vx * 0.2 : m.vx) * dt;
        m.y += m.vy * dt;
        m.z += (inTunnel ? m.vz * 0.2 : m.vz) * dt;

        // Disappear if colliding with the brick tunnel ceiling
        if (inTunnel && m.y >= tunnelConfig.ceilingY) {
          m.dead = true;
        }
      }

      const life = m.age / m.maxLife;
      smokePos[i * 3] = m.x;
      smokePos[i * 3 + 1] = m.y;
      smokePos[i * 3 + 2] = m.z;
      smokeSize[i] = 0.11 + life * 0.34;
      smokeAlpha[i] = m.dead ? 0.0 : Math.sin(life * Math.PI) * 0.52;
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeGeo.attributes.aSize.needsUpdate = true;
    smokeGeo.attributes.aAlpha.needsUpdate = true;
  }

  update(0);

  return {
    group,
    update,
    getFirstPersonPose(yawOffset = 0) {
      const loco = cars[0].group;
      loco.updateMatrixWorld(true);
      const pos = new THREE.Vector3(0, 0.17, 0.25).applyMatrix4(loco.matrixWorld);
      const localLook = new THREE.Vector3(0, 0, 1.1).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        yawOffset
      );
      const target = new THREE.Vector3(0, 0.17, 0.25)
        .add(localLook)
        .applyMatrix4(loco.matrixWorld);
      return { position: pos, target };
    },
    dispose() {
      smokeTex.dispose();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    },
  };
}
