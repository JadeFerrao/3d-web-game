import * as THREE from 'three';
import { MotorPool } from './MotorPool';
import { Drivers, nearby } from './Drivers';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { CONFIG } from '../config';

const skin=[0xbd7650,0x884c36,0xefbd95,0xe59865,0x683f32];
const shirts=[0xf4b42c,0x398a81,0xda4945,0x45597e,0xd3c7ad,0xe57f36,0x6c427c,0x7e9d55];
const hair=[0x211a22,0x442820,0xbc7842,0x322829,0xe0ad70,0xaaa7a2];
const ink=0x172230, white=0xf9f1de;
const nina=new THREE.Vector3(-10.25,1.2,121);
const lost=new THREE.Vector3(-10.25,1.2,61);
type Resident={id:number,x:number,z:number,axis:boolean,lane:number,d:number,speed:number,phase:number};

export class AmbientTraffic {
  readonly fleet:MotorPool;
  readonly drivers:Drivers;
  private readonly people:Resident[]=[];
  private readonly ball:THREE.InstancedMesh;
  private readonly block:THREE.InstancedMesh;
  private readonly shade:THREE.InstancedMesh;
  private readonly pointer=new THREE.Mesh(new THREE.OctahedronGeometry(.21),
    new THREE.MeshBasicMaterial({color:0xffb716,toneMapped:false}));
  private readonly temp=new THREE.Object3D();
  private readonly color=new THREE.Color();
  private readonly basis=new THREE.Object3D();
  private readonly dog=lost.clone();
  private time=0;
  private talking=-1;
  private talkTime=0;
  private quest=0;
  private nearest=-1;
  private byDog=false;
  private free=false;
  private reward=0;
  get objective(){
    return ['Meet Nina on the sidewalk · T to talk','Find Pepper by the blue collar · T to call',
      'Take Pepper back to Nina · T to reunite','Pepper is home · Talk to residents with T'][this.quest];
  }
  get target(){return !this.free || this.quest===0 || this.quest===3?null:this.quest===1?lost:nina}
  get hint(){
    if(this.free && this.byDog && this.quest===1)return 'T  Call Pepper';
    if(this.quest===2 && this.nearest===0 && this.dog.distanceTo(nina)>6)return 'Wait for Pepper to catch up';
    if(this.nearest>=0)return this.nearest===0 && this.free?'T  Talk to Nina':'T  Talk';
    return '';
  }
  constructor(scene:THREE.Scene,physics:PhysicsWorld){
    this.fleet=new MotorPool(scene,physics,CONFIG.traffic.vehicleCount);
    this.drivers=new Drivers(this.fleet);
    const mat=new THREE.MeshStandardMaterial({roughness:.85});
    this.ball=new THREE.InstancedMesh(new THREE.SphereGeometry(1,9,7),mat,5200);
    this.block=new THREE.InstancedMesh(new THREE.BoxGeometry(2,2,2),mat,4200);
    this.shade=new THREE.InstancedMesh(new THREE.CircleGeometry(1,12).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({transparent:true,opacity:.42,depthWrite:false}),300);
    for(const mesh of [this.ball,this.block,this.shade]){
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.receiveShadow=true;
      scene.add(mesh);
    }
    this.pointer.visible=false;
    scene.add(this.pointer);
    for(let i=0;i<CONFIG.traffic.pedestrianCount;i++){
      const axis=i<46 || i%2===0;
      const lane=i<46?0:((Math.floor(i/2)%5)-2)*90;
      const offset=lane+(i%4<2?-1:1)*(10.05+(i*17%23)*.125);
      const d=i===0?nina.z:((i*137.51+223)%520)-260;
      this.people.push({id:i,x:axis?offset:d,z:axis?d:offset,axis,lane:offset,d,
        speed:i===0?0:(i%3?-1:1)*(1.14+i%7*.155),phase:i*4.52});
    }
    this.people[0].x=nina.x;
    this.update(0,new THREE.Vector3(0,49,115),false);
  }
  reset(){
    this.drivers.reset();
    this.quest=this.reward=this.talkTime=0;
    this.nearest=this.talking=-1;
    this.dog.copy(lost);
  }
  takeReward(){const amount=this.reward;this.reward=0;return amount}
  talk(){
    if(this.free && this.quest===1 && this.byDog){
      this.quest=2;
      return -2;
    }
    if(this.nearest<0)return -1;
    this.talking=this.nearest;
    this.talkTime=4.8;
    if(this.talking===0 && this.free){
      if(this.quest===2 && this.dog.distanceTo(nina)>6)return -1;
      if(this.quest===2){this.quest=3;this.reward=250;return 1}
      if(this.quest===3)return 2;
      this.quest=1;return 0;
    }
    return 3+this.nearest%6;
  }
  getVehicleCount(){return this.drivers.cars.length}
  getVehicleXZ(index:number,out:{x:number;z:number}){
    const p=this.fleet.position(index);
    out.x=p.x;out.z=p.z;
  }
  drive(dt:number,player:THREE.Vector3){this.drivers.step(dt,this.people,player)}

