import * as T from 'three';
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
  private up=new T.Vector3(0,1,0);
  get wanted(){return this.wantedTime>0}
  constructor(private scene:T.Scene,private physics:PhysicsWorld,private fleet:MotorPool,
    private hurt:(n:number,reason:string)=>void){
    scene.add(this.shards,this.muzzle,...this.officers.map(o=>o.actor.root));
    this.shards.frustumCulled=false;
    this.shards.visible=this.muzzle.visible=false;
    this.reset();
    fleet.hurt=hurt;
    fleet.crime=()=>{this.wantedTime=19;this.hurt(8,'Collision debris')};
  }
  reset(){
    this.wantedTime=0;
    this.officers.forEach(o=>{o.actor.root.position.copy(o.home);o.hurt=o.delay=0});
  }
  shoot(p:T.Vector3,cam:T.Vector3,dir:T.Vector3){
    this.flash=.18;
    this.aim.copy(cam).addScaledVector(dir,60);
    for(const o of this.officers){
      const v=this.path.copy(o.actor.root.position);v.y+=1;
      this.aim.copy(v);
      v.sub(cam);
      if(v.length()<30 && v.normalize().dot(dir)>.985){
        o.hurt=2.5;this.wantedTime=24;this.hurt(9,'Police response');return;
      }
    }
    this.aim.copy(cam).addScaledVector(dir,60);
    const hit=this.physics.castRay(cam,dir,84,true,packCollisionGroups(G.PLAYER,G.WORLD));
    if(!hit || hit.collider.halfExtents().y<4 || Math.abs(hit.normal.y)>.1)return;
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
    if(p.distanceTo(this.aim)>90)return;
    this.age=0;this.origin.copy(this.aim).addScaledVector(hit.normal,.06);
    const scar=new T.Mesh(this.glass,this.crack);
    scar.position.copy(this.origin);scar.scale.set(w/cols*.91,h/rows*.83,1);
    scar.rotation.y=side?0:Math.PI/2;
    this.scene.add(scar);this.scars.push(scar);
    if(this.scars.length>32)this.scene.remove(this.scars.shift()!);
    this.wantedTime=13;
  }
  update(dt:number,p:T.Vector3){
    this.wantedTime-=dt;this.age+=dt;this.flash-=dt;
    this.muzzle.visible=this.flash>0;
    if(this.muzzle.visible){
      this.muzzle.position.lerpVectors(p,this.aim,.5);
      this.path.subVectors(this.aim,p);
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
