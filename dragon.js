// dragon.js — procedural dabb-lizard / dragon with animated wings, tail, head
import * as THREE from './three.module.min.js';
import { scaleTexture, membraneTexture, clamp, lerp } from './util.js';

function tubeFromCurve(curve, radiusFn, segs = 44, radial = 12, arcStart = 0, arcEnd = Math.PI * 2) {
  const frames = curve.computeFrenetFrames(segs, false);
  const positions = [], normals = [], uvs = [], indices = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const N = frames.normals[i], B = frames.binormals[i];
    const r = radiusFn(t);
    for (let j = 0; j <= radial; j++) {
      const v = arcStart + (j / radial) * (arcEnd - arcStart);
      const sin = Math.sin(v), cos = -Math.cos(v);
      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;
      positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      normals.push(nx, ny, nz);
      uvs.push(j / radial, t);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

function boneBetween(a, b, r1, r2, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r2, r1, len, 6, 1);
  geo.translate(0, len / 2, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

export function createDragon(opts = {}) {
  const dragon = !!opts.dragon;
  const scales = opts.scales !== undefined ? opts.scales : dragon;
  const horns = opts.horns !== undefined ? opts.horns : dragon;
  const tint = opts.tint !== undefined ? opts.tint : (scales ? 0xffffff : 0xc9a05a);
  const redWings = opts.redWings !== undefined ? opts.redWings : dragon;
  const spanK = opts.spanK !== undefined ? opts.spanK : (dragon ? 1.1 : 0.95);
  const root = new THREE.Group();
  const body = new THREE.Group();      // everything that banks/bobs
  root.add(body);

  // ---------- materials ----------
  const skinMap = scales ? scaleTexture('#3f7f4e', '#22492c', '#84c073') : null;
  const skinMat = new THREE.MeshStandardMaterial({
    color: tint,
    map: skinMap || null,
    roughness: 0.62,
    metalness: 0.06,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: dragon ? 0xb7c96f : 0xcfa268, roughness: 0.7,
  });
  const hornMat = new THREE.MeshStandardMaterial({ color: dragon ? 0x2b2a26 : 0xb08a52, roughness: 0.45 });
  const membraneMat = new THREE.MeshStandardMaterial({
    map: redWings ? membraneTexture('#6d1420', '#2a0409') : membraneTexture('#7a5a33', '#2a1c0e'),
    color: 0xffffff,
    roughness: 0.8,
    side: THREE.DoubleSide,
    transparent: true,
    emissive: new THREE.Color(0x3a0812),
    emissiveIntensity: 0.85,
    opacity: 0.96,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0xffa000, emissiveIntensity: 0.8, roughness: 0.2 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x101010 });

  // ---------- spine (head toward -Z) ----------
  const neck = opts.neck !== undefined ? opts.neck : (dragon ? 1.0 : 0.55);
  const zk = dragon ? 1.16 : 1.0;
  const spinePts = [
    new THREE.Vector3(0, 0.10, 2.15),          // tail base
    new THREE.Vector3(0, 0.16, 1.30),
    new THREE.Vector3(0, 0.22, 0.45),          // hips
    new THREE.Vector3(0, 0.28, -0.30),         // chest
    new THREE.Vector3(0, 0.34 * neck + 0.26, -1.12 * zk),
    new THREE.Vector3(0, 0.86 * neck + 0.20, -1.92 * zk),
    new THREE.Vector3(0, 1.18 * neck + 0.20, -2.55 * zk), // neck top
    new THREE.Vector3(0, 1.30 * neck + 0.22, -3.02 * zk), // head base
  ];
  const spineCurve = new THREE.CatmullRomCurve3(spinePts, false, 'catmullrom', 0.4);
  const bodyRadius = (t) => {
    // t: 0 tail -> 1 head
    const prof = [0.20, 0.44, 0.66, 0.72, 0.58, 0.42, 0.30, 0.25];
    const f = t * (prof.length - 1);
    const i = Math.floor(f), k = f - i;
    const a = prof[Math.min(i, prof.length - 1)];
    const b = prof[Math.min(i + 1, prof.length - 1)];
    return lerp(a, b, k) * (dragon ? 1 : 0.9);
  };
  const bodyMesh = new THREE.Mesh(tubeFromCurve(spineCurve, bodyRadius, 52, 14), skinMat);
  body.add(bodyMesh);

  // belly: only the underside arc, slightly proud of the body
  const bellyGeo = tubeFromCurve(spineCurve, (t) => bodyRadius(t) * 1.03, 52, 10, Math.PI * 0.68, Math.PI * 1.32);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  body.add(belly);

  // ---------- head ----------
  const headBase = spinePts[spinePts.length - 1];
  const head = new THREE.Group();
  head.position.copy(headBase);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(dragon ? 0.52 : 0.42, 16, 12), skinMat);
  skull.scale.set(1.0, 0.92, 1.5);
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.CylinderGeometry(dragon ? 0.14 : 0.17, 0.30, dragon ? 1.15 : 0.66, 10), skinMat);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, -0.04, -0.78);
  head.add(snout);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.12, -0.18);
  head.add(jaw);
  const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(dragon ? 0.28 : 0.26, 0.11, dragon ? 1.05 : 0.62), bellyMat);
  jawMesh.position.set(0, -0.03, -0.50);
  jaw.add(jawMesh);

  // teeth
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 4), new THREE.MeshStandardMaterial({ color: 0xfff8e6 }));
    t.position.set(-0.09 + (i % 3) * 0.09, -0.05, -0.2 - Math.floor(i / 3) * 0.22);
    t.rotation.x = Math.PI;
    jaw.add(t);
  }

  if (horns) {
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.7, 6), hornMat);
      horn.position.set(0.20 * s, 0.26, 0.30);
      horn.rotation.set(1.05, 0, 0.30 * s);
      head.add(horn);
      const horn2 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.55, 6), hornMat);
      horn2.position.set(0.26 * s, 0.02, 0.12);
      horn2.rotation.set(1.0, 0, 0.55 * s);
      head.add(horn2);
    }
    // dorsal spikes
    for (let i = 0; i < 13; i++) {
      const t = 0.3 + i * 0.045;
      const p = spineCurve.getPointAt(t);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.30 - i * 0.012, 4), hornMat);
      sp.position.copy(p).add(new THREE.Vector3(0, bodyRadius(t) * 0.92, 0));
      sp.rotation.x = -0.5;
      body.add(sp);
    }
  } else {
    // dabb: two little brow bumps and a fat tail look
    for (const s of [-1, 1]) {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), hornMat);
      bump.position.set(0.16 * s, 0.16, -0.05);
      head.add(bump);
    }
  }

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(dragon ? 0.085 : 0.11, 10, 8), eyeMat);
    eye.position.set(0.20 * s, 0.09, -0.20);
    head.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(dragon ? 0.045 : 0.055, 8, 6), pupilMat);
    pupil.position.set(0.235 * s, 0.09, -0.235);
    head.add(pupil);
  }

  // mouth fire origin
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.08, -1.15);
  head.add(mouth);

  // ---------- wings ----------
  const wings = [];
  function buildWing(side) {
    const g = new THREE.Group();
    g.position.set(0.30 * side, 0.44, -0.34);
    const span = spanK;
    // outline in local (x = span, y = chord toward +z after rotation)
    const S = new THREE.Vector2(0.15, 0.05);
    const E = new THREE.Vector2(1.25, 0.30);
    const W = new THREE.Vector2(2.45, 0.10);
    const F1 = new THREE.Vector2(4.60, 0.55);
    const F2 = new THREE.Vector2(4.05, 1.85);
    const F3 = new THREE.Vector2(2.95, 2.75);
    const F4 = new THREE.Vector2(1.55, 3.15);
    const H = new THREE.Vector2(0.05, 2.10);
    const shape = new THREE.Shape();
    shape.moveTo(S.x, S.y);
    shape.lineTo(E.x, E.y);
    shape.lineTo(W.x, W.y);
    shape.quadraticCurveTo(3.9, 0.1, F1.x, F1.y);
    shape.quadraticCurveTo(4.55, 1.25, F2.x, F2.y);
    shape.quadraticCurveTo(3.85, 2.35, F3.x, F3.y);
    shape.quadraticCurveTo(2.55, 2.95, F4.x, F4.y);
    shape.quadraticCurveTo(0.9, 3.05, H.x, H.y);
    shape.quadraticCurveTo(-0.2, 1.2, S.x, S.y);
    const geo = new THREE.ShapeGeometry(shape, 16);
    geo.scale(span, span, 1);
    geo.rotateX(Math.PI / 2); // lie flat: chord maps to +z
    // sag the sail so it reads as leather, not a flat sheet
    {
      const gp = geo.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const px = gp.getX(i), pz = gp.getZ(i);
        const out = Math.min(1, Math.hypot(px, pz) / (4.6 * span));
        gp.setY(i, gp.getY(i) - Math.pow(out, 1.7) * 0.55 * span);
      }
      geo.computeVertexNormals();
    }
    const mem = new THREE.Mesh(geo, membraneMat);
    mem.scale.x = side;
    g.add(mem);

    // bones
    const bMat = skinMat;
    const sagAt = (px, pz) => Math.pow(Math.min(1, Math.hypot(px, pz) / (4.6 * span)), 1.7) * 0.55 * span;
    const pS = new THREE.Vector3(S.x, 0, S.y).multiplyScalar(span);
    const pE = new THREE.Vector3(E.x, 0.06, E.y).multiplyScalar(span);
    const pW = new THREE.Vector3(W.x, 0.02, W.y).multiplyScalar(span);
    const pF1 = new THREE.Vector3(F1.x, 0, F1.y).multiplyScalar(span);
    const pF2 = new THREE.Vector3(F2.x, 0, F2.y).multiplyScalar(span);
    const pF3 = new THREE.Vector3(F3.x, 0, F3.y).multiplyScalar(span);
    const pF4 = new THREE.Vector3(F4.x, 0, F4.y).multiplyScalar(span);
    for (const p of [pE, pW, pF1, pF2, pF3, pF4]) p.y -= sagAt(p.x, p.z);
    const bones = new THREE.Group();
    bones.scale.x = side;
    bones.add(boneBetween(pS, pE, 0.075, 0.055, bMat));
    bones.add(boneBetween(pE, pW, 0.055, 0.035, bMat));
    bones.add(boneBetween(pW, pW.clone().lerp(pF1, 0.86), 0.034, 0.012, bMat));
    bones.add(boneBetween(pW, pW.clone().lerp(pF2, 0.86), 0.030, 0.011, bMat));
    bones.add(boneBetween(pW, pW.clone().lerp(pF3, 0.86), 0.028, 0.010, bMat));
    bones.add(boneBetween(pW, pW.clone().lerp(pF4, 0.86), 0.026, 0.009, bMat));
    bones.visible = false;   // no wire-like finger bones poking past the membrane
    g.add(bones);
    g.userData.side = side;
    body.add(g);
    wings.push(g);
    return g;
  }
  buildWing(1);
  buildWing(-1);

  // ---------- tail ----------
  const tail = [];
  let parent = body;
  let anchor = new THREE.Vector3(0, 0.10, 2.15);
  const tailLen = opts.tailLen !== undefined ? opts.tailLen : (dragon ? 10 : 8);
  for (let i = 0; i < tailLen; i++) {
    const seg = new THREE.Group();
    const r1 = lerp(dragon ? 0.24 : 0.20, 0.02, i / tailLen);
    const r2 = lerp(dragon ? 0.24 : 0.20, 0.015, (i + 1) / tailLen);
    const h = dragon ? 0.8 : 0.55;
    const geo = new THREE.CylinderGeometry(r2, r1, h, 8);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, h / 2);
    const m = new THREE.Mesh(geo, i === tailLen - 1 && redWings
      ? new THREE.MeshStandardMaterial({ color: 0x96182a, roughness: 0.8 })
      : skinMat);
    seg.add(m);
    seg.position.copy(i === 0 ? anchor : new THREE.Vector3(0, 0, 0));
    if (i > 0) seg.position.z = dragon ? 0.8 : 0.55;
    parent.add(seg);
    tail.push(seg);
    parent = seg;
  }
  // tail fin
  if (redWings) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 3), membraneMat);
    fin.rotation.x = Math.PI / 2;
    fin.position.set(0, 0, 0.42);
    tail[tail.length - 1].add(fin);
  }

  // ---------- legs ----------
  const legMat = skinMat;
  function leg(x, y, z, scale) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * scale, 0.13 * scale, 0.45 * scale, 6), legMat);
    upper.rotation.set(0.9, 0, 0);
    upper.position.set(0, -0.12 * scale, 0.05);
    g.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.09 * scale, 0.40 * scale, 6), legMat);
    lower.rotation.set(-0.5, 0, 0);
    lower.position.set(0, -0.36 * scale, -0.16);
    g.add(lower);
    for (let k = -1; k <= 1; k++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.035 * scale, 0.16 * scale, 4), hornMat);
      claw.position.set(k * 0.08 * scale, -0.56 * scale, -0.26 * scale);
      claw.rotation.x = 1.9;
      g.add(claw);
    }
    body.add(g);
    return g;
  }
  leg(0.26, 0.02, -0.55, 1.0);
  leg(-0.26, 0.02, -0.55, 1.0);
  leg(0.24, 0.06, 1.25, 0.9);
  leg(-0.24, 0.06, 1.25, 0.9);

  // ---------- state / animation ----------
  const state = {
    flap: 0, jawOpen: 0, firing: false, boost: 0,
  };

  root.scale.setScalar(opts.scale || 1);

  function update(dt, t, turnRate = 0, speed01 = 0) {
    state.flap += dt * (dragon ? 3.4 : 4.6) * (1 + speed01 * 0.35);
    const flapAmp = 0.42 + speed01 * 0.12;
    const a = Math.sin(state.flap) * flapAmp - 0.08;
    for (const w of wings) {
      w.rotation.z = a * w.userData.side * -1 + 0.10 * w.userData.side;
      w.rotation.x = Math.cos(state.flap * 0.5) * 0.06;
    }
    // body bob + bank
    body.position.y = Math.sin(state.flap * 2) * 0.035;
    body.rotation.z = lerp(body.rotation.z, clamp(-turnRate * 0.9, -0.7, 0.7), 1 - Math.exp(-6 * dt));
    body.rotation.x = lerp(body.rotation.x, Math.sin(state.flap) * 0.02, 0.1);

    // tail wave (spline IK feel)
    for (let i = 0; i < tail.length; i++) {
      tail[i].rotation.y = Math.sin(t * 3.2 - i * 0.55) * (0.07 + i * 0.008);
      tail[i].rotation.x = -0.05 + Math.sin(t * 2.1 - i * 0.4) * 0.025;
    }
    // neck / head sway
    head.rotation.y = Math.sin(t * 1.3) * 0.07;
    head.rotation.x = 0.17 + Math.sin(t * 1.7) * 0.04 + (state.firing ? -0.10 : 0);
    // jaw
    state.jawOpen = lerp(state.jawOpen, state.firing ? 1 : 0, 1 - Math.exp(-14 * dt));
    jaw.rotation.x = state.jawOpen * 0.55;
    eyeMat.emissiveIntensity = 0.7 + Math.sin(t * 3) * 0.12 + (state.firing ? 1.2 : 0);
  }

  return {
    root, body, head, jaw, mouth, wings, tail,
    update,
    setFiring(v) { state.firing = v; },
    setBoost(v) { state.boost = v; },
    setTranslucency(v) { membraneMat.opacity = v ? 0.62 : 0.96; membraneMat.transparent = true; },
    setDragon(v) { /* rebuilt externally */ },
    materials: { skinMat, membraneMat, bellyMat, eyeMat },
  };
}
