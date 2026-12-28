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

  // ---------- flame lance: layered cones, apex at the mouth, tapering forward ----------
  const jetGroup = new THREE.Group();
  const flameLayers = [];
  function flameCone(radius, len, color, opacity, blending) {
    const geo = new THREE.ConeGeometry(radius, len, 18, 1, true);
    geo.translate(0, -len / 2, 0);          // apex at local origin, base at -Y*len
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide,
      depthWrite: false, blending, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.userData = { baseOpacity: opacity, phase: Math.random() * 6.28 };
    flameLayers.push(m);
    jetGroup.add(m);
    return m;
  }
  flameCone(7.4, 82, 0xff2a04, 0.40, THREE.NormalBlending);      // red outer
  flameCone(4.6, 70, 0xff7a12, 0.52, THREE.NormalBlending);      // orange
  flameCone(2.2, 54, 0xffcf3a, 0.72, THREE.AdditiveBlending);    // yellow core
  jetGroup.visible = false;
  scene.add(jetGroup);

  const jetDown = new THREE.Vector3(0, -1, 0);
  const jetDirN = new THREE.Vector3();

  function setJet(origin, dir, on, power = 1, t = 0) {
    jetGroup.visible = on;
    if (!on) return;
    jetDirN.copy(dir).normalize();
    jetGroup.quaternion.setFromUnitVectors(jetDown, jetDirN);
    jetGroup.position.copy(origin).addScaledVector(jetDirN, 1.4);
    const len = 0.75 + power * 0.55;
    for (const m of flameLayers) {
      const ph = m.userData.phase;
      const f = 0.86 + 0.14 * Math.sin(t * 22 + ph) + 0.06 * Math.sin(t * 41 + ph * 2);
      m.scale.set((0.9 + 0.12 * Math.sin(t * 15 + ph)) * 0.30, len * f * 2.1, (0.9 + 0.12 * Math.cos(t * 17 + ph)) * 0.30);
      m.material.opacity = m.userData.baseOpacity * (0.8 + 0.2 * f);
    }
    jetGroup.rotation.z += Math.sin(t * 9) * 0.004;
  }

  const api = {
    points,
    setScale(v) { mat.uniforms.uScale.value = v; },
    light: fireLight,
    setJet,
    emitBreath(origin, dir, dt, power = 1) {
      const n = Math.round(95 * dt * power);
      for (let k = 0; k < n; k++) {
        tmpV.copy(dir).multiplyScalar(95 + Math.random() * 45);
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
        spawn(p, tmpV, 1.1 + Math.random() * 1.4, r, g, b, 0.45 + Math.random() * 0.4, 2.4, 1.0);
      }
      // smoke tail
      const ns = Math.round(9 * dt * power);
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
