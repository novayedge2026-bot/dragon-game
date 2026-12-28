// dragonModel.js — CC0 animated dragon (Quaternius, via Poly Pizza) driven by AnimationMixer
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';

export function createDragonModel(url, opts = {}) {
  const root = new THREE.Group();
  const mouth = new THREE.Object3D();      // world-space anchor for the fire
  root.add(mouth);

  const api = {
    root,
    mouth,
    ready: false,
    mixer: null,
    actions: {},
    model: null,
    update(dt, t) { if (api.mixer) api.mixer.update(dt); },
    setFiring() { /* keep the flying clip running; the flame is anchored to the head bone */ },
    setBoost() {},
    setTranslucency() {},
  };

  const loader = new GLTFLoader();
  loader.load(url, (gltf) => {
    const m = gltf.scene;
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    const size = new THREE.Vector3();
    box.getSize(size);
    const target = opts.length || 4.8;                       // nose-to-tail in world units
    const s = target / Math.max(size.x, size.y, size.z);
    m.scale.setScalar(s);
    m.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
    if (opts.yaw) m.rotation.y = opts.yaw;
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('metalness' in mat) mat.metalness = 0.0;
        if ('roughness' in mat) mat.roughness = 0.85;
        if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
        if (!mat.map) {
          if (mat.name === 'Eyes') {
            mat.color.set(0x0a0a0a);
            if ('emissive' in mat) { mat.emissive = new THREE.Color(0xffb02a); mat.emissiveIntensity = 1.1; }
          } else {
            mat.color.set(0x8f6a3c);
          }
        }
        mat.needsUpdate = true;
      }
    });
    root.add(m);

    const head = m.getObjectByName('Nose') || m.getObjectByName('Head');
    if (head) {
      head.add(mouth);
      mouth.position.set(0, 0, 0.12);
    } else {
      mouth.position.set(0, 0.35, -1.5);
    }

    api.mixer = new THREE.AnimationMixer(m);
    for (const clip of gltf.animations) {
      const key = clip.name.split('|').pop();
      api.actions[key] = api.mixer.clipAction(clip);
    }
    if (api.actions.Dragon_Flying) {
      api.actions.Dragon_Flying.play();
      api.actions.Dragon_Flying.timeScale = 1.0;
    }
    api.model = m;
    api.ready = true;
    if (opts.onReady) opts.onReady(api);
  }, undefined, (err) => {
    console.error('dragon GLB failed to load', err);
    if (opts.onError) opts.onError(err);
  });

  return api;
}
