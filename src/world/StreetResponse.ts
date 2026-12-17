import * as T from 'three';
import type {PlayerController} from '../player/PlayerController';
import {CharacterMesh} from '../player/CharacterMesh';
import {CollisionGroup as G,packCollisionGroups,PhysicsWorld} from '../physics/PhysicsWorld';
import {MotorPool} from './MotorPool';

function fracture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const g=canvas.getContext('2d')!;
  g.translate(128,128);
  g.lineJoin='bevel';
  const spokes=19;
  const radius=Array.from({length:spokes},()=>31+Math.random()*35);
  const edge=(i:number,r:number)=>[Math.cos(i*2*Math.PI/spokes)*r,Math.sin(i*2*Math.PI/spokes)*r] as const;
  for(let i=0;i<spokes;i++){
    const j=(i+1)%spokes;
    const a=edge(i,radius[i]),b=edge(j,radius[j]);
    g.beginPath();g.moveTo(...a);g.lineTo(...edge(i+.28,92+Math.random()*35));g.lineTo(...b);
    g.fillStyle=i%2?'#8fbeda88':'#d3edff44';g.fill();
    g.lineWidth=1.6;g.strokeStyle='#d5edffce';g.stroke();
  }
  g.beginPath();
  for(let i=0;i<spokes;i++)g.lineTo(...edge(i,radius[i]));
  g.closePath();g.fillStyle='#0a1723';g.fill();g.stroke();
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide});
}

