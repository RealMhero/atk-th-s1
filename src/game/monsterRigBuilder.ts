import * as THREE from 'three';
import type { MonsterArchetype, MonsterTierStats } from './progression';
import type { ProceduralTexturePack } from './textures';

export type RigCategory = 'biped' | 'quadruped' | 'spider' | 'worm' | 'flyer';

export interface BuiltMonsterRig {
  category: RigCategory;
  scaleRoot: THREE.Group;
  pelvis: THREE.Group;
  waist: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftWing: THREE.Group;
  leftWingTip: THREE.Group;
  rightWing: THREE.Group;
  rightWingTip: THREE.Group;
  tail1: THREE.Group;
  tail2: THREE.Group;
  tail3: THREE.Group;
  spiderLegs: THREE.Group[];
  spiderLegKnees: THREE.Group[];
  wormSegments: THREE.Group[];
  leftClawGlow: THREE.Sprite;
  rightClawGlow: THREE.Sprite;
  skinMat: THREE.MeshStandardMaterial;
  bossCoreMat: THREE.MeshStandardMaterial | null;
  swipeCoreColor: [number, number, number];
  swipeEdgeColor: [number, number, number];
  attackLightHex: number;
}

function createLatheLimb(profile: Array<[number, number]>, segments = 10): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

function getColorsForArchetype(arch: MonsterArchetype): {
  skin: number;
  accent: number;
  eye: number;
  swipeCore: [number, number, number];
  swipeEdge: [number, number, number];
  lightHex: number;
} {
  switch (arch) {
    case 'leopard':
      return { skin: 0xd99b38, accent: 0x3f2a14, eye: 0xfef08a, swipeCore: [1.4, 1.1, 0.45], swipeEdge: [0.9, 0.45, 0.1], lightHex: 0xf59e0b };
    case 'bear':
      return { skin: 0x6b4428, accent: 0x3b2314, eye: 0xfbbf24, swipeCore: [1.3, 0.85, 0.35], swipeEdge: [0.75, 0.28, 0.08], lightHex: 0xd97706 };
    case 'stag':
      return { skin: 0x5c2b3b, accent: 0x1e131e, eye: 0xd8b4fe, swipeCore: [1.2, 0.55, 1.5], swipeEdge: [0.65, 0.15, 0.95], lightHex: 0xc084fc };
    case 'treant':
      return { skin: 0x4b3828, accent: 0x22c55e, eye: 0x4ade80, swipeCore: [0.65, 1.55, 0.55], swipeEdge: [0.15, 0.85, 0.25], lightHex: 0x4ade80 };
    case 'bat':
      return { skin: 0x4a2033, accent: 0x7f1d1d, eye: 0xfb7185, swipeCore: [1.45, 0.35, 0.55], swipeEdge: [0.85, 0.08, 0.22], lightHex: 0xf43f5e };
    case 'spider':
      return { skin: 0x261c33, accent: 0x9333ea, eye: 0xef4444, swipeCore: [1.2, 0.45, 1.45], swipeEdge: [0.6, 0.1, 0.9], lightHex: 0xa855f7 };
    case 'worm':
      return { skin: 0x585c34, accent: 0x84cc16, eye: 0xd9f99d, swipeCore: [1.1, 1.5, 0.35], swipeEdge: [0.45, 0.8, 0.1], lightHex: 0x84cc16 };
    case 'bone_fiend':
      return { skin: 0xd6cfc2, accent: 0xf97316, eye: 0xff5a1f, swipeCore: [1.85, 0.65, 0.22], swipeEdge: [1.1, 0.15, 0.05], lightHex: 0xf97316 };
    case 'skeleton':
      return { skin: 0xd8d3c8, accent: 0x475569, eye: 0x38bdf8, swipeCore: [0.85, 1.25, 1.55], swipeEdge: [0.25, 0.55, 0.95], lightHex: 0x94a3b8 };
    case 'shaman':
      return { skin: 0x3b1f4a, accent: 0xd946ef, eye: 0xf0abfc, swipeCore: [1.45, 0.45, 1.65], swipeEdge: [0.7, 0.1, 0.95], lightHex: 0xc026d3 };
    case 'spirit':
      return { skin: 0x164e63, accent: 0x2dd4bf, eye: 0x99f6e4, swipeCore: [0.45, 1.55, 1.45], swipeEdge: [0.1, 0.85, 0.95], lightHex: 0x2dd4bf };
    case 'giant':
      return { skin: 0x6b1d24, accent: 0x1e293b, eye: 0xfef08a, swipeCore: [1.95, 0.48, 0.2], swipeEdge: [1.2, 0.05, 0.1], lightHex: 0xef4444 };
  }
}

