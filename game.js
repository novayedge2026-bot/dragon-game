// game.js — dragon over Asir: a flight experience, not a word hunt.
// The scene builds itself along a timeline (tap to skip ahead). No captions, no counters.
import * as THREE from './three.module.min.js';
import { createWorld, heightAt } from './world.js';
import { createDragonModel } from './dragonModel.js';
import { createFireSystem, createSpeedLines } from './fire.js';
import { createAudio } from './audio.js';
import { clamp, damp } from './util.js';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';

// how long each build stage holds, in seconds (roughly the video's own rhythm)
const STAGE_T = [2.6, 2.4, 2.8, 2.4, 2.8, 2.6, 2.8, 3.0, 2.6, 2.6, 3.0, 8.0];

// ---------- renderer / scene ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 1.2, 12000);
scene.add(camera);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.45, 1.05);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

renderer.debug.onShaderError = (gl, program, vs, fs) => {
  const log = (gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || 'unknown').replace(/\s+/g, ' ').slice(0, 220);
  document.title = 'SHADER_ERR: ' + log;
};
const world = createWorld(scene);
const fire = createFireSystem(scene, camera);
const streaks = createSpeedLines(camera);
const audio = createAudio();

// ---------- flight state ----------
const st = {
  pos: new THREE.Vector3(140, 340, 640),
  yaw: 0, pitch: -0.05,
  speed: 30, cruise: 30,
  firing: false, boost: false, autoFire: false,
  stepsDone: 0, burned: 0,
  running: true, finale: false, finaleT: 0, turnRate: 0,
  stageTimer: 0,
};

// ---------- dragon ----------
const dragonObjBox = { obj: null };
function spawnDragon() {
  if (dragonObjBox.obj) return;
  const d = createDragonModel('./assets/dragon.glb', {
    length: 5.0,
    yaw: Math.PI,
    onReady: (m) => { dragonObjBox.ready = true; },
    onError: (e) => { document.title = 'GLB_ERROR'; },
  });
  d.root.position.copy(st.pos);
  scene.add(d.root);
  dragonObjBox.obj = d;
}
spawnDragon();

// ---------- HUD ----------
const el = (id) => document.getElementById(id);
const needle = el('needle');
const fireBtn = el('fireBtn');

// ---------- stage upgrades ----------
function applyUpgrade(n) {
  switch (n) {
    case 1: world.applyErosion(); break;
    case 2: world.showHouses(); break;
    case 3: world.setCloudLevel(1); break;
    case 4: spawnDragon(); break;
    case 5: spawnDragon(); break;
    case 6: spawnDragon(); break;
    case 8: world.setAerial(1); break;
    case 9: world.setBirds(true); break;
    case 10: world.setSunset(1); break;
    case 11: st.cruise = 46; break;
    case 12:
      spawnDragon();
      st.finale = true;
      st.autoFire = true;
      audio.boom && audio.boom();
      break;
  }
}

function advanceStage() {
  if (st.stepsDone >= 12) return;
  st.stepsDone++;
  st.stageTimer = 0;
  audio.chime && audio.chime(st.stepsDone - 1);
  applyUpgrade(st.stepsDone);
}
function skipStage() { advanceStage(); }

// ---------- controls ----------
const keys = new Set();
let dragging = false, lastX = 0, lastY = 0, downAt = 0, moved = 0;
let audioReady = false;
function initAudio() {
  if (audioReady) return;
  audioReady = true;
  audio.init && audio.init();
}
window.addEventListener('keydown', (e) => {
  initAudio();
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); setFire(true); }
  if (e.code === 'Enter' || e.code === 'ArrowRight' && false) skipStage();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') setFire(false);
});
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  downAt = performance.now(); moved = 0;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  moved += Math.abs(dx) + Math.abs(dy);
  st.yaw -= dx * 0.0035;
  st.pitch = clamp(st.pitch - dy * 0.0026, -0.8, 0.8);
});
function endDrag() {
  if (!dragging) return;
  dragging = false;
  // a clean tap (no drag) pushes the build one stage forward
  if (moved < 12 && performance.now() - downAt < 400) skipStage();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('pointerleave', () => { dragging = false; });

function setFire(v) {
  if (st.firing === v) return;
  st.firing = v;
  fireBtn.classList.toggle('on', v || st.autoFire);
  if (!audioReady) return;
  if (v) audio.startFire && audio.startFire(); else audio.stopFire && audio.stopFire();
}
fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); setFire(true); });
fireBtn.addEventListener('pointerup', () => setFire(false));
fireBtn.addEventListener('pointercancel', () => setFire(false));
fireBtn.addEventListener('pointerleave', () => setFire(false));