export class StreetResponse {
  private officers=[0,1].map(i=>({actor:new CharacterMesh(true,i?'Sergeant':'Officer'),hurt:0,delay:0,home:new T.Vector3(9.85,.36,122+i*5)}));
  private scars:T.Mesh[]=[];
  private shards=new T.InstancedMesh(new T.TetrahedronGeometry(.15),new T.MeshStandardMaterial({
    color:0xaff0ff,metalness:.25,transparent:true,opacity:.86}),52);
  private age=4;
  private origin=new T.Vector3();
  private vel=new T.Vector3();
  private dummy=new T.Object3D();
  private aim=new T.Vector3();
  private path=new T.Vector3();
  private wave={active:false,anchorPoint:new T.Vector3(),ropeTension:0,bankAngle:0,previewAnchorAvailable:false};
  private wantedTime=0;
  private glass=new T.PlaneGeometry();
  private crack=fracture();
  private muzzle=new T.Mesh(new T.CylinderGeometry(.021,.022,1,6),new T.MeshBasicMaterial({color:0xedffff}));
  private flash=0;
  private reload=0;
  private slam=false;
  private windup=0;
  private travel=0;
  private returning=false;
  private shieldDir=new T.Vector3();
  private next=new T.Vector3();
  private shield?:T.Object3D;
  private heldShield?:T.Object3D;
  private start=new T.Vector3();
  private finish=new T.Vector3();
  private hand=new T.Vector3();
  private ring=new T.Mesh(new T.RingGeometry(.87,1,48),new T.MeshBasicMaterial({
    color:0xc3d48f,transparent:true,depthWrite:false,side:T.DoubleSide
  }));
  private pulse=0;
  private bolt=new T.Line(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(new Float32Array(39),3)),
    new T.LineBasicMaterial({color:0x78cfff,toneMapped:false}));
  private stun=false;
  get cooldown(){return this.reload}
  private up=new T.Vector3(0,1,0);
  get wanted(){return this.wantedTime>0}
  constructor(private scene:T.Scene,private physics:PhysicsWorld,private fleet:MotorPool,
    private hurt:(n:number,reason:string)=>void){
    this.ring.rotation.x=-Math.PI/2;
    this.ring.visible=this.bolt.visible=false;
    this.bolt.frustumCulled=false;
    scene.add(this.ring,this.bolt,this.shards,this.muzzle,...this.officers.map(o=>o.actor.root));
    this.shards.frustumCulled=false;
    this.shards.visible=this.muzzle.visible=false;
    this.reset();
    fleet.hurt=hurt;
    fleet.crime=()=>{this.wantedTime=19;this.hurt(8,'Collision debris')};
  }
  cancelPower(){
    if(this.shield)this.shield.visible=false;
    if(this.heldShield)this.heldShield.visible=true;
    this.heldShield=undefined;
    this.slam=this.stun=this.ring.visible=this.bolt.visible=this.muzzle.visible=false;
    this.reload=this.flash=this.pulse=this.windup=0;
  }
  reset(){
    this.cancelPower();
    this.wantedTime=0;
    this.officers.forEach(o=>{o.actor.root.position.copy(o.home);o.hurt=o.delay=0});
  }
  power(dt:number,player:PlayerController,trigger:boolean,cam:T.Vector3,dir:T.Vector3){
    const kit=player.kit;
    if(!kit)return;
    const p=player.getPosition(this.originPower);
    this.reload=Math.max(0,this.reload-dt);
    if(this.heldShield && this.shield)this.moveShield(dt,p);
    if(this.slam && !player.isGrounded()){
      const v=player.rigidBody.linvel();
      player.rigidBody.setLinvel({x:v.x,y:-45,z:v.z},true);
      return;
    }
    if(!this.slam && (!trigger || this.reload || player.carrying || this.heldShield))return;
    player.throwTime=.34;
    if(kit.attack==='Smash'){
      if(!this.slam){
        this.windup=player.isGrounded()?.23:0;
        this.slam=true;
        return;
      }
      if((this.windup-=dt)>0)return;
      player.throwTime=0;
    }
    this.reload=kit.cooldown;
    player.mesh.getHandWorldPos(this.hand,1);
    if(kit.attack==='Smash'){
      this.slam=false;
      this.pulse=.56;
      this.ring.position.copy(p);this.ring.position.y-=.67;
      this.fleet.shockwave(p);
      for(const o of this.officers)if(o.actor.root.position.distanceTo(p)<11){
        o.hurt=3;this.wantedTime=24;this.hurt(12,'Officer struck');
      }
    }else{
      if(kit.attack==='Shield'){
        this.heldShield=player.mesh.root.getObjectByName('shield')!;
        if(!this.shield){
          this.shield=this.heldShield.clone();
          this.scene.add(this.shield);
        }
        this.heldShield.visible=false;
        this.shield.visible=true;
        this.heldShield.getWorldPosition(this.start);
        this.shield.position.copy(this.start);
        this.finish.copy(cam).addScaledVector(dir,32);
        this.returning=false;this.travel=0;
      }else this.shoot(p,cam,dir,kit.attack);
    }
    return kit.attack;
  }
  // Sweep the outbound path each physics tick so a moving vehicle can intercept it.
  private moveShield(dt:number,p:T.Vector3){
    const disk=this.shield!,mount=this.heldShield!;
    this.travel+=dt;
    if(!this.returning){
      const t=Math.min(1,this.travel/.53);
      this.next.lerpVectors(this.start,this.finish,t);
      this.next.y+=Math.sin(Math.PI*t)*.37;
      const delta=this.shieldDir.subVectors(this.next,disk.position);
      const d=delta.length();
      if(d>.001 && this.shoot(p,disk.position,delta.normalize(),'Shield',d+.08)){
        disk.position.copy(this.aim);this.returning=true;
      }else{
        disk.position.copy(this.next);
        this.returning=t>=1;
      }
    }else{
      mount.getWorldPosition(this.hand);
      const delta=this.shieldDir.subVectors(this.hand,disk.position);
      if(delta.length()<=dt*68 || this.travel>1.5){
        mount.visible=true;disk.visible=false;this.heldShield=undefined;
      }else disk.position.addScaledVector(delta.normalize(),dt*68);
    }
    disk.rotation.set(1.08,.36*Math.cos(this.travel*7),this.travel*32);
  }
  private originPower=new T.Vector3();
  shoot(p:T.Vector3,cam:T.Vector3,dir:T.Vector3,kind='Web',segment=0){
    this.stun=kind==='Widow’s Bite';
    const shield=kind==='Shield';
    const range=this.stun?20:shield?segment:84;
    this.flash=shield?0:this.stun?.25:.16;
    this.muzzle.material.color.setHex(kind==='Web'?0xedffff:0x61dfff);
    const hit=this.physics.castRay(cam,dir,range,true,packCollisionGroups(G.PLAYER,kind==='Web'?G.WORLD:G.WORLD|G.PROP));
    this.aim.copy(cam).addScaledVector(dir,hit?.distance??range);
    for(const o of this.officers){
      const v=this.path.copy(o.actor.root.position);v.y+=1;
      v.sub(cam);
      const along=v.dot(dir);
      const intersects=shield ? v.lengthSq()-along*along<.76**2 : along>0 && along*along>v.lengthSq()*.992;
      if(intersects && along>0 && along<Math.min(hit?.distance??range,30)){
        this.aim.copy(o.actor.root.position);this.aim.y+=1;
        o.hurt=this.stun?6:2.5;this.wantedTime=24;this.hurt(9,'Police response');return true;
      }
    }
    if(!hit || this.stun)return false;
    if(!hit.collider.parent()?.isFixed()){
      this.fleet.strike(hit.collider.handle,dir);return true;
    }
    if(hit.collider.halfExtents().y<4 || Math.abs(hit.normal.y)>.1)return true;
    this.aim.copy(hit.point);
    const ext=hit.collider.halfExtents(),c=hit.collider.translation();
    const side=Math.abs(hit.normal.z)>.5;
    const w=(side?ext.x:ext.z)*2;
    const h=ext.y*2;
    const seed=T.MathUtils.euclideanModulo(c.x*.0423+c.z*.137,1);
    const cols=Math.round(w/(seed>.67?1.87:seed<.37?3.29:2.73)),rows=Math.round(h/(seed<.37?3.58:3.87));
    const offset=side?c.x:c.z;
    const center=offset-w*.5+(Math.floor(((side?hit.point.x:hit.point.z)-offset+w*.5)*cols/w)+.5)*w/cols;
    const y=(Math.floor((hit.point.y-.36)*rows/h)+.5)*h/rows+.36;
    if(side)this.aim.x=center;else this.aim.z=center;
    this.aim.y=y;
    if(p.distanceTo(this.aim)>90)return true;
    this.age=0;this.origin.copy(this.aim).addScaledVector(hit.normal,.06);
    const scar=new T.Mesh(this.glass,this.crack);
    scar.position.copy(this.origin);scar.scale.set(w/cols*.91,h/rows*.83,1);
    scar.rotation.y=side?0:Math.PI/2;
    this.scene.add(scar);this.scars.push(scar);
    if(this.scars.length>32)this.scene.remove(this.scars.shift()!);
    this.wantedTime=13;
    if(shield)this.aim.copy(hit.point);
    return true;
  }
  update(dt:number,p:T.Vector3,player:PlayerController){
    this.wantedTime-=dt;this.age+=dt;this.flash-=dt;
    if(this.flash>0 && player.kit)player.mesh.getHandWorldPos(this.hand,1);
    player.mesh.smash=Math.max(0,Math.min(1,this.pulse*3));
    this.pulse-=dt;
    this.ring.visible=this.pulse>0;
    if(this.ring.visible){
      this.ring.scale.setScalar(1+(.56-this.pulse)*20);
      this.ring.material.opacity=this.pulse*1.5;
    }
    const source=this.reload?this.hand:p;
    this.bolt.visible=this.flash>0 && this.stun;
    if(this.bolt.visible){
      const attr=this.bolt.geometry.attributes.position;
      for(let i=0;i<=12;i++){
        this.path.lerpVectors(source,this.aim,i/12);
        const amp=i===0||i===12?0:.52;
        attr.setXYZ(i,this.path.x+(Math.random()-.5)*amp,this.path.y+(Math.random()-.5)*amp,this.path.z);
      }
      attr.needsUpdate=true;
    }
    this.muzzle.visible=this.flash>0 && !this.stun;
    if(this.muzzle.visible){
      this.muzzle.position.lerpVectors(source,this.aim,.5);
      this.path.subVectors(this.aim,source);
      this.muzzle.scale.y=this.path.length();
      this.muzzle.quaternion.setFromUnitVectors(this.up,this.path.normalize());
    }
    this.shards.visible=this.age<2.4;
    if(this.shards.visible){
      const t=this.age;
      for(let i=0;i<this.shards.count;i++){
        const k=i*2.399;
        this.dummy.position.copy(this.origin).add(this.path.set(Math.sin(k)*5*t,8*t*Math.cos(i)-14*t*t,Math.cos(k)*6*t));
        this.dummy.rotation.set(i+t*8,k+t*6,k);
        this.dummy.scale.set(.36,(i%6)*.35+.33,.2);
        this.dummy.updateMatrix();this.shards.setMatrixAt(i,this.dummy.matrix);
      }
      this.shards.instanceMatrix.needsUpdate=true;
    }
    for(const [i,o] of this.officers.entries()){
      const root=o.actor.root,loc=root.position;
      o.delay-=dt;o.hurt-=dt;
      if(this.wanted && loc.distanceTo(p)>65 && p.y<3){
        loc.set(Math.round(p.x/90)*90+10,.36,p.z-13-i*5);
      }
      root.visible=loc.distanceToSquared(p)<85**2;
      if(!root.visible)continue;
      if(o.hurt<=0 && this.fleet.projectileAt(loc)){
        o.hurt=4;this.wantedTime=24;this.hurt(12,'Officer struck');
      }
      const chase=this.wanted&&p.y<4;
      this.vel.subVectors(chase?p:o.home,loc);this.vel.y=0;
      const d=this.vel.length();
      const move=d>(chase?1.55:.25)&&o.hurt<0;
      if(move){
        this.vel.normalize().multiplyScalar(chase?6:2);
        loc.addScaledVector(this.vel,dt);loc.y=Math.min(Math.abs(loc.x%90),Math.abs(loc.z%90))<9?.2:.36;
      }else this.vel.setScalar(0);
      if(chase && d<1.9 && o.hurt<=0 && o.delay<0 && p.y<2.6){
        o.delay=1.45;this.hurt(11,'Police pursuit');
      }
      root.rotation.x=o.hurt>0?-1.27:0;
      root.rotation.y=Math.atan2(p.x-loc.x,p.z-loc.z);
      o.actor.update(dt,move?'walk':'idle',this.vel,this.wave,1,false,o.delay-1.17);
    }
  }
}
