// Opens a 3D model chosen by the user: a .glb, or a .gltf selected together with its .bin and
// texture files. Everything happens in the browser: files are read from the disk with the File
// API and served to the loader as in-memory blob: URLs, so a client's model never leaves the device.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// An error the screen can explain: code 'no-model' | 'missing' | 'draco' | 'ktx2' | 'parse'.
export class ModelError extends Error {
  constructor(code, detail) { super(code + (detail ? ': ' + detail : '')); this.code = code; this.detail = detail || null; }
}

const ext = (name) => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
const baseName = (u) => { const s = String(u).split(/[?#]/)[0]; let b = s.slice(s.lastIndexOf('/') + 1); try { b = decodeURIComponent(b); } catch (e) { /* keep it raw */ } return b.toLowerCase(); };

// The JSON part of a .glb (first chunk), to read its extensions before parsing.
function glbJson(buf) {
  const v = new DataView(buf);
  if (buf.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) return null; // "glTF"
  const len = v.getUint32(12, true), type = v.getUint32(16, true);
  if (type !== 0x4e4f534a) return null; // "JSON"
  try { return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))); } catch (e) { return null; }
}

function checkExtensions(json) {
  const req = (json && json.extensionsRequired) || [];
  if (req.includes('KHR_draco_mesh_compression')) throw new ModelError('draco');
  if (req.includes('KHR_texture_basisu')) throw new ModelError('ktx2');
}

/**
 * @param {File[]} files the files the user selected
 * @returns {Promise<{root: THREE.Object3D, dispose: () => void, name: string, scaled: number}>}
 */
export async function loadModelFiles(files) {
  const list = [...files];
  const main = list.find((f) => ext(f.name) === 'glb') || list.find((f) => ext(f.name) === 'gltf');
  if (!main) throw new ModelError('no-model');

  const byName = new Map(list.map((f) => [f.name.toLowerCase(), f]));
  const urls = new Map();
  const manager = new THREE.LoadingManager();
  // Resources named in the .gltf ("scene.bin", "textures/hull.png") are matched by file name.
  manager.setURLModifier((url) => {
    if (/^(data|blob):/i.test(url)) return url;
    const f = byName.get(baseName(url));
    if (!f) return url;
    if (!urls.has(f)) urls.set(f, URL.createObjectURL(f));
    return urls.get(f);
  });

  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);

  let data;
  if (ext(main.name) === 'glb') {
    data = await main.arrayBuffer();
    checkExtensions(glbJson(data));
  } else {
    data = await main.text();
    let json;
    try { json = JSON.parse(data); } catch (e) { throw new ModelError('parse', String(e.message || e)); }
    checkExtensions(json);
    const needed = [...(json.buffers || []), ...(json.images || [])].map((r) => r.uri).filter((u) => u && !/^data:/i.test(u));
    const missing = needed.filter((u) => !byName.has(baseName(u)));
    if (missing.length) throw new ModelError('missing', [...new Set(missing.map(baseName))].join(', '));
  }

  let gltf;
  try {
    gltf = await new Promise((resolve, reject) => loader.parse(data, '', resolve, reject));
  } catch (e) {
    throw e instanceof ModelError ? e : new ModelError('parse', String((e && e.message) || e));
  } finally {
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
  const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!root) throw new ModelError('parse', 'no scene');

  // glTF is in metres. A CAD export left in millimetres is a few kilometres long: scale it back.
  root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  let scaled = 1;
  if (Math.max(size.x, size.y, size.z) > 3000) {
    scaled = 0.001;
    const wrap = new THREE.Group();
    wrap.scale.setScalar(scaled);
    wrap.add(root);
    wrap.updateMatrixWorld(true);
    return { root: wrap, dispose: () => disposeTree(wrap), name: main.name, scaled };
  }
  return { root, dispose: () => disposeTree(root), name: main.name, scaled };
}

// Frees the GPU memory of a loaded model: geometries, materials and their textures.
export function disposeTree(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => {
      if (seen.has(m)) return;
      seen.add(m);
      Object.values(m).forEach((v) => { if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } });
      m.dispose();
    });
  });
}