// debug / capture helpers
const params = new URLSearchParams(location.search);
const timeScale = parseFloat(params.get('fast') || '1') || 1;
{
  const n = parseInt(params.get('steps') || '0', 10);
  for (let i = 1; i <= n; i++) { st.stepsDone = i; applyUpgrade(i); }
  if (params.get('inspect')) { st.running = false; st.inspect = true; }
  if (params.get('fire')) setTimeout(() => setFire(true), 900);
  if (params.get('jetdbg')) st.jetdbg = true;
  if (params.get('cine')) st.forceCine = true;
  if (params.get('jetdbg')) setTimeout(() => {
    const j = scene.children.find((o) => o.type === 'Group' && o.children.length === 3 && o.children[0].type === 'Mesh');
    document.title = j ? `JET vis=${j.visible} n=${j.children.length} pos=${j.position.x.toFixed(1)},${j.position.y.toFixed(1)},${j.position.z.toFixed(1)} s0=${j.children[0].scale.x.toFixed(2)},${j.children[0].scale.y.toFixed(1)} mat=${j.children[0].material.type} geoR=${j.children[0].geometry.boundingSphere ? j.children[0].geometry.boundingSphere.radius.toFixed(2) : 'null'}` : 'JET none';
  }, 3000);
  if (params.get('nocloud')) { scene.traverse((o) => { if (o.isInstancedMesh && o.count === 260) o.visible = false; }); }
  if (params.get('nofog')) scene.fog = null;
  if (params.get('dbg')) setTimeout(() => {
    const d = dragonObjBox.obj;
    document.title = `dist=${camera.position.distanceTo(st.pos).toFixed(1)} camY=${camera.position.y.toFixed(0)} posY=${st.pos.y.toFixed(0)} dscale=${d.root.scale.x.toFixed(2)} fov=${camera.fov.toFixed(0)} W=${innerWidth} steps=${st.stepsDone} burned=${st.burned} finale=${st.finale}`;
  }, 4000);
}

// ---------- loop ----------
const clock = new THREE.Clock();
const fwdV = new THREE.Vector3();
const camOffset = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const mouthPos = new THREE.Vector3();
const upVec = new THREE.Vector3(0, 1, 0);
let burnTimer = 0;
let sideBlend = 0;
const noseWorld = new THREE.Vector3();
const tailWorld = new THREE.Vector3();
const dirV = new THREE.Vector3();

function updateTimeline(dt) {
  if (st.stepsDone >= 12) return;
  st.stageTimer += dt;
  if (st.stageTimer >= STAGE_T[Math.min(st.stepsDone, STAGE_T.length - 1)]) advanceStage();
}

