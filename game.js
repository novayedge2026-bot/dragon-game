// game.js — the dragon flight game: 12 words build the dragon
import * as THREE from './three.module.min.js';
import { createWorld, heightAt } from './world.js';
import { createDragon } from './dragon.js';
import { createFireSystem, createSpeedLines } from './fire.js';
import { createAudio } from './audio.js';
import { wordSprite, clamp, lerp, damp } from './util.js';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';

const STEPS = [
  { en: 'Hydraulic Erosion', ar: 'تنحت جبال عسير' },
  { en: 'Kitbashing', ar: 'تبني بيوت الحجر' },
  { en: 'Volumetric Clouds', ar: 'والضب يصير غيم' },
  { en: 'Sculpting', ar: 'تطلع له رقبة وقرون' },
  { en: 'Voronoi Texture', ar: 'ويلبس حراشف' },
  { en: 'Spline IK', ar: 'ويتلوى مثل الحية' },
  { en: 'Translucency', ar: 'والشمس تعبر جناحه' },
  { en: 'Aerial Perspective', ar: 'والجبال تصير بعيدة' },
  { en: 'Boids', ar: 'والطيور تهرب منه' },
  { en: 'Color Temperature', ar: 'ويدخل الغروب' },
  { en: 'Shutter Angle', ar: 'الحين تحس بالسرعة' },
  { en: 'Fire Simulation', ar: 'الحين ينفخ نار' },
];
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];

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

const world = createWorld(scene);
const fire = createFireSystem(scene, camera);
const streaks = createSpeedLines(camera);
const audio = createAudio();

// ---------- dragon ----------
const LOOKS = [
  { neck: 0.5, horns: false, scales: false, tint: 0xb0864a, redWings: false, spanK: 0.95, dragon: false, scale: 1.0 },
  { neck: 0.88, horns: true, scales: false, tint: 0xbe9455, redWings: false, spanK: 0.88, dragon: false, scale: 1.04 },
  { neck: 0.92, horns: true, scales: true, tint: 0xffffff, redWings: false, spanK: 0.93, dragon: true, scale: 1.06 },
  { neck: 1.0, horns: true, scales: true, tint: 0xffffff, redWings: true, spanK: 1.0, dragon: true, scale: 1.1 },
];
function lookIndex(done) {
  if (done < 4) return 0;
  if (done === 4) return 1;
  if (done === 5) return 2;
  return 3;
}

const st = {
  pos: new THREE.Vector3(0, 300, 1900),
  yaw: 0, pitch: -0.05,
  speed: 26, speedTarget: 26,
  firing: false, boost: false,
  stepsDone: 0, burned: 0,
  running: false, turnRate: 0,
};
const dragonObjBox = { obj: null };
function spawnDragon() {
  if (dragonObjBox.obj) {
    scene.remove(dragonObjBox.obj.root);
  }
  const li = lookIndex(st.stepsDone);
  const look = Object.assign({}, LOOKS[li]);
  if (st.stepsDone >= 12) look.scale *= 1.25;
  const d = createDragon(look);
  d.root.position.copy(st.pos);
  d.root.quaternion.setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  if (st.stepsDone >= 7) d.setTranslucency(true);
  scene.add(d.root);
  dragonObjBox.obj = d;
}
spawnDragon();

// ---------- word orb ----------
const orbGroup = new THREE.Group();
scene.add(orbGroup);
const orbCore = new THREE.Mesh(
  new THREE.SphereGeometry(7, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffe08a })
);
const orbHalo = new THREE.Mesh(
  new THREE.SphereGeometry(9, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffc247, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
);
const orbRing = new THREE.Mesh(
  new THREE.TorusGeometry(18, 1.1, 8, 40),
  new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.85 })
);
orbRing.rotation.x = Math.PI / 2;
let orbLabel = null;
orbGroup.add(orbCore, orbHalo, orbRing);

function placeOrb() {
  const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  const p = st.pos.clone().addScaledVector(fwd, 300);
  p.x += (Math.random() - 0.5) * 120;
  p.z += (Math.random() - 0.5) * 120;
  p.y = clamp(st.pos.y + (Math.random() - 0.5) * 90, heightAt(p.x, p.z) + 70, 820);
  orbGroup.position.copy(p);
  orbGroup.visible = true;
  if (orbLabel) { orbGroup.remove(orbLabel); orbLabel.material.map.dispose(); orbLabel.material.dispose(); }
  const idx = Math.min(st.stepsDone, STEPS.length - 1);
  const tex = wordSprite(STEPS[idx].en, '');
  orbLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  orbLabel.scale.set(80, 40, 1);
  orbLabel.position.y = 26;
  orbGroup.add(orbLabel);
}

