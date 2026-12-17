import {roster, type Kit} from './Roster';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { CollisionGroup, packCollisionGroups, PhysicsWorld } from '../physics/PhysicsWorld';
import { CharacterAnimState, CharacterMesh } from './CharacterMesh';
import { InputManager } from './InputManager';
import { WebSwinger } from './WebSwinger';

/**
 * Dynamic rigid-body controller for ground and aerial traversal.
 * Uses a zero-friction capsule rigid body so momentum transfers seamlessly
 * between ground sprinting, jumping, pendulum swinging, and high-speed flight.
 */
export class PlayerController {
  public readonly rigidBody: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public mesh: CharacterMesh;
  kit?:Kit;
  private flying=false;
  inFlood=false;
  tension=0;
  private evade=0;
  get evading(){return this.evade>.58}
  get canLift(){return !this.powerless && (!this.kit || this.kit.name==='Hulk' || this.kit.name==='Iron Man')}
  private models=new Map<string,CharacterMesh>();
  wear(name:string){
    let next=this.models.get(name);
    if(!next){
      next=new CharacterMesh(false,name);
      this.models.set(name,next);
    }
    if(next===this.mesh)return;
    this.swinger.release(this.rigidBody);
    this.kit=roster.find(r=>r.name===name);
    this.flying=this.climbing=false;
    this.mesh.smash=0;
    this.evade=this.mantle=this.vaultWindow=this.throwTime=0;
    const old=this.mesh.root;
    next.root.position.copy(old.position);
    next.root.rotation.y=this.facingYaw;
    old.parent!.add(next.root);
    old.removeFromParent();
    this.mesh=next;
  }
  public readonly swinger: WebSwinger;

  private grounded = false;
  public powerless=false;
  public onLand?:(velocity:number)=>void;
  private fallingSpeed=0;
  private suspended=false;
  public anchorTo(p:THREE.Vector3){
    this.swinger.release(this.rigidBody);
    this.previous.copy(p);
    this.rigidBody.setTranslation(p,true);
    this.rigidBody.setLinvel({x:0,y:0,z:0},true);
    this.suspended=true;this.grounded=true;this.facingYaw=this.mesh.root.rotation.y=Math.PI/2;this.throwTime=.14;
  }
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private facingYaw = Math.PI; // Start facing -Z (away from camera)
  private animState: CharacterAnimState = 'idle';
  private attachDelay = 0;
  private waitForRelease = false;
  private readonly wall = new THREE.Vector3();
  private climbing = false;
  private entrySide = 0;
  private wallTop=0;
  private wallCenter=0;
  private wallSpan=0;
  private wallSpeed=0;
  private strafe=0;
  private mantle=0;
  public get climbYaw() {return this.climbing ? Math.atan2(-this.wall.x,-this.wall.z) : null;}
  private detachTimer = 0;
  private glide = false;
  private plunge=false;
  get diving(){return this.plunge}
  private vaultWindow = 0;
  public carrying = false;
  public throwTime = 0;
  private readonly previous = new THREE.Vector3();
  private readonly spawn = new THREE.Vector3();

  private readonly minGroundNormalY = Math.cos(
    THREE.MathUtils.degToRad(CONFIG.player.maxSlopeAngleDeg),
  );
  private readonly maxGroundToi =
    CONFIG.player.capsuleHalfHeight +
    CONFIG.player.capsuleRadius -
    CONFIG.player.capsuleRadius * 0.85 +
    CONFIG.player.groundCheckDistance;

  private readonly worldMask = packCollisionGroups(
    CollisionGroup.PLAYER,
    CollisionGroup.WORLD | CollisionGroup.PROP,
  );

  // Pre-allocated scratch vectors (zero per-frame allocations)
  private readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly scratchForward = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchWishDir = new THREE.Vector3();
  private readonly scratchCastOrigin = new THREE.Vector3();
  private readonly scratchHandPos = new THREE.Vector3();
  private readonly scratchDown = new THREE.Vector3(0, -1, 0);
  private readonly scratchRapierVel = new RAPIER.Vector3(0, 0, 0);

  private onSwingAttachCb?: () => void;
  private onSwingReleaseCb?: () => void;

