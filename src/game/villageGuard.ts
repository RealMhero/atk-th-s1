import * as THREE from 'three';
import type { GuardSpawnDef } from './mapData';
import { groundHeightAt } from './terrain';
import type { ProceduralTexturePack } from './textures';
import type { WorldCollider } from './world';

const guardLabelTexCache = new Map<string, THREE.CanvasTexture>();

function getGuardLabelTexture(label: string): THREE.CanvasTexture {
  const cached = guardLabelTexCache.get(label);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(12, 24, 44, 0.88)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 14);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f2fe';
  ctx.fillText(label, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  guardLabelTexCache.set(label, tex);
  return tex;
}

function createHeaterShieldGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.34);
  shape.bezierCurveTo(-0.22, -0.22, -0.25, 0.04, -0.23, 0.26);
  shape.lineTo(0, 0.3);
  shape.lineTo(0.23, 0.26);
  shape.bezierCurveTo(0.25, 0.04, 0.22, -0.22, 0, -0.34);
  shape.closePath();

  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
}

function createHalberdBladeGeometry(): THREE.ExtrudeGeometry {
  const blade = new THREE.Shape();
  blade.moveTo(0, 0.08);
  blade.quadraticCurveTo(0.22, 0.16, 0.24, 0.0);
  blade.quadraticCurveTo(0.22, -0.16, 0, -0.09);
  blade.lineTo(-0.08, -0.04);
  blade.lineTo(-0.19, -0.09); // dorsal fluke hook
  blade.lineTo(-0.12, 0.02);
  blade.lineTo(0, 0.08);
  blade.closePath();

  return new THREE.ExtrudeGeometry(blade, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
}

export class VillageGuard {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3();
  private readonly homeX: number;
  private readonly homeZ: number;
  private readonly patrolRadius: number;
  private readonly basePatrolAngle: number;
  private patrolAngle: number;
  private patrolSpeed: number;
  private yaw = 0;
  private idleScanTimer = 0;

  // Realistic Knight Skeletal Joint Hierarchy
  private pelvis = new THREE.Group();
  private waist = new THREE.Group();
  private chest = new THREE.Group();
  private head = new THREE.Group();
  private leftShoulder = new THREE.Group();
  private leftElbow = new THREE.Group();
  private rightShoulder = new THREE.Group();
  private rightElbow = new THREE.Group();
  private leftHip = new THREE.Group();
  private leftKnee = new THREE.Group();
  private rightHip = new THREE.Group();
  private rightKnee = new THREE.Group();
  private capePivot = new THREE.Group();
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(def: GuardSpawnDef, textures: ProceduralTexturePack, seedIndex: number) {
    this.homeX = def.x;
    this.homeZ = def.z;
    this.patrolRadius = def.patrolRadius;
    this.basePatrolAngle = (seedIndex * 1.67) % (Math.PI * 2);
    this.patrolAngle = this.basePatrolAngle;
    this.patrolSpeed = (seedIndex % 2 === 0 ? 1 : -1) * (0.28 + (seedIndex % 3) * 0.05);

    const startX = this.homeX + Math.cos(this.patrolAngle) * this.patrolRadius;
    const startZ = this.homeZ + Math.sin(this.patrolAngle) * this.patrolRadius;
    const startY = groundHeightAt(startX, startZ, 'village');
    this.position.set(startX, startY, startZ);
    this.group.position.copy(this.position);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    // High-contrast Knight PBR Materials
    const steelMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.armorSteel,
        color: 0xd8e1ec,
        roughness: 0.28,
        metalness: 0.86,
      }),
    );
    const darkMailMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.52,
        metalness: 0.72,
      }),
    );
    const goldMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.28,
        metalness: 0.88,
      }),
    );
    const tunicMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1e40af,
        roughness: 0.78,
      }),
    );
    const leatherMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x452719,
        roughness: 0.82,
      }),
    );
    const visorGapMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.9,
      }),
    );
    const skinMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe4b898,
        roughness: 0.65,
      }),
    );
    const woodMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.barkColor,
        color: 0x5c3a21,
        roughness: 0.84,
      }),
    );
    const plumeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.62,
      }),
    );

    // Contact Shadow
    const shadowGeo = track(new THREE.PlaneGeometry(1.2, 1.2));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.5,
      }),
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // 1. Pelvis / Hip Tassets / Royal Surcoat Skirt (center at standing hip height 0.90m)
    this.pelvis.position.y = 0.90;
    this.group.add(this.pelvis);

    const pelvisCore = new THREE.Mesh(track(new THREE.CylinderGeometry(0.185, 0.165, 0.18, 12)), darkMailMat);
    pelvisCore.castShadow = true;

    const belt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.198, 0.2, 0.06, 12)), leatherMat);
    belt.position.y = 0.07;
    const beltBuckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.075, 0.04)), goldMat);
    beltBuckle.position.set(0, 0.07, 0.19);

    // Front & Back Royal Blue Tabard Skirts + Side Steel Tassets
    const frontSkirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.3, 0.035)), tunicMat);
    frontSkirt.position.set(0, -0.1, 0.175);
    frontSkirt.rotation.x = -0.08;
    const backSkirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.25, 0.34, 0.035)), tunicMat);
    backSkirt.position.set(0, -0.11, -0.175);
    backSkirt.rotation.x = 0.08;

    for (const side of [-1, 1]) {
      const tasset = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.22, 0.2)), steelMat);
      tasset.position.set(side * 0.2, -0.08, 0);
      tasset.rotation.z = side * -0.16;
      tasset.castShadow = true;
      this.pelvis.add(tasset);
    }

    // Side Sword Scabbard on left hip
    const scabbard = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.56, 0.06)), leatherMat);
    scabbard.position.set(-0.22, -0.14, -0.06);
    scabbard.rotation.x = 0.48;
    scabbard.rotation.z = 0.12;
    const hilt = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.035, 0.04)), goldMat);
    hilt.position.set(-0.23, 0.12, 0.08);
    hilt.rotation.x = 0.48;
    this.pelvis.add(pelvisCore, belt, beltBuckle, frontSkirt, backSkirt, scabbard, hilt);

    // 2. Articulated Waist -> Sculpted Knight Cuirass Chest & Royal Mantle
    this.waist.position.y = 0.11;
    this.pelvis.add(this.waist);

    const abdomen = new THREE.Mesh(track(new THREE.CylinderGeometry(0.185, 0.168, 0.19, 12)), darkMailMat);
    abdomen.position.y = 0.06;
    this.waist.add(abdomen);

    this.chest.position.y = 0.14;
    this.waist.add(this.chest);

    const cuirass = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 12)), steelMat);
    cuirass.position.y = 0.18;
    cuirass.scale.set(1.06, 1.0, 0.84);
    cuirass.castShadow = true;

    const chestTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.32, 0.34)), tunicMat);
    chestTrim.position.set(0, 0.17, 0.02);
    const chestCrossV = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.22, 0.02)), goldMat);
    chestCrossV.position.set(0, 0.2, 0.195);
    const chestCrossH = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.035, 0.02)), goldMat);
    chestCrossH.position.set(0, 0.24, 0.195);

    const gorget = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.185, 0.11, 12)), steelMat);
    gorget.position.y = 0.39;

    this.capePivot.position.set(0, 0.37, -0.16);
    const capeMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.68, 0.025)), tunicMat);
    capeMesh.position.set(0, -0.34, -0.02);
    capeMesh.rotation.x = 0.12;
    capeMesh.castShadow = true;
    this.capePivot.add(capeMesh);

    this.chest.add(cuirass, chestTrim, chestCrossV, chestCrossH, gorget, this.capePivot);

    // 3. Neck & Realistic Knight Barbute Helmet + Aventail + Plume
    this.head.position.set(0, 0.44, 0);
    this.chest.add(this.head);

    const aventail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.145, 0.12, 12)), darkMailMat);
    aventail.position.y = 0.04;
    const faceBase = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 12, 10)), skinMat);
    faceBase.position.y = 0.14;
    const visorShadow = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.08, 0.08)), visorGapMat);
    visorShadow.position.set(0, 0.145, 0.085);

    // Sculpted Barbute Steel Dome + Swept Rear Neck Guard + Cheek Plates
    const helmDome = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      steelMat,
    );
    helmDome.position.y = 0.155;
    helmDome.castShadow = true;

    const neckTail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.175, 0.14, 10, 1, false, Math.PI * 0.55, Math.PI * 0.9)), steelMat);
    neckTail.position.set(0, 0.09, -0.02);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.13, 0.13)), steelMat);
      cheek.position.set(side * 0.1, 0.105, 0.045);
      cheek.rotation.y = side * -0.25;
      this.head.add(cheek);
    }

    const browBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.156, 0.16, 0.032, 14)), goldMat);
    browBand.position.y = 0.165;

    // Arching Knight Plume Crest
    const crestHolder = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.06, 0.18)), goldMat);
    crestHolder.position.set(0, 0.31, -0.02);
    const plumeBody = new THREE.Mesh(track(new THREE.ConeGeometry(0.058, 0.26, 8)), plumeMat);
    plumeBody.rotation.x = -0.58;
    plumeBody.position.set(0, 0.37, -0.1);
    const plumeTail = new THREE.Mesh(track(new THREE.ConeGeometry(0.045, 0.22, 8)), plumeMat);
    plumeTail.rotation.x = -1.15;
    plumeTail.position.set(0, 0.29, -0.21);

    this.head.add(aventail, faceBase, visorShadow, helmDome, neckTail, browBand, crestHolder, plumeBody, plumeTail);

    // 4. Articulated Left Arm (Pauldron -> Upper Arm -> Elbow -> Gauntlet -> Beveled Heater Shield)
    this.leftShoulder.position.set(-0.27, 0.33, 0);
    this.chest.add(this.leftShoulder);

    const lPauldron = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65)), steelMat);
    lPauldron.rotation.z = 0.35;
    lPauldron.castShadow = true;
    const lUpperArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.056, 0.048, 0.25, 8)), darkMailMat);
    lUpperArm.position.y = -0.13;
    const lRerebrace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.062, 0.055, 0.16, 8)), steelMat);
    lRerebrace.position.y = -0.12;
    this.leftShoulder.add(lPauldron, lUpperArm, lRerebrace);

    this.leftElbow.position.set(0, -0.25, 0);
    this.leftShoulder.add(this.leftElbow);
    const lCouter = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 8, 8)), steelMat);
    const lVambrace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.054, 0.046, 0.24, 8)), steelMat);
    lVambrace.position.y = -0.12;
    const lGauntlet = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.09, 0.08)), steelMat);
    lGauntlet.position.y = -0.26;

    // Royal Heraldic Heater Shield mounted cleanly on forearm
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(-0.075, -0.12, 0.14);
    shieldGroup.rotation.y = -0.52;
    const shieldGeo = track(createHeaterShieldGeometry());
    const shieldBody = new THREE.Mesh(shieldGeo, tunicMat);
    shieldBody.castShadow = true;
    const shieldRim = new THREE.Mesh(shieldGeo, steelMat);
    shieldRim.scale.set(1.07, 1.05, 0.72);
    shieldRim.position.z = -0.005;
    const shieldCrossV = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.44, 0.02)), goldMat);
    shieldCrossV.position.set(0, 0.0, 0.045);
    const shieldCrossH = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.05, 0.02)), goldMat);
    shieldCrossH.position.set(0, 0.08, 0.045);
    const shieldBoss = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 10, 8)), goldMat);
    shieldBoss.position.set(0, 0.08, 0.055);
    shieldGroup.add(shieldRim, shieldBody, shieldCrossV, shieldCrossH, shieldBoss);
    this.leftElbow.add(lCouter, lVambrace, lGauntlet, shieldGroup);

    // 5. Articulated Right Arm (Pauldron -> Upper Arm -> Elbow -> Gauntlet -> Detailed Medieval Halberd)
    this.rightShoulder.position.set(0.27, 0.33, 0);
    this.chest.add(this.rightShoulder);

    const rPauldron = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65)), steelMat);
    rPauldron.rotation.z = -0.35;
    rPauldron.castShadow = true;
    const rUpperArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.056, 0.048, 0.25, 8)), darkMailMat);
    rUpperArm.position.y = -0.13;
    const rRerebrace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.062, 0.055, 0.16, 8)), steelMat);
    rRerebrace.position.y = -0.12;
    this.rightShoulder.add(rPauldron, rUpperArm, rRerebrace);

    this.rightElbow.position.set(0, -0.25, 0);
    this.rightShoulder.add(this.rightElbow);
    const rCouter = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 8, 8)), steelMat);
    const rVambrace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.054, 0.046, 0.24, 8)), steelMat);
    rVambrace.position.y = -0.12;
    const rGauntlet = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.09, 0.08)), steelMat);
    rGauntlet.position.y = -0.26;

    // Halberd Polearm held cleanly in gauntleted grip
    const halberd = new THREE.Group();
    halberd.position.set(0.02, -0.24, 0.06);
    halberd.rotation.x = 0.26;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.024, 2.08, 8)), woodMat);
    shaft.position.y = 0.32;
    shaft.castShadow = true;
    const buttCap = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.12, 6)), steelMat);
    buttCap.rotation.x = Math.PI;
    buttCap.position.y = -0.75;
    const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.034, 0.034, 0.14, 8)), goldMat);
    collar.position.y = 1.24;
    const axeBlade = new THREE.Mesh(track(createHalberdBladeGeometry()), steelMat);
    axeBlade.position.set(0.01, 1.38, -0.01);
    axeBlade.rotation.y = Math.PI * 0.5;
    axeBlade.castShadow = true;
    const topSpike = new THREE.Mesh(track(new THREE.ConeGeometry(0.042, 0.36, 4)), steelMat);
    topSpike.position.y = 1.62;
    halberd.add(shaft, buttCap, collar, axeBlade, topSpike);
    this.rightElbow.add(rCouter, rVambrace, rGauntlet, halberd);

    // 6. Articulated Legs (Hip -> Thigh Cuisse -> Knee Poleyn -> Greave -> Sabaton Boot)
    const buildLeg = (hipGroup: THREE.Group, kneeGroup: THREE.Group, xOffset: number) => {
      hipGroup.position.set(xOffset, -0.02, 0);
      this.pelvis.add(hipGroup);

      const cuisse = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.066, 0.38, 8)), steelMat);
      cuisse.position.y = -0.19;
      cuisse.castShadow = true;
      hipGroup.add(cuisse);

      kneeGroup.position.set(0, -0.38, 0);
      hipGroup.add(kneeGroup);

      const poleyn = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 8, 8)), steelMat);
      poleyn.position.z = 0.025;
      const greave = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.052, 0.4, 8)), steelMat);
      greave.position.y = -0.21;
      greave.castShadow = true;
      const sabaton = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.09, 0.22)), steelMat);
      sabaton.position.set(0, -0.445, 0.055);
      sabaton.castShadow = true;
      const bootRim = new THREE.Mesh(track(new THREE.BoxGeometry(0.115, 0.03, 0.23)), darkMailMat);
      bootRim.position.set(0, -0.48, 0.055);
      kneeGroup.add(poleyn, greave, sabaton, bootRim);
    };

    buildLeg(this.leftHip, this.leftKnee, -0.115);
    buildLeg(this.rightHip, this.rightKnee, 0.115);

    // Guard Alert Pose Base Angles
    this.leftShoulder.rotation.set(-0.28, 0, 0.14);
    this.leftElbow.rotation.set(-0.55, 0.28, 0);
    this.rightShoulder.rotation.set(-0.32, 0, -0.12);
    this.rightElbow.rotation.set(-0.62, 0, 0);

    // Overhead Guard Tag
    const tagMat = track(
      new THREE.SpriteMaterial({
        map: getGuardLabelTexture(def.name || 'ทหารยาม'),
        transparent: true,
        depthWrite: false,
      }),
    );
    const tag = new THREE.Sprite(tagMat);
    tag.position.set(0, 2.38, 0);
    tag.scale.set(1.65, 0.42, 1);
    this.group.add(tag);
  }

  public update(
    dt: number,
    colliders: WorldCollider[],
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number,
    syncedTimeSec?: number,
  ): void {
    if (typeof syncedTimeSec === 'number' && Number.isFinite(syncedTimeSec)) {
      this.patrolAngle = this.basePatrolAngle + syncedTimeSec * this.patrolSpeed;
      this.idleScanTimer = syncedTimeSec;
    } else {
      this.patrolAngle += this.patrolSpeed * dt;
      this.idleScanTimer += dt;
    }
    const targetX = this.homeX + Math.cos(this.patrolAngle) * this.patrolRadius;
    const targetZ = this.homeZ + Math.sin(this.patrolAngle) * this.patrolRadius;

    const dx = targetX - this.position.x;
    const dz = targetZ - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.002) {
      const moveSpeed = 2.1;
      const step = Math.min(dist, moveSpeed * dt);
      this.position.x += (dx / dist) * step;
      this.position.z += (dz / dist) * step;
      this.yaw = Math.atan2(dx, dz);
    }

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const cx = this.position.x - col.x;
      const cz = this.position.z - col.z;
      const cDist = Math.hypot(cx, cz);
      const minD = col.radius + 0.45;
      if (cDist < minD && cDist > 0.001) {
        const push = minD - cDist;
        this.position.x += (cx / cDist) * push;
        this.position.z += (cz / cDist) * push;
      }
    }

    this.position.y = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    // Articulated Multi-Joint Knight Patrol Gait
    const walkCycle = Math.abs(this.patrolAngle) * 10.5;
    const stride = Math.sin(walkCycle);
    const liftL = Math.max(0, -Math.cos(walkCycle));
    const liftR = Math.max(0, Math.cos(walkCycle));

    this.leftHip.rotation.x = stride * 0.44;
    this.leftKnee.rotation.x = liftL * 0.56 + 0.06;
    this.rightHip.rotation.x = -stride * 0.44;
    this.rightKnee.rotation.x = liftR * 0.56 + 0.06;

    // Subtle counter-twist in waist/chest, shield brace & halberd cadence
    this.waist.rotation.y = -stride * 0.07;
    this.chest.rotation.x = 0.04;
    this.leftShoulder.rotation.x = -0.3 - stride * 0.22;
    this.leftElbow.rotation.x = -0.58 - liftR * 0.1;
    this.rightShoulder.rotation.x = -0.34 + stride * 0.16;
    this.rightElbow.rotation.x = -0.62 - liftL * 0.08;
    this.capePivot.rotation.x = 0.12 + Math.abs(stride) * 0.14;
    this.head.rotation.y = Math.sin(this.idleScanTimer * 0.9) * 0.18;

    this.pelvis.position.y = 0.895 + Math.abs(Math.cos(walkCycle)) * 0.032;
  }

  public dispose(): void {
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
    this.disposables.length = 0;
  }
}