// ---------- HUD ----------
const el = (id) => document.getElementById(id);
const capEl = el('caption'), capEn = el('capEn'), capAr = el('capAr');
const speedVal = el('speedVal'), stepPill = el('stepPill');
const flashEl = el('flash'), toastEl = el('toast'), markerEl = el('marker'), distLbl = el('distLbl');
const stepsList = el('stepsList'), stepsPanel = el('stepsPanel');
let capTimer = 0, toastTimer = 0;

function showCaption(en, ar) {
  capEn.textContent = en;
  capAr.textContent = ar;
  capEl.classList.add('show');
  capTimer = 3.4;
}
function flash(ms = 180) {
  flashEl.style.opacity = '0.75';
  setTimeout(() => { flashEl.style.opacity = '0'; }, ms);
}
function toast(msg, ms = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}
function updatePill() {
  const left = 12 - st.stepsDone;
  stepPill.textContent = left > 0 ? ORD[left - 1] : 'خلص';
  stepPill.style.background = left > 0 ? '#e01a2b' : '#1f9d55';
}
updatePill();

// steps panel
STEPS.forEach((s, i) => {
  const li = document.createElement('li');
  li.innerHTML = `<b>${i + 1}</b><div><span style="direction:ltr;display:inline-block">${s.en}</span><small>${s.ar}</small></div>`;
  stepsList.appendChild(li);
});
el('introWords').innerHTML = STEPS.map((s) => `<span>${s.en}</span>`).join('');
function refreshSteps() {
  [...stepsList.children].forEach((li, i) => li.classList.toggle('done', i < st.stepsDone));
}
el('stepsBtn').addEventListener('click', () => stepsPanel.classList.add('show'));
el('stepsClose').addEventListener('click', () => stepsPanel.classList.remove('show'));
el('muteBtn').addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  el('muteBtn').textContent = audio.muted ? '🔇' : '🔊';
});

// ---------- upgrades ----------
function applyUpgrade(n) {
  switch (n) {
    case 1: world.applyErosion(); break;
    case 2: world.showHouses(); break;
    case 3: world.setCloudLevel(1); break;
    case 4: spawnDragon(); break;
    case 5: spawnDragon(); break;
    case 6: spawnDragon(); break;
    case 7: dragonObjBox.obj.setTranslucency(true); break;
    case 8: world.setAerial(1); break;
    case 9: world.setBirds(true); toast('الطيور ظهرت — قرّب منها وهي تهرب'); break;
    case 10: world.setSunset(1); break;
    case 11: toast('السرعة بقت محسوسة — جرّب ⚡'); break;
    case 12:
      spawnDragon();
      toast('التنين كمل — نار كاملة 🔥');
      fire.explode(st.pos.clone().add(new THREE.Vector3(0, 0, -60)), 1.4);
      audio.boom();
      break;
  }
}

// ---------- controls ----------
const keys = new Set();
let dragging = false, lastX = 0, lastY = 0;
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); setFire(true); }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') setFire(false);
});
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  st.yaw -= dx * 0.0035;
  st.pitch = clamp(st.pitch - dy * 0.0026, -0.8, 0.8);
});
const endDrag = () => { dragging = false; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', endDrag);

const fireBtn = el('fireBtn'), boostBtn = el('boostBtn');
function setFire(v) {
  if (st.firing === v) return;
  st.firing = v;
  fireBtn.classList.toggle('on', v);
  if (v) audio.startFire(); else audio.stopFire();
}
function setBoost(v) {
  if (st.boost === v) return;
  st.boost = v;
  boostBtn.classList.toggle('on', v);
  if (v) audio.whoosh();
}
fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setFire(true); });
fireBtn.addEventListener('pointerup', () => setFire(false));
fireBtn.addEventListener('pointercancel', () => setFire(false));
fireBtn.addEventListener('pointerleave', () => setFire(false));
boostBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setBoost(true); });
boostBtn.addEventListener('pointerup', () => setBoost(false));
boostBtn.addEventListener('pointercancel', () => setBoost(false));
boostBtn.addEventListener('pointerleave', () => setBoost(false));

