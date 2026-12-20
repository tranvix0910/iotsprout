import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/*
 * Detailed part models (tools/blender): one Draco-compressed .glb per catalog part under
 * /models/parts/<part id>.glb, in the part's own frame and at its real size, so a model drops
 * in where the part's primitive meshes were. They are only what the learner sees; the physics
 * keeps the primitives. A part without a model, or one that fails to load, keeps its
 * primitives, so the sandbox never shows a hole.
 */

const BASE = "/models/parts/";

let loader: GLTFLoader | undefined;
function gltfLoader(): GLTFLoader {
  if (!loader) {
    const draco = new DRACOLoader();
    // Served from public/draco/ (copied from three's examples): the CSP allows 'self' only.
    draco.setDecoderPath("/draco/");
    loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
  }
  return loader;
}

const cache = new Map<string, Promise<THREE.Object3D | undefined>>();

/** Loads one part's model once; later calls share the promise. Undefined when there is none. */
export function loadPartModel(partId: string): Promise<THREE.Object3D | undefined> {
  let p = cache.get(partId);
  if (!p) {
    p = gltfLoader()
      .loadAsync(`${BASE}${encodeURIComponent(partId)}.glb`)
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
        });
        return gltf.scene as THREE.Object3D;
      })
      .catch(() => undefined);
    cache.set(partId, p);
  }
  return p;
}

/** A copy of a loaded model for one part instance; geometry and materials stay shared. */
export function instancePartModel(model: THREE.Object3D, castShadow: boolean): THREE.Object3D {
  const copy = model.clone(true);
  copy.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = castShadow;
  });
  return copy;
}