  private constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    mesh: CharacterMesh,
    spawnPos = new THREE.Vector3(0, 2.0, 0),
  ) {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
      .lockRotations()
      .setLinearDamping(0.0)
      .setCcdEnabled(true);

    this.rigidBody = physics.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.capsule(
      CONFIG.player.capsuleHalfHeight,
      CONFIG.player.capsuleRadius,
    )
      .setMass(CONFIG.player.mass)
      .setFriction(0.0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setCollisionGroups(
        packCollisionGroups(CollisionGroup.PLAYER, CollisionGroup.ALL),
      );

    this.collider = physics.world.createCollider(colliderDesc, this.rigidBody);

    this.mesh = mesh;
    this.models.set('Skyhook',mesh);
    this.mesh.root.rotation.y = this.facingYaw;
    scene.add(this.mesh.root);

    this.swinger = new WebSwinger(scene, physics);

    this.spawn.copy(spawnPos);
    this.previous.copy(spawnPos);
    this.syncTransformsFromPhysics(1);
  }

  public static async create(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    spawnPos = new THREE.Vector3(0, 2.0, 0),
  ): Promise<PlayerController> {
    const mesh = new CharacterMesh();
    return new PlayerController(scene, physics, mesh, spawnPos);
  }

  public onSwingEvents(onAttach: () => void, onRelease: () => void): void {
    this.onSwingAttachCb = onAttach;
    this.onSwingReleaseCb = onRelease;
  }

  public fixedUpdate(
    dt: number,
    input: InputManager,
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraYaw: number,
  ): void {
    this.syncVelocityFromPhysics();
    this.syncPositionFromPhysics();

    this.previous.copy(this.position);
    const lateralInput = this.getLateralInput(input);
    if(this.suspended){this.suspended=false;this.fallingSpeed=0}
    const webs=!this.kit && !this.powerless;
    const hookKey=webs && input.wasKeyJustPressed('KeyY');
    const hang=this.swinger.hanging;
    const swingHeld = webs && (hang?!hookKey:input.isSwingHeld() || hookKey);
    if(hookKey){this.attachDelay=0;this.waitForRelease=false}
    if(this.velocity.y<-1)this.fallingSpeed=-this.velocity.y;
    else if(this.velocity.y>1)this.fallingSpeed=0;
    if(this.swinger.isActive())this.fallingSpeed=0;

    const jump = input.wasKeyJustPressed('Space');
    if (!swingHeld) this.waitForRelease = false;
    this.attachDelay -= dt;
    this.vaultWindow -= dt;
    this.detachTimer -= dt;
    this.throwTime = Math.max(0,this.throwTime-dt);
    this.glide = this.plunge = false;
    this.computeWishDirection(input, cameraYaw, this.scratchWishDir);
    if (swingHeld && !this.waitForRelease && !this.swinger.isActive() && this.attachDelay <= 0) {
      if (this.swinger.tryAttach(cameraPos, cameraDir, cameraYaw, this.position, this.rigidBody, lateralInput,hookKey)) {
        this.climbing = false;
        this.mantle=0;
        this.grounded = false;
        this.coyoteTimer = this.jumpBufferTimer = 0;
        this.onSwingAttachCb?.();
      } else this.attachDelay = 0.08;
    }

    if (this.swinger.isActive()) {
      if (!swingHeld || jump || this.swinger.shouldTransfer()) {
        this.swinger.release(this.rigidBody, jump);
        this.vaultWindow = jump ? 0 : .42;
        this.waitForRelease = jump && swingHeld;
        this.attachDelay = swingHeld ? 0.52 : 0.08;
        this.onSwingReleaseCb?.();
        // Never overwrite launch velocity with the pre-release snapshot.
        return;
      }
      this.swinger.fixedUpdate(dt, this.rigidBody, this.scratchWishDir, input.isShiftDown(), cameraYaw);
      return;
    }

    // Buffer the same launch during a line transfer, even at low frame rates.
    if (webs && jump && this.vaultWindow > 0 && !this.grounded && !this.climbing) {
      this.vaultWindow = 0;
      this.velocity.y = this.swinger.launchSpeed(this.velocity);
      this.rigidBody.setLinvel(this.velocity,true);
      this.waitForRelease = swingHeld;
      return;
    }
    if (webs && this.updateWall(input, jump,dt)) return;

    // Standard ground & airborne movement
    this.checkGround();
    const ctrl=input.isKeyDown('ControlLeft') || input.isKeyDown('ControlRight');
    const kit=this.kit?.name;
    if(kit==='Iron Man'){
      if(this.grounded && !input.isKeyDown('Space'))this.flying=false;
      if(input.isKeyDown('Space') || jump)this.flying=true;
      if(this.flying){
        this.grounded=false;
        this.fallingSpeed=this.coyoteTimer=this.jumpBufferTimer=0;
        const boost=input.isShiftDown();
        const thrust=boost?62:33;
        const targetY=ctrl?-19:input.isKeyDown('Space')?(boost?37:23):0;
        const vy=moveToward(this.velocity.y,this.position.y>=360?Math.min(0,targetY):targetY,dt*94);
        this.rigidBody.setLinvel({
          x:moveToward(this.velocity.x,this.scratchWishDir.x*thrust,dt*81),
          y:vy-CONFIG.physics.gravity*dt,
          z:moveToward(this.velocity.z,this.scratchWishDir.z*thrust,dt*81)
        },true);
        return;
      }
    }
    this.evade=Math.max(0,this.evade-dt);
    if(kit==='Black Widow' && this.grounded && !this.evade && ctrl){
      this.evade=1.06;
      this.mesh.dodge();
      const dir=this.scratchWishDir;
      if(!dir.lengthSq())dir.set(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
      this.rigidBody.setLinvel({x:dir.x*14,y:0,z:dir.z*14},true);
    }
    if(this.evading)return;
    if(this.grounded && this.fallingSpeed>0){
      this.onLand?.(this.fallingSpeed);
      this.fallingSpeed=0;
    }

    if (this.grounded) {
      this.coyoteTimer = CONFIG.player.coyoteTime;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.wasKeyJustPressed('Space')) {
      this.jumpBufferTimer = CONFIG.player.jumpBufferTime;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const hasMoveInput = this.scratchWishDir.lengthSq() > 0.0001;
    const isSprinting = input.isShiftDown() && hasMoveInput;
    const maxGroundSpeed = this.inFlood?3.7:this.powerless?(isSprinting?7:4.6):isSprinting
      ? (kit==='Black Widow'?12:kit==='Captain America'?18:kit==='Iron Man'?11:CONFIG.player.sprintSpeed)
      : kit?5.1:CONFIG.player.walkSpeed;

    let vx = this.velocity.x;
    let vy = this.velocity.y;
    let vz = this.velocity.z;

    if (this.grounded) {
      if (hasMoveInput) {
        const targetVx = this.scratchWishDir.x * maxGroundSpeed;
        const targetVz = this.scratchWishDir.z * maxGroundSpeed;
        const maxDelta = CONFIG.player.groundAcceleration * dt;
        vx = moveToward(vx, targetVx, maxDelta);
        vz = moveToward(vz, targetVz, maxDelta);
      } else {
        const maxDelta = CONFIG.player.groundDeceleration * dt;
        vx = moveToward(vx, 0, maxDelta);
        vz = moveToward(vz, 0, maxDelta);
      }
      if (vy < 0) vy = -0.5;
    } else {
      // Air steering (preserves high swing launch velocity!)
      if (hasMoveInput) {
        const accel = CONFIG.player.airAcceleration * dt * (kit?.22:1);
        const nextVx = vx + this.scratchWishDir.x * accel;
        const nextVz = vz + this.scratchWishDir.z * accel;
        const nextHorizSpeed = Math.hypot(nextVx, nextVz);
        const currentHorizSpeed = Math.hypot(vx, vz);
        const cap = Math.max(CONFIG.player.airMaxSpeed, currentHorizSpeed);

        if (nextHorizSpeed <= cap) {
          vx = nextVx;
          vz = nextVz;
        } else {
          const scale = cap / nextHorizSpeed;
          vx = nextVx * scale;
          vz = nextVz * scale;
        }
      } else {
        const dragFactor = Math.max(0, 1 - CONFIG.player.airDrag * dt);
        vx *= dragFactor;
        vz *= dragFactor;
      }

      if(webs && ctrl){
        this.plunge=true;
        vy=Math.max(-72,vy-49*dt);
      } else if (webs && vy < 0 && input.isKeyDown('Space')) {
        this.glide = true;
        const glideSpeed=36;
        vy = moveToward(vy,-6,dt*75);
        const forward = this.scratchForward.set(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
        vx = moveToward(vx,forward.x*glideSpeed,dt*32);
        vz = moveToward(vz,forward.z*glideSpeed,dt*32);
      } else if (vy < 0) {
        vy +=
          CONFIG.physics.gravity *
          (CONFIG.player.fallGravityMultiplier - 1.0) *
          dt;
      }
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      vy = this.powerless?6.2:kit==='Hulk'?39:kit==='Captain America'?13:kit==='Black Widow'?8.6:CONFIG.player.jumpSpeed;
      if(kit==='Hulk' && hasMoveInput){
        vx=this.scratchWishDir.x*28;
        vz=this.scratchWishDir.z*28;
      }
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    if(this.inFlood && this.grounded && hasMoveInput){
      const grip=1-.88*this.tension;
      vx*=grip;
      vz=vz*grip-.26*(1-this.tension);
    }
    this.scratchRapierVel.x = vx;
    this.scratchRapierVel.y = vy;
    this.scratchRapierVel.z = vz;
    this.rigidBody.setLinvel(this.scratchRapierVel, true);
  }

  // Lock to the actual facade bounds. A ray leaving the side of the
  // building must never be mistaken for a roof, even at sprint speed.
  private updateWall(input:InputManager,jump:boolean,dt:number):boolean {
    const v=this.velocity;
    if(this.mantle>0){
      this.mantle-=dt;
      v.copy(this.wall).multiplyScalar(5.8);
      v.y=this.mantle>.16 ? 4 : Math.max(-3,(this.wallTop+.91-this.position.y)*10);
      this.rigidBody.setLinvel(v,true);
      return true;
    }
    if(this.detachTimer>0) return false;
    if(!this.climbing){
      if(this.scratchWishDir.lengthSq()<.1 || this.carrying || input.isKeyDown('KeyV'))return false;
      const origin=this.scratchCastOrigin.copy(this.position);
      origin.y+=.25;
      const contact=this.physics.castRay(origin,this.scratchWishDir,.88,true,
        packCollisionGroups(CollisionGroup.PLAYER,CollisionGroup.WORLD),this.rigidBody);
      if(!contact || Math.abs(contact.normal.y)>.12 || contact.normal.dot(this.scratchWishDir)>-.42)return false;
      const ext=contact.collider.halfExtents(), center=contact.collider.translation();
      if(ext.y<4 || Math.min(ext.x,ext.z)<4)return false;
      this.wall.copy(contact.normal).negate();
      this.wallTop=center.y+ext.y;
      this.wallCenter=-this.wall.z*center.x+this.wall.x*center.z;
      this.wallSpan=Math.abs(this.wall.z)*ext.x+Math.abs(this.wall.x)*ext.z;
      this.climbing=true;
      this.wallSpeed=THREE.MathUtils.clamp(v.y+Math.max(0,v.dot(this.wall))*.45,-5,16);
      this.strafe=0;
      this.entrySide=this.getLateralInput(input);
      this.grounded=false;
      this.coyoteTimer=this.jumpBufferTimer=this.vaultWindow=0;
    }
    const side=this.getLateralInput(input);
    if(side!==this.entrySide)this.entrySide=0;
    const up=input.isKeyDown('KeyW') || input.isKeyDown('ArrowUp') || !!this.entrySide;
    const down=input.isKeyDown('KeyS') || input.isKeyDown('ArrowDown');
    const climb=Number(up)-Number(down);
    const strafe=this.entrySide ? 0 : side;
    const scale=(input.isShiftDown()?21:7.6)/Math.max(1,Math.hypot(strafe,climb));
    this.wallSpeed=moveToward(this.wallSpeed,climb*scale,(climb?66:145)*dt);
    this.strafe=moveToward(this.strafe,strafe*scale*.79,74*dt);
    const across=-this.wall.z*this.position.x+this.wall.x*this.position.z-this.wallCenter;
    const edge=this.wallSpan-.16;
    this.strafe=THREE.MathUtils.clamp(this.strafe,(-edge-across)/dt,(edge-across)/dt);
    const probe=this.scratchCastOrigin.copy(this.position);
    probe.y=Math.min(this.wallTop-.09,probe.y);
    const hit=this.physics.castRay(probe,this.wall,1.2,true,this.worldMask,this.rigidBody);
    if(jump || !hit || input.isKeyDown('KeyV') || (down && this.position.y<1.42)){
      this.climbing=false;
      this.detachTimer=.38;
      v.copy(this.wall).multiplyScalar(jump?-15:-2.4);
      v.y=jump?23:-3;
    }else if(this.position.y>=this.wallTop+.89 && (up || this.wallSpeed>0)){
      this.climbing=false;
      this.mantle=.28;
      this.detachTimer=.45;
      v.copy(this.wall).multiplyScalar(4);
      v.y=5;
    }else{
      const into=THREE.MathUtils.clamp((hit.distance-.43)*28,-3,9);
      v.set(this.wall.x*into-this.wall.z*this.strafe,this.wallSpeed-CONFIG.physics.gravity*dt*.6,
        this.wall.z*into+this.wall.x*this.strafe);
    }
    this.rigidBody.setLinvel(v,true);
    return true;
  }

  public reset(street=false,checkpoint?:THREE.Vector3): void {
    this.swinger.release(this.rigidBody);
    this.mesh.brace=this.mesh.smash=this.tension=this.fallingSpeed=this.evade=0;this.suspended=this.flying=false;
    const start = checkpoint??(street ? this.scratchCastOrigin.set(0,1.1,129) : this.spawn);
    this.rigidBody.setTranslation(start, true);
    this.rigidBody.setLinvel(this.scratchWishDir.setScalar(0), true);
    this.previous.copy(start);
    this.attachDelay = this.coyoteTimer = this.jumpBufferTimer = 0;
    this.waitForRelease = this.grounded = this.climbing = this.glide = this.carrying = false;
    this.mantle = this.detachTimer = this.vaultWindow = this.throwTime = 0;
    this.mesh.root.rotation.y = this.facingYaw = Math.PI;
    this.syncTransformsFromPhysics(1);
    this.syncVelocityFromPhysics();
  }

  public updateVisuals(
    dt: number,
    alpha: number,
    input: InputManager,
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraYaw: number,
  ): void {
    this.syncTransformsFromPhysics(alpha);
    this.syncVelocityFromPhysics();

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);

    this.mesh.brace=THREE.MathUtils.damp(this.mesh.brace,this.grounded?this.tension:0,12,dt);
    if(this.mesh.brace>.1 || (this.kit && this.throwTime>0 && !this.carrying)){
      const target=this.mesh.brace>.1?Math.PI:cameraYaw+Math.PI;
      this.mesh.root.rotation.y=this.facingYaw=rotateTowardAngle(this.facingYaw,target,dt*16);
    }else if(this.climbing) {
      this.facingYaw = Math.atan2(this.wall.x,this.wall.z);
      this.mesh.root.rotation.y = this.facingYaw;
    } else if (this.swinger.isActive() && horizSpeed > 1.0) {
      // Face velocity direction while swinging
      const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
      this.facingYaw = rotateTowardAngle(
        this.facingYaw,
        targetYaw,
        CONFIG.player.turnSpeed * dt,
      );
      this.mesh.root.rotation.y = this.facingYaw;
    } else if (!this.grounded && horizSpeed > 10.0) {
      // Face soaring flight path
      const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
      this.facingYaw = rotateTowardAngle(
        this.facingYaw,
        targetYaw,
        CONFIG.player.turnSpeed * 0.7 * dt,
      );
      this.mesh.root.rotation.y = this.facingYaw;
    } else {
      this.computeWishDirection(input, cameraYaw, this.scratchWishDir);
      if (this.scratchWishDir.lengthSq() > 0.001) {
        const targetYaw = Math.atan2(this.scratchWishDir.x, this.scratchWishDir.z);
        this.facingYaw = rotateTowardAngle(
          this.facingYaw,
          targetYaw,
          CONFIG.player.turnSpeed * dt,
        );
        this.mesh.root.rotation.y = this.facingYaw;
      }
    }

    if(this.flying)this.animState='flight';
    else if(this.climbing) this.animState = 'climb';
    else if(this.glide) this.animState = 'glide';
    else if (this.swinger.isActive()) {
      this.animState = 'swing';
    } else if (!this.grounded) {
      if (this.plunge || this.velocity.y < -14.0) {
        this.animState = 'dive';
      } else {
        this.animState = this.velocity.y > 0.5 ? 'jump' : 'fall';
      }
    } else if (horizSpeed < 0.35) {
      this.animState = 'idle';
    } else if (input.isShiftDown() && horizSpeed > CONFIG.player.walkSpeed * 0.95) {
      this.animState = 'sprint';
    } else {
      this.animState = 'walk';
    }

    this.mesh.update(dt, this.animState, this.velocity, this.swinger.visualState, this.swinger.handSide, this.carrying, this.throwTime);
    if(this.kit || this.powerless)return;
    this.mesh.getHandWorldPos(this.scratchHandPos, this.swinger.handSide);
    this.swinger.updateVisuals(
      dt,
      this.scratchHandPos,
      cameraPos,
      cameraDir,
      cameraYaw,
      this.position,
      this.getLateralInput(input),
      this.rigidBody,
    );
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.position);
  }

  public getSpeed(): number {
    return this.velocity.length();
  }

  public isGrounded(): boolean {
    return this.grounded;
  }

  public isSwinging(): boolean {
    return this.swinger.isActive();
  }

  public isAnchorAvailable(): boolean {
    return !this.kit && !this.powerless && this.swinger.visualState.previewAnchorAvailable;
  }

  public getSwingBankAngle(): number {
    return this.swinger.visualState.bankAngle;
  }

  public getStateLabel(): string {
    return this.suspended || this.tension>.1?'BRACED':this.mesh.rolling?'ROLL':this.swinger.hanging?'HELICOPTER':this.swinger.lifting?'PULL':this.animState.toUpperCase();
  }

  private getLateralInput(input: InputManager): number {
    let right = 0;
    if (input.isKeyDown('KeyD') || input.isKeyDown('ArrowRight')) right += 1;
    if (input.isKeyDown('KeyA') || input.isKeyDown('ArrowLeft')) right -= 1;
    return right;
  }

  private checkGround(): void {
    const t = this.rigidBody.translation();
    this.scratchCastOrigin.set(t.x, t.y, t.z);

    if (this.velocity.y > 3.0) {
      this.grounded = false;
      return;
    }

    const hit = this.physics.castSphere(
      this.scratchCastOrigin,
      this.scratchDown,
      this.maxGroundToi,
      'ground',
      this.worldMask,
      this.rigidBody,
    );

    this.grounded=!!hit && hit.normal.y>=this.minGroundNormalY;
    // A very wide road slab loses precision in Rapier's sphere sweep.
    if(!this.grounded){
      const foot=this.physics.castRay(this.scratchCastOrigin,this.scratchDown,
        CONFIG.player.capsuleHalfHeight+CONFIG.player.capsuleRadius+.078,true,this.worldMask,this.rigidBody);
      this.grounded=!!foot && foot.normal.y>=this.minGroundNormalY;
    }
  }

  private computeWishDirection(
    input: InputManager,
    cameraYaw: number,
    out: THREE.Vector3,
  ): void {
    let moveForward = 0;
    let moveRight = 0;

    if (input.isKeyDown('KeyW') || input.isKeyDown('ArrowUp')) moveForward += 1;
    if (input.isKeyDown('KeyS') || input.isKeyDown('ArrowDown')) moveForward -= 1;
    if (input.isKeyDown('KeyD') || input.isKeyDown('ArrowRight')) moveRight += 1;
    if (input.isKeyDown('KeyA') || input.isKeyDown('ArrowLeft')) moveRight -= 1;

    if (moveForward === 0 && moveRight === 0) {
      out.set(0, 0, 0);
      return;
    }

    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    this.scratchForward.set(-sinY, 0, -cosY);
    this.scratchRight.set(cosY, 0, -sinY);

    out
      .set(0, 0, 0)
      .addScaledVector(this.scratchForward, moveForward)
      .addScaledVector(this.scratchRight, moveRight)
      .normalize();
  }

  private syncPositionFromPhysics(): void {
    const t = this.rigidBody.translation();
    this.position.set(t.x, t.y, t.z);
  }

  private syncTransformsFromPhysics(alpha: number): void {
    const t = this.rigidBody.translation();
    this.position.set(t.x, t.y, t.z);
    const feetOffset = CONFIG.player.capsuleHalfHeight + CONFIG.player.capsuleRadius;
    this.position.lerp(this.previous, 1 - alpha);
    this.mesh.root.position.copy(this.position);
    this.mesh.root.position.y -= feetOffset;
  }

  private syncVelocityFromPhysics(): void {
    const v = this.rigidBody.linvel();
    this.velocity.set(v.x, v.y, v.z);
  }
}

function moveToward(current: number, target: number, maxDelta: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function rotateTowardAngle(current: number, target: number, maxStep: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}