// ---------- start ----------
document.body.classList.add('pre');
function begin() {
  audio.init();
  el('intro').classList.add('hide');
  document.body.classList.remove('pre');
  st.running = true;
  placeOrb();
}
el('startBtn').addEventListener('click', () => {
  begin();
  showCaption('Hydraulic Erosion', 'تنحت جبال عسير — اطير للنقطة');
  setTimeout(() => showCaption('اكتب لها ١٢ كلمة', 'وآخرها النار'), 3400);
});

// debug / capture helpers
const params = new URLSearchParams(location.search);
{
  const n = parseInt(params.get('steps') || '0', 10);
  for (let i = 1; i <= n; i++) { st.stepsDone = i; applyUpgrade(i); }
  updatePill(); refreshSteps();
  if (params.get('inspect')) {
    document.body.classList.remove('pre');
    el('intro').classList.add('hide');
    st.running = false;
    st.inspect = true;
  }
  if (params.get('fire') && !params.get('auto')) setTimeout(() => setFire(true), 800);
  if (params.get('auto')) {
    begin();
    if (params.get('fire')) setTimeout(() => setFire(true), 1200);
    if (params.get('boost')) setTimeout(() => setBoost(true), 600);
  }
}

// ---------- loop ----------
const clock = new THREE.Clock();
const fwdV = new THREE.Vector3();
const camOffset = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const mouthPos = new THREE.Vector3();
const upVec = new THREE.Vector3(0, 1, 0);
let burnTimer = 0;
let fpsAcc = 0, fpsN = 0;

function updateFlight(dt, t) {
  const d = dragonObjBox.obj;
  // input
  let yawIn = 0, pitchIn = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) yawIn += 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) yawIn -= 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitchIn -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitchIn += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) setBoost(true);
  else if (!boostBtn.classList.contains('on')) { /* keep touch state */ }

  st.turnRate = damp(st.turnRate, yawIn, 6, dt);
  st.yaw += st.turnRate * 1.15 * dt;
  st.pitch = clamp(st.pitch + pitchIn * 0.85 * dt, -0.8, 0.8);
  // gentle auto-level
  st.pitch = damp(st.pitch, clamp(st.pitch, -0.8, 0.8), 1, dt);

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  fwdV.set(0, 0, -1).applyQuaternion(q);

  st.speedTarget = st.boost ? 82 : 27;
  st.speed = damp(st.speed, st.speedTarget, 1.6, dt);
  st.pos.addScaledVector(fwdV, st.speed * dt);

  // ground + ceiling
  const h = heightAt(st.pos.x, st.pos.z);
  if (st.pos.y < h + 26) {
    st.pos.y = h + 26;
    if (st.pitch < 0.2) st.pitch = 0.2;
    if (st.speed > 40) { flash(120); toast('قربت من الأرض'); }
    st.speed *= 0.97;
  }
  if (st.pos.y > 900) { st.pos.y = 900; st.pitch = Math.min(st.pitch, -0.05); }
  const rad = Math.hypot(st.pos.x, st.pos.z);
  if (rad > 3100) {
    const toCenter = Math.atan2(-st.pos.x, -st.pos.z);
    st.yaw = damp(st.yaw, toCenter, 0.9, dt);
    if (Math.random() < 0.02) toast('رجّع للوادي');
  }

  d.root.position.copy(st.pos);
  d.root.quaternion.copy(q);
  d.setBoost(st.boost ? 1 : 0);
  const speed01 = clamp((st.speed - 27) / 55, 0, 1);
  d.update(dt, t, st.turnRate, speed01);
  d.setFiring(st.firing);
}

function updateCamera(dt) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  camOffset.set(3.0, 5.8, 16.0).applyQuaternion(q);
  const desired = st.pos.clone().add(camOffset);
  const ground = heightAt(desired.x, desired.z) + 14;
  if (desired.y < ground) desired.y = ground;
  camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
  fwdV.set(0, 0, -1).applyQuaternion(q);
  lookTarget.copy(st.pos).addScaledVector(fwdV, 12).add(new THREE.Vector3(0, 1.8, 0));
  const roll = clamp(-st.turnRate * 0.35, -0.35, 0.35);
  upVec.set(Math.sin(roll), Math.cos(roll), 0).applyQuaternion(q);
  camera.up.copy(upVec);
  camera.lookAt(lookTarget);
  const speed01 = clamp((st.speed - 27) / 55, 0, 1);
  const targetFov = 60 + speed01 * 16 + (st.stepsDone >= 11 ? 4 : 0);
  camera.fov = damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
}

