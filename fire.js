// fire.js — fire breath particles, explosions, speed streaks
import * as THREE from './three.module.min.js';
import { glowTexture, puffTexture } from './util.js';

const MAX = 1400;

export function createFireSystem(scene, camera) {
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const siz = new Float32Array(MAX);
  const alp = new Float32Array(MAX);
  const vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const ttl = new Float32Array(MAX);
  const grow = new Float32Array(MAX);
  const drag = new Float32Array(MAX);
  let cursor = 0;
  let alive = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  geo.setDrawRange(0, MAX);

  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: glowTexture(64) }, uScale: { value: 800 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      varying vec3 vColor; varying float vAlpha;
      uniform float uScale;
      void main(){
        vColor = aColor; vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, 1.0), 1.0, 420.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
      void main(){
        vec4 t = texture2D(map, gl_PointCoord);
        gl_FragColor = vec4(vColor, 1.0) * t * vAlpha * 0.9;
      }`,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  const fireLight = new THREE.PointLight(0xff7a2a, 0, 620, 2);
  scene.add(fireLight);

  function spawn(p, v, size, r, g, b, lifeSec, growth, dragK) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    siz[i] = size; alp[i] = 1; life[i] = 0; ttl[i] = lifeSec;
    grow[i] = growth; drag[i] = dragK;
  }

  const tmpV = new THREE.Vector3();

  // ---------- flame: procedural shader cone (noise-eroded, additive) ----------
  const jetGroup = new THREE.Group();
  const flameMeshes = [];
  const jetGeo = new THREE.CylinderGeometry(1, 1, 1, 26, 26, true);
  jetGeo.translate(0, -0.5, 0);            // along = 0 at the mouth, 1 at the tip

  const flameVert = `
    uniform float uTime; uniform float uPhase; uniform float uLen; uniform float uRad;
    uniform vec3 uDown;
    varying float vAlong; varying float vU; varying float vN; varying float vBot;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){
      vec2 i = floor(p); vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p){
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
      return v;
    }
    void main(){
      float along = 1.0 - uv.y;                 // 0 at the mouth, 1 at the tip
      vAlong = along; vU = uv.x;
      float grow = smoothstep(0.0, 0.28, along);
      float tip  = 1.0 - smoothstep(0.35, 1.0, along);
      float prof = (0.22 + 0.78 * grow) * tip;
      float n  = fbm(vec2(uv.x * 4.0 + uPhase, along * 7.0 - uTime * 9.0));
      float n2 = fbm(vec2(uv.x * 10.0 - uPhase, along * 15.0 - uTime * 16.0));
      float n3 = fbm(vec2(uv.x * 15.0 + uPhase * 1.7, along * 19.0 - uTime * 21.0));
      vN = n * 0.52 + n2 * 0.30 + n3 * 0.18;
      float erode = smoothstep(0.33, 0.70, vN);
      float r = prof * (0.40 + 1.10 * erode) * uRad;
      vec3 p = vec3(position.x, position.y, position.z);
      vec2 dir = normalize(p.xz + vec2(0.0001));
      // where this ring point sits relative to world-down, for the dark red underside
      vec3 radial = vec3(dir.x, 0.0, dir.y);
      vBot = dot(normalize(radial), uDown);
      p.xz = dir * r;
      p.y -= along * along * uLen * 0.14;
      p.y *= uLen;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;

  const flameFrag = `
    uniform float uIntensity; uniform float uHot;
    varying float vAlong; varying float vU; varying float vN; varying float vBot;
    void main(){
      float along = vAlong;
      float erode = smoothstep(0.32, 0.70, vN);
      float lenFade = 1.0 - smoothstep(0.45, 1.0, along);
      // edges and tip burn away so the mountains show through
      float a = erode * erode * lenFade * smoothstep(0.0, 0.06, along);
      a = clamp(a, 0.0, 1.0) * uIntensity;
      if (a < 0.012) discard;
      vec3 burnt = vec3(0.30, 0.015, 0.00);
      vec3 deep  = vec3(0.72, 0.06, 0.00);
      vec3 orange= vec3(1.00, 0.30, 0.01);
      vec3 hotc  = vec3(1.00, 0.78, 0.30);
      // orange body cooling to dark red along the length and on the underside
      vec3 c = mix(orange, deep, smoothstep(0.05, 0.85, along));
      c = mix(c, burnt, smoothstep(0.15, 0.95, vBot) * 0.85);
      // white-yellow core only right at the mouth
      float core = smoothstep(0.72, 0.95, vN) * (1.0 - smoothstep(0.02, 0.22, along)) * uHot;
      c = mix(c, hotc, clamp(core, 0.0, 1.0));
      gl_FragColor = vec4(c, a);
    }`;

  function flameLayer(rad, len, intensity, phase, order, blend) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uPhase: { value: phase }, uLen: { value: len },
        uRad: { value: rad }, uIntensity: { value: intensity }, uHot: { value: 0.0 },
        uDown: { value: new THREE.Vector3(0, -1, 0) },
      },
      vertexShader: flameVert, fragmentShader: flameFrag,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: blend || THREE.AdditiveBlending, fog: false,
    });
    const mesh = new THREE.Mesh(jetGeo, mat);
    mesh.renderOrder = order;
    flameMeshes.push(mesh);
    jetGroup.add(mesh);
    return mesh;
  }
  const bodyF = flameLayer(0.66, 1.00, 0.80, 0.0, 1, THREE.NormalBlending);    // torn tongue body
  bodyF.material.uniforms.uHot.value = 0.55;
  const wispF = flameLayer(1.00, 1.06, 0.34, 6.1, 3, THREE.NormalBlending);    // ragged outer wisps
  wispF.material.uniforms.uHot.value = 0.0;
  const coreF = flameLayer(0.26, 0.55, 0.70, 3.7, 2);                          // small hot core at the mouth
  coreF.material.uniforms.uHot.value = 1.0;

  jetGroup.visible = false;
  scene.add(jetGroup);

  const jetDown = new THREE.Vector3(0, -1, 0);
  const jetDirN = new THREE.Vector3();

  function setJet(origin, dir, on, power = 1, t = 0) {
    jetGroup.visible = on;
    if (!on) return;
    jetDirN.copy(dir).normalize();
    jetGroup.quaternion.setFromUnitVectors(jetDown, jetDirN);
    jetGroup.position.copy(origin).addScaledVector(jetDirN, 0.15);
    const len = 4.4 + power * 0.8;
    const qInv = jetGroup.quaternion.clone().invert();
    for (const m of flameMeshes) {
      m.material.uniforms.uDown.value.set(0, -1, 0).applyQuaternion(qInv).normalize();
      m.material.uniforms.uTime.value = t;
      m.material.uniforms.uLen.value = len * (m.material.uniforms.uPhase.value > 1 ? 0.78 : 1.0) * (0.95 + 0.05 * Math.sin(t * 17.0 + m.material.uniforms.uPhase.value));
      m.scale.set(1, 1, 1);
    }
  }

  const api = {
    points,
    setScale(v) { mat.uniforms.uScale.value = v; },
    light: fireLight,
    setJet,
    emitBreath(origin, dir, dt, power = 1) {
      const n = Math.round(9 * dt * power);
      for (let k = 0; k < n; k++) {
        tmpV.copy(dir).multiplyScalar(22 + Math.random() * 26);
        tmpV.x += (Math.random() - 0.5) * 4.5;
        tmpV.y += (Math.random() - 0.5) * 4.5;
        tmpV.z += (Math.random() - 0.5) * 4.5;
        const t = Math.random();
        const p = {
          x: origin.x + (Math.random() - 0.5) * 4,
          y: origin.y + (Math.random() - 0.5) * 4,
          z: origin.z + (Math.random() - 0.5) * 4,
        };
        // yellow -> orange -> red
        const r = 1.0, g = 0.90 - t * 0.45, b = 0.48 - t * 0.40;
        spawn(p, tmpV, 0.16 + Math.random() * 0.2, r, g, b, 0.3 + Math.random() * 0.4, 0.9, 1.1);
      }
      // smoke tail
      const ns = Math.round(4 * dt * power);
      for (let k = 0; k < ns; k++) {
        tmpV.copy(dir).multiplyScalar(28 + Math.random() * 30);
        tmpV.y += 12 + Math.random() * 10;
        const p = {
          x: origin.x + (Math.random() - 0.5) * 10,
          y: origin.y + (Math.random() - 0.5) * 10,
          z: origin.z + (Math.random() - 0.5) * 10,
        };
        spawn(p, tmpV, 0.5 + Math.random() * 0.5, 0.30, 0.28, 0.27, 1.0 + Math.random() * 0.7, 2.6, 1.1);
      }
      fireLight.position.copy(origin);
      fireLight.intensity = 2.2 * power;
    },
    explode(p, scale = 1) {
      for (let k = 0; k < 90; k++) {
        const a = Math.random() * Math.PI * 2;
        const e = Math.random() * Math.PI - Math.PI / 2;
        const sp = (30 + Math.random() * 120) * scale;
        tmpV.set(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 20, Math.sin(a) * Math.cos(e) * sp);
        const t = Math.random();
        spawn({ x: p.x, y: p.y, z: p.z }, tmpV, (0.25 + Math.random() * 0.5) * scale,
          1.0, 0.8 - t * 0.55, 0.3 - t * 0.3, 0.5 + Math.random() * 0.7, 2.2, 1.3);
      }
      fireLight.position.copy(p);
      fireLight.intensity = 1.6 * scale;
    },
    update(dt) {
      alive = 0;
      for (let i = 0; i < MAX; i++) {
        if (ttl[i] <= 0) { alp[i] = 0; continue; }
        life[i] += dt;
        if (life[i] >= ttl[i]) { ttl[i] = 0; alp[i] = 0; continue; }
        alive++;
        const k = life[i] / ttl[i];
        const d = Math.exp(-drag[i] * dt);
        vel[i * 3] *= d; vel[i * 3 + 1] *= d; vel[i * 3 + 2] *= d;
        vel[i * 3 + 1] += 26 * dt; // heat rises
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        siz[i] *= 1 + grow[i] * dt;
        alp[i] = Math.max(0, 1 - k) * (0.85 + 0.15 * Math.sin(i + life[i] * 20));
      }
      fireLight.intensity *= Math.exp(-6 * dt);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    },
    get alive() { return alive; },
  };
  return api;
}

// ---------- speed streaks (shutter angle) ----------
export function createSpeedLines(camera) {
  const N = 70;
  const geo = new THREE.PlaneGeometry(0.06, 3.2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false;
  const data = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    data.push({
      x: (Math.random() - 0.5) * 26,
      y: (Math.random() - 0.5) * 16,
      z: -12 - Math.random() * 60,
      len: 0.6 + Math.random() * 2.2,
    });
  }
  camera.add(mesh);
  return {
    update(dt, amount) {
      mat.opacity = amount * 0.5;
      if (amount < 0.01) { mesh.visible = false; return; }
      mesh.visible = true;
      for (let i = 0; i < N; i++) {
        const d = data[i];
        d.z += (60 + amount * 420) * dt;
        if (d.z > -6) { d.z = -70 - Math.random() * 20; d.x = (Math.random() - 0.5) * 26; d.y = (Math.random() - 0.5) * 16; }
        s.set(1, d.len * (0.6 + amount), 1);
        m.compose(new THREE.Vector3(d.x, d.y, d.z), q, s);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
