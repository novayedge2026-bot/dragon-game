// world.js — sky, Asir-like mountains, clouds, castle, cable car, village, birds
import * as THREE from './three.module.min.js';
import { makeNoise, mulberry32, puffTexture, clamp, lerp, damp } from './util.js';

const SIZE = 7000;
const nz = makeNoise(3);
const rnd = mulberry32(20261228);

export function heightAt(x, z) {
  const s1 = 0.00034;
  const big = nz.fbm(x * s1, z * s1, 4);
  const r1 = nz.ridged(x * 0.00085 + 5.2, z * 0.00085 - 1.4, 5);
  let h = Math.pow(big, 1.5) * 520 + Math.pow(r1, 2.0) * 960;
  const valley = Math.exp(-Math.pow((x - 260 * Math.sin(z * 0.00055)) / 470, 2));
  h *= 1 - 0.80 * valley;
  return h - 30;
}

function terrainGeometry(seg, eroded) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#4a3826');
  const cGrass2 = new THREE.Color('#6b5433');
  const cRock = new THREE.Color('#7a6446');
  const cRockD = new THREE.Color('#3a2f21');
  const cSand = new THREE.Color('#8f7a55');
  const tmp = new THREE.Color();
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const cStrataA = new THREE.Color('#7a4b31');
  const cStrataB = new THREE.Color('#96683f');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let y = heightAt(x, z);
    const d = 34;
    const hx = heightAt(x + d, z) - heightAt(x - d, z);
    const hz = heightAt(x, z + d) - heightAt(x, z - d);
    const slope = Math.min(1, Math.sqrt(hx * hx + hz * hz) / (d * 2.1));
    if (eroded) {
      // water-carved gullies: vertical grooves that bite hardest on steep faces
      const steep = smooth(0.22, 0.62, slope);
      const gully = Math.pow(nz.ridged(x * 0.0072 + 11.3, z * 0.0072 - 4.7, 3), 2.2);
      const fine = nz.fbm(x * 0.019, z * 0.019, 2) - 0.5;
      const band = Math.sin(y * 0.055 + nz.fbm(x * 0.0016, z * 0.0016, 2) * 7.5);
      y += (gully - 0.42) * 125 * steep + fine * 11 * steep + band * 15 * steep;
    }
    pos.setY(i, y);
    const tint = nz.fbm(x * 0.006, z * 0.006, 2);
    if (y < 6) tmp.copy(cSand);
    else if (slope > 0.42) tmp.copy(cRockD).lerp(cRock, tint);
    else tmp.copy(cGrass).lerp(cGrass2, tint);
    if (eroded && slope > 0.18) {
      const strata = 0.5 + 0.5 * Math.sin(y * 0.05 + tint * 5.0);
      const rockCol = cStrataA.clone().lerp(cStrataB, strata);
      tmp.lerp(rockCol, 0.45 + 0.5 * smooth(0.18, 0.70, slope));
    }
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function createWorld(scene) {
  const world = {};
  const group = new THREE.Group();
  scene.add(group);

  // ---------- sky ----------
  const skyUniforms = {
    top: { value: new THREE.Color('#3f74c4') },
    bottom: { value: new THREE.Color('#8fb2d6') },
    sunColor: { value: new THREE.Color('#fff6d8') },
    sunDir: { value: new THREE.Vector3(-0.35, 0.42, -0.84).normalize() },
    sunPower: { value: 1.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; uniform vec3 sunColor; uniform vec3 sunDir; uniform float sunPower;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y*1.15+0.08, 0.0, 1.0);
        vec3 col = mix(bottom, top, pow(h, 0.72));
        float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * pow(d, 90.0) * 2.2 * sunPower;
        col += sunColor * pow(d, 7.0) * 0.32 * sunPower;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- lights ----------
  const sun = new THREE.DirectionalLight(0xfff2d5, 2.1);
  sun.position.set(-900, 1200, -1800);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x4a5a34, 1.0);
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xb9d3ea, 0.000085);

  // ---------- terrain ----------
  let terrainSeg = 150;
  let terrainMesh = new THREE.Mesh(
    terrainGeometry(terrainSeg, false),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: false })
  );
  terrainMesh.receiveShadow = false;
  group.add(terrainMesh);

  // ---------- water ----------
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x2b6f80, transparent: true, opacity: 0.88, roughness: 0.18, metalness: 0.25 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 8;
  group.add(water);

  // ---------- trees ----------
  const treeCount = 70;
  const treeGeo = new THREE.ConeGeometry(9, 26, 5, 1);
  treeGeo.translate(0, 13, 0);
  const trees = new THREE.InstancedMesh(
    treeGeo,
    new THREE.MeshStandardMaterial({ color: 0x3d6330, roughness: 1, flatShading: true }),
    treeCount
  );
  trees.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let placed = 0, guard = 0;
    while (placed < treeCount && guard++ < treeCount * 12) {
      const x = (rnd() - 0.5) * SIZE * 0.72;
      const z = (rnd() - 0.5) * SIZE * 0.72;
      const y = heightAt(x, z);
      if (y < 30 || y > 170) continue;
      const d = 40;
      const slope = Math.abs(heightAt(x + d, z) - heightAt(x - d, z)) / (2 * d);
      if (slope > 0.85) continue;
      p.set(x, y - 2, z);
      s.setScalar(0.35 + rnd() * 0.4);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(p, q, s);
      trees.setMatrixAt(placed++, m);
    }
    trees.count = placed;
    trees.instanceMatrix.needsUpdate = true;
  }
  group.add(trees);

  // ---------- clouds ----------
  const puff = puffTexture(128);
  const cloudCount = 170;
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: puff, transparent: true, opacity: 0.0, depthWrite: false,
    color: 0xdfe7f0, fog: false, blending: THREE.NormalBlending,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  clouds.frustumCulled = false;
  const cloudData = [];
  for (let i = 0; i < cloudCount; i++) {
    cloudData.push({
      p: new THREE.Vector3((rnd() - 0.5) * SIZE * 0.85, 470 + rnd() * 460, (rnd() - 0.5) * SIZE * 0.85),
      s: 190 + rnd() * 460,
      a: rnd() * 6.28,
      v: 4 + rnd() * 10,
    });
  }
  group.add(clouds);
  let cloudLevel = 0;

  // ---------- castle ----------
  const castle = new THREE.Group();
  {
    const stone = new THREE.MeshStandardMaterial({ color: 0xc0b096, roughness: 0.95 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8b7d68, roughness: 0.95 });
    const cx = 520, cz = -1500;
    const baseY = heightAt(cx, cz);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(360, 130, 300), stone);
    wall.position.set(0, 65, 0);
    castle.add(wall);
    const towers = [[-180, -150], [180, -150], [-180, 150], [180, 150], [0, -150]];
    for (const [tx, tz] of towers) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(52, 62, 210, 12), stone);
      t.position.set(tx, 105, tz);
      castle.add(t);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(66, 70, 12), stoneDark);
      cap.position.set(tx, 245, tz);
      castle.add(cap);
      for (let k = 0; k < 10; k++) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(16, 22, 16), stoneDark);
        const ang = (k / 10) * Math.PI * 2;
        merlon.position.set(tx + Math.cos(ang) * 56, 218, tz + Math.sin(ang) * 56);
        castle.add(merlon);
      }
    }
    for (let k = 0; k < 16; k++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(22, 16, 8), new THREE.MeshStandardMaterial({ color: 0x2a2118, emissive: 0xffbb55, emissiveIntensity: 0.9 }));
      w.position.set(-150 + (k % 8) * 43, 92, -152);
      castle.add(w);
    }
    castle.position.set(cx, baseY + 10, cz);
    castle.scale.setScalar(1.25);
    group.add(castle);
  }

  // ---------- cable car ----------
  const cable = new THREE.Group();
  let gondola;
  {
    const steel = new THREE.MeshStandardMaterial({ color: 0xc2c7cc, roughness: 0.85, metalness: 0.0 });
    const ax = -260, az = -900, bx = -1050, az2 = -1500;
    const ay = Math.max(heightAt(ax, az), heightAt(bx, az2)) + 150;
    const by = ay + 40;
    const pylonA = new THREE.Mesh(new THREE.CylinderGeometry(7, 12, 196, 6), steel);
    pylonA.position.set(ax, ay - 58, az);
    const pylonB = new THREE.Mesh(new THREE.CylinderGeometry(7, 12, 215, 6), steel);
    pylonB.position.set(bx, by - 66, az2);
    cable.add(pylonA, pylonB);
    const start = new THREE.Vector3(ax, ay + 40, az);
    const end = new THREE.Vector3(bx, by + 45, az2);
    const mid = start.clone().lerp(end, 0.5);
    const dir = end.clone().sub(start);
    const len = dir.length();
    const line = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, len, 5), steel);
    line.position.copy(mid);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    cable.add(line);
    gondola = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(44, 44, 34), new THREE.MeshStandardMaterial({ color: 0xd41f22, roughness: 0.45, metalness: 0.2 }));
    gondola.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 6, 38), new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
    roof.position.y = 24;
    gondola.add(roof);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(38, 20, 36), new THREE.MeshStandardMaterial({ color: 0x9fd6e6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.65 }));
    glass.position.y = 6;
    gondola.add(glass);
    cable.add(gondola);
    cable.userData = { start, end };
    group.add(cable);
  }

  // ---------- village houses (kitbashing) ----------
  const houses = new THREE.Group();
  const burnables = [];
  {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xa3937a, roughness: 0.95 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.95 });
    const VX = -180, VZ = -760, VR = 340;
    for (let i = 0; i < 90; i++) {
      const ang = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * VR;
      const x = VX + Math.cos(ang) * rr;
      const z = VZ + Math.sin(ang) * rr;
      const y = heightAt(x, z);
      if (y < 40 || y > 430) continue;
      const d = 30;
      const slope = Math.abs(heightAt(x + d, z) - heightAt(x - d, z)) / (2 * d);
      if (slope > 0.7) continue;
      const w = 34 + rnd() * 26, h = 30 + rnd() * 26, dp = 34 + rnd() * 22;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), wallMat);
      b.position.set(x, y + h / 2, z);
      b.rotation.y = rnd() * 0.7;
      b.userData.basePos = b.position.clone();
      houses.add(b);
      burnables.push(b);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.85, 22, 4), roofMat);
      roof.position.set(x, y + h + 10, z);
      roof.rotation.y = b.rotation.y + Math.PI / 4;
      houses.add(roof);
    }
    houses.visible = false;
    group.add(houses);
  }

  // ---------- birds (boids) ----------
  const BIRD_COUNT = 160;
  const birdGeo = new THREE.BufferGeometry();
  {
    const v = new Float32Array([
      0, 0, 0, -4, 0, 6, 0, 0, 12,
      0, 0, 0, 0, 0, 12, 4, 0, 6,
    ]);
    birdGeo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    birdGeo.computeVertexNormals();
  }
  const birds = new THREE.InstancedMesh(
    birdGeo,
    new THREE.MeshBasicMaterial({ color: 0x2a2e33, side: THREE.DoubleSide }),
    BIRD_COUNT
  );
  birds.frustumCulled = false;
  birds.visible = false;
  group.add(birds);
  const birdState = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    birdState.push({
      p: new THREE.Vector3((rnd() - 0.5) * 1600, 200 + rnd() * 240, (rnd() - 0.5) * 1600),
      v: new THREE.Vector3((rnd() - 0.5) * 30, (rnd() - 0.5) * 6, (rnd() - 0.5) * 30),
      ph: rnd() * 6.28,
    });
  }

  // ---------- api ----------
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  world.group = group;
  world.sun = sun;
  world.hemi = hemi;
  world.sky = sky;
  world.heightAt = heightAt;
  world.burnables = burnables;
  world.villageCenter = new THREE.Vector3(-180, heightAt(-180, -760) + 40, -760);

  world.applyErosion = () => {
    const old = terrainMesh;
    terrainSeg = 240;
    terrainMesh = new THREE.Mesh(
      terrainGeometry(terrainSeg, true),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 })
    );
    group.add(terrainMesh);
    group.remove(old);
    old.geometry.dispose();
    old.material.dispose();
  };

  world.showHouses = () => { houses.visible = true; };

  world.setCloudLevel = (n) => {
    cloudLevel = n;
    cloudMat.opacity = n ? 0.34 : 0.0;
    clouds.visible = !!n;
    clouds.count = n ? cloudCount : 0;
    for (const c of cloudData) {
      if (n && !c.big) { c.s *= 1.45; c.p.y = Math.min(760, c.p.y + 60); c.big = true; }
    }
  };

  world.setAerial = (t) => {
    scene.fog.density = lerp(0.000085, 0.00024, t);
    scene.fog.color.set(lerp(0.0, 1.0, t) > 0.5 ? '#e2c9b6' : '#b9d3ea');
  };

  world.setSunset = (t) => {
    skyUniforms.top.value.set('#3f74c4').lerp(new THREE.Color('#4a2f63'), t);
    skyUniforms.bottom.value.set('#a8c8e6').lerp(new THREE.Color('#ff9a4e'), t);
    skyUniforms.sunColor.value.set('#fff6d8').lerp(new THREE.Color('#ff9b4a'), t);
    skyUniforms.sunPower.value = 1.0 + t * 0.5;
    sun.color.set('#fff2d5').lerp(new THREE.Color('#ffb069'), t);
    sun.intensity = lerp(2.1, 1.55, t);
    hemi.color.set('#bcd8ff').lerp(new THREE.Color('#ffcba4'), t);
    hemi.intensity = lerp(1.0, 0.62, t);
    scene.fog.color.set('#b9d3ea').lerp(new THREE.Color('#f0b98d'), t);
    water.material.color.set('#2b6f80').lerp(new THREE.Color('#7a5f6d'), t);
  };

  world.setBirds = (on) => { birds.visible = on; };

  world.scareBirds = (pos, radius) => {
    for (const b of birdState) {
      const d = b.p.distanceTo(pos);
      if (d < radius) {
        const away = b.p.clone().sub(pos).normalize().multiplyScalar(120 / Math.max(d, 20) * 26);
        b.v.add(away);
      }
    }
  };

  world.update = (dt, t, camPos, dragonPos) => {
    // clouds billboard + drift
    for (let i = 0; i < clouds.count; i++) {
      const c = cloudData[i];
      c.p.x += c.v * dt;
      if (c.p.x > SIZE * 0.45) c.p.x = -SIZE * 0.45;
      _s.set(c.s, c.s * 0.55, 1);
      _m.compose(c.p, _q.copy(cameraQuat), _s);
      clouds.setMatrixAt(i, _m);
    }
    clouds.instanceMatrix.needsUpdate = true;

    // gondola rides the cable
    const { start, end } = cable.userData;
    const k = (Math.sin(t * 0.09) * 0.5 + 0.5);
    gondola.position.lerpVectors(start, end, k);
    gondola.position.y -= 34;

    if (birds.visible) {
      for (let i = 0; i < BIRD_COUNT; i++) {
        const b = birdState[i];
        // gentle flocking around a roamer
        b.v.y += Math.sin(t * 1.6 + b.ph) * 1.2 * dt * 10;
        const d = b.p.distanceTo(dragonPos);
        if (d < 260) {
          const away = b.p.clone().sub(dragonPos).normalize();
          b.v.addScaledVector(away, (260 - d) * 0.5 * dt * 6);
        }
        b.v.multiplyScalar(0.995);
        const sp = b.v.length();
        if (sp > 110) b.v.multiplyScalar(110 / sp);
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < heightAt(b.p.x, b.p.z) + 40) b.v.y += 22 * dt;
        const flap = Math.sin(t * 9 + b.ph) * 0.5 + 0.5;
        _q.setFromEuler(new THREE.Euler(0, Math.atan2(b.v.x, b.v.z), flap * 0.5));
        _s.setScalar(1.6 + flap * 0.5);
        _m.compose(b.p, _q, _s);
        birds.setMatrixAt(i, _m);
      }
      birds.instanceMatrix.needsUpdate = true;
    }
    sky.position.copy(camPos);
  };

  let cameraQuat = new THREE.Quaternion();
  world.setCameraQuat = (q) => { cameraQuat = q; };

  return world;
}