function updateFlight(dt, t) {
  const d = dragonObjBox.obj;
  let yawIn = 0, pitchIn = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) yawIn += 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) yawIn -= 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitchIn -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitchIn += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) st.boost = true;

  st.turnRate = damp(st.turnRate, yawIn, 6, dt);
  st.yaw += st.turnRate * 1.15 * dt;
  st.pitch = clamp(st.pitch + pitchIn * 0.85 * dt, -0.8, 0.8);

  // finale: swing round to the village and go in low
  if (st.finale) {
    st.finaleT += dt;
    const vc = world.villageCenter;
    if (vc) {
      const toV = vc.clone().sub(st.pos);
      const wantYaw = Math.atan2(-toV.x, -toV.z);
      let dy = ((wantYaw - st.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      st.yaw += clamp(dy, -0.9 * dt, 0.9 * dt);
      const horiz = Math.hypot(toV.x, toV.z);
      const wantPitch = clamp(-Math.atan2(toV.y + 60, Math.max(horiz, 1)) * 0.9, -0.45, 0.15);
      st.pitch = damp(st.pitch, horiz < 520 ? wantPitch : -0.12, 1.6, dt);
      if (horiz < 260) st.cruise = 24;
    }
  }

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  fwdV.set(0, 0, -1).applyQuaternion(q);

  const want = st.boost ? 88 : st.cruise;
  st.speed = damp(st.speed, want, 1.6, dt);
  st.pos.addScaledVector(fwdV, st.speed * dt);

  const h = heightAt(st.pos.x, st.pos.z);
  if (st.pos.y < h + 26) {
    st.pos.y = h + 26;
    if (st.pitch < 0.2) st.pitch = 0.2;
    st.speed *= 0.97;
  }
  if (st.pos.y > 900) { st.pos.y = 900; st.pitch = Math.min(st.pitch, -0.05); }
  const rad = Math.hypot(st.pos.x, st.pos.z);
  if (rad > 3100) {
    const toCenter = Math.atan2(-st.pos.x, -st.pos.z);
    st.yaw = damp(st.yaw, toCenter, 0.9, dt);
  }

  d.root.position.copy(st.pos);
  d.root.quaternion.copy(q);
  d.setBoost(st.boost ? 1 : 0);
  const speed01 = clamp((st.speed - st.cruise) / 55, 0, 1);
  d.update(dt, t, st.turnRate, speed01);
  d.setFiring(st.firing || st.autoFire);
  st.boost = false;
}

function updateCamera(dt) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  // during the first seconds of the finale, swing out to the side so the flame reads
  const cx = 1.9, cy = 3.3, cz = 9.6;
  camOffset.set(cx * 0.72, cy * 0.78, cz * 0.72).applyQuaternion(q);
  const chase = st.pos.clone().add(camOffset);
  sideBlend = st.forceCine ? 1 : damp(sideBlend, (st.firing || st.autoFire) ? 1 : 0, 3.2, dt);
  const fwdC = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const sideV = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const cine = st.pos.clone().addScaledVector(sideV, 17.4).addScaledVector(fwdC, 3.0).add(new THREE.Vector3(0, 2.0, 0));
  const desired = chase.clone().lerp(cine, sideBlend);
  const ground = heightAt(desired.x, desired.z) + 14;
  if (desired.y < ground) desired.y = ground;
  if (st.forceCine) camera.position.copy(desired);
  else camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
  fwdV.set(0, 0, -1).applyQuaternion(q);
  lookTarget.copy(st.pos).addScaledVector(fwdV, 9).add(new THREE.Vector3(0, 1.5, 0));
  if (sideBlend > 0.001) {
    const cineLook = st.pos.clone().addScaledVector(fwdV, 3.0).add(new THREE.Vector3(0, 0.6, 0));
    lookTarget.lerp(cineLook, sideBlend);
  }
  const roll = clamp(-st.turnRate * 0.35, -0.35, 0.35);
  upVec.set(Math.sin(roll), Math.cos(roll), 0).applyQuaternion(q);
  camera.up.copy(upVec);
  camera.lookAt(lookTarget);
  const speed01 = clamp((st.speed - st.cruise) / 55, 0, 1);
  const targetFov = 60 + speed01 * 16 + (st.stepsDone >= 11 ? 4 : 0);
  camera.fov = damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
}

