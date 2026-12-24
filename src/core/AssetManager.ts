import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private ktx2Loader: KTX2Loader | null = null;
  private textureLoader: THREE.TextureLoader;
  private gltfCache = new Map<string, Promise<GLTF>>();
  private textureCache = new Map<string, THREE.Texture>();

  constructor(renderer?: THREE.WebGLRenderer) {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.dracoLoader.preload();

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    if (renderer) {
      this.attachRenderer(renderer);
    }

    this.textureLoader = new THREE.TextureLoader();
  }

  attachRenderer(renderer: THREE.WebGLRenderer): void {
    if (!this.ktx2Loader) {
      this.ktx2Loader = new KTX2Loader();
      this.ktx2Loader.setTranscoderPath('./basis/');
      this.ktx2Loader.detectSupport(renderer);
      this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    }
  }

  loadGLB(url: string): Promise<GLTF> {
    let cached = this.gltfCache.get(url);
    if (!cached) {
      cached = new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          url,
          (gltf) => resolve(gltf),
          undefined,
          (err) => {
            this.gltfCache.delete(url);
            reject(err);
          }
        );
      });
      this.gltfCache.set(url, cached);
    }
    return cached;
  }

  async loadClonedScene(url: string): Promise<THREE.Group> {
    const gltf = await this.loadGLB(url);
    const clone = gltf.scene.clone(true);
    // Clone materials on vehicles/mutable assets only when needed; default shares immutable materials
    return clone;
  }

  loadTexture(url: string, isSRGB = true): THREE.Texture {
    const key = `${url}|${isSRGB ? 'srgb' : 'lin'}`;
    const existing = this.textureCache.get(key);
    if (existing) return existing;
    const tex = this.textureLoader.load(url);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    this.textureCache.set(key, tex);
    return tex;
  }

  static disposeObject3D(root: THREE.Object3D, disposeMaterials = true, disposeTextures = false): void {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (disposeMaterials && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (disposeTextures) {
              for (const value of Object.values(mat)) {
                if (value instanceof THREE.Texture) {
                  value.dispose();
                }
              }
            }
            mat.dispose();
          }
        }
      }
    });
  }

  dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader?.dispose();
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
    this.gltfCache.clear();
  }
}
