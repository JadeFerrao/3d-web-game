import gsap from 'gsap';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { CollisionGroup, packCollisionGroups, PhysicsWorld } from '../physics/PhysicsWorld';
import { InputManager } from './InputManager';
import { PlayerController } from './PlayerController';

/**
 * Third-person orbit camera with:
 * - Smooth follow & over-the-shoulder offset
 * - Speed-reactive FOV widening & GSAP swing attach/release FOV kick
 * - Subtle roll banking while carving web swings
 * - Rapier sphere-sweep collision so the camera never clips inside buildings
 */
export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;

  private yaw = 0;
  private pitch = 0.15;
  private currentFov: number = CONFIG.camera.baseFov;
  private currentDistance: number = CONFIG.camera.distance;
  private currentRoll = 0;
  private tilt = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;

  // GSAP-animated camera polish offsets
  private readonly gsState = { fovKick: 0, distKick: 0 };

  private readonly smoothedPivot = new THREE.Vector3();
  private readonly worldMask = packCollisionGroups(
    CollisionGroup.PLAYER,
    CollisionGroup.WORLD,
  );

  // Pre-allocated scratch vectors
  private readonly scratchMouse = { x: 0, y: 0 };
  private readonly scratchPlayerPos = new THREE.Vector3();
  private readonly scratchTargetPivot = new THREE.Vector3();
  private readonly scratchDesiredPos = new THREE.Vector3();
  private readonly scratchRayDir = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchLookAt = new THREE.Vector3();

  constructor(aspect: number, private readonly physics: PhysicsWorld) {
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.baseFov,
      aspect,
      CONFIG.camera.nearClip,
      CONFIG.camera.farClip,
    );
  }

  public getYaw(): number {
    return this.yaw;
  }

  public getPitch(): number {
    return this.pitch;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.camera.position);
  }

  public getForwardDirection(out: THREE.Vector3): THREE.Vector3 {
    return this.camera.getWorldDirection(out);
  }

  public triggerShake(intensity: number, duration = 0.2): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public onSwingAttach(): void {
    gsap.killTweensOf(this.gsState);
    gsap.fromTo(
      this.gsState,
      { fovKick: -2.2, distKick: -0.3 },
      { fovKick: 0, distKick: 0.25, duration: 0.45, ease: 'power2.out' },
    );
  }

  public onSwingRelease(): void {
    gsap.killTweensOf(this.gsState);
    gsap.fromTo(
      this.gsState,
      { fovKick: 4.5, distKick: 0.5 },
      { fovKick: 0, distKick: 0, duration: 0.55, ease: 'power3.out' },
    );
  }

  public resetToPlayer(player: PlayerController, train=false, level=false): void {
    this.yaw = train?-1.27:0;
    this.pitch = train?.36:level?.032:.15;
    player.getPosition(this.scratchPlayerPos);
    const feetOffset = CONFIG.player.capsuleHalfHeight + CONFIG.player.capsuleRadius;
    this.smoothedPivot.set(
      this.scratchPlayerPos.x,
      this.scratchPlayerPos.y - feetOffset + CONFIG.camera.pivotHeight,
      this.scratchPlayerPos.z,
    );
    this.camera.position.set(
      this.smoothedPivot.x,
      this.smoothedPivot.y + 1.2,
      this.smoothedPivot.z + CONFIG.camera.distance,
    );
    this.camera.lookAt(this.smoothedPivot);
  }

  public update(dt: number, input: InputManager, player: PlayerController,opponent:THREE.Vector3|null=null): void {
    input.consumeMouseDelta(this.scratchMouse);
    this.yaw -= this.scratchMouse.x;
    this.yaw += (Number(input.isKeyDown('KeyQ')) - Number(input.isKeyDown('KeyE'))) * dt * 2.2;
    if(player.climbYaw!==null && !this.scratchMouse.x){
      const turn=player.climbYaw-this.yaw;
      this.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-7*dt));
    }
    player.getPosition(this.scratchPlayerPos);
    const range=opponent?.distanceTo(this.scratchPlayerPos) ?? Infinity;
    const fighting=range<16 && player.climbYaw===null && !player.isSwinging();
    if(opponent && fighting && range>1.75 && !this.scratchMouse.x &&
        !input.isKeyDown('KeyQ') && !input.isKeyDown('KeyE')){
      const turn=Math.atan2(this.scratchPlayerPos.x-opponent.x,this.scratchPlayerPos.z-opponent.z)-this.yaw;
      this.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*4.8));
    }
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + this.scratchMouse.y,
      THREE.MathUtils.degToRad(CONFIG.camera.minPitchDeg),
      THREE.MathUtils.degToRad(CONFIG.camera.maxPitchDeg),
    );

    player.getPosition(this.scratchPlayerPos);
    const feetOffset = CONFIG.player.capsuleHalfHeight + CONFIG.player.capsuleRadius;
    this.scratchTargetPivot.set(
      this.scratchPlayerPos.x,
      this.scratchPlayerPos.y - feetOffset + CONFIG.camera.pivotHeight,
      this.scratchPlayerPos.z,
    );

    const followAlpha = 1 - Math.exp(-CONFIG.camera.positionFollowSpeed * dt);
    this.smoothedPivot.lerp(this.scratchTargetPivot, followAlpha);
    // Keep the hero inside the frame even at the bottom of a steep dive.
    this.scratchRayDir.subVectors(this.smoothedPivot, this.scratchTargetPivot).clampLength(0, 0.45);
    this.smoothedPivot.copy(this.scratchTargetPivot).add(this.scratchRayDir);

    const speed = player.getSpeed();
    const swinging = player.isSwinging();
    const targetDist =
      CONFIG.camera.distance +
      (player.carrying ? 2.45 : fighting ? 1.55 : swinging ? CONFIG.camera.swingExtraDistance : 0) +
      this.gsState.distKick;
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      targetDist,
      1 - Math.exp(-6.0 * dt),
    );

    const desiredTilt=player.diving?1.03:player.getStateLabel()==='CLIMB'?-.38:
      player.carrying?-.17:THREE.MathUtils.smoothstep(this.scratchPlayerPos.y,65,135)*.31;
    this.tilt += (desiredTilt-this.tilt)*(1-Math.exp(-dt*5));
    const viewPitch=THREE.MathUtils.clamp(this.pitch+this.tilt,-1.18,1.28);
    const cosPitch = Math.cos(viewPitch);
    const sinPitch = Math.sin(viewPitch);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    this.scratchRight.set(cosYaw, 0, -sinYaw);

    this.scratchDesiredPos
      .copy(this.smoothedPivot)
      .addScaledVector(this.scratchRight, CONFIG.camera.shoulderOffsetX);

    this.scratchDesiredPos.x += sinYaw * cosPitch * this.currentDistance;
    this.scratchDesiredPos.y += sinPitch * this.currentDistance;
    this.scratchDesiredPos.z += cosYaw * cosPitch * this.currentDistance;

    // Prevent clipping into buildings via sphere-cast from pivot to desired camera position
    this.scratchRayDir.subVectors(this.scratchDesiredPos, this.smoothedPivot);
    const desiredDist = this.scratchRayDir.length();
    if (desiredDist > 0.001) {
      this.scratchRayDir.divideScalar(desiredDist);
      const hit = this.physics.castSphere(
        this.smoothedPivot,
        this.scratchRayDir,
        desiredDist,
        'camera',
        this.worldMask,
        player.rigidBody,
      );
      if (hit) {
        const clampedDist = Math.max(
          0.6,
          hit.distance - CONFIG.camera.collisionPadding,
        );
        this.scratchDesiredPos
          .copy(this.smoothedPivot)
          .addScaledVector(this.scratchRayDir, clampedDist);
      }
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const decay = this.shakeTime > 0 ? this.shakeIntensity * (this.shakeTime / 0.2) : 0;
      this.scratchDesiredPos.x += (Math.random() - 0.5) * decay;
      this.scratchDesiredPos.y += (Math.random() - 0.5) * decay;
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    this.camera.position.copy(this.scratchDesiredPos);

    this.scratchLookAt
      .copy(this.smoothedPivot)
      .addScaledVector(this.scratchRight, CONFIG.camera.shoulderOffsetX * 0.65);
    this.camera.lookAt(this.scratchLookAt);

    // Subtle bank roll when carving turns in a web swing
    const targetRoll = swinging
      ? -player.getSwingBankAngle() *
        THREE.MathUtils.degToRad(CONFIG.camera.swingBankAngleDeg)
      : 0;
    this.currentRoll = THREE.MathUtils.lerp(
      this.currentRoll,
      targetRoll,
      1 - Math.exp(-7.0 * dt),
    );
    if (Math.abs(this.currentRoll) > 0.0005) {
      this.camera.rotateZ(this.currentRoll);
    }

    // Speed-reactive FOV widening + GSAP swing kicks
    const speedT = THREE.MathUtils.clamp(
      (speed - CONFIG.camera.fovSpeedThreshold) /
        (CONFIG.camera.fovMaxSpeed - CONFIG.camera.fovSpeedThreshold),
      0,
      1,
    );
    const targetFov =
      THREE.MathUtils.lerp(CONFIG.camera.baseFov, CONFIG.camera.maxFov, speedT) +
      this.gsState.fovKick;
    const fovAlpha = 1 - Math.exp(-CONFIG.camera.fovSmoothSpeed * dt);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, fovAlpha);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
