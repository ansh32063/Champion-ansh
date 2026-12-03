import * as THREE from 'three';
import { BatSpec, JerseyKit, PlayerProfile } from './types';
import {
  createBatStickerTexture,
  createEyeTexture,
  createForearmTattooTexture,
  createHumanFaceTexture,
  createRealisticJerseyTexture,
  createSkinBumpTexture,
} from './textures';

export interface HumanRigRefs {
  armsPivot: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legGroupL: THREE.Group;
  legGroupR: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  batGroup?: THREE.Group;
}

let sharedBumpTex: THREE.CanvasTexture | null = null;
function getSkinBump(): THREE.CanvasTexture {
  if (!sharedBumpTex) sharedBumpTex = createSkinBumpTexture();
  return sharedBumpTex;
}

function createLatheLimb(points: [number, number][], material: THREE.Material): THREE.Mesh {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, 18);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildSculptedHumanHead(
  player: PlayerProfile,
  jersey: JerseyKit,
  withHelmet: boolean,
  renderer?: THREE.WebGLRenderer,
): THREE.Group {
  const headGroup = new THREE.Group();
  const faceTex = createHumanFaceTexture(player, renderer);
  const bumpTex = getSkinBump();

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    bumpMap: bumpTex,
    bumpScale: 0.0022,
    roughness: 0.56,
    metalness: 0.02,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: player.skin,
    bumpMap: bumpTex,
    bumpScale: 0.002,
    roughness: 0.56,
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: player.hair, roughness: 0.88 });

  // Anatomically deformed cranium + cheekbones + eye sockets + jawline
  const skullGeo = new THREE.SphereGeometry(0.142, 40, 32);
  const pos = skullGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i) * 1.18; // Human cranial aspect ratio
    let z = pos.getZ(i);

    // Taper jaw/chin cleanly
    if (y < 0) {
      const jawT = Math.min(1, -y / 0.165);
      const jawWidth = player.faceShape === 'broad' ? 0.25 : player.faceShape === 'sharp' ? 0.36 : 0.31;
      x *= 1 - jawT * jawWidth;
      if (z > 0) z *= 1 - jawT * 0.1;
      else z *= 1 - jawT * 0.36;
    }

    // Brow ridge protrusion
    if (z > 0.095 && y > 0.022 && y < 0.055 && Math.abs(x) < 0.075) {
      z += 0.009;
    }

    // Subtle eye socket recesses at x = ±0.038, y = 0.014
    if (z > 0.09 && Math.abs(Math.abs(x) - 0.038) < 0.024 && Math.abs(y - 0.014) < 0.018) {
      z -= 0.011;
    }

    // Zygomatic cheekbones
    if (z > 0.05 && Math.abs(x) > 0.05 && Math.abs(x) < 0.1 && y > -0.035 && y < 0.008) {
      z += 0.008;
      x += Math.sign(x) * 0.004;
    }

    pos.setXYZ(i, x, y, z);
  }
  skullGeo.computeVertexNormals();

  const headMesh = new THREE.Mesh(skullGeo, faceMat);
  headMesh.rotation.y = -Math.PI / 2; // Align u=0.5 directly forward (+Z)
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Recessed Glossy 3D Eyeballs inside eye sockets
  const eyeTex = createEyeTexture(player.eyeColor, renderer);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  [-0.036, 0.036].forEach((ex) => {
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 14), eyeMat);
    eyeball.rotation.y = -Math.PI / 2;
    eyeball.position.set(ex, 0.015, 0.121);
    headGroup.add(eyeball);
  });

  // Sculpted 3D Nose (Bridge + Tip)
  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.048, 10), skinMat);
  noseBridge.rotation.x = -0.24;
  noseBridge.position.set(0, 0.004, 0.138);
  headGroup.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), skinMat);
  noseTip.scale.set(1.05, 0.85, 1.15);
  noseTip.position.set(0, -0.017, 0.146);
  headGroup.add(noseTip);

  // Sculpted 3D Ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), skinMat);
    ear.scale.set(0.42, 1.28, 0.72);
    ear.rotation.z = side * -0.14;
    ear.position.set(side * 0.138, 0.004, -0.006);
    headGroup.add(ear);
  });

  // 3D Sculpted Beard Shell for Kohli / Full Beard
  if (player.beardStyle === 'kohli' || player.beardStyle === 'full') {
    const beardGeo = new THREE.SphereGeometry(0.144, 28, 20, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.42);
    const bPos = beardGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let x = bPos.getX(i);
      const y = bPos.getY(i) * 1.18;
      let z = bPos.getZ(i);
      const jawT = Math.min(1, Math.max(0, -y / 0.165));
      const jawWidth = player.faceShape === 'broad' ? 0.23 : 0.33;
      x *= 1 - jawT * jawWidth;
      if (z < 0) z *= 1 - jawT * 0.34;
      bPos.setXYZ(i, x, y, z);
    }
    beardGeo.computeVertexNormals();
    const beardMesh = new THREE.Mesh(beardGeo, hairMat);
    beardMesh.position.y = -0.004;
    headGroup.add(beardMesh);
  }

  // Helmet OR Sculpted Layered Hair
  if (withHelmet) {
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: jersey.helmet,
      roughness: 0.26,
      metalness: 0.25,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.164, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.58),
      helmetMat,
    );
    dome.position.y = 0.022;
    dome.castShadow = true;
    headGroup.add(dome);

    const peak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.156, 0.166, 0.016, 20, 1, false, -0.82, 1.64),
      helmetMat,
    );
    peak.position.set(0, 0.048, 0.036);
    peak.rotation.x = 0.15;
    headGroup.add(peak);

    [-1, 1].forEach((side) => {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.11, 0.12), helmetMat);
      flap.position.set(side * 0.15, -0.02, 0.02);
      headGroup.add(flap);
    });

    const grilleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.18 });
    [-0.046, -0.086].forEach((gy) => {
      const bar = new THREE.Mesh(new THREE.TorusGeometry(0.153, 0.0052, 8, 20, Math.PI * 0.72), grilleMat);
      bar.rotation.x = Math.PI / 2;
      bar.rotation.z = Math.PI * 0.14;
      bar.position.set(0, gy, 0.02);
      headGroup.add(bar);
    });
  } else {
    const hairBase = new THREE.Mesh(
      new THREE.SphereGeometry(0.147, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat,
    );
    hairBase.position.y = 0.022;
    headGroup.add(hairBase);

    if (player.hairStyle === 'pompadour' || player.hairStyle === 'fade') {
      // Virat Kohli signature swept-up textured front quiff & side fade
      for (let k = -3; k <= 3; k++) {
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.105, 8), hairMat);
        lock.position.set(k * 0.025, 0.154 - Math.abs(k) * 0.009, 0.052 - Math.abs(k) * 0.005);
        lock.rotation.x = -0.52;
        lock.rotation.z = -k * 0.12;
        headGroup.add(lock);
      }
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 12), hairMat);
      crown.scale.set(0.92, 0.52, 1.18);
      crown.position.set(0, 0.142, 0.01);
      headGroup.add(crown);
    } else if (player.hairStyle === 'swept') {
      const sweep = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), hairMat);
      sweep.scale.set(1.06, 0.44, 1.18);
      sweep.position.set(0.015, 0.136, 0.015);
      headGroup.add(sweep);
    }
  }

  return headGroup;
}