  // One matrix palette per shape, shared by the crowd, animals and birds.
  private part(mesh:THREE.InstancedMesh,color:number,x:number,y:number,z:number,w:number,h:number,d:number,rx=0,rz=0){
    const o=this.temp;
    o.position.set(x,y,z);
    o.scale.set(w,h,d);
    o.rotation.set(rx,0,rz);
    o.updateMatrix();
    o.matrix.premultiply(this.basis.matrix);
    mesh.setColorAt(mesh.count,this.color.setHex(color));
    mesh.setMatrixAt(mesh.count++,o.matrix);
  }
  private origin(x:number,y:number,z:number,yaw:number,scale=1){
    this.basis.position.set(x,y,z);
    this.basis.rotation.y=yaw;
    this.basis.scale.setScalar(scale);
    this.basis.updateMatrix();
  }
  private resident(p:Resident,player:THREE.Vector3,dt:number){
    const {id,axis,speed}=p;
    const chatting=this.talkTime>0 && id===this.talking;
    const crossing=Math.abs(p.d-90*Math.round(p.d/90))<9;
    const walking=!!speed && !chatting && (crossing || Math.sin(this.time*.49+id)<.84);
    if(walking){
      p.d+=dt*speed;
      if(Math.abs(p.d)>266)p.d=-Math.sign(p.d)*265;
      if(axis)p.z=p.d;else p.x=p.d;
      p.phase+=dt*Math.abs(speed)*4.7;
    }
    if(id){
      p.x=nearby(axis?p.lane:p.d,player.x);
      p.z=nearby(axis?p.d:p.lane,player.z);
    }
    const dx=player.x-p.x,dz=player.z-p.z;
    const range=dx*dx+dz*dz;
    const site=this.drivers.closure;
    if(range>105**2 || (site && Math.abs(site.x-p.x)<site.radius && Math.abs(site.z-p.z)<site.radius))return;
    const near=range<25**2;
    const yaw=chatting || !speed ? Math.atan2(dx,dz):axis?(speed>0?0:Math.PI):Math.sign(speed)*Math.PI/2;
    this.origin(p.x,crossing?.196:.372,p.z,yaw,.93+(id%6)*.023);
    const b=this.ball,r=this.block;
    const pace=walking?Math.sin(p.phase):0;
    const bounce=Math.abs(pace)*.037;
    const body=skin[id%5],coat=shirts[id%8],cap=hair[id%6],pants=id%3?ink:0x4b6074;
    this.part(this.shade,0x101924,0,0,0,.38,1,.27);
    this.part(b,coat,0,1.12+bounce,0,.225,.354,.149);
    this.part(b,coat,0,.956+bounce,0,.195,.154,.137);
    if(near){
      this.part(b,white,0,1.353+bounce,.046,.134,.065,.106);
      this.part(r,ink,0,1.14+bounce,.145,.005,.214,.004);
      this.part(b,body,0,1.546+bounce,.15,.017,.031,.02);
      if(id%5===1)this.part(b,cap,0,1.468+bounce,.078,.106,.059,.058);
      if(id%3===0)this.part(b,cap,0,1.566+bounce,-.096,.149,.169,.116);
    }
    this.part(b,body,0,1.563+bounce,.013,.135,.174,.145);
    this.part(b,cap,0,1.66+bounce,-.016,.153,.117,.16);
    if(id%3===0)this.part(b,cap,0,1.685+bounce,-.158,.101,.113,.084);
    if(id%3===1)this.part(r,coat,0,1.676+bounce,.122,.14,.023,.129);
    this.part(r,body,0,1.406+bounce,0,.071,.075,.074);
    if(id%2===0)this.part(b,0x85402c,0,1.147+bounce,-.141,.175,.257,.113);
    for(const s of [-1,1]){
      const swing=pace*s;
      const bend=walking?Math.max(0,Math.cos(p.phase)*s):0;
      const hip=.43*swing+.24*bend,shin=.43*swing-.55*bend;
      const knee=.87+bounce-.404*Math.cos(hip),kz=.404*Math.sin(hip);
      const heel=knee-.398*Math.cos(shin),hz=kz+.398*Math.sin(shin);
      this.part(b,pants,s*.097,.87+bounce-.202*Math.cos(hip),kz*.5,.099,.253,.101,-hip);
      this.part(b,pants,s*.097,(heel+knee)/2,(hz+kz)/2,.078,.244,.084,-shin);
      this.part(b,white,s*.097,heel,.054+hz,.085,.061,.151);
      if(near){
        this.part(b,ink,s*.097,heel-.041,.054+hz,.087,.024,.149);
        this.part(b,body,s*.129,1.554+bounce,.014,.022,.037,.024);
        this.part(b,white,s*.054,1.581+bounce,.141,.028,.015,.012);
        this.part(r,cap,s*.055,1.607+bounce,.14,.032,.005,.007,0,-s*.09);
        this.part(b,coat,s*.202,1.305+bounce,.003,.09,.101,.102);
        if(id%5===2)this.part(r,ink,s*.056,1.581+bounce,.157,.046,.025,.005);
      }
      const gesture=chatting && s===1? .6+Math.sin(this.time*9)*.26:0;
      this.part(b,coat,s*.225,1.142+bounce,-swing*.09,.08,.24,.086,.46*swing,s*.14);
      this.part(b,body,s*.26,.901+bounce+gesture*.22,.035-swing*.197+gesture*.17,.061,.173,.066,.48*swing-.3-gesture);
      this.part(b,ink,s*.054,1.581+bounce,.15,.011,.013,.006);
      if(id%4===0)this.part(r,white,s*.116,1.205+bounce,.121,.022,.2,.014,0,s*.09);
    }
    this.part(r,0x833733,0,1.495+bounce,.146,.032,chatting?.01+.007*Math.sin(this.time*24):.005,.006);
  }

