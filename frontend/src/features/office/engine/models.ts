import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface FurnitureModel { object: THREE.Object3D; size: THREE.Vector3; center: THREE.Vector3; y: number; dz: number; h?: number }
export type FurnitureModels = Map<string, FurnitureModel>;

const BASE = '/models/furniture/';

export async function loadFurnitureModels(): Promise<FurnitureModels> {
  const result: FurnitureModels = new Map();
  let manifest: { models?: Record<string, { file: string; rotY?: number; y?: number; dz?: number; h?: number }> };
  try {
    const res = await fetch(BASE + 'manifest.json', { cache: 'no-cache' });
    if (!res.ok) return result;
    manifest = await res.json();
  } catch { return result; }

  const loader = new GLTFLoader();
  await Promise.all(Object.entries(manifest.models ?? {}).map(async ([prefab, m]) => {
    try {
      const gltf = await loader.loadAsync(BASE + m.file);
      const obj = gltf.scene;
      obj.rotation.y = ((m.rotY ?? 0) * Math.PI) / 180;
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      obj.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      result.set(prefab, { object: obj, size: box.getSize(new THREE.Vector3()), center: box.getCenter(new THREE.Vector3()), y: m.y ?? 0, dz: m.dz ?? 0, h: m.h });
    } catch { }
  }));
  return result;
}

export function placeModel(m: FurnitureModel, w: number, d: number, x: number, z: number, rotY: number): THREE.Object3D {
  const sx = w / Math.max(m.size.x, 1e-3), sz = d / Math.max(m.size.z, 1e-3), sy = m.h ? m.h / Math.max(m.size.y, 1e-3) : (sx + sz) / 2;
  const inner = m.object.clone();
  inner.position.set(-m.center.x * sx, m.y - (m.center.y - m.size.y / 2) * sy, m.dz - m.center.z * sz);
  inner.scale.set(sx * inner.scale.x, sy * inner.scale.y, sz * inner.scale.z);
  const holder = new THREE.Group();
  holder.add(inner);
  holder.position.set(x, 0, z);
  holder.rotation.y = rotY;
  holder.name = 'glb';
  return holder;
}
