import {isBus,schoolBus} from './SchoolBus';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CollisionGroup as G, packCollisionGroups, PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import type { InputManager } from '../player/InputManager';

// A 4.08 x 1.76 x 1.37 m compact. One draw per paint job for the entire fleet.
function carGeometry(paint:number, dent:boolean) {
  const pieces:THREE.BufferGeometry[]=[];
  function add(geo:THREE.BufferGeometry,tint:number,x:number,y:number,z:number) {
    const c=new THREE.Color(tint), data=new Float32Array(geo.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)c.toArray(data,i);
    geo.setAttribute('color',new THREE.BufferAttribute(data,3));
    pieces.push(geo.translate(x,y-.685,z));
  }
  const box=(w:number,h:number,d:number,c:number,x:number,y:number,z:number)=>
    add(new THREE.BoxGeometry(w,h,d),c,x,y,z);
  const glass=0x263e50, rubber=0x191d26;
  box(1.72,.44,3.93,paint,0,.535,0);
  box(1.65,.11,3.86,paint,0,.79,-.02);
  box(1.69,.12,4.08,rubber,0,.368,0);
  box(1.3,.18,.04,rubber,0,.59,1.964);
  box(.44,.14,.022,0xffedca,0,.53,-1.97);
  box(1.46,.46,1.68,glass,0,1.044,-.16);
  box(.43,.092,.032,0x941318,0,1.254,-1.067);
  box(1.5,.035,.034,rubber,0,.842,-1.45);
  box(1.12,.052,.036,0x7c8790,0,.644,1.982);
  for(const s of [-1,1]){
    add(new THREE.BoxGeometry(.5,.736,.036).rotateX(-.9),glass,s*.465,1.06,.957);
    add(new THREE.BoxGeometry(.056,.75,.088).rotateX(-.9),paint,s*.729,1.054,.955);
    add(new THREE.BoxGeometry(.08,.64,.096).rotateX(.72),paint,s*.712,1.057,-1.17);
    box(.028,.047,.52,rubber,s*.85,.789,.46);
  }
  box(1.5,.082,1.8,paint,0,1.328,-.16);
  add(new THREE.BoxGeometry(1.46,.75,.086).rotateX(-.9),glass,0,1.06,.959);
  add(new THREE.BoxGeometry(1.46,.62,.087).rotateX(.72),glass,0,1.056,-1.17);
  for(const s of [-1,1]){
    for(const z of [-1.29,1.29]){
      add(new THREE.CylinderGeometry(.32,.32,.19,14).rotateZ(Math.PI/2),rubber,s*.797,.32,z);
      add(new THREE.CylinderGeometry(.191,.191,.02,10).rotateZ(Math.PI/2),0xafb5bb,s*.898,.32,z);
      add(new THREE.CylinderGeometry(.097,.097,.02,8).rotateZ(Math.PI/2),rubber,s*.91,.32,z);
    }
    box(.048,.46,.107,paint,s*.724,1.057,-.23);
    box(.13,.089,.21,paint,s*.829,.949,.71);
    box(.42,.132,.065,0xfff4cc,s*.59,.657,1.96);
    box(.51,.155,.041,0xe22418,s*.55,.636,-1.97);
    box(.017,.049,2.9,rubber,s*.865,.48,0);
    box(.02,.042,.166,rubber,s*.865,.696,-.05);
  }
  if(paint===0x10243b){
    box(1.14,.08,.29,rubber,0,1.41,0);
    for(const s of [-1,1]){
      box(.48,.125,.245,s===1?0xe11923:0x147cff,s*.27,1.495,0);
      box(.032,.445,1.65,0xeae9dc,s*.875,.589,-.03);
      box(.04,.266,.246,0xd3a04b,s*.885,.597,.234);
      box(.04,.089,1.01,rubber,s*.89,.6,-.399);
    }
  }
  const geometry=mergeGeometries(pieces);
  if(dent){
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i),x=p.getX(i),y=p.getY(i);
      const crush=THREE.MathUtils.smoothstep(z,.95,2);
      p.setXYZ(i,x+crush*.145, y-Math.max(0,y)*.57+crush*(.21-x*.22),z-crush*(.38+x*.22));
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

type Car = {
  body:RAPIER.RigidBody;
  state:'driving'|'held'|'loose';
  color:number;
  damaged:boolean;
  bus:boolean;
  previous:THREE.Vector3;
  braking:boolean;
  age:number;
}
const paint=[0xe6422c,0xf2ac17,0xe2e4db,0x438b97,0x315189,0x51616c,0x10243b];
const propMask=packCollisionGroups(G.PROP,G.ALL);

export class MotorPool {
  private cars:Car[]=[];
  private models:THREE.InstancedMesh[]=[];
  private held?:Car;
  private readonly point = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly axis = new THREE.Vector3(0,1,0);
  private readonly brakes:THREE.InstancedMesh;
  private readonly dark:THREE.InstancedMesh;
  public hint='';
  public crime?:()=>void;
  public hurt?:(damage:number,reason:string)=>void;
  private invulnerability=0;
  public onImpact?:()=>void;

  constructor(scene:THREE.Scene,physics:PhysicsWorld,count:number) {
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.37});
    const models=[...paint,0x514b48].map(c=>carGeometry(c,c===0x514b48));
    models.push(schoolBus(),schoolBus(true));
    for(const geometry of models){
      const inst=new THREE.InstancedMesh(geometry,material,count);
      inst.frustumCulled=false;
      inst.count=0;
      this.models.push(inst);
      scene.add(inst);
    }
    this.dark=new THREE.InstancedMesh(new THREE.PlaneGeometry(1.92,4.12).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({color:0x121e28,transparent:true,opacity:.43,depthWrite:false}),count);
    this.dark.frustumCulled=false;
    this.brakes=new THREE.InstancedMesh(new THREE.BoxGeometry(.46,.096,.033),
      new THREE.MeshBasicMaterial({color:0xff3627,toneMapped:false}),count*2);
    this.brakes.frustumCulled=false;
    this.brakes.count=0;
    scene.add(this.dark,this.brakes);
    for(let i=0;i<count;i++){
      const body=physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setCcdEnabled(true));
      const bus=isBus(i);
      physics.world.createCollider((bus?RAPIER.ColliderDesc.cuboid(1.18,1.48,4.2):RAPIER.ColliderDesc.cuboid(.875,.685,2.02))
        .setMass(bus?5400:1150).setFriction(.79).setRestitution(.21).setCollisionGroups(propMask),body);
      this.cars.push({body,bus,color:i%15===0?paint.length-1:i%6,state:'driving',damaged:false,braking:false,previous:new THREE.Vector3(),age:0});
    }
  }

  drive(i:number,x:number,z:number,yaw:number,init=false,braking=false){
    const car=this.cars[i];
    if(car.state!=='driving') return;
    car.braking=braking;
    const body=car.body;
    this.point.set(x,car.bus?1.66:.865,z);
    if(init || Math.abs(x-body.translation().x)>50 || Math.abs(z-body.translation().z)>50){
      body.setTranslation(this.point,true);
      body.setRotation(this.dummy.quaternion.setFromAxisAngle(this.axis,yaw),true);
    }
    body.setNextKinematicTranslation(this.point);
  }

  position(i:number){return this.cars[i].body.translation()}
  isDriving(i:number){return this.cars[i].state==='driving'}
  isDamaged(i:number){return this.cars[i].damaged}

  reset(){
    for(const c of this.cars)c.damaged=false;
    for(const c of this.cars) if(c.state!=='driving'){
      c.state='driving';
      c.damaged=false;
      c.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
      c.body.collider(0).setCollisionGroups(propMask);
      c.body.setTranslation({x:0,y:-20,z:1000},true);
    }
    this.held=undefined;
  }

  private launch(car:Car,forward:THREE.Vector3,smash:boolean){
    this.held=undefined;
    car.state='loose';
    car.age=0;
    const b=car.body;
    b.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
    b.collider(0).setCollisionGroups(packCollisionGroups(G.PROP,G.WORLD|G.PROP));
    this.crime?.();
    const speed=smash?11:38;
    let targeted=false;
    car.previous.copy(forward).multiplyScalar(speed);
    car.previous.y=smash?7:Math.max(5,13+forward.y*27);
    if(!smash){
      const p=b.translation();
      let best=.961;
      for(const other of this.cars){
        if(other===car || other.state!=='driving')continue;
        const o=other.body.translation(),v=other.body.linvel();
        const dx=o.x-p.x,dz=o.z-p.z,r=Math.hypot(dx,dz);
        if(r<3 || r>50)continue;
        const score=(dx*forward.x+dz*forward.z)/r;
        if(score<=best || Math.abs(forward.y+1/r)>.38)continue;
        const time=THREE.MathUtils.clamp(r/38,.18,1.32);
        best=score;targeted=true;
        car.previous.set(dx/time+v.x,(o.y-p.y)/time+14*time,dz/time+v.z);
      }
    }
    b.setLinvel(car.previous,true);
    b.setAngvel(targeted?{x:0,y:2.3,z:0}:{x:forward.z*4,y:2.3,z:-forward.x*4},true);
    if(smash){car.damaged=true;this.onImpact?.()}
  }

  drop(){
    const car=this.held;
    if(!car)return;
    this.held=undefined;
    car.state='loose';car.age=.3;car.previous.setScalar(0);
    car.body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
    car.body.collider(0).setCollisionGroups(propMask);
    car.body.setLinvel(car.previous,true);
  }

  strike(handle:number,dir:THREE.Vector3){
    const car=this.cars.find(c=>c.state==='driving' && c.body.collider(0).handle===handle);
    if(!car)return;
    this.launch(car,dir,true);
  }

  shockwave(origin:THREE.Vector3){
    for(const car of this.cars){
      const offset=this.point.copy(car.body.translation()).sub(origin);
      if(car.state!=='driving' || offset.lengthSq()>11*11)continue;
      this.launch(car,offset.normalize(),true);
    }
  }

  public interact(dt:number,player:PlayerController,input:InputManager,forward:THREE.Vector3,yaw:number){
    this.invulnerability-=dt;
    const origin=player.rigidBody.translation();
    const velocity=player.rigidBody.linvel();
    const grab=player.canLift && input.wasKeyJustPressed('KeyG'), smash=player.canLift && input.wasKeyJustPressed('KeyX');
    let nearest:Car|undefined, best=10;
    for(const car of this.cars){
      const b=car.body;
      if(car.state==='loose'){
        car.age+=dt;
        if(car.age>=.28 && car.age-dt<.28)b.collider(0).setCollisionGroups(propMask);
        const v=b.linvel();
        // Detect the impulse from collision resolution, independent of frame rate.
        if(Math.hypot(v.x-car.previous.x,v.y-car.previous.y,v.z-car.previous.z)>7){
          car.damaged=true;
          if(car.age<5)this.onImpact?.();
        }
        if(car.age<3 && car.previous.length()>7){
          const p=b.translation();
          for(const other of this.cars){
            if(other.state!=='driving')continue;
            const o=other.body.translation();
            // A spinning bumper can hit a roof while the body centers are
            // still four metres apart. Use hull contact, including a small CCD margin.
            if(Math.hypot(p.x-o.x,p.y-o.y,p.z-o.z)<(car.bus||other.bus?10:5.8) &&
              b.collider(0).castCollider(v,other.body.collider(0),other.body.linvel(),.075,dt,true)){
              other.damaged=car.damaged=true;
              other.state='loose';other.age=.3;
              other.body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
              other.previous.copy(car.previous).multiplyScalar(.45);other.previous.y=4;
              other.body.setLinvel(other.previous,true);
              this.onImpact?.();break;
            }
          }
        }
        car.previous.set(v.x,v.y,v.z);
      }
      const p=b.translation();
      const dist=Math.hypot(p.x-origin.x,p.y-origin.y,p.z-origin.z);
      if(this.invulnerability<=0 && car.state==='driving' && dist<2.54 && origin.y<2.25){
        const v=b.linvel();
        const closing=((velocity.x-v.x)*(p.x-origin.x)+(velocity.z-v.z)*(p.z-origin.z))/Math.max(.1,dist);
        if(closing>8){
          this.invulnerability=1.4;
          this.hurt?.(Math.min(44,Math.round(closing*1.6)),'Vehicle impact');
        }
      }
      if(car.state!=='held' && dist<best){nearest=car;best=dist}
    }
    this.hint='';
    if(this.held){
      const b=this.held.body;
      this.hint='G  Throw   /   X  Smash';
      b.setNextKinematicTranslation(this.point.set(origin.x,origin.y+(this.held.bus?2.73:1.84),origin.z));
      b.setNextKinematicRotation(this.dummy.quaternion.setFromAxisAngle(this.axis,yaw+Math.PI/2));
      if(grab || smash){
        this.launch(this.held,forward,smash);
        player.throwTime=.29;
      }
    } else if(nearest && player.canLift && (player.kit===undefined || best<5)) {
      this.hint=best<5?'G  Lift car   /   X  Smash':'G  Pull car';
      if(grab){
        this.held=nearest;
        nearest.state='held';
        nearest.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
        nearest.body.collider(0).setCollisionGroups(0);
        nearest.body.setNextKinematicTranslation(this.point.set(origin.x,origin.y+(this.held.bus?2.73:1.84),origin.z));
        nearest.body.setNextKinematicRotation(this.dummy.quaternion.setFromAxisAngle(this.axis,yaw+Math.PI/2));
      } else if(smash && best<5){
        const p=nearest.body.translation();
        this.launch(nearest,this.point.set(p.x-origin.x,0,p.z-origin.z).normalize(),true);
        player.throwTime=.31;
      }
    }
    player.carrying=!!this.held;
  }

  projectileAt(p:THREE.Vector3){
    return this.cars.some(c=>c.state==='loose' && c.previous.length()>6 && p.distanceToSquared(this.point.copy(c.body.translation()))<5);
  }
  render(){
    for(const mesh of this.models)mesh.count=0;
    this.brakes.count=this.dark.count=0;
    for(const c of this.cars){
      const p=c.body.translation(), q=c.body.rotation();
      const mesh=this.models[c.bus?paint.length+1+Number(c.damaged):c.damaged?paint.length:c.color];
      this.dummy.position.set(p.x,p.y,p.z);
      this.dummy.quaternion.set(q.x,q.y,q.z,q.w);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,this.dummy.matrix);
      if(c.state==='driving'){
        if(c.braking){
          for(const side of [-1,1]){
            this.dummy.position.set(side*(c.bus?.91:.59),c.bus?-.27:-.04,c.bus?-4.168:-2.005).applyQuaternion(this.dummy.quaternion).add(p);
            this.dummy.updateMatrix();
            this.brakes.setMatrixAt(this.brakes.count++,this.dummy.matrix);
          }
        }
        this.dummy.scale.set(c.bus?1.33:1,c.bus?2.04:1,1);
        this.dummy.position.set(p.x,.198,p.z);
        this.dummy.updateMatrix();
        this.dark.setMatrixAt(this.dark.count++,this.dummy.matrix);
        this.dummy.scale.setScalar(1);
      }
    }
    for(const mesh of this.models)mesh.instanceMatrix.needsUpdate=true;
    this.brakes.instanceMatrix.needsUpdate=true;
    this.dark.instanceMatrix.needsUpdate=true;
  }
}