  private pet(i:number,x:number,z:number,yaw:number,walk:boolean){
    this.origin(x,.375,z,yaw,i%2?.64:1);
    const fur=i===0?0xaf5824:[0x544238,0xd2904e,0xe5d9ba,0x392f34][i%4];
    const b=this.ball,t=this.time*9+i;
    this.part(this.shade,ink,0,0,0,.27,1,.48);
    this.part(b,fur,0,.4,0,.165,.184,.367);
    this.part(b,i===0?0x078eff:0xc72a18,0,.49,.243,.168,.103,.131);
    this.part(b,fur,0,.624,.301,.168,.165,.165);
    this.part(b,white,0,.585,.421,.113,.082,.112);
    this.part(b,ink,0,.608,.516,.049,.037,.033);
    this.part(b,fur,0,.521,-.369,.043,.228,.044,-.8,.36*Math.sin(t));
    for(const s of [-1,1]){
      this.part(b,ink,s*.076,.67,.436,.022,.026,.019);
      this.part(b,0x402b23,s*.144,i%2?.776:.617,.273,.057,.133,.09,0,s*.16);
      for(const f of [-1,1]){
        const a=walk?s*f*.62*Math.sin(t):0;
        this.part(b,fur,s*.091,.187,f*.193-a*.158,.056,.194,.06,a);
      }
    }
  }

  update(dt:number,player:THREE.Vector3,free:boolean){
    this.fleet.render();
    this.time+=dt;this.talkTime-=dt;this.free=free;
    this.block.count=this.ball.count=this.shade.count=0;
    this.nearest=-1;
    let best=5.2;
    for(const p of this.people){
      this.resident(p,player,dt);
      const dist=Math.hypot(p.x-player.x,p.z-player.z,player.y-1.2);
      if(dist<best && (this.nearest!==0 || !free)){best=dist;this.nearest=p.id}
    }
    this.byDog=this.dog.distanceTo(player)<5;
    if(this.quest>=2){
      const dest=this.quest===2?player:nina;
      const delta=Math.sign(dest.z-this.dog.z);
      if(Math.abs(this.dog.z-dest.z)>1)this.dog.z+=dt*delta*13;
    }
    this.pet(0,this.dog.x,this.dog.z,player.z<this.dog.z?Math.PI:0,
      this.quest===2 && Math.abs(this.dog.z-player.z)>1);
    for(let i=1;i<=56;i++){
      const lane=i<16?0:((i%5)-2)*90;
      const x=nearby(lane+(i%2?1:-1)*10.32,player.x);
      const phase=i*1.3+this.time*.1;
      const z=nearby(((i*7)%6-3)*90+45+27*Math.sin(phase),player.z);
      const area=this.drivers.closure;
      if(area && Math.abs(area.x-x)<area.radius && Math.abs(area.z-z)<area.radius)continue;
      if((x-player.x)**2+(z-player.z)**2<8100)this.pet(i,x,z,Math.cos(phase)<0?Math.PI:0,true);
    }
    for(let i=0;i<68;i++){
      const a=this.time*.18+i*.51;
      const x=nearby((i%3-1)*90+9*Math.sin(a),player.x);
      const z=nearby(((this.time*6+i*57)%540)-270,player.z);
      this.origin(x,33+i%8*7+4*Math.cos(a),z,.23*Math.cos(a));
      this.part(this.ball,ink,0,0,0,.093,.082,.236);
      for(const s of [-1,1])this.part(this.block,0x515969,s*.243,0,0,.246,.019,.094,0,s*Math.sin(7*this.time+i)*.63);
    }
    for(const mesh of [this.block,this.ball,this.shade]){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
    this.pointer.visible=!!this.target;
    if(this.target){
      this.pointer.position.copy(this.target);
      this.pointer.position.y=2.73+.13*Math.sin(4*this.time);
      this.pointer.rotation.y=this.time*2;
    }
  }
}
