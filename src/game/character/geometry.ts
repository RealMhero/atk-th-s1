import * as THREE from 'three';
import type { CircleLightningSlot, LightningRibbonSlot } from './types';

export function buildCrescentRibbonGeo(
  innerR: number,
  outerR: number,
  arcSpan: number,
  arcSegs = 64,
  radSegs = 8,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const angle = Math.PI * 0.5 - arcSpan * 0.5 + u * arcSpan;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const belly = Math.pow(Math.sin(u * Math.PI), 0.42);
    const rOut = innerR + (outerR - innerR) * (0.16 + 0.84 * belly);

    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const r = THREE.MathUtils.lerp(innerR, rOut, v);
      const camber = Math.sin(u * Math.PI) * 0.08 * (v - 0.5);
      positions.push(cosA * r, sinA * r, camber);
      uvs.push(u, v);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createSlashShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uTrailSpan: { value: 0.62 },
      uCoreColor: { value: new THREE.Color(1.65, 2.0, 2.25) },
      uEdgeColor: { value: new THREE.Color(0.28, 0.85, 1.25) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uTrailSpan;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float head = mix(-0.12, 1.38, uProgress);
        float behind = head - vUv.x;
        float leadMask = smoothstep(-0.04, 0.09, behind);
        float tailMask = 1.0 - smoothstep(0.05, uTrailSpan, behind);
        float sweepMask = leadMask * tailMask;

        float endFade = pow(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 0.34);

        float outerFeather = smoothstep(1.0, 0.70, vUv.y);
        float innerFeather = smoothstep(0.0, 0.62, vUv.y);
        float radialProfile = pow(clamp(outerFeather * innerFeather * 2.15, 0.0, 1.0), 1.35);
        float razorCore = exp(-pow((vUv.y - 0.78) * 5.4, 2.0));

        float streak1 = 0.5 + 0.5 * sin(vUv.y * 22.0 - vUv.x * 9.0 + uTime * 20.0);
        float streak2 = 0.5 + 0.5 * sin(vUv.y * 36.0 + vUv.x * 16.0 - uTime * 28.0);
        float wisp = mix(0.62, 1.15, streak1 * 0.65 + streak2 * 0.35);
        float tailBreakup = smoothstep(0.0, 0.55, tailMask + (streak1 - 0.45) * 0.34);

        float alpha = clamp(sweepMask * endFade * radialProfile * wisp * tailBreakup * uOpacity * 1.45, 0.0, 1.0);
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(razorCore * 0.85 + leadMask * (1.0 - tailMask) * 0.25, 0.0, 1.0));
        col *= (0.85 + razorCore * 0.95);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createThrustConeShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(2.05, 1.78, 0.95) },
      uEdgeColor: { value: new THREE.Color(0.38, 0.92, 1.35) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float tipFeather = smoothstep(1.0, 0.72, vUv.y);
        float rearFeather = smoothstep(0.0, 0.48, vUv.y);
        float envelope = tipFeather * rearFeather;

        float rays = 0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 10.0);
        float rings = 0.5 + 0.5 * sin(vUv.y * 18.0 + uProgress * 12.0 - uTime * 22.0);
        float shockBand = exp(-pow((vUv.y - mix(0.35, 0.82, uProgress)) * 5.2, 2.0));

        float intensity = envelope * mix(0.45, 1.15, rays * 0.65 + rings * 0.35) + shockBand * tipFeather * 0.75;
        float alpha = clamp(intensity * uOpacity * 1.15, 0.0, 1.0);
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(shockBand * 0.85 + vUv.y * 0.35, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createHeaterShieldShape(width: number, height: number): THREE.Shape {
  const hw = width * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, height * 0.45);
  s.quadraticCurveTo(0, height * 0.54, hw, height * 0.45);
  s.lineTo(hw * 0.96, height * 0.05);
  s.quadraticCurveTo(hw * 0.85, -height * 0.34, 0, -height * 0.52);
  s.quadraticCurveTo(-hw * 0.85, -height * 0.34, -hw * 0.96, height * 0.05);
  s.closePath();
  return s;
}

