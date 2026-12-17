import * as THREE from 'three';
import { CharacterMesh } from '../player/CharacterMesh';

function pulse(){
  const mesh=new THREE.Mesh(new THREE.RingGeometry(.937,1,96),
    new THREE.MeshBasicMaterial({color:0xff2f25,side:THREE.DoubleSide,toneMapped:false,transparent:true,opacity:.87}));
  mesh.rotation.x=-Math.PI/2;
  return mesh;
}
export class Duel {
  private readonly foes=[new CharacterMesh(false,'Vesper'),new CharacterMesh(false,'Rook')];
  private readonly waves=[pulse(),pulse()];
  private readonly coils=new THREE.Mesh(new THREE.TorusKnotGeometry(.52,.02,74,6,2,5),
    new THREE.MeshBasicMaterial({color:0xfff8dc}));
  private readonly shot=new THREE.Mesh(new THREE.CylinderGeometry(.04,.015,1,7),
    new THREE.MeshBasicMaterial({color:0xffffff}));
  private readonly aura=new THREE.Mesh(new THREE.SphereGeometry(1,18,12),
    new THREE.MeshBasicMaterial({color:0xff4129,transparent:true,opacity:.17,wireframe:true}));
  private readonly dir=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  private group=new THREE.Group();
  private health=3;
  private hits=0;
  private elapsed=0;
  private fired=false;
  private shotTime=0;
  private crossed=[false,false];
  private engaged=false;
  objective='';
  progress='';
  message='';
  won=false;
  hurt=false;
  pulsed=false;
  hit=false;
  constructor(scene:THREE.Scene){
    this.group.add(...this.foes.map(f=>f.root),...this.waves,this.shot,this.coils,this.aura);
    scene.add(this.group);
    this.reset();
  }
  reset(){
    this.group.visible=this.engaged=this.won=this.fired=false;
    this.hits=this.elapsed=this.shotTime=0;
    this.health=3;
    this.crossed.fill(false);
  }
  update(dt:number,pos:THREE.Vector3,center:THREE.Vector3,rook:boolean,fire:boolean){
    const foe=this.foes[Number(rook)],max=rook?4:3;
    this.group.visible=true;
    this.message='';
    this.pulsed=this.hit=this.hurt=false;
    this.foes[Number(!rook)].root.visible=false;
    const delta=this.dir.subVectors(pos,center);
    const range=Math.hypot(delta.x,delta.z);
    if(range>17 || Math.abs(delta.y)>9){
      this.engaged=false;
      this.elapsed=0;
      this.fired=false;
      this.crossed.fill(false);
    }else if(range<15 && Math.abs(delta.y)<4)this.engaged=true;
    const cycle=rook?4.85:4.1;
    if(this.engaged)this.elapsed+=dt;
    if(this.elapsed>=cycle){
      this.elapsed-=cycle;
      this.crossed.fill(false);
      this.fired=false;
    }
    this.shotTime-=dt;
    const vulnerable=this.engaged && this.elapsed>cycle-1.83;
    const ground=center.y-.9;
    foe.root.visible=true;
    foe.root.position.copy(center);
    foe.root.position.y=ground+(rook?0:.55+.22*Math.cos(3*this.elapsed));
    foe.root.rotation.y=Math.atan2(delta.x,delta.z);
    foe.pose(this.elapsed,!vulnerable);
    foe.root.rotation.x=this.shotTime>0?-.31:0;
    this.aura.position.copy(center);
    this.aura.position.y+=rook?.22:.64;
    this.aura.visible=!vulnerable;
    this.aura.scale.setScalar(1.35+.12*Math.sin(this.elapsed*9));
    for(let i=0;i<2;i++){
      const wave=this.waves[i];
      const r=(this.elapsed-1-i*.86)*10;
      wave.visible=this.engaged && (!i || rook) && r>0 && r<15;
      if(!wave.visible)continue;
      if(r<=dt*10)this.pulsed=true;
      wave.position.set(center.x,ground+.16,center.z);
      wave.scale.setScalar(r);
      if(!this.crossed[i] && r>=range-.38){
        this.crossed[i]=true;
        if(Math.abs(delta.y)<.85 && r<range+1.4){
          this.health--;this.hurt=true;
          this.message='Pulse hit · Jump over the red wave';
        }
      }
    }
    if(this.health<=0){
      this.reset();
      this.message='Suit rebooted · Fight restarted';
      return;
    }
    if(fire && delta.length()<15 && vulnerable && !this.fired){
      this.fired=this.hit=true;
      this.hits++;
      this.shotTime=.31;
      this.won=this.hits>=max;
      this.message=rook?'Armor cracked':'Flight pack bound';
    }
    this.coils.visible=this.hits>0;
    this.coils.position.copy(this.aura.position);
    this.coils.rotation.y=this.elapsed;
    this.coils.scale.setScalar(.65+this.hits*.12);
    this.shot.visible=this.shotTime>0;
    if(this.shot.visible){
      delta.subVectors(this.aura.position,pos);
      this.shot.position.copy(pos).addScaledVector(delta,.5);
      this.shot.scale.y=delta.length();
      this.shot.quaternion.setFromUnitVectors(this.up,delta.normalize());
    }
    this.objective=!this.engaged || center.distanceTo(pos)>15?
      (rook?'Climb the east tower to face Rook':'Find Vesper on Sixth at street level'):
      vulnerable?(this.fired?'Get ready for the next pulse':'J  ·  Web strike now!'):
      this.elapsed<1?'Charging · Get ready to jump':rook?'Space · Dodge both pulses':'Space · Jump over the pulse';
    this.progress='♥'.repeat(this.health)+'   '+this.hits+' / '+max;
  }
}
