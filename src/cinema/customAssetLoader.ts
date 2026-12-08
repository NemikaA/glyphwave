import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

export interface LoadedCustomModel {
  name: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  dispose(): void;
}

function normalizeModelRoot(rawObject: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(rawObject);

  rawObject.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawObject);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const targetHeight = 2.15;
  const maxDim = Math.max(0.001, size.y, size.x * 0.85, size.z * 0.85);
  const scale = targetHeight / maxDim;

  rawObject.scale.multiplyScalar(scale);
  rawObject.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(rawObject);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  rawObject.position.x -= scaledCenter.x;
  rawObject.position.z -= scaledCenter.z;
  rawObject.position.y -= scaledBox.min.y;

  // Tag all meshes as Hero and ensure crisp contrast material for ASCII readability
  wrapper.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.userData.isHero = true;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = m as THREE.MeshStandardMaterial;
            std.roughness = Math.min(0.65, std.roughness || 0.45);
          }
        }
      } else {
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          roughness: 0.4,
          metalness: 0.2,
        });
      }
    }
  });

  return wrapper;
}

export async function loadCustom3DModel(file: File): Promise<LoadedCustomModel> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const url = URL.createObjectURL(file);

  try {
    if (ext === 'obj') {
      const text = await file.text();
      const loader = new OBJLoader();
      const obj = loader.parse(text);
      const root = normalizeModelRoot(obj);
      return {
        name: file.name,
        root,
        mixer: null,
        clips: [],
        dispose() {
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              mats.forEach((mat) => mat?.dispose());
            }
          });
        },
      };
    }

    if (ext === 'glb' || ext === 'gltf') {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      const root = normalizeModelRoot(gltf.scene);
      let mixer: THREE.AnimationMixer | null = null;
      const clips = gltf.animations ?? [];
      if (clips.length > 0) {
        mixer = new THREE.AnimationMixer(root);
        const action = mixer.clipAction(clips[0]);
        action.play();
      }
      return {
        name: file.name,
        root,
        mixer,
        clips,
        dispose() {
          mixer?.stopAllAction();
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              mats.forEach((mat) => mat?.dispose());
            }
          });
        },
      };
    }

    throw new Error(`Unsupported 3D model format ".${ext}". Use .glb, .gltf, or .obj.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
