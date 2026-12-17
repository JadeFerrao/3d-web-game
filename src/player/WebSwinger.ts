import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { CollisionGroup, packCollisionGroups, PhysicsWorld } from '../physics/PhysicsWorld';

export interface SwingVisualState {
  active: boolean;
  anchorPoint: THREE.Vector3;
  ropeTension: number; // 0..1 (1 = taut)
  bankAngle: number; // -1..1 lateral curve factor for character/camera roll
  previewAnchorAvailable: boolean;
}

interface ProbeOffset {
  yawRad: number;
  pitchRad: number;
}

/**
 * Pendulum web swinging.
 *
 * Physics model:
 * - Attaches a dynamic rope constraint of length L between the hero and a building anchor.
 * - While dist >= L, outward radial velocity (dot(v, radialDir) > 0) is removed so
 *   tangential speed is conserved in a smooth circular arc.
 * - Positional drift beyond L is corrected via inward radial velocity so Rapier wall
 *   collisions remain active (no tunneling into buildings).
 * - Player WASD input is projected onto the tangent plane perpendicular to the rope
 *   to pump speed and carve turns; rope length reels in slightly for centripetal boost.
 */
export class WebSwinger {
  private active=false;
  public trees:THREE.Vector3[]=[];
  public helicopter?:THREE.Vector3;
  public assisted=false;
  private hooked=false;
  private lift=false;
  private low=false;
  get hanging(){return this.active && this.hooked}
  get lifting(){return this.active && this.lift}
  canHook(p:THREE.Vector3){return !!this.helicopter && p.distanceTo(this.helicopter)<145 && p.y<this.helicopter.y-2}
  private ropeLength = 20;
  private attachElapsed = 0;
  private lastTension = 0;
  private charge=0;
  private reelSpeed=0;
  private obstruction=false;
  private checkIn=0;
  get length(){return this.ropeLength}
  launchSpeed(v:{x:number,y:number,z:number}){
    // Powered vault is separate from letting go. A premature release has
    // very little stored energy. Timing the climb adds vertical momentum.
    const kick=16+this.charge*54+Math.min(17,Math.hypot(v.x,v.z)*.56);
    return Math.min(96,kick+THREE.MathUtils.clamp(v.y*.68,-18,14));
  }
  private previewDelay = 0;
  private readonly viewAxis = new THREE.Vector3();
  private readonly launchAxis = new THREE.Vector3();
  private readonly predicted = new THREE.Vector3();
  private preferredSide = 1;
  public handSide = 1;
  private bankSmoothed = 0;
  private previewAvailable = false;

  private readonly anchorPoint = new THREE.Vector3();
  private readonly previewPoint = new THREE.Vector3();

  private readonly worldMask = packCollisionGroups(
    CollisionGroup.PLAYER,
    CollisionGroup.WORLD,
  );

  // Pre-allocated auto-aim probe angles (relative to camera forward)
  private readonly autoAimProbes: ProbeOffset[] = [];

  // Visual web strand (pre-allocated segmented cylinder updated in-place, zero GC)
  private readonly webMesh: THREE.Mesh;
  private readonly webGeo: THREE.BufferGeometry;
  private readonly webBasePositions: Float32Array;
  private readonly webRadialSegments = 6;
  private readonly webLengthSegments = CONFIG.swing.ropeSegments;

  // Pooled attach/release burst rings (zero allocation)
  private readonly burstRing: THREE.Mesh;
  private readonly wristFlash: THREE.Mesh;
  private burstTimer = 0;
  private readonly burstDuration = 0.24;

  // Scratch vectors (zero allocations in frame/physics loops)
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchVel = new THREE.Vector3();
  private readonly scratchToPlayer = new THREE.Vector3();
  private readonly scratchRadialDir = new THREE.Vector3();
  private readonly scratchTangentWish = new THREE.Vector3();
  private readonly scratchProbeDir = new THREE.Vector3();
  private readonly scratchProbeOrigin = new THREE.Vector3();
  private readonly scratchForward = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchUp = new THREE.Vector3(0, 1, 0);
  private readonly scratchSide = new THREE.Vector3();
  private readonly scratchBinormal = new THREE.Vector3();
  private readonly scratchMid = new THREE.Vector3();
  private readonly scratchRapierVel = new RAPIER.Vector3(0, 0, 0);

