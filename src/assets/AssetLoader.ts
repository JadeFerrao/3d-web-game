import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface AssetEntry {
  id: string;
  path: string;
  rawSize: [number, number, number];
  scale: number;
  pivotOffsetY: number;
  normalizedSize: [number, number, number];
  category?: string;
}

export interface AnimationEntry {
  id: string;
  path: string;
  clips: string[];
}

export interface MergedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface MergedAsset {
  entry: AssetEntry;
  parts: MergedPart[];
  size: THREE.Vector3;
  bounds: THREE.Box3;
}

export interface AnimatedCharacterInstance {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  clipNames: string[];
  bones: Record<string, THREE.Object3D>;
}

/**
 * Loads and caches Kenney GLTF/GLB assets, normalizes scale/pivots from assets.json,
 * enables shadow casting/receiving, and merges multi-part meshes per material for InstancedMesh.
 */
export class AssetLoader {
  private readonly gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly textureLoader = new THREE.TextureLoader();

  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private readonly mergedCache = new Map<string, Promise<MergedAsset>>();
  private readonly textureCache = new Map<string, Promise<THREE.Texture>>();

  public loadGLTF(url: string): Promise<GLTF> {
    let cached = this.gltfCache.get(url);
    if (!cached) {
      cached = new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          encodeURI(url),
          (gltf) => {
            gltf.scene.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const mesh = obj as THREE.Mesh;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
              }
            });
            resolve(gltf);
          },
          undefined,
          (err) => reject(new Error(`Failed to load GLTF ${url}: ${String(err)}`)),
        );
      });
      this.gltfCache.set(url, cached);
    }
    return cached;
  }

  public loadTexture(url: string, flipY = false): Promise<THREE.Texture> {
    const key = `${url}|${flipY}`;
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = new Promise<THREE.Texture>((resolve, reject) => {
        this.textureLoader.load(
          encodeURI(url),
          (tex) => {
            tex.flipY = flipY;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          (err) => reject(new Error(`Failed to load texture ${url}: ${String(err)}`)),
        );
      });
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  /**
   * Returns a normalized, shadow-enabled clone of a static GLB wrapped in a pivot group
   * whose feet/base sit cleanly at y = 0 in real-world meters.
   */
  public async instantiateStatic(
    entry: AssetEntry,
    options?: {
      tint?: THREE.ColorRepresentation;
      overrideMap?: THREE.Texture;
    },
  ): Promise<THREE.Group> {
    const gltf = await this.loadGLTF(entry.path);
    const clone = gltf.scene.clone(true);
    clone.scale.setScalar(entry.scale);
    clone.position.set(0, entry.pivotOffsetY, 0);

    if (options?.tint !== undefined || options?.overrideMap) {
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => this.cloneTintedMat(m, options));
          } else if (mesh.material) {
            mesh.material = this.cloneTintedMat(mesh.material, options);
          }
        }
      });
    }

    const wrapper = new THREE.Group();
    wrapper.add(clone);
    return wrapper;
  }

  /**
   * Merges all child meshes of a GLB grouped by material, with entry.scale and
   * entry.pivotOffsetY baked directly into vertex positions so InstancedMesh matrices
   * stay in clean 1:1 world meters with base at y = 0.
   */
  public async loadMergedAsset(
    entry: AssetEntry,
    overrideMap?: THREE.Texture,
  ): Promise<MergedAsset> {
    const cacheKey = overrideMap ? `${entry.path}|${overrideMap.uuid}` : entry.path;
    let cached = this.mergedCache.get(cacheKey);
    if (cached) return cached;

    cached = (async () => {
      const gltf = await this.loadGLTF(entry.path);
      gltf.scene.updateMatrixWorld(true);

      const normMatrix = new THREE.Matrix4()
        .makeTranslation(0, entry.pivotOffsetY, 0)
        .multiply(new THREE.Matrix4().makeScale(entry.scale, entry.scale, entry.scale));

      const grouped = new Map<
        string,
        { material: THREE.Material; geos: THREE.BufferGeometry[] }
      >();

      const combinedMat = new THREE.Matrix4();

      gltf.scene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (!rawMat) return;

        let mat = rawMat;
        if (overrideMap) {
          mat = rawMat.clone();
          if ('map' in mat) {
            (mat as THREE.MeshStandardMaterial).map = overrideMap;
            mat.needsUpdate = true;
          }
        }

        // Convert to non-indexed and strip attributes missing across siblings for safe merging
        let geo = mesh.geometry.clone();
        if (geo.index) geo = geo.toNonIndexed();
        combinedMat.multiplyMatrices(normMatrix, mesh.matrixWorld);
        geo.applyMatrix4(combinedMat);
        if (!geo.attributes.normal) geo.computeVertexNormals();

        // Keep consistent attributes (position, normal, uv) so mergeGeometries never fails
        const keep = new Set(['position', 'normal', 'uv']);
        for (const attrName of Object.keys(geo.attributes)) {
          if (!keep.has(attrName)) {
            geo.deleteAttribute(attrName);
          }
        }
        if (!geo.attributes.uv) {
          const count = geo.attributes.position.count;
          geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }

        const key = mat.uuid;
        let bucket = grouped.get(key);
        if (!bucket) {
          bucket = { material: mat, geos: [] };
          grouped.set(key, bucket);
        }
        bucket.geos.push(geo);
      });

      const parts: MergedPart[] = [];
      const bounds = new THREE.Box3();

      for (const bucket of grouped.values()) {
        const merged =
          bucket.geos.length === 1
            ? bucket.geos[0]
            : mergeGeometries(bucket.geos, false);
        if (!merged) continue;

        for (const g of bucket.geos) {
          if (g !== merged) g.dispose();
        }
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        if (merged.boundingBox) bounds.union(merged.boundingBox);

        parts.push({
          geometry: merged,
          material: bucket.material,
        });
      }

      // Guarantee base rests cleanly at y = 0 (no floating or sinking)
      if (Number.isFinite(bounds.min.y) && Math.abs(bounds.min.y) > 0.002) {
        const shiftY = -bounds.min.y;
        for (const p of parts) {
          p.geometry.translate(0, shiftY, 0);
          p.geometry.computeBoundingBox();
          p.geometry.computeBoundingSphere();
        }
        bounds.translate(new THREE.Vector3(0, shiftY, 0));
      }

      const size = new THREE.Vector3();
      bounds.getSize(size);

      return { entry, parts, size, bounds };
    })();

    this.mergedCache.set(cacheKey, cached);
    return cached;
  }

  /**
   * Instantiates a rigged Kenney character with animations loaded from separate GLBs
   * and an optional skin texture applied to the 'skin' material.
   */
  public async loadAnimatedCharacter(
    entry: AssetEntry,
    animEntries: AnimationEntry[],
    skinTexture?: THREE.Texture,
  ): Promise<AnimatedCharacterInstance> {
    const [modelGltf, ...animGltfs] = await Promise.all([
      this.loadGLTF(entry.path),
      ...animEntries.map((a) => this.loadGLTF(a.path)),
    ]);

    const clonedModel = SkeletonUtils.clone(modelGltf.scene);
    clonedModel.scale.setScalar(entry.scale);
    clonedModel.position.set(0, entry.pivotOffsetY, 0);

    const bones: Record<string, THREE.Object3D> = {};
    clonedModel.traverse((obj) => {
      if (obj.name) bones[obj.name] = obj;
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (skinTexture && mesh.material) {
          const baseMat = Array.isArray(mesh.material)
            ? mesh.material[0]
            : mesh.material;
          const mat = baseMat.clone() as THREE.MeshStandardMaterial;
          mat.map = skinTexture;
          mat.color.setHex(0xffffff);
          mat.roughness = 0.72;
          mat.metalness = 0.08;
          mat.needsUpdate = true;
          mesh.material = mat;
        }
      }
    });

    const root = new THREE.Group();
    root.add(clonedModel);

    const mixer = new THREE.AnimationMixer(clonedModel);
    const actions: Record<string, THREE.AnimationAction> = {};
    const clipNames: string[] = [];

    for (let i = 0; i < animGltfs.length; i++) {
      const animGltf = animGltfs[i];
      const animEntry = animEntries[i];
      for (const clip of animGltf.animations) {
        if (clip.name === '0.Targeting Pose') continue;
        const action = mixer.clipAction(clip);
        actions[clip.name.toLowerCase()] = action;
        actions[animEntry.id.toLowerCase()] = action;
        clipNames.push(clip.name);
      }
    }

    return {
      root,
      modelRoot: clonedModel,
      mixer,
      actions,
      clipNames,
      bones,
    };
  }

  private cloneTintedMat(
    mat: THREE.Material,
    options: { tint?: THREE.ColorRepresentation; overrideMap?: THREE.Texture },
  ): THREE.Material {
    const cloned = mat.clone() as THREE.MeshStandardMaterial;
    if (options.tint !== undefined && 'color' in cloned) {
      cloned.color.set(options.tint);
    }
    if (options.overrideMap && 'map' in cloned) {
      cloned.map = options.overrideMap;
    }
    cloned.needsUpdate = true;
    return cloned;
  }
}