function updateOrb(dt, t) {
  if (!orbGroup.visible) return;
  orbRing.rotation.z = t * 1.4;
  orbCore.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
  orbHalo.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
  const dist = orbGroup.position.distanceTo(st.pos);
  if (dist < 34) {
    collect();
    return;
  }
  // marker on screen
  const p = orbGroup.position.clone().project(camera);
  const behind = p.z > 1;
  if (!behind && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2) {
    markerEl.style.opacity = '1';
    markerEl.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
    markerEl.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
    distLbl.style.opacity = '1';
    distLbl.textContent = `${Math.round(dist)} م`;
    distLbl.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
    distLbl.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight + 26}px`;
  } else {
    markerEl.style.opacity = '0.25';
    distLbl.style.opacity = '0.25';
    distLbl.textContent = `استنى النقطة ${Math.round(dist)} م`;
    distLbl.style.left = '50%';
    distLbl.style.top = 'calc(50% + 34px)';
  }
}

function collect() {
  if (st.stepsDone >= 12) return;
  const i = st.stepsDone;
  st.stepsDone++;
  orbGroup.visible = false;
  flash(220);
  showCaption(STEPS[i].en, STEPS[i].ar);
  audio.chime(i);
  applyUpgrade(st.stepsDone);
  updatePill();
  refreshSteps();
  if (st.stepsDone < 12) setTimeout(placeOrb, 700);
  else setTimeout(() => {
    showCaption('وكله كود من Claude', '١٢ كلمة… وطلع تنين');
    el('stepsBtn').textContent = 'الخطوات ✓';
  }, 3600);
}

function updateFire(dt, t) {
  const d = dragonObjBox.obj;
  if (!st.firing) { fire.setJet(null, null, false); fire.update(dt); return; }
  d.mouth.getWorldPosition(mouthPos);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, st.yaw, 0, 'YXZ'));
  const dir = new THREE.Vector3(0, -0.13, -1).normalize().applyQuaternion(q);
  const power = st.stepsDone >= 12 ? 1.9 : 0.62;
  fire.emitBreath(mouthPos, dir, dt, power);
  fire.setJet(mouthPos, dir, true, st.stepsDone >= 12 ? 1.4 : 0.7, t);
  world.scareBirds(mouthPos, 340);
  burnTimer += dt;
  if (burnTimer > 0.12) {
    burnTimer = 0;
    const hitPoint = mouthPos.clone().addScaledVector(dir, 90);
    const list = world.burnables || [];
    for (const b of list) {
      if (b.userData.burned) continue;
      if (b.position.distanceTo(hitPoint) < 110) {
        b.userData.burned = true;
        b.visible = false;
        st.burned++;
        fire.explode(b.position.clone().add(new THREE.Vector3(0, 10, 0)), 1.1);
        audio.boom();
        toast(`اتحرق هدف — ${st.burned}`, 1200);
        break;
      }
    }
  }
  fire.update(dt);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  if (st.running) {
    updateFlight(dt, t);
    updateOrb(dt, t);
    updateFire(dt, t);
    updateCamera(dt);
  } else {
    // idle: slow orbit around the dabb so the intro looks alive
    const r = st.inspect ? 17 : 26;
    camera.position.set(st.pos.x + Math.sin(t * 0.25) * r, st.pos.y + (st.inspect ? 4.0 : 6) + Math.sin(t * 0.4) * 1.2, st.pos.z + Math.cos(t * 0.25) * r);
    camera.lookAt(st.pos.x, st.pos.y + 1.2, st.pos.z);
    dragonObjBox.obj.root.position.copy(st.pos);
    dragonObjBox.obj.root.quaternion.setFromEuler(new THREE.Euler(0, Math.PI * 0.15, 0, 'YXZ'));
    dragonObjBox.obj.update(dt, t, 0, 0);
    if (st.firing) updateFire(dt, t);
    st.pos.set(0, 300, 1900);
  }
  world.setCameraQuat(camera.quaternion);
  world.update(dt, t, camera.position, st.pos);
  streaks.update(dt, st.boost ? 1 : clamp((st.speed - 45) / 40, 0, 0.7));
  if (capTimer > 0) { capTimer -= dt; if (capTimer <= 0) capEl.classList.remove('show'); }
  speedVal.textContent = Math.round(st.speed * 3.6);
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

camera.position.set(0, 306, 1926);
animate();