export function createAuraVeilShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uBoost: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBoost;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.002) discard;
        float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 1.65);

        float w1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 - uTime * 3.4 + vUv.y * 8.0);
        float w2 = 0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 4.6 - vUv.y * 12.0);
        float rise = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.42, vUv.y);
        float wisps = mix(0.45, 1.25, w1 * 0.6 + w2 * 0.4);

        vec3 pearlCol = vec3(1.05, 1.02, 0.96);
        vec3 goldCol = vec3(1.18, 1.06, 0.78);
        vec3 whiteCol = vec3(1.35, 1.32, 1.24);
        vec3 col = mix(pearlCol, goldCol, w1 * 0.45);
        col = mix(col, whiteCol, clamp(fresnel * 0.55 + uBoost * 0.45, 0.0, 1.0));

        float alpha = clamp((fresnel * 0.78 + 0.16) * rise * wisps * uOpacity * (0.45 + uBoost * 0.75), 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createTransformBeamShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.002) discard;
        float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float edgeFade = pow(ndotv, 0.75);
        float verticalFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float streaks = 0.62 + 0.38 * sin(vUv.x * 43.98 + uTime * 8.0) * sin(vUv.y * 10.0 - uTime * 14.0);
        vec3 col = mix(vec3(0.45, 0.90, 1.45), vec3(1.9, 1.78, 1.35), streaks * 0.55);
        float alpha = clamp(edgeFade * verticalFade * streaks * uOpacity * 1.35, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createBladeAuraShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float pulseUp = fract(vUv.y * 1.4 - uTime * 1.65);
        float pulseDn = fract(vUv.y * 1.4 + uTime * 1.35);
        float surge = exp(-pow((pulseUp - 0.5) * 4.4, 2.0)) + exp(-pow((pulseDn - 0.5) * 4.8, 2.0));
        float edgeGlow = 1.0 - abs(vUv.x - 0.5) * 1.6;
        float ends = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        vec3 col = mix(vec3(0.28, 0.78, 1.55), vec3(1.8, 1.95, 2.15), clamp(surge * 0.52, 0.0, 1.0));
        float alpha = clamp((0.26 + surge * 0.62) * max(edgeGlow, 0.25) * ends * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function buildLightningRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  radius: number,
  isWhite: boolean,
): { slot: LightningRibbonSlot; mat: THREE.MeshBasicMaterial } {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isWhite ? 0.94 : 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    slot: { mesh, geo, positions, segCount, phaseOffset, speed, radius, width, isWhite },
    mat,
  };
}

export function updateLightningRibbon(slot: LightningRibbonSlot, time: number): void {
  const { segCount, positions, phaseOffset, speed, radius, width } = slot;
  const yStart = 0.14;
  const yEnd = 1.02;
  const travelWave = Math.sin(time * speed + phaseOffset);
  const surgeCenter = 0.5 + 0.44 * travelWave;

  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const y = THREE.MathUtils.lerp(yStart, yEnd, u);
    const endsTaper = Math.sin(u * Math.PI);
    const surgeEnv = 0.42 + 0.85 * Math.exp(-Math.pow((u - surgeCenter) * 3.4, 2));

    const tFlow = time * speed * 1.4 + phaseOffset;
    const spiralAng = u * 8.4 + tFlow * (slot.isWhite ? 1.4 : -1.2);
    const jagA = Math.sin(u * 21.0 - tFlow * 3.2) * 0.55 + Math.sin(u * 38.0 + tFlow * 4.5) * 0.45;
    const jagB = Math.cos(u * 17.0 + tFlow * 2.7) * 0.6 + Math.sin(u * 33.0 - tFlow * 3.9) * 0.4;

    const r = radius * endsTaper * (0.65 + 0.45 * jagA);
    const cx = Math.cos(spiralAng) * r * 0.72 + jagB * 0.016 * endsTaper;
    const cz = Math.sin(spiralAng) * r * 1.35 + jagA * 0.018 * endsTaper;

    const halfW = width * (0.45 + 0.55 * endsTaper) * surgeEnv;
    const idx = i * 6;
    positions[idx] = cx - halfW * 0.55;
    positions[idx + 1] = y;
    positions[idx + 2] = cz - halfW;

    positions[idx + 3] = cx + halfW * 0.55;
    positions[idx + 4] = y;
    positions[idx + 5] = cz + halfW;
  }
  const attr = slot.geo.attributes.position as THREE.BufferAttribute;
  attr.needsUpdate = true;
}

