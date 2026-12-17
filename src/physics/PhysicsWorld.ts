import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * 16-bit collision membership/filter masks for Rapier's 32-bit packed collision groups.
 */
export const CollisionGroup = {
  WORLD: 0x0001,
  PLAYER: 0x0002,
  PROP: 0x0004,
  ENEMY: 0x0008,
  ALL: 0xffff,
} as const;

export function packCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export interface RayHitResult {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  collider: RAPIER.Collider;
}

/**
 * Thin wrapper around Rapier3D physics world.
 * Pre-allocates scratch vectors, rays, and shapes to avoid per-frame GC allocations.
 */
export class PhysicsWorld {
  public readonly world: RAPIER.World;

  // Scratch objects reused across queries (never allocate inside frame loop)
  private readonly scratchOrigin = new RAPIER.Vector3(0, 0, 0);
  private readonly scratchDir = new RAPIER.Vector3(0, 0, 0);
  private readonly scratchRot = new RAPIER.Quaternion(0, 0, 0, 1);
  private readonly scratchRay = new RAPIER.Ray(
    new RAPIER.Vector3(0, 0, 0),
    new RAPIER.Vector3(0, -1, 0),
  );
  private readonly scratchHitPoint = new THREE.Vector3();
  private readonly scratchHitNormal = new THREE.Vector3();
  private readonly scratchRayHit: RayHitResult;

  private readonly groundSphereShape: RAPIER.Ball;
  private readonly cameraSphereShape: RAPIER.Ball;

  private constructor(world: RAPIER.World) {
    this.world = world;
    this.groundSphereShape = new RAPIER.Ball(CONFIG.player.capsuleRadius * 0.85);
    this.cameraSphereShape = new RAPIER.Ball(CONFIG.camera.collisionRadius);
    this.scratchRayHit = {
      distance: 0,
      point: this.scratchHitPoint,
      normal: this.scratchHitNormal,
      collider: null as unknown as RAPIER.Collider,
    };
  }

  public static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    const gravity = new RAPIER.Vector3(0, CONFIG.physics.gravity, 0);
    const world = new RAPIER.World(gravity);
    return new PhysicsWorld(world);
  }

  public step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  /**
   * Add a static axis-aligned box collider to the world.
   */
  public createStaticBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    friction = 0.7,
  ): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setCollisionGroups(packCollisionGroups(CollisionGroup.WORLD, CollisionGroup.ALL));
    return this.world.createCollider(colliderDesc, body);
  }

  /**
   * Raycast against colliders matching filterGroups.
   * Returns a shared scratch result object (copy values if you need to store them).
   */
  public castRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    solid = true,
    filterGroups?: number,
    excludeBody?: RAPIER.RigidBody,
  ): RayHitResult | null {
    this.scratchRay.origin.x = origin.x;
    this.scratchRay.origin.y = origin.y;
    this.scratchRay.origin.z = origin.z;
    this.scratchRay.dir.x = direction.x;
    this.scratchRay.dir.y = direction.y;
    this.scratchRay.dir.z = direction.z;

    const hit = this.world.castRayAndGetNormal(
      this.scratchRay,
      maxDistance,
      solid,
      undefined,
      filterGroups,
      undefined,
      excludeBody,
    );

    if (!hit) return null;

    const toi = hit.timeOfImpact;
    this.scratchHitPoint.set(
      origin.x + direction.x * toi,
      origin.y + direction.y * toi,
      origin.z + direction.z * toi,
    );
    this.scratchHitNormal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    this.scratchRayHit.distance = toi;
    this.scratchRayHit.collider = hit.collider;
    return this.scratchRayHit;
  }

  /**
   * Sphere-sweep used for reliable ground checks and camera collision.
   */
  public castSphere(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    kind: 'ground' | 'camera',
    filterGroups: number,
    excludeBody?: RAPIER.RigidBody,
  ): RayHitResult | null {
    this.scratchOrigin.x = origin.x;
    this.scratchOrigin.y = origin.y;
    this.scratchOrigin.z = origin.z;
    this.scratchDir.x = direction.x;
    this.scratchDir.y = direction.y;
    this.scratchDir.z = direction.z;

    const shape = kind === 'ground' ? this.groundSphereShape : this.cameraSphereShape;
    const hit = this.world.castShape(
      this.scratchOrigin,
      this.scratchRot,
      this.scratchDir,
      shape,
      0.0,
      maxDistance,
      true,
      undefined,
      filterGroups,
      undefined,
      excludeBody,
    );

    if (!hit) return null;

    // Scene queries return the world collider as shape 1. Its normal points
    // up on floors, while normal2 points down from the moving sphere.
    this.scratchHitPoint.set(hit.witness1.x, hit.witness1.y, hit.witness1.z);
    this.scratchHitNormal.set(hit.normal1.x, hit.normal1.y, hit.normal1.z);
    this.scratchRayHit.distance = hit.time_of_impact;
    this.scratchRayHit.collider = hit.collider;
    return this.scratchRayHit;
  }
}
