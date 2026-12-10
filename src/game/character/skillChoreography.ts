import * as THREE from 'three';
import type { SkillKitId, SkillSlot } from '../skills';
import {
  _tmpDir,
  _tmpVec,
  type CharacterRig,
  type SkillEvent,
  smoothEnvelope,
} from './types';

export interface SkillPoseState {
  skillKit: SkillKitId;
  skillSlot: SkillSlot;
  skillElapsed: number;
  skillDuration: number;
  skillBeatsFired: number;
  shieldHiddenForThrow: boolean;
  bowAimPitch: number;
  bowDrawAmount: number;
  bowIkTarget: number;
  bowRecoilFollow: number;
  bowHeadYawOverride: number | null;
  bowHeadPitchOverride: number | null;
  targetCombatForwardSpeed: number;
  targetSlashLight: number;
  pelvisYaw: number;
  pelvisPitchFlip: number;
  spinYawAdditive: number;
  spineLeanX: number;
  spineTwistY: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeSwing: number;
  rightKneeSwing: number;
  leftShoulderX: number;
  leftShoulderY: number;
  leftShoulderZ: number;
  leftElbowX: number;
  leftWristX: number;
  leftWristY: number;
  rightShoulderX: number;
  rightShoulderY: number;
  rightShoulderZ: number;
  rightElbowX: number;
  rightWristX: number;
  rightWristY: number;
  slashOpacity: number;
  slashScale: number;
  slashProgress: number;
  leftSlashOpacity: number;
  leftSlashScale: number;
  leftSlashProgress: number;
  bashOpacity: number;
  bashScale: number;
  bashProgress: number;
  wingBurstSpread: number;
  transformAuraBoost: number;
  customPelvisYOverride: number | null;
  pendingSkillJumpVel: number | null;
  refreshVisibilityNeeded: boolean;
  skillFinished: boolean;
}

