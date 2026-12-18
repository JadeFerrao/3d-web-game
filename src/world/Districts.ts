import * as T from 'three';
import type {RigidBody} from '@dimforge/rapier3d-compat';
import type {PhysicsWorld} from '../physics/PhysicsWorld';
import type {BuildingFootprint} from './BlockoutCity';

// Keep central mission blocks resident. New 90 m parcels enter the working set
// ahead of the camera, with a smaller physics radius inside the visual radius.
export const boundary=4500;
type Parcel={x:number,z:number,towers:BuildingFootprint[],bodies:RigidBody[]};
export class Districts {
  private active=new Map<string,Parcel>();
  private lots:T.InstancedMesh;
  private surfaces:T.InstancedMesh;
  private streets:T.InstancedMesh;
  private trees:T.InstancedMesh;
  private matrix=new T.Matrix4();
  private count:number;
  private fixedTrees:number;
  private last='';
  constructor(group:T.Group,private physics:PhysicsWorld,material:T.Material,streetMaterial:T.Material,private buildings:BuildingFootprint[],private hooks:T.Vector3[]=[]){
    this.fixedTrees=hooks.length;
    this.count=buildings.length;
    this.lots=new T.InstancedMesh(new T.BoxGeometry(),material,1100);
    this.surfaces=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.74}),3400);
    this.streets=new T.InstancedMesh(new T.BoxGeometry(),streetMaterial,15*15*2);
    this.trees=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({color:0x447047}),600);
    for(const m of [this.lots,this.surfaces,this.streets,this.trees]){
      m.frustumCulled=false;
      m.count=0;m.receiveShadow=true;group.add(m);
    }
    this.lots.castShadow=true;
    this.update(0,0);
  }
  private generate(i:number,j:number):Parcel{
    const x=i*90+45,z=j*90+45;
    const parcel:Parcel={x,z,towers:[],bodies:[]};
    let seed=((i*37133)^(j*23789))>>>0;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    if(i===0 && j===-4)parcel.towers.push({x:0,z:-316,w:39,d:43,h:210});
    for(const sx of [-1,1])for(const sz of [-1,1]){
      if(j===-4 && ((i===0&&sx<0)||(i===-1&&sx>0)))continue;
      const block=Math.cos(i*.86)+Math.sin(j*.51);
      parcel.towers.push({x:x+sx*17,z:z+sz*17,w:21+random()*7,d:22+random()*6,
        h:Math.round(41+random()*(88+block*23))});
    }
    return parcel;
  }
  update(x:number,z:number){
    const ix=Math.floor(x/90),iz=Math.floor(z/90);
    const cell=ix+','+iz;
    if(cell===this.last)return;
    this.last=cell;
    this.buildings.length=this.count;
    this.hooks.length=this.fixedTrees;
    this.lots.count=this.surfaces.count=this.streets.count=this.trees.count=0;
    const c=new T.Color();
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,m=this.surfaces)=>{
      m.setColorAt(m.count,c.setHex(tint));m.setMatrixAt(m.count++,this.matrix.makeScale(w,h,d).setPosition(x,y,z));
    };
    const previous=this.active;
    this.active=new Map();
    for(let i=ix-7;i<=ix+7;i++)for(let j=iz-7;j<=iz+7;j++){
      if(i>=-3&&i<3&&j>=-3&&j<3)continue;
      const key=i+','+j;
      const chunk=previous.get(key)??this.generate(i,j);
      this.active.set(key,chunk);previous.delete(key);
      const {x,z,towers,bodies}=chunk;
      const close=Math.abs(i-ix)<=3 && Math.abs(j-iz)<=3;
      if(!close && bodies.length)this.unload(chunk);
      const load=close&&!bodies.length;
      if(load)bodies.push(this.physics.createStaticBox(x,.25,z,36,.11,36).parent()!);
      // The pavement shader draws lane markings continuously across district edges.
      box(x,.26,z,72,.2,72,0x93999d,this.streets);
      box(x,.087,z,90,.16,90,0x39414b,this.streets);
      for(const dx of [-34,34]){
        if(close)this.hooks.push(new T.Vector3(x+dx,6,z));
        box(x+dx,2.64,z,.32,4.8,.32,0x514331);
        this.trees.setMatrixAt(this.trees.count++,this.matrix.makeScale(2.1,3.3,2.1).setPosition(x+dx,6,z));
      }
      for(const b of towers){
        this.lots.setMatrixAt(this.lots.count++,this.matrix.makeScale(b.w,b.h,b.d).setPosition(b.x,b.h*.5+.36,b.z));
        box(b.x,b.h+.37,b.z,b.w+.19,.1,b.d+.19,0x687784);
        if(load)bodies.push(this.physics.createStaticBox(b.x,b.h*.5+.36,b.z,b.w*.5,b.h*.5,b.d*.5).parent()!);
        if(close)this.buildings.push(b);
      }
    }
    previous.forEach(chunk=>this.unload(chunk));
    for(const m of [this.lots,this.trees,this.surfaces,this.streets]){
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
  }
  private unload(chunk:Parcel){
    for(const body of chunk.bodies)this.physics.world.removeRigidBody(body);
    chunk.bodies.length=0;
  }
}