  public readonly visualState: SwingVisualState = {
    active: false,
    anchorPoint: this.anchorPoint,
    ropeTension: 0,
    bankAngle: 0,
    previewAnchorAvailable: false,
  };

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
  ) {
    // Build forgiving fan of upward-left / upward-right probe rays for canyon swinging
    const yawAnglesDeg = [-55, -36, -26, -18, -11, 11, 18, 26, 36, 55];
    const pitchAnglesDeg = [52, 41, 60, 29, 16];
    for (const pitchDeg of pitchAnglesDeg) {
      for (const yawDeg of yawAnglesDeg) {
        this.autoAimProbes.push({
          yawRad: THREE.MathUtils.degToRad(yawDeg),
          pitchRad: THREE.MathUtils.degToRad(pitchDeg),
        });
      }
    }

    // Create segmented cylindrical web geometry along Y (0..1) that we deform in-place
    const radial = this.webRadialSegments;
    const segs = this.webLengthSegments;
    const cylGeo = new THREE.CylinderGeometry(0.019, 0.012, 1, radial, segs, false);
    cylGeo.translate(0, 0.5, 0); // Base at y = 0, tip at y = 1
    this.webGeo = cylGeo;
    this.webBasePositions = new Float32Array(
      (cylGeo.attributes.position as THREE.BufferAttribute).array,
    );

    const webMat = new THREE.MeshBasicMaterial({
      color: 0xcafffa, toneMapped: false,
    });
    this.webMesh = new THREE.Mesh(this.webGeo, webMat);
    this.webMesh.frustumCulled = false;
    this.webMesh.visible = false;
    scene.add(this.webMesh);

    // Anchor impact ring VFX
    const ringGeo = new THREE.RingGeometry(0.18, 0.36, 18);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.burstRing = new THREE.Mesh(ringGeo, ringMat);
    this.burstRing.visible = false;
    scene.add(this.burstRing);

    // Wrist web-shot flash sphere
    const flashGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.wristFlash = new THREE.Mesh(flashGeo, flashMat);
    this.wristFlash.visible = false;
    scene.add(this.wristFlash);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getAnchorPoint(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.anchorPoint);
  }

  /**
   * Attempts to raycast or auto-aim an anchor point on a building and begin swinging.
   */
  public tryAttach(
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraYaw: number,
    playerPos: THREE.Vector3,
    rigidBody: RAPIER.RigidBody,
    lateralInput: number,forceHook=false,
  ): boolean {
    this.hooked=forceHook && this.canHook(playerPos);
    if(forceHook && !this.hooked)return false;
    const found = this.findBestAnchor(
      cameraPos,
      cameraDir,
      cameraYaw,
      playerPos,
      lateralInput,
      rigidBody,
      this.anchorPoint,
    );
    if(this.hooked)this.anchorPoint.copy(this.helicopter!);
    else if(!found)return false;
    this.low=this.anchorPoint.y<10;
    this.lift=!this.low && (this.hooked || cameraDir.y>.19 && this.anchorPoint.y>playerPos.y+12);

    this.active = true;
    this.attachElapsed = 0;

    this.charge=this.reelSpeed=this.checkIn=0;
    this.obstruction=false;
    this.ropeLength = playerPos.distanceTo(this.anchorPoint);
    this.launchAxis.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const offset = this.scratchToPlayer.subVectors(this.anchorPoint, playerPos);
    this.handSide = Math.sign(offset.x * Math.cos(cameraYaw) - offset.z * Math.sin(cameraYaw)) || 1;
    this.preferredSide = -this.handSide;
    this.lastTension = 0;

    // Give slow starts a running leap. Fast entries retain their incoming dive.
    const v = rigidBody.linvel();
    this.scratchVel.set(v.x, v.y, v.z);
    const forwardSpeed = this.scratchVel.dot(this.launchAxis);
    if (forwardSpeed < 16 && this.scratchVel.length()<17) this.scratchVel.addScaledVector(this.launchAxis, Math.min(19, 16 - forwardSpeed));
    if (playerPos.y < 6) this.scratchVel.y = Math.max(18, v.y);
    else if (this.scratchVel.length()<17 && Math.hypot(v.x, v.z) < 8) this.scratchVel.y = Math.max(5, v.y);
    rigidBody.setLinvel(this.scratchVel, true);

    // Trigger anchor ring VFX
    this.burstTimer = this.burstDuration;
    this.burstRing.position.copy(this.anchorPoint);
    this.burstRing.lookAt(cameraPos);
    this.burstRing.scale.setScalar(0.5);
    this.burstRing.visible = true;
    this.wristFlash.visible = true;
    this.webMesh.visible = true;

    this.visualState.active = true;
    return true;
  }

  /**
   * Normal release preserves momentum. A jump release adds a vertical kick.
   */
  public release(rigidBody: RAPIER.RigidBody, jump = false): void {
    if (!this.active) return;
    this.active = this.hooked = this.lift = false;
    this.webMesh.visible = false;
    this.burstTimer = 0;
    this.wristFlash.visible = this.burstRing.visible = false;
    this.visualState.active = false;
    this.visualState.ropeTension = 0;

    const v = rigidBody.linvel();
    this.scratchVel.set(v.x, v.y, v.z);
    if (jump) {
      // Convert a loaded line into a high arc. The winch adds energy, while
      // approach speed and an upswing still reward timing the release.
      this.scratchVel.y=this.launchSpeed(v);
      rigidBody.setLinvel(this.scratchVel, true);
    }
  }

  // Leave the line on the rising side before it can pull us backwards.
  public shouldTransfer(): boolean {
    if(this.hooked)return false;
    if(this.lift&&!this.obstruction && this.ropeLength>10 && this.attachElapsed<3.6)return false;
    return this.obstruction || this.attachElapsed > 0.32 && (
      this.scratchPos.dot(this.launchAxis) - this.anchorPoint.dot(this.launchAxis) > Math.min(15,this.ropeLength*.284) ||
      this.attachElapsed > 2.45 ||
      (this.attachElapsed > 0.65 && this.scratchVel.dot(this.launchAxis) < 3)
    );
  }

  /**
   * Fixed-timestep pendulum constraint & tangential pumping update.
   */
  public fixedUpdate(
    dt: number,
    rigidBody: RAPIER.RigidBody,
    wishDir: THREE.Vector3,
    isSprinting: boolean,
    cameraYaw: number,
  ): void {
    if (!this.active) return;
    this.attachElapsed += dt;

    const t = rigidBody.translation();
    const v = rigidBody.linvel();
    this.scratchPos.set(t.x, t.y, t.z);
    this.scratchVel.set(v.x, v.y, v.z);

    if(this.hooked && this.helicopter)this.anchorPoint.copy(this.helicopter);
    // Vector from anchor to player
    this.scratchToPlayer.subVectors(this.scratchPos, this.anchorPoint);
    const dist = this.scratchToPlayer.length();
    if (dist < 0.001) return;
    this.scratchRadialDir.copy(this.scratchToPlayer).divideScalar(dist);

    this.checkIn-=dt;
    if(this.checkIn<=0){
      this.checkIn=.052;
      this.scratchProbeDir.copy(this.scratchRadialDir).negate();
      this.obstruction=!this.hooked && !!this.physics.castRay(this.scratchPos,this.scratchProbeDir,dist-.25,true,this.worldMask,rigidBody);
    }
    this.scratchVel.multiplyScalar(Math.exp(-CONFIG.swing.airDrag * dt));
    const radial = this.scratchRadialDir;
    const forwardSpeed = this.scratchVel.dot(this.launchAxis);
    const pump = Math.max(0, 1 - Math.max(0, forwardSpeed - 31) / 15);
    this.scratchTangentWish.copy(wishDir);
    if (!wishDir.lengthSq()) this.scratchTangentWish.copy(this.launchAxis).multiplyScalar(0.55);
    if (this.scratchTangentWish.dot(this.launchAxis) > 0) this.scratchTangentWish.multiplyScalar(pump);
    this.scratchTangentWish.addScaledVector(radial, -this.scratchTangentWish.dot(radial));
    this.scratchVel.addScaledVector(this.scratchTangentWish, CONFIG.swing.pumpForce * dt*(this.hooked?.14:this.assisted?1.35:1));

    // A small steering assist counters the sideways pull of off-axis anchors.
    // Project this force onto the tangent too, so steering cannot stretch the line.
    // Align steering to the current view as the player looks down a new street.
    // Keep the original launch axis for measuring when we pass the anchor.
    this.viewAxis.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const right = this.scratchRight.set(-this.viewAxis.z, 0, this.viewAxis.x);
    const steer = wishDir.dot(right);
    const lateral = this.scratchVel.dot(right);
    const steeringLimit = 42 + (1-this.viewAxis.dot(this.launchAxis))*28;
    const correction = THREE.MathUtils.clamp(
      (steer * 20 - lateral) * 5 + radial.dot(right) * 45, -steeringLimit, steeringLimit,
    );
    right.addScaledVector(radial, -radial.dot(right));
    this.scratchVel.addScaledVector(right, correction * dt);

    // Take up slack on approach. Reel in automatically near the street.
    const clearance = THREE.MathUtils.clamp((18 - t.y) / 14, 0, 1);
    const reel=this.low?0:this.hooked?22:this.lift?28:(isSprinting?CONFIG.swing.reelInSpeed:0)+clearance*11+2.9;
    if(this.hooked)this.scratchVel.multiplyScalar(Math.exp(-1.44*dt));
    this.reelSpeed=THREE.MathUtils.damp(this.reelSpeed,reel,11,dt);
    // A ratchet can only collect slack at a finite rate. Do not teleport
    // the rest length to the player's position on every incoming arc.
    const takeUp=Math.min(Math.max(0,this.ropeLength-dist),48*dt);
    this.ropeLength=Math.max(this.low?3.6:CONFIG.swing.minRopeLength,this.ropeLength-takeUp-this.reelSpeed*dt);

    // Predict the next separation including Rapier gravity. The rope can pull
    // but never push. Solve only the excess distance, leaving the tangent free.
    this.predicted.copy(this.scratchToPlayer).addScaledVector(this.scratchVel, dt);
    this.predicted.y += CONFIG.physics.gravity * dt * dt;
    const stretch = this.predicted.length() - this.ropeLength;
    if (stretch > 0) {
      this.scratchVel.addScaledVector(this.predicted.normalize(), -Math.min(45, stretch / dt));
    }
    const impulse=Math.max(0,stretch/dt);
    const tension=THREE.MathUtils.clamp(impulse/(dt*45),0,1);
    this.lastTension=THREE.MathUtils.damp(this.lastTension,tension,22,dt);
    this.charge=Math.min(1,this.charge+dt*(.84+.79*this.lastTension));

    // Cap terminal swing speed
    const finalSpeed = this.scratchVel.length();
    if (finalSpeed > CONFIG.swing.maxSpeed) {
      this.scratchVel.multiplyScalar(CONFIG.swing.maxSpeed / finalSpeed);
    }

    this.scratchRapierVel.x = this.scratchVel.x;
    this.scratchRapierVel.y = this.scratchVel.y;
    this.scratchRapierVel.z = this.scratchVel.z;
    rigidBody.setLinvel(this.scratchRapierVel, true);

    this.visualState.ropeTension = this.lastTension;
  }

  /**
   * Updates the 3D catenary web strand mesh, wrist/anchor bursts, and preview reticle.
   */
  public updateVisuals(
    dt: number,
    handWorldPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraYaw: number,
    playerPos: THREE.Vector3,
    lateralInput: number,
    rigidBody: RAPIER.RigidBody,
  ): void {
    // Update anchor-in-range indicator when not currently swinging
    if (!this.active) {
      this.previewDelay -= dt;
      if (this.previewDelay <= 0) {
        this.previewDelay = 0.09;
        this.previewAvailable = this.findBestAnchor(
          cameraPos, cameraDir, cameraYaw, playerPos, lateralInput, rigidBody, this.previewPoint,
        );
      }
      this.visualState.previewAnchorAvailable = this.previewAvailable;
      this.bankSmoothed = THREE.MathUtils.lerp(this.bankSmoothed, 0, Math.min(1, dt * 8));
      this.visualState.bankAngle = this.bankSmoothed;
    } else {
      this.visualState.previewAnchorAvailable = true;
      this.bankSmoothed = THREE.MathUtils.lerp(
        this.bankSmoothed,
        lateralInput,
        Math.min(1, dt * 7),
      );
      this.visualState.bankAngle = this.bankSmoothed;
      this.updateWebStrandGeometry(handWorldPos, this.anchorPoint);
    }

    // Update attach burst VFX
    if (this.burstTimer > 0) {
      this.burstTimer = Math.max(0, this.burstTimer - dt);
      const t = 1 - this.burstTimer / this.burstDuration;
      const scale = 0.5 + t * 3.2;
      const opacity = (1 - t) * 0.9;

      this.burstRing.scale.setScalar(scale);
      this.burstRing.lookAt(cameraPos);
      (this.burstRing.material as THREE.MeshBasicMaterial).opacity = opacity;

      this.wristFlash.position.copy(handWorldPos);
      this.wristFlash.scale.setScalar(1.0 + t * 1.4);
      (this.wristFlash.material as THREE.MeshBasicMaterial).opacity = opacity * 0.85;

      if (this.burstTimer === 0) {
        this.burstRing.visible = false;
        this.wristFlash.visible = false;
      }
    }
  }

  /**
   * Deforms the pre-allocated cylindrical web mesh in-place between handWorldPos and anchorPos,
   * adding a brief whip/catenary sag right after shooting that pulls taut under tension.
   */
  private updateWebStrandGeometry(start: THREE.Vector3, end: THREE.Vector3): void {
    this.scratchToPlayer.subVectors(end, start);
    const len = this.scratchToPlayer.length();
    if (len < 0.05) return;

    this.scratchForward.copy(this.scratchToPlayer).divideScalar(len);

    // Orthonormal basis perpendicular to the web strand
    if (Math.abs(this.scratchForward.y) < 0.98) {
      this.scratchSide.crossVectors(this.scratchForward, this.scratchUp).normalize();
    } else {
      this.scratchSide.set(1, 0, 0);
    }
    this.scratchBinormal.crossVectors(this.scratchSide, this.scratchForward).normalize();

    // Sag shrinks rapidly as rope becomes taut or after initial shoot whip (0.14s)
    const whipDecay = Math.max(0, 1 - this.attachElapsed / 0.16);
    const slackSag=Math.min(4,Math.sqrt(Math.max(0,this.ropeLength-len-1.2)*len*.22))+
      (1-this.lastTension)*.23+whipDecay*.85;

    const posAttr = this.webGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const base = this.webBasePositions;
    const vertexCount = posAttr.count;

    for (let i = 0; i < vertexCount; i++) {
      const ix = i * 3;
      const lx = base[ix];
      const t = THREE.MathUtils.clamp(base[ix + 1], 0, 1); // 0 at hand, 1 at anchor
      const lz = base[ix + 2];

      // Parabolic sag + slight initial shoot wave
      const sagAmount = Math.sin(t * Math.PI) * slackSag;
      const wave =
        whipDecay > 0 ? Math.sin(t * Math.PI * 3.0 - this.attachElapsed * 42) * whipDecay * 0.35 : 0;

      this.scratchMid
        .copy(start)
        .addScaledVector(this.scratchForward, t * len)
        .addScaledVector(this.scratchSide, lx + wave)
        .addScaledVector(this.scratchBinormal, lz);
      this.scratchMid.y -= sagAmount;

      arr[ix] = this.scratchMid.x;
      arr[ix + 1] = this.scratchMid.y;
      arr[ix + 2] = this.scratchMid.z;
    }

    posAttr.needsUpdate = true;

  }

  /**
   * Searches for a building anchor point:
   * 1) Direct raycast through the camera crosshair.
   * 2) Forgiving cone of upward-left / upward-right probes if aiming down an open street.
   */
  private findBestAnchor(
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraYaw: number,
    playerPos: THREE.Vector3,
    lateralInput: number,
    excludeBody: RAPIER.RigidBody,
    outAnchor: THREE.Vector3,
  ): boolean {
    const maxDist = CONFIG.swing.maxAnchorDistance;
    const minHeight = CONFIG.swing.minAnchorHeightAboveGround;

    if(this.canHook(playerPos) && this.helicopter){
      this.scratchProbeDir.subVectors(this.helicopter,cameraPos);
      if(this.scratchProbeDir.normalize().dot(cameraDir)>.997){
        outAnchor.copy(this.helicopter);
        if(outAnchor===this.anchorPoint)this.hooked=true;
        return true;
      }
    }
    if(playerPos.y<6 && cameraDir.y>.024){
      let best=.965;
      for(const tree of this.trees){
        this.scratchProbeDir.subVectors(tree,cameraPos);
        if(this.scratchProbeDir.lengthSq()>1600 || tree.y<playerPos.y+1.3)continue;
        const alignment=this.scratchProbeDir.normalize().dot(cameraDir);
        if(alignment>best){outAnchor.copy(tree);best=alignment}
      }
      if(best>.965)return true;
    }
    // 1) Direct crosshair raycast
    const directHit = this.physics.castRay(
      cameraPos,
      cameraDir,
      maxDist + 8.0,
      true,
      this.worldMask,
      excludeBody,
    );
    if (
      directHit &&
      directHit.point.y >= minHeight &&
      directHit.point.y >= playerPos.y + 14 &&
      directHit.point.distanceTo(playerPos) <= maxDist
    ) {
      outAnchor.copy(directHit.point);
      this.scratchProbeDir.subVectors(outAnchor,playerPos);
      const distance=this.scratchProbeDir.length();
      if(!this.physics.castRay(playerPos,this.scratchProbeDir.normalize(),distance-.2,true,this.worldMask,excludeBody))
        return true;
    }

    // 2) Forgiving auto-aim scan along canyon walls above the player
    this.scratchProbeOrigin.copy(playerPos);
    this.scratchForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this.scratchRight.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));

    let bestScore = -Infinity;
    let found = false;

    for (const probe of this.autoAimProbes) {
      const cosP = Math.cos(probe.pitchRad);
      const sinP = Math.sin(probe.pitchRad);
      const cosY = Math.cos(probe.yawRad);
      const sinY = Math.sin(probe.yawRad);

      this.scratchProbeDir
        .set(0, sinP, 0)
        .addScaledVector(this.scratchForward, cosP * cosY)
        .addScaledVector(this.scratchRight, cosP * sinY)
        .normalize();

      const hit = this.physics.castRay(
        this.scratchProbeOrigin,
        this.scratchProbeDir,
        maxDist,
        true,
        this.worldMask,
        excludeBody,
      );
      if (!hit) continue;
      if (hit.point.y < minHeight || hit.point.y < playerPos.y + 2.0) continue;

      const forward = hit.distance * cosP * cosY;
      const height = hit.point.y - playerPos.y;
      if (forward < 9 || height < 7) continue;
      const side = Math.sign(probe.yawRad);
      const preference = lateralInput || this.preferredSide;
      const score = -Math.abs(forward - 27) - 0.65 * Math.abs(height - 42)
        - Math.abs(hit.distance * cosP * sinY) * 0.38
        + (side === preference ? (lateralInput ? 22 : 9) : 0);
      if (score > bestScore) {
        bestScore = score;
        outAnchor.copy(hit.point);
        found = true;
      }
    }

    return found;
  }
}