export function evaluateSkillChoreography(
  state: SkillPoseState,
  group: THREE.Group,
  rig: CharacterRig,
  slashCrescentGeo: THREE.BufferGeometry,
  getLeftHandWorldPos: (out: THREE.Vector3) => THREE.Vector3,
  onSkillEvent?: (ev: SkillEvent) => void,
): void {
  const p = Math.min(1, state.skillElapsed / state.skillDuration);

  const emitBeat = (beat: string, beatIndex = 0, customOrigin?: THREE.Vector3, customDir?: THREE.Vector3) => {
    if (!onSkillEvent) return;
    group.updateMatrixWorld(true);
    _tmpDir.set(0, 0, 1).applyQuaternion(group.quaternion).normalize();
    if (customDir) _tmpDir.copy(customDir).normalize();
    if (customOrigin) {
      _tmpVec.copy(customOrigin);
    } else {
      _tmpVec.copy(group.position).addScaledVector(_tmpDir, 1.5);
      _tmpVec.y += 1.25;
    }
    onSkillEvent({
      kit: state.skillKit,
      slot: state.skillSlot,
      beat,
      worldOrigin: _tmpVec.clone(),
      forwardDir: _tmpDir.clone(),
      beatIndex,
    });
  };

  if (state.skillKit === 'normal_sword') {
    if (state.skillSlot === 1) {
      const thrustPhase =
        p < 0.44
          ? smoothEnvelope(Math.max(0, (p - 0.12) / 0.24)) *
            (1 - smoothEnvelope(Math.max(0, (p - 0.36) / 0.12)))
          : 0;
      const liftPhase =
        p >= 0.40
          ? smoothEnvelope((p - 0.40) / 0.24) * (1 - smoothEnvelope(Math.max(0, (p - 0.72) / 0.28)))
          : 0;
      const lungePulse = p > 0.16 && p < 0.40 ? Math.sin(((p - 0.16) / 0.24) * Math.PI) : 0;
      state.targetCombatForwardSpeed = 6.2 * lungePulse;

      state.leftHipX = -0.45 * (thrustPhase + liftPhase * 0.7);
      state.rightHipX = 0.25 * thrustPhase - 0.35 * liftPhase;
      state.leftKneeSwing = 0.72 * (thrustPhase + liftPhase * 0.6);
      state.rightKneeSwing = 0.42;
      state.spineLeanX = 0.34 * thrustPhase - 0.18 * liftPhase;
      state.spineTwistY = -0.42 * thrustPhase + 0.56 * liftPhase;

      state.rightShoulderX = -1.52 * thrustPhase - 2.35 * liftPhase;
      state.rightShoulderZ = 0.12 + 0.38 * liftPhase;
      state.rightShoulderY = 0.15 * thrustPhase - 0.42 * liftPhase;
      state.rightElbowX = -0.14 * thrustPhase - 0.28 * liftPhase;
      state.rightWristX = 0.35 * thrustPhase - 0.45 * liftPhase;

      state.leftShoulderX = -0.62;
      state.leftShoulderZ = -0.28;
      state.leftElbowX = -1.18;

      if (p >= 0.22 && p <= 0.48) {
        const w = Math.sin(((p - 0.22) / 0.26) * Math.PI);
        state.bashOpacity = w * 0.92;
        state.bashScale = 0.92 + w * 0.34;
        state.bashProgress = (p - 0.22) / 0.26;
        state.targetSlashLight = w * 9;
        rig.bashTrailMesh.position.set(0.14, 1.24, 1.35);
        rig.slashLight.color.setHex(0x38bdf8);
      } else if (p > 0.48 && p < 0.88) {
        const w = Math.sin(((p - 0.48) / 0.40) * Math.PI);
        state.slashOpacity = w * 0.96;
        state.slashScale = 1.25 + w * 0.28;
        state.slashProgress = smoothEnvelope((p - 0.48) / 0.40);
        state.targetSlashLight = w * 11;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
          rig.slashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.slashTrailMesh.position.set(0.18, 1.38, 0.52);
        rig.slashTrailMesh.rotation.set(0, Math.PI * 0.5, -0.32);
        rig.slashLight.color.setHex(0x7dd3fc);
      }

      if (state.skillBeatsFired === 0 && p >= 0.26) {
        state.skillBeatsFired = 1;
        emitBeat('thrust');
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('uppercut');
      }
    } else if (state.skillSlot === 2) {
      const throwEase = p < 0.28 ? smoothEnvelope(p / 0.28) : 1 - smoothEnvelope(Math.max(0, (p - 0.28) / 0.18));
      const holdReach =
        p >= 0.22 && p < 0.84
          ? smoothEnvelope((p - 0.22) / 0.14) * (1 - smoothEnvelope(Math.max(0, (p - 0.72) / 0.14)))
          : 0;
      const yankPull = p >= 0.62 && p < 0.88 ? Math.sin(((p - 0.62) / 0.26) * Math.PI) : 0;

      state.pelvisYaw = -0.35 * throwEase + 0.22 * holdReach;
      state.spineTwistY = -0.48 * throwEase + 0.36 * holdReach - 0.26 * yankPull;
      state.spineLeanX = 0.14 * holdReach - 0.18 * yankPull;

      state.leftHipX = -0.36;
      state.leftKneeSwing = 0.62;
      state.rightHipX = 0.22;
      state.rightKneeSwing = 0.38;

      state.leftShoulderX = -1.42 * (throwEase + holdReach) + 0.32 * yankPull;
      state.leftShoulderZ = -0.78 * (1 - holdReach) - 0.12 * holdReach;
      state.leftShoulderY = 0.52 * throwEase + 0.12 * holdReach;
      state.leftElbowX = -0.18 * holdReach - 0.65 * yankPull;
      state.leftWristX = 0.12 * holdReach;

      state.rightShoulderX = -0.32;
      state.rightShoulderZ = 0.38;
      state.rightElbowX = -0.78;
      state.targetSlashLight = holdReach * 6.5;
      rig.slashLight.color.setHex(0x38bdf8);

      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        state.shieldHiddenForThrow = true;
        state.refreshVisibilityNeeded = true;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('shield_throw', 0, _tmpVec);
      }
      if (p >= 0.94 && state.shieldHiddenForThrow) {
        state.shieldHiddenForThrow = false;
        state.refreshVisibilityNeeded = true;
      }
    } else if (state.skillSlot === 3) {
      const raiseW = p < 0.45 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope(Math.max(0, (p - 0.45) / 0.14));
      const slamW =
        p >= 0.44
          ? smoothEnvelope((p - 0.44) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.78) / 0.22)))
          : 0;

      state.leftHipX = -0.36 * (raiseW + slamW * 1.4);
      state.rightHipX = 0.22 * slamW;
      state.leftKneeSwing = 0.46 + 0.56 * slamW;
      state.rightKneeSwing = 0.38 + 0.38 * slamW;
      state.spineLeanX = -0.22 * raiseW + 0.38 * slamW;
      state.spineTwistY = 0.22 * raiseW - 0.28 * slamW;

      state.leftShoulderX = -2.42 * raiseW - 0.42 * slamW;
      state.leftShoulderZ = -0.35 * raiseW - 0.18 * slamW;
      state.leftShoulderY = 0.25 * raiseW;
      state.leftElbowX = -0.32 * raiseW - 0.82 * slamW;

      state.rightShoulderX = 0.25 * slamW - 0.22;
      state.rightShoulderZ = 0.42;
      state.rightElbowX = -0.68;

      state.targetSlashLight = Math.max(raiseW * 4.5, slamW * 12);
      rig.slashLight.color.setHex(0x7dd3fc);

      if (state.skillBeatsFired === 0 && p >= 0.08) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('shield_raise', 0, _tmpVec);
      }
      if (state.skillBeatsFired === 1 && p >= 0.48) {
        state.skillBeatsFired = 2;
        emitBeat('shield_slam');
      }
    } else {
      const s1 = p < 0.32 ? Math.sin((p / 0.32) * Math.PI) : 0;
      const s2 = p >= 0.30 && p < 0.62 ? Math.sin(((p - 0.30) / 0.32) * Math.PI) : 0;
      const thrustW =
        p >= 0.60
          ? smoothEnvelope((p - 0.60) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.84) / 0.16)))
          : 0;
      state.targetCombatForwardSpeed = 2.6 * (s1 + s2) + 5.8 * thrustW;

      state.leftHipX = -0.45 * (s1 + s2 + thrustW);
      state.rightHipX = 0.28 * (s1 + s2 + thrustW);
      state.leftKneeSwing = 0.72;
      state.rightKneeSwing = 0.42;
      state.spineTwistY = 0.65 * s1 - 0.68 * s2 - 0.28 * thrustW;
      state.spineLeanX = 0.22 * (s1 + s2) + 0.36 * thrustW;

      if (p < 0.32) {
        state.rightShoulderX = -1.35 * s1 - 0.45;
        state.rightShoulderZ = 0.88 * (1 - s1) - 0.35 * s1;
        state.rightShoulderY = -0.68 + 1.32 * s1;
        state.rightElbowX = -0.32;
      } else if (p < 0.62) {
        state.rightShoulderX = -1.32 * s2 - 0.45;
        state.rightShoulderZ = -0.42 + 1.25 * s2;
        state.rightShoulderY = 0.68 - 1.32 * s2;
        state.rightElbowX = -0.28;
      } else {
        state.rightShoulderX = -1.52 * thrustW;
        state.rightShoulderZ = 0.12;
        state.rightElbowX = -0.08;
        state.rightWristX = 0.28 * thrustW;
      }
      state.leftShoulderX = -0.58;
      state.leftShoulderZ = -0.32;
      state.leftElbowX = -1.16;

      if (p > 0.08 && p < 0.58) {
        const wave = s1 > 0 ? s1 : s2;
        state.slashOpacity = wave * 0.98;
        state.slashScale = 1.65 + wave * 0.45;
        state.slashProgress = s1 > 0 ? p / 0.32 : (p - 0.30) / 0.32;
        state.targetSlashLight = wave * 11;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
          rig.slashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.slashTrailMesh.position.set(0, 1.3, 0.45);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.48, s1 > 0 ? -0.32 : 0.34, s1 > 0 ? 0.16 : -0.16);
        rig.slashLight.color.setHex(0xbae6fd);
      } else if (p >= 0.62 && p <= 0.94) {
        const bw = Math.sin(((p - 0.62) / 0.32) * Math.PI);
        state.bashOpacity = bw * 0.96;
        state.bashScale = 1.15 + bw * 0.4;
        state.bashProgress = (p - 0.62) / 0.32;
        state.targetSlashLight = bw * 11;
        rig.bashTrailMesh.position.set(0.14, 1.26, 1.4);
        rig.slashLight.color.setHex(0x38bdf8);
      }

      if (state.skillBeatsFired === 0 && p >= 0.16) {
        state.skillBeatsFired = 1;
        emitBeat('slash1', 1);
      }
      if (state.skillBeatsFired === 1 && p >= 0.44) {
        state.skillBeatsFired = 2;
        emitBeat('slash2', 2);
      }
      if (state.skillBeatsFired === 2 && p >= 0.72) {
        state.skillBeatsFired = 3;
        emitBeat('thrust_wave', 3);
      }
    }
  } else if (state.skillKit === 'normal_bow') {
    if (state.skillSlot === 1) {
      const holdAim = p < 0.76 ? smoothEnvelope(p / 0.2) : 1 - smoothEnvelope((p - 0.76) / 0.24);
      state.bowDrawAmount = p < 0.44 ? smoothEnvelope(p / 0.38) : Math.max(0, 1 - (p - 0.44) / 0.12);
      state.bowIkTarget = holdAim;
      state.bowRecoilFollow = p >= 0.44 && p < 0.74 ? Math.sin(((p - 0.44) / 0.3) * Math.PI) : 0;

      state.leftHipX = -0.34 * holdAim;
      state.rightHipX = 0.2 * holdAim;
      state.leftKneeSwing = 0.56 * holdAim;
      state.rightKneeSwing = 0.44 * holdAim;
      state.pelvisYaw = 0.34 * holdAim;
      state.spineTwistY = 0.70 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw * 0.4 + state.spineTwistY * 0.88);
      state.leftShoulderX = -1.50 * holdAim - state.bowAimPitch * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftShoulderY = 0.14 * holdAim;
      state.leftElbowX = -0.14 * holdAim;
      state.targetSlashLight = holdAim * 6.5;
      rig.slashLight.color.setHex(0x38bdf8);

      if (state.skillBeatsFired === 0 && p >= 0.44) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('triple_shot', 0, _tmpVec);
      }
    } else if (state.skillSlot === 2) {
      const holdAim = p < 0.86 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.86) / 0.14);
      const localCycle = (p * 3) % 1;
      state.bowDrawAmount =
        p < 0.78
          ? localCycle < 0.58
            ? smoothEnvelope(localCycle / 0.58)
            : Math.max(0, 1 - (localCycle - 0.58) / 0.18)
          : 0;
      state.bowIkTarget = holdAim;
      state.pelvisYaw = 0.34 * holdAim;
      state.spineTwistY = 0.70 * holdAim;
      state.spineLeanX = -0.26 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw * 0.4 + state.spineTwistY * 0.88);
      state.bowHeadPitchOverride = -0.75 * holdAim;
      state.leftShoulderX = -2.28 * holdAim;
      state.leftShoulderZ = -0.82 * holdAim;
      state.leftShoulderY = 0.14 * holdAim;
      state.leftElbowX = -0.14 * holdAim;
      state.targetSlashLight = holdAim * 6.8;
      rig.slashLight.color.setHex(0x38bdf8);

      const shotMarks = [0.22, 0.48, 0.74];
      if (state.skillBeatsFired < shotMarks.length && p >= shotMarks[state.skillBeatsFired]) {
        const idx = state.skillBeatsFired;
        state.skillBeatsFired++;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('sky_shot', idx, _tmpVec, new THREE.Vector3(0, 1, 0.15));
      }
    } else if (state.skillSlot === 3) {
      const flipT = Math.min(1, p / 0.54);
      const flipEase = smoothEnvelope(flipT);
      state.pelvisPitchFlip = Math.PI * 2 * flipEase;
      const aimDown = p >= 0.32 && p < 0.82 ? smoothEnvelope((p - 0.32) / 0.16) : 0;
      state.bowDrawAmount = p >= 0.25 && p < 0.54 ? smoothEnvelope((p - 0.25) / 0.22) : 0;
      state.bowIkTarget = aimDown;

      state.leftHipX = -0.88 * (1 - flipT * 0.4);
      state.rightHipX = -0.62 * (1 - flipT * 0.4);
      state.leftKneeSwing = 1.48 * (1 - flipT * 0.5);
      state.rightKneeSwing = 1.24 * (1 - flipT * 0.5);
      state.pelvisYaw = 0.32 * aimDown;
      state.spineTwistY = 0.65 * aimDown;
      state.leftShoulderX = -0.62 * aimDown - 0.85 * (1 - aimDown);
      state.leftShoulderZ = -0.92 * aimDown;
      state.leftElbowX = -0.18;
      state.targetSlashLight = 7.5;
      rig.slashLight.color.setHex(0x38bdf8);

      if (state.skillBeatsFired === 0 && p >= 0.48) {
        state.skillBeatsFired = 1;
        emitBeat('somersault_ground_shot');
      }
    } else {
      const spinT = smoothEnvelope(THREE.MathUtils.clamp((p - 0.08) / 0.78, 0, 1));
      state.spinYawAdditive = -Math.PI * 4 * spinT;
      const holdAim = p < 0.86 ? smoothEnvelope(p / 0.14) : 1 - smoothEnvelope((p - 0.86) / 0.14);
      state.bowDrawAmount = 0.72 * holdAim;
      state.bowIkTarget = holdAim;

      state.leftHipX = -0.28 * holdAim;
      state.rightHipX = 0.22 * holdAim;
      state.leftKneeSwing = 0.52 * holdAim;
      state.rightKneeSwing = 0.48 * holdAim;
      state.pelvisYaw = 0.34 * holdAim;
      state.spineTwistY = 0.72 * holdAim;
      state.leftShoulderX = -1.48 * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftElbowX = -0.14 * holdAim;
      state.targetSlashLight = holdAim * 9.5;
      rig.slashLight.color.setHex(0x38bdf8);

      if (state.skillBeatsFired === 0 && p >= 0.28) {
        state.skillBeatsFired = 1;
        emitBeat('spin_radial', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.62) {
        state.skillBeatsFired = 2;
        emitBeat('spin_radial', 1);
      }
    }
  } else if (state.skillKit === 'seraph_sword') {
    if (state.skillSlot === 1) {
      const gatherW = p < 0.48 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope(Math.max(0, (p - 0.48) / 0.16));
      const spreadW =
        p >= 0.46
          ? smoothEnvelope((p - 0.46) / 0.18) * (1 - smoothEnvelope(Math.max(0, (p - 0.82) / 0.18)))
          : 0;
      state.wingBurstSpread = spreadW * 1.25;
      state.transformAuraBoost = 0.85 * gatherW + 1.35 * spreadW;

      state.leftHipX = -0.42 * gatherW - 0.62 * spreadW;
      state.rightHipX = -0.32 * gatherW + 0.26 * spreadW;
      state.leftKneeSwing = 0.78 * gatherW + 1.18 * spreadW;
      state.rightKneeSwing = 0.68 * gatherW + 0.34 * spreadW;
      state.spineLeanX = 0.18 * gatherW - 0.26 * spreadW;

      const twirlAng = p * Math.PI * 6;
      state.leftShoulderX = -2.25 * gatherW - 0.25 * spreadW;
      state.leftShoulderZ = -0.22 * gatherW - 1.42 * spreadW;
      state.leftShoulderY = 0.2 * gatherW - 0.35 * spreadW;
      state.leftElbowX = -0.35 * gatherW - 0.14 * spreadW;
      state.leftWristY = gatherW > 0.1 ? twirlAng : 0;

      state.rightShoulderX = -2.25 * gatherW - 0.25 * spreadW;
      state.rightShoulderZ = 0.22 * gatherW + 1.42 * spreadW;
      state.rightShoulderY = -0.2 * gatherW + 0.35 * spreadW;
      state.rightElbowX = -0.35 * gatherW - 0.14 * spreadW;
      state.rightWristY = gatherW > 0.1 ? -twirlAng : 0;

      state.targetSlashLight = gatherW * 6 + spreadW * 13;
      rig.slashLight.color.setHex(0xe0f2fe);

      if (state.skillBeatsFired === 0 && p >= 0.14) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('twirl_charge', 0, _tmpVec);
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('spread_burst');
      }
    } else if (state.skillSlot === 2) {
      const ls = p < 0.46 ? Math.sin((p / 0.46) * Math.PI) : 0;
      const rs = p >= 0.44 ? Math.sin(((p - 0.44) / 0.56) * Math.PI) : 0;
      state.targetCombatForwardSpeed = 3.8 * (ls + rs);

      state.leftHipX = -0.45 * (ls + rs);
      state.rightHipX = 0.3 * (ls + rs);
      state.leftKneeSwing = 0.72;
      state.rightKneeSwing = 0.45;
      state.spineTwistY = -0.72 * ls + 0.74 * rs;
      state.spineLeanX = 0.28 * (ls + rs);

      state.leftShoulderX = -1.38 * ls - 0.32;
      state.leftShoulderZ = -0.95 * (1 - ls) + 0.42 * ls;
      state.leftShoulderY = -0.65 + 1.45 * ls;
      state.leftElbowX = -0.25;

      state.rightShoulderX = -1.42 * rs - 0.32;
      state.rightShoulderZ = 0.95 * (1 - rs) - 0.42 * rs;
      state.rightShoulderY = 0.65 - 1.45 * rs;
      state.rightElbowX = -0.25;

      if (ls > 0.08) {
        state.leftSlashOpacity = ls * 0.98;
        state.leftSlashScale = 1.55 + ls * 0.35;
        state.leftSlashProgress = p / 0.46;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) {
          rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.leftSlashTrailMesh.position.set(0, 1.32, 0.42);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.48, 0.36, -0.18);
      }
      if (rs > 0.08) {
        state.slashOpacity = rs * 0.98;
        state.slashScale = 1.62 + rs * 0.38;
        state.slashProgress = (p - 0.44) / 0.56;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
          rig.slashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.slashTrailMesh.position.set(0, 1.32, 0.42);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.48, -0.36, 0.18);
      }
      state.targetSlashLight = Math.max(ls, rs) * 11.5;
      rig.slashLight.color.setHex(0x7dd3fc);

      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        emitBeat('left_slash');
      }
      if (state.skillBeatsFired === 1 && p >= 0.66) {
        state.skillBeatsFired = 2;
        emitBeat('right_slash');
      }
    } else if (state.skillSlot === 3) {
      if (p < 0.28) {
        const ls = Math.sin((p / 0.28) * Math.PI);
        state.targetCombatForwardSpeed = 3.2 * ls;
        state.spineTwistY = -0.68 * ls;
        state.leftShoulderX = -1.38 * ls;
        state.leftShoulderZ = -0.78 + 1.15 * ls;
        state.leftElbowX = -0.25;
        state.leftSlashOpacity = ls * 0.95;
        state.leftSlashScale = 1.45;
        state.leftSlashProgress = p / 0.28;
        if (state.skillBeatsFired === 0 && p >= 0.14) {
          state.skillBeatsFired = 1;
          emitBeat('left_cleave');
        }
      } else {
        if (state.skillBeatsFired === 1) {
          state.skillBeatsFired = 2;
          state.pendingSkillJumpVel = 11.2;
          emitBeat('dual_plunge_jump');
        }
        const airT = THREE.MathUtils.clamp((p - 0.28) / 0.46, 0, 1);
        const flipEase = smoothEnvelope(airT);
        const diveEase = smoothEnvelope(THREE.MathUtils.clamp((p - 0.56) / 0.22, 0, 1));
        state.pelvisPitchFlip = Math.PI * 2 * flipEase;
        state.targetCombatForwardSpeed = 4.2 * (1 - diveEase * 0.5);

        state.leftHipX = THREE.MathUtils.lerp(-1.2, -0.78, diveEase);
        state.rightHipX = THREE.MathUtils.lerp(-1.1, 0.32, diveEase);
        state.leftKneeSwing = THREE.MathUtils.lerp(1.88, 1.45, diveEase);
        state.rightKneeSwing = THREE.MathUtils.lerp(1.82, 1.45, diveEase);
        state.spineLeanX = 0.45;

        state.leftShoulderX = THREE.MathUtils.lerp(-1.85, -1.04, diveEase);
        state.leftShoulderZ = -0.14;
        state.leftElbowX = THREE.MathUtils.lerp(-1.2, -0.12, diveEase);
        state.leftWristX = THREE.MathUtils.lerp(-0.2, 1.34, diveEase);

        state.rightShoulderX = THREE.MathUtils.lerp(-1.85, -1.04, diveEase);
        state.rightShoulderZ = 0.14;
        state.rightElbowX = THREE.MathUtils.lerp(-1.2, -0.12, diveEase);
        state.rightWristX = THREE.MathUtils.lerp(-0.2, 1.34, diveEase);
        if (p >= 0.78) {
          state.customPelvisYOverride = 0.56;
        }
        state.targetSlashLight = 11.5;
        rig.slashLight.color.setHex(0x7dd3fc);

        if (state.skillBeatsFired === 2 && p >= 0.80) {
          state.skillBeatsFired = 3;
          emitBeat('dual_plunge_slam');
        }
      }
    } else {
      if (p < 0.66) {
        const sub = (p / 0.66) * 5;
        const idx = Math.min(4, Math.floor(sub));
        const lt = sub - idx;
        const wave = Math.sin(lt * Math.PI);
        const isLeft = idx % 2 === 1;
        state.targetCombatForwardSpeed = 4.5 * wave;
        state.spineTwistY = (isLeft ? -0.78 : 0.78) * wave;
        state.spineLeanX = 0.34 * wave;
        state.leftShoulderX = isLeft ? -1.45 * wave - 0.3 : -0.45;
        state.leftShoulderZ = isLeft ? -0.9 + 1.35 * wave : -0.45;
        state.rightShoulderX = !isLeft ? -1.45 * wave - 0.3 : -0.45;
        state.rightShoulderZ = !isLeft ? 0.9 - 1.35 * wave : 0.45;
        state.leftElbowX = -0.22;
        state.rightElbowX = -0.22;

        if (isLeft) {
          state.leftSlashOpacity = wave * 0.96;
          state.leftSlashScale = 1.48;
          state.leftSlashProgress = lt;
        } else {
          state.slashOpacity = wave * 0.96;
          state.slashScale = 1.48;
          state.slashProgress = lt;
        }
        state.targetSlashLight = wave * 11;
        rig.slashLight.color.setHex(0xe0f2fe);

        const beatTimes = [0.08, 0.21, 0.34, 0.47, 0.60];
        while (state.skillBeatsFired < beatTimes.length && p >= beatTimes[state.skillBeatsFired]) {
          const bIdx = state.skillBeatsFired;
          state.skillBeatsFired++;
          emitBeat(bIdx === 4 ? 'god_sword' : 'light_slash', bIdx);
        }
      } else {
        const finW = smoothEnvelope((p - 0.66) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.88) / 0.12)));
        state.wingBurstSpread = finW * 1.15;
        state.transformAuraBoost = finW * 1.4;
        state.leftShoulderX = -1.65 * finW;
        state.leftShoulderZ = -0.82 * finW;
        state.rightShoulderX = -1.65 * finW;
        state.rightShoulderZ = 0.82 * finW;
        state.spineLeanX = -0.18 * finW;
        state.targetSlashLight = finW * 12;
      }
    }
  } else {
    // seraph_bow
    if (state.skillSlot === 1) {
      const holdAim = p < 0.78 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.78) / 0.22);
      state.bowDrawAmount = p < 0.46 ? smoothEnvelope(p / 0.40) : Math.max(0, 1 - (p - 0.46) / 0.1);
      state.bowIkTarget = holdAim;
      state.wingBurstSpread = p >= 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) * 1.35 : 0;
      state.bowRecoilFollow = p >= 0.46 && p < 0.76 ? Math.sin(((p - 0.46) / 0.3) * Math.PI) : 0;

      state.pelvisYaw = 0.34 * holdAim;
      state.spineTwistY = 0.70 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw * 0.4 + state.spineTwistY * 0.88);
      state.leftShoulderX = -1.50 * holdAim - state.bowAimPitch * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftElbowX = -0.14 * holdAim;
      state.targetSlashLight = holdAim * 9.5;
      rig.slashLight.color.setHex(0x7dd3fc);

      if (state.skillBeatsFired === 0 && p >= 0.46) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('wing_shot', 0, _tmpVec);
      }
    } else if (state.skillSlot === 2) {
      const holdAim = p < 0.74 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.74) / 0.26);
      state.bowDrawAmount = p < 0.34 ? smoothEnvelope(p / 0.28) : 0;
      state.bowIkTarget = p < 0.56 ? holdAim : 0;
      state.pelvisYaw = 0.34 * holdAim;
      state.spineTwistY = 0.70 * holdAim;
      state.spineLeanX = -0.28 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw * 0.4 + state.spineTwistY * 0.88);
      state.bowHeadPitchOverride = -0.78 * holdAim;
      state.leftShoulderX = -2.35 * holdAim;
      state.leftShoulderZ = -0.82 * holdAim;
      state.leftElbowX = -0.14 * holdAim;
      state.targetSlashLight = holdAim * 9;
      rig.slashLight.color.setHex(0x38bdf8);

      if (state.skillBeatsFired === 0 && p >= 0.34) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('sky_giant_shot', 0, _tmpVec, new THREE.Vector3(0, 1, 0.12));
      }
    } else if (state.skillSlot === 3) {
      state.bowIkTarget = 1.0;
      state.pelvisYaw = 0.34;
      state.spineTwistY = 0.70;
      state.bowHeadYawOverride = -(state.pelvisYaw * 0.4 + state.spineTwistY * 0.88);
      state.leftShoulderX = -1.50 - state.bowAimPitch;
      state.leftShoulderZ = -0.95;
      state.leftElbowX = -0.14;
      state.targetSlashLight = 9.0;
      rig.slashLight.color.setHex(0x7dd3fc);

      if (p < 0.30) {
        state.bowDrawAmount = p < 0.18 ? smoothEnvelope(p / 0.18) : 0;
        if (state.skillBeatsFired === 0 && p >= 0.18) {
          state.skillBeatsFired = 1;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 1, _tmpVec);
        }
      } else if (p < 0.64) {
        const st = (p - 0.30) / 0.34;
        state.spinYawAdditive = -Math.PI * 2 * smoothEnvelope(st);
        state.bowDrawAmount = st < 0.58 ? smoothEnvelope(st / 0.58) : 0;
        if (state.skillBeatsFired === 1 && st >= 0.58) {
          state.skillBeatsFired = 2;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 2, _tmpVec);
        }
      } else {
        const bt = (p - 0.64) / 0.36;
        const hop = Math.sin(bt * Math.PI);
        state.targetCombatForwardSpeed = -8.4 * hop;
        state.spineLeanX = -0.22 * hop;
        state.leftHipX = -0.58 * hop;
        state.leftKneeSwing = 1.05 * hop;
        state.bowDrawAmount = bt < 0.55 ? smoothEnvelope(bt / 0.55) : 0;
        if (state.skillBeatsFired === 2 && bt >= 0.55) {
          state.skillBeatsFired = 3;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 3, _tmpVec);
        }
      }
    } else {
      const raiseW =
        p < 0.14 ? smoothEnvelope(p / 0.14) : p > 0.88 ? 1 - smoothEnvelope((p - 0.88) / 0.12) : 1;
      state.bowIkTarget = 0;
      state.bowDrawAmount = 0;
      state.wingBurstSpread = raiseW * 0.95;
      state.transformAuraBoost = raiseW * 1.45;
      state.targetSlashLight = raiseW * 11.5;
      rig.slashLight.color.setHex(0x7dd3fc);

      state.leftHipX = -0.18 * raiseW;
      state.rightHipX = 0.12 * raiseW;
      state.leftKneeSwing = 0.28 * raiseW;
      state.rightKneeSwing = 0.24 * raiseW;
      state.spineLeanX = -0.16 * raiseW;
      state.bowHeadPitchOverride = -0.35 * raiseW;

      state.leftShoulderX = -2.68 * raiseW;
      state.leftShoulderZ = -0.34 * raiseW;
      state.leftElbowX = -0.18 * raiseW;
      state.rightShoulderX = -2.58 * raiseW;
      state.rightShoulderZ = 0.36 * raiseW;
      state.rightElbowX = -0.24 * raiseW;

      if (state.skillBeatsFired === 0 && p >= 0.06) {
        state.skillBeatsFired = 1;
        emitBeat('cage_cast');
      }
    }
  }

  if (p >= 1) {
    state.skillFinished = true;
    state.shieldHiddenForThrow = false;
    state.refreshVisibilityNeeded = true;
  }
}