export function createGripLightningRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.98) discard;

        float ang = atan(p.y, p.x);

        float jag1 = sin(ang * 14.0 - uTime * 15.0) * 0.022 + sin(ang * 29.0 + uTime * 21.0) * 0.012;
        float jag2 = cos(ang * 18.0 + uTime * 17.5) * 0.020 + sin(ang * 33.0 - uTime * 24.0) * 0.010;

        float dWhite = abs(r - (0.58 + jag1));
        float dBlue = abs(r - (0.64 + jag2));

        float coreWhite = exp(-pow(dWhite * 26.0, 2.0));
        float haloBlue = exp(-pow(dBlue * 12.5, 2.0));
        float outerHalo = exp(-pow((r - 0.61) * 5.8, 2.0)) * 0.36;

        float surgeA = 0.55 + 0.45 * sin(ang * 3.0 - uTime * 6.5);
        float surgeB = 0.55 + 0.45 * cos(ang * 5.0 + uTime * 8.2);
        float sparkArcs = exp(-pow(abs(r - (0.61 + sin(ang * 7.0 + uTime * 12.0) * 0.06)) * 30.0, 2.0)) * surgeB;

        vec3 blueCol = vec3(0.24, 0.80, 1.55);
        vec3 whiteCol = vec3(1.85, 2.05, 2.25);

        vec3 col = blueCol * (haloBlue * surgeA + outerHalo) + whiteCol * (coreWhite * (0.75 + 0.4 * surgeB) + sparkArcs * 0.85);
        float alpha = clamp((coreWhite * 0.95 + haloBlue * 0.78 + outerHalo + sparkArcs * 0.7) * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function buildCircleLightningRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  radius: number,
  isWhite: boolean,
): { slot: CircleLightningSlot; mat: THREE.MeshBasicMaterial } {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isWhite ? 0.96 : 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    slot: { mesh, geo, positions, segCount, phaseOffset, speed, radius, width, isWhite },
    mat,
  };
}

export function updateCircleLightningRibbon(slot: CircleLightningSlot, time: number, drawBoost = 0): void {
  const { segCount, positions, phaseOffset, speed, radius, width } = slot;
  const tFlow = time * speed + phaseOffset;
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const ang = u * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const jagR =
      Math.sin(ang * 11.0 - tFlow * 2.8) * 0.014 +
      Math.sin(ang * 23.0 + tFlow * 3.9) * 0.008;
    const waveZ =
      Math.cos(ang * 7.0 + tFlow * 2.4) * 0.018 +
      Math.sin(ang * 15.0 - tFlow * 3.3) * 0.009;

    const surge = 0.55 + 0.55 * (0.5 + 0.5 * Math.sin(ang * 3.0 - tFlow * 1.9));
    const r = radius * (1 + drawBoost * 0.08) + jagR;
    const halfW = width * surge * (1 + drawBoost * 0.35);

    const idx = i * 6;
    positions[idx] = cosA * (r - halfW);
    positions[idx + 1] = sinA * (r - halfW);
    positions[idx + 2] = waveZ - halfW * 0.35;

    positions[idx + 3] = cosA * (r + halfW);
    positions[idx + 4] = sinA * (r + halfW);
    positions[idx + 5] = waveZ + halfW * 0.35;
  }
  const attr = slot.geo.attributes.position as THREE.BufferAttribute;
  attr.needsUpdate = true;
}

export function createWhiteWeaponGlowShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        if (uIntensity <= 0.004) discard;
        float w1 = 0.5 + 0.5 * sin(vUv.y * 8.0 - uTime * 4.2);
        float w2 = 0.5 + 0.5 * sin(vUv.y * 14.0 + uTime * 5.8);
        float shimmer = mix(0.65, 1.28, w1 * 0.65 + w2 * 0.35);
        float edgeGlow = 1.0 - abs(vUv.x - 0.5) * 1.85;
        float ends = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        float pulse = 0.78 + 0.22 * sin(uTime * 3.4);
        vec3 col = vec3(1.55, 1.62, 1.75) * shimmer;
        float alpha = clamp(max(edgeGlow, 0.0) * ends * pulse * shimmer * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createButterflyAuraShaderMaterial(colorHex: number): THREE.ShaderMaterial {
  const c = new THREE.Color(colorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: c },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.004) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float flicker = 0.75 + 0.25 * sin(uTime * 11.5 + ang * 3.0) * cos(uTime * 7.2 - r * 5.0);
        float core = exp(-r * r * 5.2);
        float ring = exp(-pow((r - 0.56) * 5.4, 2.0)) * 0.55;
        float alpha = clamp((core * 0.75 + ring) * (1.0 - r) * flicker * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(uColor * (1.1 + core * 0.75), alpha);
      }
    `,
  });
}