export function buildRealisticHumanCricketer(
  player: PlayerProfile,
  jersey: JerseyKit,
  bat: BatSpec | null,
  options: { withHelmet?: boolean; withPads?: boolean; renderer?: THREE.WebGLRenderer } = {},
): THREE.Group {
  const withHelmet = options.withHelmet ?? false;
  const withPads = options.withPads ?? (withHelmet || bat !== null);
  const renderer = options.renderer;

  const group = new THREE.Group();
  const bumpTex = getSkinBump();

  const skinMat = new THREE.MeshStandardMaterial({
    color: player.skin,
    bumpMap: bumpTex,
    bumpScale: 0.0018,
    roughness: 0.56,
  });
  const forearmMat = player.tattoo
    ? new THREE.MeshStandardMaterial({
        map: createForearmTattooTexture(player.skin, renderer),
        bumpMap: bumpTex,
        bumpScale: 0.0018,
        roughness: 0.56,
      })
    : skinMat;
  const sleeveMat = new THREE.MeshStandardMaterial({ color: jersey.primary, roughness: 0.68 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: jersey.pants, roughness: 0.72 });
  const padMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.38 });
  const strapMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
  const soleMat = new THREE.MeshStandardMaterial({ color: jersey.secondary, roughness: 0.7 });

  // 1. Torso + Pelvis + Neck + Head inside torsoGroup (bottom-center grounded at y=0)
  const torsoGroup = new THREE.Group();
  const torsoTex = createRealisticJerseyTexture(jersey, player.jerseyNo, renderer);
  const torsoMat = new THREE.MeshStandardMaterial({ map: torsoTex, roughness: 0.68 });

  const torsoProfile: [number, number][] = [
    [0.01, 0.0],
    [0.165, 0.03],
    [0.172, 0.11],
    [0.156, 0.25],
    [0.184, 0.41],
    [0.214, 0.53],
    [0.194, 0.62],
    [0.09, 0.66],
    [0.01, 0.67],
  ];
  const torso = createLatheLimb(torsoProfile, torsoMat);
  torso.scale.set(1.18, 1.0, 0.76);
  torso.rotation.y = -Math.PI / 2;
  torso.position.y = 0.89;
  torsoGroup.add(torso);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.088, 0.017, 10, 22),
    new THREE.MeshStandardMaterial({ color: jersey.secondary, roughness: 0.6 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.54;
  torsoGroup.add(collar);

  const neck = createLatheLimb(
    [
      [0.068, 0],
      [0.056, 0.06],
      [0.058, 0.135],
    ],
    skinMat,
  );
  neck.position.y = 1.51;
  torsoGroup.add(neck);

  const headGroup = buildSculptedHumanHead(player, jersey, withHelmet, renderer);
  headGroup.position.y = 1.73;
  torsoGroup.add(headGroup);
  group.add(torsoGroup);

  // 2. Anatomical Legs + Cricket Batting Pads + Spiked Shoes
  const legGroupL = new THREE.Group();
  const legGroupR = new THREE.Group();
  [-0.125, 0.125].forEach((xOff, idx) => {
    const lg = idx === 0 ? legGroupL : legGroupR;
    lg.position.set(xOff, 0.91, 0);

    const thigh = createLatheLimb(
      [
        [0.066, -0.43],
        [0.082, -0.29],
        [0.098, -0.14],
        [0.104, 0],
      ],
      pantsMat,
    );
    lg.add(thigh);

    const calf = createLatheLimb(
      [
        [0.046, -0.82],
        [0.055, -0.7],
        [0.072, -0.56],
        [0.065, -0.43],
      ],
      pantsMat,
    );
    lg.add(calf);

    if (withPads) {
      const padShell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.068, 0.48, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
        padMat,
      );
      padShell.position.set(0, -0.6, 0.018);
      padShell.castShadow = true;
      lg.add(padShell);

      // Vertical cane ribs on pad
      [-0.032, 0, 0.032].forEach((rx) => {
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.44, 6), padMat);
        rib.position.set(rx, -0.6, 0.082 - Math.abs(rx) * 0.25);
        lg.add(rib);
      });

      const kneeRoll = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), padMat);
      kneeRoll.scale.set(1.05, 0.72, 0.85);
      kneeRoll.position.set(0, -0.37, 0.032);
      lg.add(kneeRoll);

      [-0.48, -0.72].forEach((sy) => {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.009, 6, 16), strapMat);
        strap.rotation.x = Math.PI / 2;
        strap.position.y = sy;
        lg.add(strap);
      });
    }

    const shoeUpper = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), shoeMat);
    shoeUpper.scale.set(0.85, 0.66, 1.95);
    shoeUpper.position.set(0, -0.85, 0.055);
    shoeUpper.castShadow = true;
    lg.add(shoeUpper);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.022, 0.26), soleMat);
    sole.position.set(0, -0.895, 0.055);
    lg.add(sole);

    group.add(lg);
  });

  // 3. Sculpted Arms + Tattoo + Wristbands + Articulated Hands / Batting Gloves
  const armsPivot = new THREE.Group();
  armsPivot.position.set(0, 1.47, 0.02);

  const armL = new THREE.Group();
  const armR = new THREE.Group();

  [-1, 1].forEach((side, idx) => {
    const armContainer = idx === 0 ? armL : armR;
    armContainer.position.set(side * 0.24, 0, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.073, 14, 12), sleeveMat);
    armContainer.add(shoulder);

    const upperArm = createLatheLimb(
      [
        [0.056, -0.25],
        [0.065, -0.14],
        [0.068, 0],
      ],
      sleeveMat,
    );
    armContainer.add(upperArm);

    const fMat = idx === 0 ? forearmMat : skinMat;
    const forearm = createLatheLimb(
      [
        [0.037, -0.52],
        [0.048, -0.38],
        [0.054, -0.24],
      ],
      fMat,
    );
    armContainer.add(forearm);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.041, 0.055, 12),
      new THREE.MeshStandardMaterial({ color: jersey.secondary, roughness: 0.7 }),
    );
    band.position.y = -0.49;
    armContainer.add(band);

    if (bat) {
      // Segmented batting glove
      const glovePalm = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), gloveMat);
      glovePalm.scale.set(0.88, 1.15, 1.0);
      glovePalm.position.y = -0.56;
      armContainer.add(glovePalm);
    } else {
      // Bare hand with sculpted palm + fingers
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), skinMat);
      palm.scale.set(0.8, 1.15, 0.62);
      palm.position.y = -0.56;
      armContainer.add(palm);

      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.05, 6), skinMat);
        finger.position.set((f - 1.5) * 0.015, -0.605, 0);
        armContainer.add(finger);
      }
    }

    if (bat) {
      armContainer.rotation.x = -0.68;
      armContainer.rotation.z = side * -0.36;
    } else {
      armContainer.rotation.x = -0.08;
      armContainer.rotation.z = side * 0.08;
    }

    armsPivot.add(armContainer);
  });

  let batGroup: THREE.Group | undefined;
  if (bat) {
    batGroup = new THREE.Group();
    batGroup.position.set(0, -0.43, 0.34);
    batGroup.rotation.x = 0.25;

    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.023, 0.3, 10),
      new THREE.MeshStandardMaterial({ color: bat.grip, roughness: 0.78 }),
    );
    grip.position.y = -0.1;
    batGroup.add(grip);

    const batTex = createBatStickerTexture(bat, renderer);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.65, 0.046),
      new THREE.MeshStandardMaterial({ map: batTex, roughness: 0.42 }),
    );
    blade.position.y = -0.56;
    blade.castShadow = true;
    batGroup.add(blade);

    const spine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.022, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: bat.blade, roughness: 0.45 }),
    );
    spine.position.set(0, -0.54, -0.02);
    batGroup.add(spine);

    armsPivot.add(batGroup);
  }

  group.add(armsPivot);

  const refs: HumanRigRefs = {
    armsPivot,
    armL,
    armR,
    legGroupL,
    legGroupR,
    torsoGroup,
    headGroup,
    batGroup,
  };
  group.userData = { ...group.userData, ...refs };

  return group;
}
