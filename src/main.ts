import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Story } from './ui/Story';
import { GameAudio } from './Audio';
import { CONFIG } from './config';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { InputManager } from './player/InputManager';
import { roster } from './player/Roster';
import { PlayerController } from './player/PlayerController';
import { ThirdPersonCamera } from './player/ThirdPersonCamera';
import { DebugSnapshot, HudOverlay } from './ui/HudOverlay';
import { Minimap } from './ui/Minimap';
import lines from './campaign/residents.json';
import { Incidents } from './campaign/Incidents';
import { StreetResponse } from './world/StreetResponse';
import { boundary } from './world/Districts';
import { MissionSystem, dialogue } from './ui/MissionSystem';
import { AmbientTraffic } from './world/AmbientTraffic';
import { BlockoutCity } from './world/BlockoutCity';

interface WindStreak {
  x: number;
  y: number;
  z: number;
  len: number;
}

class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly input: InputManager;
  private readonly physics: PhysicsWorld;
  private readonly city: BlockoutCity;
  private readonly traffic: AmbientTraffic;
  private readonly missions: MissionSystem;
  private readonly player: PlayerController;
  private readonly cameraController: ThirdPersonCamera;
  private readonly hud: HudOverlay;
  private readonly minimap: Minimap;
  private readonly story:Story;
  private firstPlay=true;
  private incidents:Incidents;
  private wrist=new THREE.Vector3();
  private leftWrist=new THREE.Vector3();
  private response:StreetResponse;
  private health=100;
  private dead=false;
  private safe=new THREE.Vector3(0,1.1,129);
  private pressed=new Set<string>();
  private trainPoint=new THREE.Vector3();

  private loadingFilm=false;
  private composer?: EffectComposer;
  private readonly audio = new GameAudio();
  private paused = true;
  private frame = 0;
  private resolution = 1;
  private budgetTime = 0;
  private bloomEnabled: boolean = CONFIG.postProcessing.bloomEnabledByDefault;

  // Pre-allocated high-speed wind streaks (zero per-frame allocations)
  private readonly windMesh: THREE.InstancedMesh;
  private readonly windMat: THREE.MeshBasicMaterial;
  private readonly windStreaks: WindStreak[] = [];
  private readonly windDummy = new THREE.Object3D();

  private lastTimeMs = performance.now();
  private accumulator = 0;
  private fpsSmoothed = 60;
  private frameMsSmoothed = 16.67;

  // Pre-allocated scratch vectors
  private readonly scratchPlayerPos = new THREE.Vector3();
  private readonly scratchCamPos = new THREE.Vector3();
  private readonly scratchCamDir = new THREE.Vector3();
  private readonly debugSnapshot: DebugSnapshot = {
    fps: 60,
    frameMs: 16.67,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    playerPos: new THREE.Vector3(),
    speed: 0,
    stateLabel: 'IDLE',
    grounded: true,
    swinging: false,
    anchorReady: false,
    bloomEnabled: false,
  };

  private constructor(
    canvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    physics: PhysicsWorld,
    scene: THREE.Scene,
    city: BlockoutCity,
    traffic: AmbientTraffic,
    player: PlayerController,
  ) {
    this.physics = physics;
    this.city = city;
    this.traffic = traffic;
    this.player = player;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    // Refresh the static shadow map only when the sun moves visibly.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    canvas.addEventListener('webglcontextrestored', () => this.renderer.shadowMap.needsUpdate = true);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;

    this.scene = scene;
    // Keep the animated sky. Use a local image only for surface reflections.
    new RGBELoader().load('/materials/city.hdr',map=>{
      map.mapping=THREE.EquirectangularReflectionMapping;
      scene.environment=map;
    },undefined,()=>console.warn('HDR environment unavailable. Using sky lights.'));

    this.input = new InputManager(canvas);
    this.missions=new MissionSystem();
    this.incidents=new Incidents(scene,city.transit,physics);
    this.response=new StreetResponse(scene,physics,traffic.fleet,(amount,reason)=>this.damage(amount,reason));
    player.swinger.trees=city.treeHooks;
    player.swinger.helicopter=this.incidents.patrol.hull.position;
    player.onLand=speed=>{
      const threshold=player.mesh.rival==='Hulk'?53:28;
      if(speed>threshold)this.damage(Math.min(100,Math.round((speed-threshold)*2.32)),'Hard landing');
      if(speed>12){this.audio.cue(132,42,.16);this.cameraController.triggerShake(.087,.18)}
    };

    this.cameraController = new ThirdPersonCamera(
      window.innerWidth / window.innerHeight,
      this.physics,
    );
    this.cameraController.resetToPlayer(this.player);
    this.traffic.drivers.onHorn=(x,z)=>{
      const p=this.scratchPlayerPos,yaw=this.cameraController.getYaw();
      this.audio.horn(Math.hypot(x-p.x,z-p.z,p.y),((x-p.x)*Math.cos(yaw)-(z-p.z)*Math.sin(yaw))/10);
    };
    this.traffic.fleet.onImpact=()=>{
      this.cameraController.triggerShake(.08,.17);
      this.audio.cue(126,32,.42);
    };

    this.player.onSwingEvents(
      () => { this.cameraController.onSwingAttach(); this.audio.cue(1450,120,.18); },
      () => this.cameraController.onSwingRelease(),
    );

    this.hud = new HudOverlay(uiRoot, (index) => {
      if(!this.paused)return;
      cancelAnimationFrame(this.frame);
      this.paused = false;
      this.input.reset();
      this.hud.pause(false);
      this.audio.setMenu(false);
      this.audio.resume();
      const m=this.missions;
      if(index!==undefined || this.firstPlay){
        if(index===undefined || index===-1 || (index===m.unlocked && index===m.checkpoint.index))m.select(m.checkpoint.index,m.checkpoint.phase);
        else if(!m.select(index))m.select(m.checkpoint.index,m.checkpoint.phase);
        this.firstPlay=false;
        this.startScene();
      }else{
        if(m.phase==='roam' && this.player.kit?.name!==roster[this.hud.activeHero].name){
          this.traffic.fleet.drop();
          this.player.carrying=false;
          this.response.cancelPower();
          this.player.wear(roster[this.hud.activeHero].name);
        }
        this.story.resume();
      }
      if(!this.paused && !this.story.active)this.input.requestPointerLock();
      this.lastTimeMs=performance.now();
      this.frame=requestAnimationFrame(this.loop);
    },()=>this.audio.toggle(),this.missions,()=>this.revive());
    this.story=new Story(scene,uiRoot,this.audio,this.missions,()=>{
      this.startScene();
      if(this.missions.phase==='roam' && this.missions.complete){
        this.pause();
        this.hud.finished();
      }
    });
    this.minimap = new Minimap(
      this.hud.minimapCanvas,
      this.city.buildingFootprints,
      this.city.parkFootprints,
    );

    this.input.onPointerLockChange(locked => { if(!locked && !this.story.active && !this.dead) this.pause(); });
    canvas.addEventListener('click',()=>{
      if(!this.paused && !this.story.active && !this.input.isPointerLocked())this.input.requestPointerLock();
    });
    for(const id of ['#skip','#tape','#live'])uiRoot.querySelector(id)!.addEventListener('click',()=>{
      if(!this.paused && !this.story.active)this.input.requestPointerLock();
    });
    window.addEventListener('blur',()=>this.pause());
    window.addEventListener('keydown',e=>{
      if(this.paused || e.repeat) return;
      if(this.dead){if(e.code==='Enter')this.revive();return}
      if(e.code==='KeyN') this.city.weather.next();
      if(e.code==='Escape') this.pause();
      if(this.story.choosing && (e.code==='Digit1'||e.code==='Digit2'))this.story.choose(e.code==='Digit2');
      if(this.story.active){
        if(e.code==='Space' || e.code==='Enter'){
          e.preventDefault();
          this.story.skip();
          if(!this.paused && !this.story.active)this.input.requestPointerLock();
        }
        return;
      }

    });
    this.input.onDebugToggle(() => this.hud.toggleDebug());
    this.input.onBloomToggle(() => {
      if(this.paused) return;
      this.bloomEnabled = !this.bloomEnabled;
      if(!this.composer && this.bloomEnabled && !this.loadingFilm) {
        if(!this.renderer.extensions.has('EXT_color_buffer_float')){
          this.bloomEnabled=false;
          this.hud.say('Graphics','This device needs the standard graphics mode.');
          return;
        }
        this.loadingFilm=true;
        void import('./world/Film').then(({cinematic})=>{
          this.composer=cinematic(this.renderer,this.scene,this.cameraController.camera);
        }).catch(error=>{
          this.bloomEnabled=false;
          console.warn('Cinematic effects unavailable',error);
          this.hud.say('Graphics','Using standard graphics.');
        }).finally(()=>this.loadingFilm=false);
      }
      this.hud.say('Graphics',this.bloomEnabled?'Cinematic · Contact shadows, bloom and SMAA':'Standard');
    });

    // Pre-allocate high-speed wind streaks
    const streakCount = 28;
    const streakGeo = new THREE.BoxGeometry(0.03, 0.03, 1);
    this.windMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.windMesh = new THREE.InstancedMesh(streakGeo, this.windMat, streakCount);
    this.windMesh.frustumCulled = false;
    for (let i = 0; i < streakCount; i++) {
      this.windStreaks.push({
        x: (Math.random() - 0.5) * 16,
        y: (Math.random() - 0.5) * 10,
        z: (Math.random() - 0.5) * 16,
        len: 2.2 + Math.random() * 2.8,
      });
    }
    this.scene.add(this.windMesh);

    window.addEventListener('resize', this.handleResize);
    this.frame=requestAnimationFrame(this.cover);
  }

  public static async start(): Promise<void> {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    const uiRoot = document.getElementById('ui-root');
    if (!canvas || !uiRoot) {
      throw new Error('Missing #game-canvas or #ui-root');
    }

    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();

    // Build static colliders, traffic, and the character before starting the loop.
    const [city, traffic, player] = await Promise.all([
      BlockoutCity.create(scene, physics),
      new AmbientTraffic(scene,physics),
      PlayerController.create(scene, physics, new THREE.Vector3(0, 48.91, 115.4)),
    ]);

    physics.step(CONFIG.physics.fixedTimeStep);
    new Game(canvas, uiRoot, physics, scene, city, traffic, player);
  }

  private readonly cover=(now:number)=>{
    if(!this.paused)return;
    this.frame=requestAnimationFrame(this.cover);
    if(now-this.lastTimeMs<33)return;
    const dt=Math.min(.1,(now-this.lastTimeMs)/1000);
    this.lastTimeMs=now;
    this.player.mesh.root.visible=false;
    this.windMesh.visible=false;
    this.city.weather.update(this.firstPlay?dt:0,this.story.camera.position,this.renderer);

    this.story.render(dt,this.renderer,this.scene,true,this.hud.preview);
  };

  private pause() {
    if(this.paused || this.dead) return;
    this.paused = true;
    cancelAnimationFrame(this.frame);
    if(document.pointerLockElement) document.exitPointerLock();
    this.audio.pause();
    this.audio.setMenu(true);
    this.story.pause();
    this.frame=requestAnimationFrame(this.cover);
    this.input.reset();
    this.hud.pause(true);
  }

  private damage(amount:number,reason:string){
    if(this.dead || this.story.active || this.paused)return;
    if(this.player.evading && reason!=='Hard landing')return;
    if(this.player.mesh.rival==='Captain America' && reason!=='Hard landing')amount=Math.ceil(amount*.55);
    this.health=Math.max(0,this.health-amount);
    this.audio.cue(138,37,.25);
    this.cameraController.triggerShake(.118,.26);
    if(this.health>0)return;
    this.dead=true;
    this.input.reset();
    this.audio.silence();
    if(document.pointerLockElement)document.exitPointerLock();
    this.hud.defeat(reason);
  }
  private revive(){
    if(!this.dead)return;
    this.dead=false;
    this.hud.defeat('');
    this.missions.retry();
    this.startScene(true);
    this.input.requestPointerLock();
  }

  private startScene(respawn=false){
    const m=this.missions;
    this.hud.clearSpeech();
    this.input.reset();
    this.input.reserved=m.action && ['Q','E','F','W'].includes(m.key)?'Key'+m.key:'';
    this.player.wear(m.phase==='roam'?roster[this.hud.activeHero].name:'Skyhook');
    this.player.powerless=m.powerless;
    this.city.weather.storm=m.index===5;
    this.incidents.sceneChanged(m);
    if(m.phase==='intro' || m.phase==='roam' || respawn)this.health=100;
    if(!respawn && m.phase==='roam')this.safe.copy(m.spawn);
    const streetScene=m.index>=2 && m.index<=8;
    this.traffic.drivers.closure=streetScene ? {
      x:(m.spawn.x+m.target.x)/2,z:(m.spawn.z+m.target.z)/2,
      radius:m.index===5?45:m.index===6?23:15
    } : null;
    if(m.phase==='roam' && respawn)this.traffic.drivers.reset();else this.traffic.reset();
    this.response.reset();
    const at=respawn&&m.phase==='roam'?this.safe:m.spawn;
    this.player.reset(false,at);
    this.city.updateDetail(at);
    this.cameraController.resetToPlayer(this.player,m.index===1,streetScene && m.index!==8);
    this.scratchPlayerPos.copy(at);
    this.incidents.show(m,at,0,true);
    this.story.start();
    this.player.mesh.root.visible=!this.story.active;
    if(this.story.active && document.pointerLockElement)document.exitPointerLock();
    this.hud.resetTips();
    this.accumulator=0;
    this.audio.update(0);
  }

  private pixelRatio() {
    const limit = Math.sqrt(2850000/(window.innerWidth*window.innerHeight));
    return Math.min(devicePixelRatio,1.65,limit)*this.resolution;
  }

  private readonly handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h);
    this.composer?.setPixelRatio(this.pixelRatio());
    this.composer?.setSize(w,h);
    this.cameraController.setAspect(w / h);
  };

  private updateWindStreaks(dt: number, speed: number): void {
    const t = THREE.MathUtils.clamp((speed - 22) / 26, 0, 1);
    this.windMat.opacity = t * 0.21;
    this.windMesh.visible = t > 0.02;
    if (!this.windMesh.visible) return;

    this.cameraController.getPosition(this.scratchCamPos);
    this.cameraController.getForwardDirection(this.scratchCamDir);
    const yaw = this.cameraController.getYaw();

    for (let i = 0; i < this.windStreaks.length; i++) {
      const s = this.windStreaks[i];
      s.z += speed * dt * 1.4;
      if (s.z > 8) s.z = -12;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      if(Math.abs(s.x)<1.3 && Math.abs(s.y)<1) s.x += 2.8;
      const wx = this.scratchCamPos.x + s.x * cosY + s.z * sinY;
      const wy = this.scratchCamPos.y + s.y;
      const wz = this.scratchCamPos.z - s.x * sinY + s.z * cosY;

      this.windDummy.position.set(wx, wy, wz);
      this.windDummy.rotation.set(0, yaw, 0);
      this.windDummy.scale.set(1, 1, s.len * (0.6 + t));
      this.windDummy.updateMatrix();
      this.windMesh.setMatrixAt(i, this.windDummy.matrix);
    }
    this.windMesh.instanceMatrix.needsUpdate = true;
  }

  private readonly loop = (nowMs: number): void => {
    if(this.paused) return;
    this.frame = requestAnimationFrame(this.loop);
    const rawDt = Math.max(0, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    const dt = Math.min(rawDt, 0.1);

    this.city.weather.update(dt,this.story.active?this.story.camera.position:this.cameraController.camera.position,this.renderer);
    const mission=this.missions;
    if(this.dead)return;
    if(this.story.active){
      this.player.mesh.root.visible=false;
      this.windMesh.visible=false;
      this.incidents.show(mission,this.scratchPlayerPos,dt,true);
      this.story.render(dt,this.renderer,this.scene);
      return;
    }
    this.player.mesh.root.visible=true;
    if (rawDt > 0.0001) {
      const instantFps = 1 / rawDt;
      this.fpsSmoothed = this.fpsSmoothed * 0.9 + instantFps * 0.1;
      this.frameMsSmoothed = this.frameMsSmoothed * 0.9 + rawDt * 1000 * 0.1;
    }

    // Adjust internal resolution only on sustained pressure. Keep HUD native.
    this.budgetTime += dt;
    if(this.budgetTime>2.5) {
      this.budgetTime = 0;
      const delta = this.frameMsSmoothed>22 ? -.12 : this.frameMsSmoothed<17.4 ? .05 : 0;
      const next = THREE.MathUtils.clamp(this.resolution+delta,.65,1);
      if(next !== this.resolution) {
        this.resolution = next;
        this.handleResize();
      }
    }

    this.cameraController.getPosition(this.scratchCamPos);
    this.cameraController.getForwardDirection(this.scratchCamDir);
    const camYaw = this.cameraController.getYaw();

    // Fixed-timestep physics simulation
    this.accumulator = Math.min(.1, this.accumulator + dt);
    let subSteps = 0;
    this.pressed.clear();
    this.player.swinger.assisted=mission.ally>0;
    const fixedDt = CONFIG.physics.fixedTimeStep;
    while (this.accumulator >= fixedDt && subSteps < CONFIG.physics.maxSubSteps) {
      this.player.inFlood=mission.index===5 && Math.abs(this.scratchPlayerPos.x+90)<11.8 &&
        this.scratchPlayerPos.z< -132 && this.scratchPlayerPos.z> -201 && this.scratchPlayerPos.y<2;
      this.player.tension=this.player.inFlood?mission.tension:0;
      if(mission.index===1){
        this.trainPoint.set(mission.target.x,14.67,-180);
        this.player.anchorTo(this.trainPoint);
      }else this.player.fixedUpdate(
        fixedDt,
        this.input,
        this.scratchCamPos,
        this.scratchCamDir,
        camYaw,
      );
      this.city.transit.step(fixedDt);
      this.traffic.drive(fixedDt,this.scratchPlayerPos);
      for(const key of ['W','J','Q','E','F','C','H','R'])
        if(this.input.wasKeyJustPressed('Key'+key))this.pressed.add('Key'+key);
      if(this.player.kit){
        const power=this.response.power(fixedDt,this.player,this.input.isSwingHeld() || this.input.wasKeyJustPressed('KeyJ'),this.scratchCamPos,this.scratchCamDir);
        if(power==='Smash'){
          this.cameraController.triggerShake(.24,.34);this.audio.cue(114,28,.38);
        }else if(power)this.audio.cue(power==='Shield'?540:power==='Repulsor'?1900:2600,170,.22);
      }
      if(!this.player.kit && this.input.wasKeyJustPressed('KeyY') && !this.player.swinger.hanging && !mission.powerless &&
        !this.player.swinger.canHook(this.scratchPlayerPos))this.hud.say('Skyhook','I need to be under a helicopter, within 145 metres.');
      if(!this.player.kit && this.input.wasKeyJustPressed('KeyJ')&&!mission.powerless && ![2,7,9].includes(mission.index)){
        this.response.shoot(this.scratchPlayerPos,this.scratchCamPos,this.scratchCamDir);
        this.player.throwTime=.26;
        this.audio.cue(1480,180,.16);
      }
      if(!mission.m && this.input.wasKeyJustPressed('KeyT')){
        const line=this.traffic.talk();
        if(line>=0){
          void this.audio.line('kai-city-talk',line);
          this.hud.say(...lines[line] as [string,string]);
        }else if(line===-2){
          this.audio.cue(630,1150,.28);
          this.hud.say('Pepper','Lead Pepper back to Nina.');
        }
      }
      if(!mission.powerless)this.traffic.fleet.interact(fixedDt,this.player,this.input,this.scratchCamDir,camYaw);
      this.input.endFrame();
      this.physics.step(fixedDt);
      this.accumulator -= fixedDt;
      subSteps++;
      if(this.dead)return;
    }

    // Visuals, ambient traffic, camera, and missions
    this.player.updateVisuals(
      dt,
      this.accumulator/fixedDt,
      this.input,
      this.scratchCamPos,
      this.scratchCamDir,
      camYaw,
    );
    this.cameraController.update(dt, this.input, this.player,this.missions.opponent);

    this.player.getPosition(this.scratchPlayerPos);
    const speed = mission.index===1?mission.trainSpeed:this.player.getSpeed();
    const pos=this.scratchPlayerPos;
    if(Math.max(Math.abs(pos.x),Math.abs(pos.z))>boundary || pos.y< -4){
      pos.clampScalar(-boundary+.2,boundary-.2);
      pos.y=Math.max(1.24,pos.y);
      this.player.rigidBody.setTranslation(pos,true);
      this.player.rigidBody.setLinvel({x:0,y:0,z:0},true);
    }
    if(!mission.m && this.player.isGrounded() && !this.response.wanted && speed<12)this.safe.copy(pos);
    this.traffic.update(dt,pos,!mission.m);
    this.city.updateDetail(pos);
    this.response.update(dt,pos,this.player);
    if(this.dead)return;
    this.updateWindStreaks(dt,speed);
    const phase=mission.phase;
    mission.update(dt,pos,this.scratchCamDir,this.pressed,this.input.isKeyDown('KeyM'));
    if(mission.phase!==phase){this.startScene();return}
    if(mission.notice.includes('Retrying this scene')){
      this.startScene(true);this.hud.say('Retry',mission.notice);return;
    }
    if(mission.subtitle){
      const [name,text]=dialogue[mission.index][mission.subtitle][0];
      this.hud.say(name,text);
      void this.audio.line('kai-'+mission.index+'-'+mission.subtitle,0);
    }
    if(mission.damage)this.damage(mission.damage,'Enemy attack');
    if(this.dead)return;
    if(mission.dodge>.499){
      const v=this.player.rigidBody.linvel();
      this.player.rigidBody.setLinvel({x:mission.value%2?12:-12,y:6,z:v.z},true);
    }
    if((mission.hit && mission.index!==3) || (mission.index===5 && this.input.isKeyDown('KeyM')))this.player.throwTime=.28;
    this.player.mesh.getHandWorldPos(this.wrist,1);
    if(mission.index===5)this.player.mesh.getHandWorldPos(this.leftWrist,-1);
    this.incidents.show(mission,pos,dt,false,this.wrist,this.leftWrist);
    const bonus=this.traffic.takeReward();
    mission.score+=bonus;
    const missionStatus=mission.status();
    if(!mission.m){
      missionStatus.objective='';
      missionStatus.target=this.traffic.target;
      if(bonus){missionStatus.message='Pepper is home  ·  +250 XP';missionStatus.hit=true}
    }
    this.audio.update(speed);
    if(missionStatus.hit) this.audio.cue(490,missionStatus.message ? 1470 : 784,.34);

    this.renderer.info.reset();
    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cameraController.camera);
    }

    // Update GTA corner minimap & HUD
    this.minimap.update(
      dt,
      this.scratchPlayerPos,
      camYaw,
      this.traffic,
      missionStatus.target?{x:missionStatus.target.x,z:missionStatus.target.z,color:'#ffc457',pulse:true}:null,
    );

    this.debugSnapshot.fps = this.fpsSmoothed;
    this.debugSnapshot.frameMs = this.frameMsSmoothed;
    this.debugSnapshot.drawCalls = this.renderer.info.render.calls;
    this.debugSnapshot.triangles = this.renderer.info.render.triangles;
    this.debugSnapshot.geometries = this.renderer.info.memory.geometries;
    this.debugSnapshot.playerPos.copy(this.scratchPlayerPos);
    this.debugSnapshot.speed = speed;
    this.debugSnapshot.stateLabel = this.player.getStateLabel();
    this.debugSnapshot.grounded = this.player.isGrounded();
    this.debugSnapshot.swinging = this.player.isSwinging();
    this.debugSnapshot.anchorReady = this.player.isAnchorAvailable();
    this.debugSnapshot.bloomEnabled = this.bloomEnabled && !!this.composer;

    this.hud.update(dt,this.debugSnapshot,missionStatus,this.cameraController.camera,
      this.player.carrying?this.traffic.fleet.hint:this.traffic.hint || this.traffic.fleet.hint,
      this.health,this.response.wanted,this.response.cooldown);
  };
}

Game.start().catch((err) => {
  console.error('Failed to initialize game:', err);
  document.querySelector('.boot')!.textContent = 'Could not load Midtown. Check WebGL 2 and reload.';
});