export function buildMonsterRig(
  stats: MonsterTierStats,
  textures: ProceduralTexturePack,
  track: <T extends { dispose: () => void }>(item: T) => T,
): BuiltMonsterRig {
  const arch = stats.archetype;
  const palette = getColorsForArchetype(arch);

  const scaleRoot = new THREE.Group();
  scaleRoot.scale.setScalar(stats.scale);

  const pelvis = new THREE.Group();
  const waist = new THREE.Group();
  const chest = new THREE.Group();
  const neck = new THREE.Group();
  const head = new THREE.Group();
  const leftShoulder = new THREE.Group();
  const leftElbow = new THREE.Group();
  const rightShoulder = new THREE.Group();
  const rightElbow = new THREE.Group();
  const leftHip = new THREE.Group();
  const leftKnee = new THREE.Group();
  const rightHip = new THREE.Group();
  const rightKnee = new THREE.Group();
  const leftWing = new THREE.Group();
  const leftWingTip = new THREE.Group();
  const rightWing = new THREE.Group();
  const rightWingTip = new THREE.Group();
  const tail1 = new THREE.Group();
  const tail2 = new THREE.Group();
  const tail3 = new THREE.Group();
  const spiderLegs: THREE.Group[] = [];
  const spiderLegKnees: THREE.Group[] = [];
  const wormSegments: THREE.Group[] = [];

  const skinMat = track(
    new THREE.MeshStandardMaterial({
      map: arch === 'leopard' || arch === 'bear' || arch === 'stag'
        ? textures.gryphonFur
        : arch === 'bone_fiend' || arch === 'skeleton'
          ? textures.bossSkullFace
          : stats.isBoss
            ? textures.bossSkin
            : textures.demonSkin,
      color: palette.skin,
      roughness: arch === 'spirit' ? 0.38 : 0.66,
      metalness: stats.isBoss ? 0.18 : 0.06,
      transparent: arch === 'spirit',
      opacity: arch === 'spirit' ? 0.88 : 1.0,
    }),
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.accent,
      roughness: 0.48,
      metalness: 0.35,
      transparent: arch === 'spirit',
      opacity: arch === 'spirit' ? 0.82 : 1.0,
    }),
  );

  const eyeMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.eye,
      emissive: palette.eye,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    }),
  );

  const clawMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.32,
      metalness: 0.45,
    }),
  );

  const boneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe7dfd1,
      roughness: 0.48,
      metalness: 0.12,
    }),
  );

  let bossCoreMat: THREE.MeshStandardMaterial | null = null;
  if (stats.isBoss || arch === 'treant' || arch === 'shaman' || arch === 'spirit') {
    bossCoreMat = track(
      new THREE.MeshStandardMaterial({
        color: palette.eye,
        emissive: palette.lightHex,
        emissiveIntensity: 2.0,
        roughness: 0.25,
      }),
    );
  }

  const addEyes = (targetHead: THREE.Group, xSpread: number, yPos: number, zPos: number, size = 0.028) => {
    const eyeGeo = track(new THREE.SphereGeometry(size, 8, 6));
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * xSpread, yPos, zPos);
      targetHead.add(eye);
    }
  };

  let category: RigCategory = 'biped';

  if (arch === 'leopard' || arch === 'bear' || arch === 'stag') {
    category = 'quadruped';
    pelvis.position.set(0, 0.78, 0);
    scaleRoot.add(pelvis);

    const bodyRad = arch === 'bear' ? 0.26 : arch === 'leopard' ? 0.18 : 0.20;
    const rearLen = arch === 'leopard' ? 0.42 : 0.40;
    const rearTorsoGeo = track(new THREE.CapsuleGeometry(bodyRad * 0.94, rearLen, 6, 12));
    rearTorsoGeo.rotateX(Math.PI / 2);
    const rearTorsoMesh = new THREE.Mesh(rearTorsoGeo, skinMat);
    rearTorsoMesh.position.set(0, 0.0, -0.18);
    rearTorsoMesh.castShadow = true;
    pelvis.add(rearTorsoMesh);

    pelvis.add(waist);
    waist.position.set(0, 0.02, 0.06);
    const midSpineGeo = track(new THREE.SphereGeometry(bodyRad * 0.96, 10, 8));
    midSpineGeo.scale(0.95, 0.92, 1.15);
    waist.add(new THREE.Mesh(midSpineGeo, skinMat));

    waist.add(chest);
    chest.position.set(0, 0.03, 0.22);
    const frontTorsoGeo = track(new THREE.CapsuleGeometry(bodyRad * 1.06, arch === 'bear' ? 0.34 : 0.28, 6, 12));
    frontTorsoGeo.rotateX(Math.PI / 2);
    const frontTorsoMesh = new THREE.Mesh(frontTorsoGeo, skinMat);
    frontTorsoMesh.position.set(0, 0.01, 0.04);
    frontTorsoMesh.castShadow = true;
    chest.add(frontTorsoMesh);

    if (arch === 'leopard') {
      const spotGeo = track(new THREE.SphereGeometry(0.044, 6, 5));
      spotGeo.scale(1.1, 0.35, 1.1);
      for (let i = 0; i < 4; i++) {
        const spot = new THREE.Mesh(spotGeo, accentMat);
        const side = i % 2 === 0 ? -1 : 1;
        spot.position.set(side * (0.075 + (i % 2) * 0.03), 0.16, -0.30 + i * 0.09);
        pelvis.add(spot);
      }
      for (let i = 0; i < 4; i++) {
        const spot = new THREE.Mesh(spotGeo, accentMat);
        const side = i % 2 === 0 ? 1 : -1;
        spot.position.set(side * (0.08 + (i % 2) * 0.03), 0.17, -0.06 + i * 0.08);
        chest.add(spot);
      }
    }

    // Articulated Neck + Head
    neck.position.set(0, arch === 'stag' ? 0.12 : 0.07, 0.15);
    chest.add(neck);
    const neckLen = arch === 'stag' ? 0.26 : arch === 'leopard' ? 0.18 : 0.14;
    const neckMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(bodyRad * 0.45, bodyRad * 0.62, neckLen, 8)),
      skinMat,
    );
    neckMesh.position.set(0, neckLen * 0.42, 0.04);
    neckMesh.rotation.x = arch === 'stag' ? 0.32 : 0.55;
    neck.add(neckMesh);

    head.position.set(0, arch === 'stag' ? 0.22 : 0.11, arch === 'stag' ? 0.08 : 0.11);
    neck.add(head);

    const skull = new THREE.Mesh(
      track(new THREE.BoxGeometry(arch === 'bear' ? 0.28 : 0.20, arch === 'bear' ? 0.24 : 0.18, 0.26)),
      skinMat,
    );
    skull.position.set(0, 0.04, 0.08);
    skull.castShadow = true;
    const snout = new THREE.Mesh(
      track(new THREE.BoxGeometry(arch === 'bear' ? 0.16 : 0.12, 0.11, 0.16)),
      arch === 'bear' ? accentMat : skinMat,
    );
    snout.position.set(0, 0.0, 0.23);
    head.add(skull, snout);
    addEyes(head, arch === 'bear' ? 0.085 : 0.065, 0.08, 0.20, 0.026);

    if (arch === 'leopard') {
      const earGeo = track(new THREE.ConeGeometry(0.045, 0.10, 5));
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, accentMat);
        ear.position.set(side * 0.075, 0.16, 0.02);
        ear.rotation.z = side * -0.28;
        head.add(ear);
      }
    } else if (arch === 'bear') {
      const earGeo = track(new THREE.SphereGeometry(0.055, 8, 6));
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, skinMat);
        ear.position.set(side * 0.11, 0.17, 0.02);
        head.add(ear);
      }
    } else if (arch === 'stag') {
      for (const side of [-1, 1]) {
        const mainAntler = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.032, 0.56, 6)), boneMat);
        mainAntler.position.set(side * 0.13, 0.34, 0.0);
        mainAntler.rotation.z = side * -0.42;
        mainAntler.rotation.x = -0.22;
        const fork1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.02, 0.28, 5)), boneMat);
        fork1.position.set(side * 0.21, 0.44, 0.08);
        fork1.rotation.z = side * -0.15;
        fork1.rotation.x = 0.45;
        const fork2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.018, 0.24, 5)), boneMat);
        fork2.position.set(side * 0.24, 0.52, -0.06);
        fork2.rotation.z = side * -0.65;
        head.add(mainAntler, fork1, fork2);
      }
    }

    // 4 Hierarchical Multi-Joint Legs (Upper Limb -> Elbow/Knee Joint Cap -> Lower Limb -> Paw)
    const legR = arch === 'bear' ? 0.078 : 0.052;
    const upperH = 0.37;
    const lowerH = 0.36;
    const upperGeo = track(new THREE.CylinderGeometry(legR * 1.05, legR * 0.84, upperH, 8));
    const jointCapGeo = track(new THREE.SphereGeometry(legR * 0.86, 8, 6));
    const lowerGeo = track(new THREE.CylinderGeometry(legR * 0.82, legR * 0.66, lowerH, 8));
    const pawGeo = track(new THREE.BoxGeometry(legR * 2.0, 0.075, legR * 2.4));

    const buildQuadLeg = (
      parent: THREE.Group,
      upperPivot: THREE.Group,
      lowerPivot: THREE.Group,
      x: number,
      y: number,
      z: number,
    ) => {
      upperPivot.position.set(x, y, z);
      parent.add(upperPivot);

      const upper = new THREE.Mesh(upperGeo, skinMat);
      upper.position.y = -upperH * 0.5;
      upper.castShadow = true;
      const shoulderCap = new THREE.Mesh(jointCapGeo, skinMat);
      upperPivot.add(shoulderCap, upper);

      lowerPivot.position.set(0, -upperH, 0);
      upperPivot.add(lowerPivot);

      const midCap = new THREE.Mesh(jointCapGeo, skinMat);
      const lower = new THREE.Mesh(lowerGeo, skinMat);
      lower.position.y = -lowerH * 0.5;
      lower.castShadow = true;
      const paw = new THREE.Mesh(pawGeo, clawMat);
      paw.position.set(0, -lowerH, 0.032);
      lowerPivot.add(midCap, lower, paw);
    };

    buildQuadLeg(chest, leftShoulder, leftElbow, -0.16, -0.06, 0.06);
    buildQuadLeg(chest, rightShoulder, rightElbow, 0.16, -0.06, 0.06);
    buildQuadLeg(pelvis, leftHip, leftKnee, -0.15, -0.04, -0.32);
    buildQuadLeg(pelvis, rightHip, rightKnee, 0.15, -0.04, -0.32);

    // Multi-segment Tail (tail1 -> tail2 -> tail3)
    tail1.position.set(0, 0.07, -0.40);
    pelvis.add(tail1);
    const segLen = arch === 'leopard' ? 0.22 : 0.08;
    const tBaseRad = arch === 'leopard' ? 0.036 : 0.042;

    const t1Mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(tBaseRad * 0.85, tBaseRad, segLen, 6)), skinMat);
    t1Mesh.rotation.x = Math.PI * 0.42;
    t1Mesh.position.set(0, -segLen * 0.18, -segLen * 0.45);
    tail1.add(t1Mesh, tail2);

    tail2.position.set(0, -segLen * 0.34, -segLen * 0.85);
    const t2Mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(tBaseRad * 0.68, tBaseRad * 0.85, segLen, 6)), arch === 'leopard' ? skinMat : accentMat);
    t2Mesh.rotation.x = Math.PI * 0.45;
    t2Mesh.position.set(0, -segLen * 0.14, -segLen * 0.45);
    tail2.add(t2Mesh, tail3);

    tail3.position.set(0, -segLen * 0.26, -segLen * 0.85);
    const t3Mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(tBaseRad * 0.35, tBaseRad * 0.68, segLen, 6)), accentMat);
    t3Mesh.rotation.x = Math.PI * 0.48;
    t3Mesh.position.set(0, -segLen * 0.1, -segLen * 0.42);
    tail3.add(t3Mesh);
  } else if (arch === 'bat') {
    category = 'flyer';
    pelvis.position.set(0, 1.38, 0);
    scaleRoot.add(pelvis);
    pelvis.add(waist);
    waist.add(chest);

    const body = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 12, 10)), skinMat);
    body.scale.set(0.95, 1.25, 0.85);
    body.castShadow = true;
    chest.add(body);

    chest.add(neck);
    neck.position.set(0, 0.24, 0.04);
    head.position.set(0, 0.07, 0.02);
    neck.add(head);

    const batHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 10, 8)), skinMat);
    head.add(batHead);
    addEyes(head, 0.055, 0.03, 0.12, 0.026);
    const earGeo = track(new THREE.ConeGeometry(0.055, 0.24, 5));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, accentMat);
      ear.position.set(side * 0.1, 0.17, 0);
      ear.rotation.z = side * -0.32;
      head.add(ear);
    }

    const wingMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.demonWing,
        color: 0x7f1d1d,
        roughness: 0.72,
        side: THREE.DoubleSide,
      }),
    );

    // 2-segment articulated Bat Wings (Inner wing + Outer wingtip phalanges joint)
    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, 0);
    innerShape.lineTo(0.52, 0.32);
    innerShape.lineTo(0.52, -0.34);
    innerShape.quadraticCurveTo(0.28, -0.22, 0.04, -0.32);
    innerShape.closePath();
    const innerGeo = track(new THREE.ShapeGeometry(innerShape, 6));

    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, 0.32);
    outerShape.lineTo(0.64, -0.06);
    outerShape.quadraticCurveTo(0.36, -0.28, 0, -0.34);
    outerShape.closePath();
    const outerGeo = track(new THREE.ShapeGeometry(outerShape, 6));

    const strutGeo = track(new THREE.CylinderGeometry(0.016, 0.022, 0.60, 6));
    strutGeo.rotateZ(-Math.PI * 0.34);

    leftWing.position.set(-0.14, 0.12, -0.05);
    const lwInner = new THREE.Mesh(innerGeo, wingMat);
    lwInner.scale.x = -1;
    const lwStrut = new THREE.Mesh(strutGeo, clawMat);
    lwStrut.position.set(-0.26, 0.16, 0.01);
    lwStrut.scale.x = -1;
    leftWingTip.position.set(-0.52, 0.0, 0.0);
    const lwOuter = new THREE.Mesh(outerGeo, wingMat);
    lwOuter.scale.x = -1;
    leftWingTip.add(lwOuter);
    leftWing.add(lwInner, lwStrut, leftWingTip);

    rightWing.position.set(0.14, 0.12, -0.05);
    const rwInner = new THREE.Mesh(innerGeo, wingMat);
    const rwStrut = new THREE.Mesh(strutGeo, clawMat);
    rwStrut.position.set(0.26, 0.16, 0.01);
    rightWingTip.position.set(0.52, 0.0, 0.0);
    const rwOuter = new THREE.Mesh(outerGeo, wingMat);
    rightWingTip.add(rwOuter);
    rightWing.add(rwInner, rwStrut, rightWingTip);
    chest.add(leftWing, rightWing);

    // Small bat talons & fore-claws
    const talonGeo = track(new THREE.CylinderGeometry(0.022, 0.015, 0.16, 6));
    for (const [side, hip, knee] of [
      [-1, leftHip, leftKnee],
      [1, rightHip, rightKnee],
    ] as const) {
      hip.position.set(side * 0.09, -0.24, -0.02);
      pelvis.add(hip);
      const tUpper = new THREE.Mesh(talonGeo, skinMat);
      tUpper.position.y = -0.08;
      hip.add(tUpper, knee);
      knee.position.set(0, -0.16, 0);
      const tClaw = new THREE.Mesh(track(new THREE.ConeGeometry(0.025, 0.1, 5)), clawMat);
      tClaw.rotation.x = Math.PI * 0.72;
      tClaw.position.set(0, -0.04, 0.04);
      knee.add(tClaw);
    }

    leftShoulder.position.set(-0.14, 0.06, 0.08);
    rightShoulder.position.set(0.14, 0.06, 0.08);
    chest.add(leftShoulder, rightShoulder);
    leftShoulder.add(leftElbow);
    rightShoulder.add(rightElbow);
    pelvis.add(tail1);
    tail1.add(tail2);
    tail2.add(tail3);
  } else if (arch === 'spider') {
    category = 'spider';
    pelvis.position.set(0, 0.58, 0);
    scaleRoot.add(pelvis);
    pelvis.add(waist);
    waist.add(chest);

    const thorax = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 12, 10)), skinMat);
    thorax.scale.set(1.05, 0.75, 1.15);
    thorax.castShadow = true;
    const abdomen = new THREE.Mesh(track(new THREE.SphereGeometry(0.38, 12, 10)), accentMat);
    abdomen.scale.set(1.0, 0.88, 1.32);
    abdomen.position.set(0, 0.14, -0.50);
    abdomen.castShadow = true;
    chest.add(thorax);
    pelvis.add(abdomen);

    chest.add(neck);
    neck.position.set(0, 0.03, 0.24);
    head.position.set(0, 0.01, 0.04);
    neck.add(head);
    addEyes(head, 0.075, 0.05, 0.05, 0.025);
    addEyes(head, 0.032, 0.08, 0.07, 0.02);
    for (const side of [-1, 1]) {
      const fang = new THREE.Mesh(track(new THREE.ConeGeometry(0.032, 0.18, 5)), clawMat);
      fang.rotation.x = Math.PI * 0.75;
      fang.position.set(side * 0.075, -0.06, 0.12);
      head.add(fang);
    }

    // 8 Articulated Hierarchical Arachnid Legs (coxa/hip -> femur -> patella/knee -> tibia/tarsus)
    const femurLen = 0.44;
    const tibiaLen = 0.62;
    const femurGeo = track(new THREE.CylinderGeometry(0.034, 0.028, femurLen, 6));
    femurGeo.translate(0, femurLen * 0.5, 0);
    const patellaCapGeo = track(new THREE.SphereGeometry(0.038, 7, 6));
    const tibiaGeo = track(new THREE.CylinderGeometry(0.028, 0.011, tibiaLen, 6));
    tibiaGeo.translate(0, -tibiaLen * 0.5, 0);

    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const idx = i % 4;
      const legRoot = new THREE.Group();
      legRoot.position.set(side * 0.22, -0.04, 0.18 - idx * 0.14);
      legRoot.rotation.y = side * (0.68 - idx * 0.42);
      chest.add(legRoot);

      const hipCap = new THREE.Mesh(patellaCapGeo, skinMat);
      const femurHolder = new THREE.Group();
      femurHolder.rotation.z = side * -1.02; // Points outward & upward from thorax
      const femurMesh = new THREE.Mesh(femurGeo, skinMat);
      femurMesh.castShadow = true;
      femurHolder.add(femurMesh);
      legRoot.add(hipCap, femurHolder);

      // Patella / Knee pivot placed precisely at femur tip in legRoot local space
      const kneePivot = new THREE.Group();
      kneePivot.position.set(side * (femurLen * Math.sin(1.02)), femurLen * Math.cos(1.02), 0);
      legRoot.add(kneePivot);

      const patellaCap = new THREE.Mesh(patellaCapGeo, accentMat);
      const tibiaMesh = new THREE.Mesh(tibiaGeo, clawMat);
      tibiaMesh.rotation.z = side * 0.24; // Slants slightly outward toward tip
      tibiaMesh.castShadow = true;
      kneePivot.add(patellaCap, tibiaMesh);

      spiderLegs.push(legRoot);
      spiderLegKnees.push(kneePivot);
    }

    chest.add(leftShoulder, rightShoulder);
    leftShoulder.add(leftElbow);
    rightShoulder.add(rightElbow);
    pelvis.add(leftHip, rightHip, tail1);
    leftHip.add(leftKnee);
    rightHip.add(rightKnee);
    tail1.add(tail2);
    tail2.add(tail3);
  } else if (arch === 'worm') {
    category = 'worm';
    pelvis.position.set(0, 0.15, 0);
    scaleRoot.add(pelvis);

    // Towering 5-segment armored giant cavern worm with inter-segment ball joints
    let parentGrp: THREE.Group = pelvis;
    for (let s = 0; s < 5; s++) {
      const segGrp = new THREE.Group();
      segGrp.position.set(0, s === 0 ? 0.15 : 0.34, s === 0 ? 0 : 0.03);
      parentGrp.add(segGrp);
      const rad = 0.34 - s * 0.035;
      const segMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(rad * 0.94, rad, 0.38, 12)), skinMat);
      segMesh.castShadow = true;
      const ridge = new THREE.Mesh(track(new THREE.TorusGeometry(rad * 1.02, 0.035, 6, 12)), accentMat);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.y = 0.12;
      segGrp.add(segMesh, ridge);
      wormSegments.push(segGrp);
      parentGrp = segGrp;
    }

    parentGrp.add(waist);
    waist.position.set(0, 0.16, 0);
    waist.add(chest);
    chest.position.set(0, 0.06, 0.02);
    chest.add(neck);
    head.position.set(0, 0.18, 0.06);
    neck.add(head);

    const maw = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.20, 0.26, 12, 1, true)), accentMat);
    maw.rotation.x = Math.PI * 0.38;
    maw.position.set(0, 0.06, 0.12);
    head.add(maw);
    const toothGeo = track(new THREE.ConeGeometry(0.025, 0.12, 5));
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, boneMat);
      tooth.position.set(Math.cos(a) * 0.17, 0.06 + Math.sin(a) * 0.17, 0.22);
      tooth.rotation.x = Math.PI * 0.45;
      head.add(tooth);
    }

    // Articulated Side Mandibles mounted on leftShoulder / rightShoulder
    const mandibleGeo = track(new THREE.ConeGeometry(0.045, 0.24, 6));
    leftShoulder.position.set(-0.22, 0.04, 0.12);
    rightShoulder.position.set(0.22, 0.04, 0.12);
    head.add(leftShoulder, rightShoulder);
    const lMand = new THREE.Mesh(mandibleGeo, clawMat);
    lMand.rotation.x = Math.PI * 0.5;
    lMand.rotation.z = -0.3;
    lMand.position.set(-0.02, 0, 0.10);
    leftShoulder.add(lMand, leftElbow);

    const rMand = new THREE.Mesh(mandibleGeo, clawMat);
    rMand.rotation.x = Math.PI * 0.5;
    rMand.rotation.z = 0.3;
    rMand.position.set(0.02, 0, 0.10);
    rightShoulder.add(rMand, rightElbow);

    pelvis.add(leftHip, rightHip, tail1);
    leftHip.add(leftKnee);
    rightHip.add(rightKnee);
    tail1.add(tail2);
    tail2.add(tail3);
  } else {
    // 'biped' & hovering 'spirit' (treant, bone_fiend, skeleton, shaman, spirit, giant)
    category = arch === 'spirit' ? 'flyer' : 'biped';
    pelvis.position.set(0, arch === 'spirit' ? 1.15 : 0.94, 0);
    scaleRoot.add(pelvis);

    const torsoWidth = arch === 'giant' ? 1.32 : arch === 'treant' ? 1.24 : arch === 'skeleton' ? 0.85 : 1.08;
    const pelvisMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.16 * torsoWidth, 0.14 * torsoWidth, 0.22, 10)),
      skinMat,
    );
    pelvis.add(pelvisMesh);

    waist.position.set(0, 0.14, 0);
    pelvis.add(waist);
    const abMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.15 * torsoWidth, 0.14 * torsoWidth, 0.22, 10)),
      arch === 'skeleton' || arch === 'bone_fiend' ? boneMat : skinMat,
    );
    abMesh.position.y = 0.10;
    waist.add(abMesh);

    chest.position.set(0, 0.22, 0);
    waist.add(chest);
    const chestGeo = track(
      createLatheLimb([
        [0.16 * torsoWidth, 0.0],
        [0.21 * torsoWidth, 0.12],
        [0.23 * torsoWidth, 0.22],
        [0.18 * torsoWidth, 0.30],
        [0.09, 0.34],
      ], 12),
    );
    const chestMesh = new THREE.Mesh(chestGeo, skinMat);
    chestMesh.castShadow = true;
    chest.add(chestMesh);

    if (bossCoreMat) {
      const coreOrb = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.095, 0)), bossCoreMat);
      coreOrb.position.set(0, 0.15, 0.16 * torsoWidth);
      chest.add(coreOrb);
    }

    if (arch === 'bone_fiend' || arch === 'skeleton') {
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(track(new THREE.TorusGeometry(0.16 * torsoWidth, 0.016, 6, 12, Math.PI * 0.9)), boneMat);
        rib.rotation.x = Math.PI / 2;
        rib.rotation.z = -Math.PI * 0.45;
        rib.position.set(0, 0.08 + r * 0.07, 0.02);
        chest.add(rib);
      }
    }

    if (arch === 'treant') {
      const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.8 }));
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2;
        const branch = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.048, 0.42, 6)), skinMat);
        branch.position.set(Math.cos(a) * 0.22, 0.42, Math.sin(a) * 0.16);
        branch.rotation.z = -Math.cos(a) * 0.55;
        branch.rotation.x = Math.sin(a) * 0.4;
        const leaf = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.14, 0)), leafMat);
        leaf.position.set(Math.cos(a) * 0.32, 0.58, Math.sin(a) * 0.22);
        chest.add(branch, leaf);
      }
    }

    // Neck + Head
    neck.position.set(0, 0.32, 0.01);
    chest.add(neck);
    head.position.set(0, 0.06, 0.01);
    neck.add(head);
    const skull = new THREE.Mesh(
      track(new THREE.SphereGeometry(arch === 'giant' ? 0.15 : 0.125, 12, 10)),
      arch === 'bone_fiend' || arch === 'skeleton' ? boneMat : skinMat,
    );
    skull.position.y = 0.11;
    skull.castShadow = true;
    head.add(skull);
    addEyes(head, 0.05, 0.12, 0.115, 0.024);

    if (arch === 'shaman') {
      const hood = new THREE.Mesh(track(new THREE.ConeGeometry(0.17, 0.32, 8)), accentMat);
      hood.position.set(0, 0.20, -0.02);
      head.add(hood);
    } else if (arch === 'giant' || arch === 'bone_fiend') {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(track(new THREE.ConeGeometry(0.036, 0.34, 6)), boneMat);
        horn.position.set(side * 0.13, 0.26, 0);
        horn.rotation.z = side * -0.52;
        head.add(horn);
      }
    }

    // Arms with seamless shoulder/elbow spherical joints + forearm taper
    const armRadius = arch === 'giant' ? 0.085 : arch === 'skeleton' ? 0.035 : 0.056;
    const armMat = arch === 'bone_fiend' || arch === 'skeleton' ? boneMat : skinMat;
    const elbowCapGeo = track(new THREE.SphereGeometry(armRadius * 0.92, 8, 6));
    const handGeo = track(new THREE.SphereGeometry(armRadius * 0.95, 8, 6));
    const buildBipedArm = (side: -1 | 1, shoulder: THREE.Group, elbow: THREE.Group) => {
      shoulder.position.set(side * (0.24 * torsoWidth), 0.25, 0);
      chest.add(shoulder);
      const pauldron = new THREE.Mesh(track(new THREE.SphereGeometry(armRadius * 1.45, 8, 6)), accentMat);
      const upper = new THREE.Mesh(track(new THREE.CylinderGeometry(armRadius, armRadius * 0.85, 0.28, 8)), armMat);
      upper.position.y = -0.14;
      upper.castShadow = true;
      shoulder.add(pauldron, upper);

      elbow.position.set(0, -0.28, 0);
      shoulder.add(elbow);
      const elbowCap = new THREE.Mesh(elbowCapGeo, armMat);
      const lower = new THREE.Mesh(track(new THREE.CylinderGeometry(armRadius * 0.85, armRadius * 0.68, 0.26, 8)), armMat);
      lower.position.y = -0.13;
      lower.castShadow = true;
      const fist = new THREE.Mesh(handGeo, clawMat);
      fist.position.y = -0.27;
      elbow.add(elbowCap, lower, fist);

      if (side === 1 && (arch === 'giant' || arch === 'bone_fiend' || arch === 'skeleton' || arch === 'shaman')) {
        const staffOrSword = new THREE.Group();
        staffOrSword.position.set(0, -0.26, 0.04);
        staffOrSword.rotation.x = Math.PI * 0.44;
        elbow.add(staffOrSword);
        const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.024, 0.82, 6)), accentMat);
        shaft.position.y = 0.36;
        staffOrSword.add(shaft);
        if (arch === 'shaman') {
          const orb = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.08, 0)), eyeMat);
          orb.position.y = 0.82;
          staffOrSword.add(orb);
        } else {
          const blade = new THREE.Mesh(track(new THREE.ConeGeometry(0.068, 0.65, 4)), accentMat);
          blade.scale.set(0.35, 1, 1.3);
          blade.position.y = 0.68;
          staffOrSword.add(blade);
        }
      }
    };

    buildBipedArm(-1, leftShoulder, leftElbow);
    buildBipedArm(1, rightShoulder, rightElbow);

    // Legs (or multi-segment flowing spectral shroud + ribbons for 'spirit')
    if (arch === 'spirit') {
      const wispGeo1 = track(new THREE.ConeGeometry(0.22, 0.38, 10));
      wispGeo1.rotateX(Math.PI);
      const wisp1 = new THREE.Mesh(wispGeo1, skinMat);
      wisp1.position.y = -0.16;
      tail1.position.set(0, -0.06, 0);
      pelvis.add(tail1);
      tail1.add(wisp1, tail2);

      tail2.position.set(0, -0.32, 0);
      const wisp2 = new THREE.Mesh(track(new THREE.ConeGeometry(0.14, 0.34, 8)), accentMat);
      wisp2.rotation.x = Math.PI;
      wisp2.position.y = -0.15;
      tail2.add(wisp2, tail3);

      tail3.position.set(0, -0.30, 0);
      const wisp3 = new THREE.Mesh(track(new THREE.ConeGeometry(0.07, 0.28, 8)), skinMat);
      wisp3.rotation.x = Math.PI;
      wisp3.position.y = -0.12;
      tail3.add(wisp3);

      // Flowing spectral cape tendrils on leftWing / rightWing
      const tendrilGeo = track(new THREE.ConeGeometry(0.09, 0.62, 6));
      tendrilGeo.rotateX(Math.PI);
      leftWing.position.set(-0.22, 0.22, -0.12);
      rightWing.position.set(0.22, 0.22, -0.12);
      const lTendril = new THREE.Mesh(tendrilGeo, accentMat);
      lTendril.position.set(-0.08, -0.26, -0.06);
      lTendril.rotation.z = -0.25;
      const rTendril = new THREE.Mesh(tendrilGeo, accentMat);
      rTendril.position.set(0.08, -0.26, -0.06);
      rTendril.rotation.z = 0.25;
      leftWing.add(lTendril, leftWingTip);
      rightWing.add(rTendril, rightWingTip);
      chest.add(leftWing, rightWing);

      pelvis.add(leftHip, rightHip);
      leftHip.add(leftKnee);
      rightHip.add(rightKnee);
    } else {
      const legMat = arch === 'bone_fiend' || arch === 'skeleton' ? boneMat : skinMat;
      const legR = arch === 'giant' ? 0.095 : arch === 'skeleton' ? 0.038 : 0.068;
      const kneeCapGeo = track(new THREE.SphereGeometry(legR * 0.9, 8, 6));
      const buildBipedLeg = (side: -1 | 1, hip: THREE.Group, knee: THREE.Group) => {
        hip.position.set(side * (0.12 * torsoWidth), -0.04, 0);
        pelvis.add(hip);
        const hipCap = new THREE.Mesh(kneeCapGeo, legMat);
        const thigh = new THREE.Mesh(track(new THREE.CylinderGeometry(legR, legR * 0.84, 0.42, 8)), legMat);
        thigh.position.y = -0.21;
        thigh.castShadow = true;
        hip.add(hipCap, thigh);
        knee.position.set(0, -0.42, 0);
        hip.add(knee);
        const kneeCap = new THREE.Mesh(kneeCapGeo, legMat);
        const shin = new THREE.Mesh(track(new THREE.CylinderGeometry(legR * 0.84, legR * 0.68, 0.42, 8)), legMat);
        shin.position.y = -0.21;
        shin.castShadow = true;
        const foot = new THREE.Mesh(track(new THREE.BoxGeometry(legR * 1.8, 0.07, 0.20)), clawMat);
        foot.position.set(0, -0.44, 0.04);
        knee.add(kneeCap, shin, foot);
      };
      buildBipedLeg(-1, leftHip, leftKnee);
      buildBipedLeg(1, rightHip, rightKnee);

      chest.add(leftWing, rightWing);
      leftWing.add(leftWingTip);
      rightWing.add(rightWingTip);
      pelvis.add(tail1);
      tail1.add(tail2);
      tail2.add(tail3);
    }
  }

  // Claw / attack glow sprites
  const makeClawGlow = () => {
    const mat = track(
      new THREE.SpriteMaterial({
        map: textures.sparkSprite,
        color: palette.lightHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sp = new THREE.Sprite(mat);
    sp.position.set(0, -0.28, 0.05);
    sp.scale.setScalar(stats.isBoss ? 0.85 : 0.56);
    return sp;
  };
  const leftClawGlow = makeClawGlow();
  const rightClawGlow = makeClawGlow();
  leftElbow.add(leftClawGlow);
  rightElbow.add(rightClawGlow);

  return {
    category,
    scaleRoot,
    pelvis,
    waist,
    chest,
    neck,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    leftWing,
    leftWingTip,
    rightWing,
    rightWingTip,
    tail1,
    tail2,
    tail3,
    spiderLegs,
    spiderLegKnees,
    wormSegments,
    leftClawGlow,
    rightClawGlow,
    skinMat,
    bossCoreMat,
    swipeCoreColor: palette.swipeCore,
    swipeEdgeColor: palette.swipeEdge,
    attackLightHex: palette.lightHex,
  };
}
