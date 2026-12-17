import RAPIER from '@dimforge/rapier3d-compat';
import {PhysicsWorld,CollisionGroup as G,packCollisionGroups} from '../physics/PhysicsWorld';
import {schoolBus} from '../world/SchoolBus';
import * as T from 'three';
import {nearby} from '../world/Drivers';
import {location} from './Locations';
import {Cast} from './Cast';
import {MissionSystem} from '../ui/MissionSystem';
import {Transit} from '../world/Transit';

const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,18,12);
function piece(parent:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number,round=false){
  const m=new T.Mesh(round?ball:cube,new T.MeshStandardMaterial({color:c,roughness:.4}));
  parent.add(m);m.position.set(x,y,z);m.scale.set(w,h,d);return m;
}
export function helicopter(){
  const hull=new T.Group(),rotor=new T.Group();
  piece(hull,0xe8e9dc,0,0,0,1.32,1.3,2.42,true);
  piece(hull,0x152f40,0,.19,1.03,1.25,1.07,1.63,true);
  piece(hull,0xd63824,0,-.71,0,1.21,.58,2.14,true);
  piece(hull,0xdd4529,0,.2,-3.34,.54,.62,4.6).rotation.x=.15;
  piece(hull,0xeeeeec,0,1.04,-5.42,.22,2.12,1.03).rotation.x=-.24;
  piece(hull,0x17242e,0,1.28,0,.22,.87,.22);
  piece(hull,0xffffff,0,.3,2.46,.091,1.49,.134).rotation.x=-.17;
  for(const side of [-1,1]){
    piece(hull,0x172632,1.04*side,-1.65,0,.133,.135,4.24);
    for(const z of [-.99,.99])piece(hull,0x263844,.89*side,-1.28,z,.088,.76,.104).rotation.z=side*.48;
    piece(hull,0xdf3123,1.327*side,.05,-.41,.04,.23,.92);
    piece(hull,0xdf3123,1.327*side,.05,-.41,.05,.91,.23);
  }
  piece(rotor,0x16202a,0,0,0,10.5,.06,.19);
  piece(rotor,0x16202a,0,0,0,.19,.06,10.5);
  hull.add(rotor);rotor.position.y=1.65;
  return {hull,rotor};
}
function bus(){
  const group=new T.Group();
  const model=new T.Mesh(schoolBus(),new T.MeshStandardMaterial({vertexColors:true,roughness:.35}));
  model.position.y=1.48;group.add(model);return group;
}
export class Incidents {
  readonly patrol=helicopter();
  private med=helicopter();
  private driver=new Cast();
  private set=new T.Group();
  private bus=bus();
  private foam=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xd1e3dd,transparent:true,opacity:.58,depthWrite:false}),128);
  private flood=new T.Mesh(new T.PlaneGeometry(23.6,72,38,103).rotateX(-Math.PI/2),
    new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.23,metalness:.12,transparent:true,opacity:.93}));
  private tint=new T.Color();
  private water=new T.Mesh(new T.PlaneGeometry(31,120,20,72),new T.MeshStandardMaterial({
    color:0x167d99,metalness:.31,roughness:.22,transparent:true,opacity:.79,side:T.DoubleSide
  }));
  private copies=[new Cast().get('Mirage'),new Cast().get('Mirage'),new Cast().get('Mirage')];
  private drones=new T.InstancedMesh(cube,new T.MeshStandardMaterial({color:0x323546,emissive:0x481535}),135);
  private rubble=new T.Group();
  private warning=new T.Mesh(new T.RingGeometry(.95,1,72),new T.MeshBasicMaterial({color:0xff4930,side:T.DoubleSide}));
  private halo=new T.Mesh(new T.TorusGeometry(.56,.041,6,32),new T.MeshBasicMaterial({color:0xffbb14,toneMapped:false}));
  private thread=new T.Mesh(new T.CylinderGeometry(.04,.022,1,8),new T.MeshBasicMaterial({color:0xeefaff}));
  private towLine=this.thread.clone();
  private spark=new T.Line(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(new Float32Array(39),3)),
    new T.LineBasicMaterial({color:0x66eeff,toneMapped:false}));
  private time=0;
  private dummy=new T.Object3D();
  private up=new T.Vector3(0,1,0);
  private temp=new T.Vector3();
  private floaters=new T.Group();
  private locations=new Map<number,T.Group>();
  private cables=new T.Group();
  private busBody:RAPIER.RigidBody;
  private busCenter=new T.Vector3();
  sceneChanged(m:MissionSystem){
    this.busBody.setEnabled(m.index===5 && m.action);
    if(m.index!==5 || !m.action)return;
    this.busBody.setTranslation(this.busCenter.copy(m.origin).setY(1.91),true);
    this.busBody.setNextKinematicTranslation(this.busCenter);
    // One train passes overhead while Kai is bracing the bus.
    this.train.emergency(-151);
  }
  constructor(scene:T.Scene,private train:Transit,physics:PhysicsWorld){
    this.busBody=physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1.17,1.46,4.16)
      .setCollisionGroups(packCollisionGroups(G.PROP,G.PLAYER)),this.busBody);
    this.busBody.setEnabled(false);
    scene.add(this.set,this.patrol.hull);
    this.flood.geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(this.flood.geometry.attributes.position.count*3),3));
    this.foam.frustumCulled=false;
    this.set.add(this.flood,this.foam,this.med.hull,this.bus,this.water,this.rubble,this.drones,this.warning,this.halo,
      this.spark,this.thread,this.towLine,this.floaters,this.cables,...this.copies.map(a=>a.root));
    this.drones.frustumCulled=this.spark.frustumCulled=false;
    this.water.rotation.x=this.warning.rotation.x=-Math.PI/2;
    for(const name of ['Dreadweight','Voltra','Tidebreaker','Vale','Mom'])this.set.add(this.driver.get(name).root);
    for(let i=0;i<13;i++){
      const chunk=piece(this.rubble,i%2?0x78726b:0xa39f93,Math.sin(i*31)*1.58,.3+i*.089,Math.cos(i*3),2.27,.54,.87);
      chunk.rotation.set(i*.18,i*.47,i*.28);
    }
    for(const s of [-1,1]){
      const car=new T.Group();
      piece(car,s===1?0xb0b4ba:0x4b688a,0,0,0,1.83,.62,4);
      piece(car,0x1f3748,0,.49,0,1.65,.6,2.1);
      for(const x of [-1,1])for(const z of [-1,1])piece(car,0x1c2024,x*.83,-.31,z*1.25,.17,.34,.34,true);
      this.floaters.add(car);
      car.position.x=s*4;
    }
    for(let i=-1;i<2;i++)piece(this.cables,0xa0f149,i*.9,2.7,0,.075,5.5,.075).rotation.z=-i*.26;
    this.set.visible=false;
  }
  private connect(line:T.Mesh,from:T.Vector3,end:T.Vector3){
    line.visible=true;
    line.position.lerpVectors(from,end,.5);
    end.sub(from);
    line.scale.y=end.length();
    line.quaternion.setFromUnitVectors(this.up,end.normalize());
  }
  show(m:MissionSystem,pos:T.Vector3,dt:number,cinema=false,hand?:T.Vector3,left?:T.Vector3){
    const t=this.time+=dt,i=m.index;
    this.patrol.rotor.rotation.y=t*29;
    this.patrol.hull.position.set(nearby(0,pos.x),63+8*Math.sin(t*.5),nearby(63+67*Math.sin(t*.28),pos.z));
    this.patrol.hull.rotation.y=.36*Math.cos(t);
    this.set.visible=true;
    for(const child of this.set.children)child.visible=false;
    const place=(g:T.Object3D,x=0,y=0,z=0)=>{
      g.visible=true;g.position.copy(m.target);g.position.x+=x;g.position.y+=y;g.position.z+=z;
    };
    const actor=(name:string,x=0,y=0,z=0)=>{
      const a=this.driver.get(name);place(a.root,x,y-.89,z);
      a.root.rotation.y=Math.atan2(pos.x-a.root.position.x,pos.z-a.root.position.z);
      a.pose(t,m.danger);return a.root;
    };
    if([8,9].includes(i)){
      if(!this.locations.has(i)){
        const g=location(i);this.locations.set(i,g);this.set.add(g);
      }
      place(this.locations.get(i)!,0,-.9);
    }
    if(i===0){
      place(this.med.hull);
      this.med.hull.rotation.set(.16*Math.sin(t*3),t*.45,.34*Math.cos(t*2)*(1-m.value/m.goal));
      this.med.rotor.rotation.y=t*25;
    }else if(i===1){
      this.train.emergency(m.target.x);
    }else if(i===2){
      actor('Dreadweight').scale.set(2.2,1.85,2);
      place(this.floaters,0,3);
      this.floaters.children.forEach((c,j)=>{
        c.position.y=1.2*Math.sin(2*t+j*3)-m.value*.48;
        c.rotation.set(t*.6,j+.39*t,.38*t);
      });
    }else if(i===3)actor('Voltra',0,1.4+.42*Math.sin(t*3));
    else if(i===4){
      this.copies.forEach((a,j)=>{
        a.root.visible=j!==m.real||m.exposed;
        a.root.position.copy(m.origin).add(new T.Vector3((j-1)*5,-.85,0));a.pose(t+j,true);
      });
      if(m.exposed)place(this.halo,0,.91);
    }else if(i===5){
      actor('Tidebreaker',-7.9,.95,-3);
      const tx=m.target.x,tz=m.target.z;
      const yaw=.26*(1-m.tension)+.048*Math.sin(t*1.2);
      place(this.bus,0,-.67+.054*Math.sin(t*2.3));
      this.bus.rotation.set(.035*Math.cos(t*2.3)-.032*m.tension,yaw,.062*Math.sin(t*1.66));
      if(m.action){
        this.busBody.setNextKinematicTranslation(this.busCenter.copy(this.bus.position).setY(this.bus.position.y+1.48));
        this.busBody.setNextKinematicRotation(this.bus.quaternion);
      }
      this.flood.visible=this.foam.visible=true;
      this.flood.position.set(tx,0,-166);
      const v=this.flood.geometry.attributes.position,colors=this.flood.geometry.attributes.color;
      for(let k=0;k<v.count;k++){
        const x=v.getX(k),z=v.getZ(k)-166,ax=Math.abs(x);
        const wave=.064*Math.sin(t*3+z*1.6+x*.3)+.038*Math.sin(t*4+x*2-z);
        const wake=Math.max(0,1-Math.abs(ax-1.42)/1.2)*Math.max(0,1-Math.abs(z-tz)/6);
        const shade=1-.74*T.MathUtils.smoothstep(z,-195,-191)*(1-T.MathUtils.smoothstep(z,-169,-165));
        const edge=T.MathUtils.smoothstep(z,-202,-191)*(1-T.MathUtils.smoothstep(z,-139,-130));
        v.setY(k,.14+edge*(.75+wave+wake*.13+.063*Math.sin(x*4+t*4+z*.73)));
        this.tint.setRGB(.068,.166,.176).multiplyScalar(shade*(1+wave*2.7+wake*.6));
        colors.setXYZ(k,this.tint.r,this.tint.g,this.tint.b);
      }
      colors.needsUpdate=v.needsUpdate=true;
      this.flood.geometry.computeVertexNormals();
      for(let k=0;k<128;k++){
        const side=k%2?1:-1;
        const near=k<72;
        const z=near?tz+4.3-((k*1.28+t*3.6)%10):-140-((k*7.33+t*4.5)%50);
        const x=near?side*(1.21+.42*Math.cos(k*5+t))+(z-tz)*yaw:side*(.7+k*3.84%10);
        const d=this.dummy;
        d.position.set(tx+x,.93+.068*Math.sin(z*1.6+t*3+x*.3)+(near?.126:0),z);
        d.scale.set(near?.09:.04,1,.13+k*.31%.64);
        d.rotation.set(0,near?yaw+Math.sin(t+k)*.45:.06,0);
        d.updateMatrix();this.foam.setMatrixAt(k,d.matrix);
      }
      this.foam.instanceMatrix.needsUpdate=true;
    }else if(i===6){
      place(this.drones,0,4);
      this.drones.count=135-Math.floor(m.value)*12;
      for(let k=0;k<this.drones.count;k++){
        const a=k*2.4+t*(1-m.value*.1),h=((k*53)%135)/135,side=k%2?1:-1;
        const arm=h>.36&&h<.81&&k%4<2;
        const r=arm||h<.36?.56:h>.81?.84:1.04+h;
        const x=arm?(3.8-h*1.81):h<.36?1.1:0;
        this.dummy.position.set(Math.cos(a)*r+side*x,h*11-4+Math.sin(a*3)*.28,
          Math.sin(a)*r+(arm?(1+Math.sin(t*4+side))*(.81-h)*4:0));
        this.dummy.rotation.set(a,a,0);this.dummy.scale.set(.73,.41,.6);
        this.dummy.updateMatrix();this.drones.setMatrixAt(k,this.dummy.matrix);
      }
      this.drones.instanceMatrix.needsUpdate=true;
    }else if(i===7||i===9){
      actor('Vale',0,.53+.42*Math.cos(t*3)).scale.setScalar(1.56);
      place(this.cables,0,-.7,0);
      this.cables.children.forEach((c,j)=>c.visible=j>=m.value);
      if(m.phase==='summit'){
        place(this.floaters,0,3);this.floaters.rotation.y=t*1.1;
        place(this.water,0,-.72);this.water.scale.set(.87,.24,1);
      }else this.water.scale.setScalar(1);
    }else if(i===8){
      actor('Mom',1.66,-.51,.93).rotation.z=-.62*(1-m.value/m.goal);
      place(this.rubble,0,-.85,0);
      this.rubble.rotation.z=m.value*.12;this.rubble.position.y+=m.value*.085;
    }
    if(m.danger){
      place(this.warning,0,-.76);
      this.warning.scale.setScalar(1+Math.max(0,m.cycle-1.07)*pos.distanceTo(m.target));
    }
    if(m.ally>0 || (i===3 && m.danger)){
      const start=m.ally>0?actor('Voltra',pos.x-m.target.x+2,pos.y-m.target.y+3,pos.z-m.target.z-3).position:m.target;
      const end=m.ally>0 && m.action && m.phase!=='climb'?m.target:pos;
      const attr=this.spark.geometry.attributes.position;
      for(let j=0;j<=12;j++){
        this.temp.lerpVectors(start,end,j/12);
        attr.setXYZ(j,this.temp.x+Math.random()*.45,this.temp.y+1+Math.random()*.47,this.temp.z);
      }
      attr.needsUpdate=true;this.spark.visible=true;
    }
    if(!cinema && m.action && (m.shot>0 && i!==3 && i!==8 || (i===5 && m.tension>.06) || (m.value>0 && (i===0||i===1)))){
      const end=this.temp.copy(m.target);
      if(i===1)end.set(pos.x+17,13.8,-179);
      if(i===6)end.y+=5;
      if(i===5){
        this.connect(this.towLine,left??pos,this.bus.localToWorld(end.set(-.95,1.09,4.14)));
        this.bus.localToWorld(end.set(.95,1.09,4.14));
      }
      this.connect(this.thread,hand??pos,end);
    }
  }
}