function updateFire(dt, t) {
  const d = dragonObjBox.obj;
  const on = st.firing || st.autoFire;
  if (!on) { fire.setJet(null, null, false); fire.update(dt); return; }
  // anchor the flame on the actual head/nose bones every frame
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  const nose = d && d.model && d.model.getObjectByName('Nose');
  const head = d && d.model && d.model.getObjectByName('Head');
  if (nose && head) {
    nose.getWorldPosition(mouthPos);
    head.getWorldPosition(noseWorld);
    // forward = horizontal vector from the body centre to the snout, tilted down
    dirV.set(mouthPos.x - st.pos.x, 0, mouthPos.z - st.pos.z);
    if (dirV.lengthSq() < 0.01) dirV.set(0, 0, -1).applyQuaternion(q);
    dirV.normalize();
    dirV.y = -0.30; dirV.normalize();
    mouthPos.addScaledVector(dirV, 0.05);
  } else {
    const fwdHead = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    mouthPos.copy(st.pos).addScaledVector(fwdHead, 2.0).add(new THREE.Vector3(0, 0.45, 0));
    dirV.copy(fwdHead); dirV.y -= 0.14; dirV.normalize();
  }
  const power = st.stepsDone >= 12 ? 2.4 : 0.62;
  fire.emitBreath(mouthPos, dirV, dt, power);
  fire.setJet(mouthPos, dirV, true, st.stepsDone >= 12 ? 1.4 : 0.7, t);
  world.scareBirds(mouthPos, 340);
  burnTimer += dt;
  if (burnTimer > 0.12) {
    burnTimer = 0;
    const hitPoint = mouthPos.clone().addScaledVector(dirV, 90);
    const list = world.burnables || [];
    for (const b of list) {
      if (b.userData.burned) continue;
      if (b.position.distanceTo(hitPoint) < 130) {
        b.userData.burned = true;
        b.visible = false;
        st.burned++;
        fire.explode(b.position.clone().add(new THREE.Vector3(0, 10, 0)), 1.1);
        audio.boom && audio.boom();
        break;
      }
    }
  }
  fire.update(dt);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta()) * timeScale;
  const t = clock.elapsedTime;
  if (st.running) {
    updateTimeline(dt);
    updateFlight(dt, t);
    updateFire(dt, t);
    updateCamera(dt);
  } else {
    const r = st.inspect ? 17 : 26;
    camera.position.set(st.pos.x + Math.sin(t * 0.25) * r, st.pos.y + (st.inspect ? 4.0 : 6) + Math.sin(t * 0.4) * 1.2, st.pos.z + Math.cos(t * 0.25) * r);
    camera.lookAt(st.pos.x, st.pos.y + 1.2, st.pos.z);
    dragonObjBox.obj.root.position.copy(st.pos);
    dragonObjBox.obj.root.quaternion.setFromEuler(new THREE.Euler(0, Math.PI * 0.15, 0, 'YXZ'));
    dragonObjBox.obj.update(dt, t, 0, 0);
    if (st.firing) updateFire(dt, t);
    st.pos.set(140, 340, 640);
  }
  if (st.jetdbg) {
    document.title = 'DBG ' + JSON.stringify({
      f: st.firing, a: st.autoFire, sb: +sideBlend.toFixed(2),
      cam: [camera.position.x|0, camera.position.y|0, camera.position.z|0],
      pos: [st.pos.x|0, st.pos.y|0, st.pos.z|0],
      mouth: [mouthPos.x|0, mouthPos.y|0, mouthPos.z|0],
      dir: [+dirV.x.toFixed(2), +dirV.y.toFixed(2), +dirV.z.toFixed(2)],
      len: fire.jetLen ? +fire.jetLen.toFixed(2) : null,
    });
  }
  world.setCameraQuat(camera.quaternion);
  world.update(dt, t, camera.position, st.pos);
  streaks.update(dt, st.boost ? 1 : clamp((st.speed - 45) / 40, 0, 0.7));
  if (needle) {
    const frac = Math.min(1, st.speed / 130);
    needle.setAttribute('transform', `rotate(${-120 + frac * 240} 20 20)`);
  }
  fire.setScale(renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  composer.render(dt);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});

camera.position.set(140, 346, 660);
animate();
