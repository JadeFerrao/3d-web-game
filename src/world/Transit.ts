import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CollisionGroup,packCollisionGroups,PhysicsWorld } from '../physics/PhysicsWorld';

// A crosstown elevated line. Keep the deck and piers static and batch the
// train into one rigid consist so riders inherit a continuous contact surface.
export class Transit {
  private readonly train:THREE.Mesh;
  private readonly body:RAPIER.RigidBody;
  private readonly point=new THREE.Vector3(-216,12.25,-180);
  private readonly blimp=new THREE.Group();
  private time=0;
  constructor(scene:THREE.Scene,physics:PhysicsWorld) {
    const parts:THREE.BufferGeometry[]=[];
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number)=>{
      const g=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
      const c=new THREE.Color(tint);
      const data=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<data.length;i+=3)c.toArray(data,i);
      g.setAttribute('color',new THREE.BufferAttribute(data,3));
      parts.push(g);
    };
    const material=new THREE.MeshStandardMaterial({vertexColors:true});
    const batch=()=>{
      const mesh=new THREE.Mesh(mergeGeometries(parts),material);
      mesh.receiveShadow=true;
      scene.add(mesh);
      parts.length=0;
      return mesh;
    };
    const steel=0x344552;
    box(0,10,0,630,1.28,4.36,steel);
    physics.createStaticBox(0,10,-180,315,.64,2.18);
    for(const side of [-1,1]){
      box(0,10.5,side*2.17,630,.19,.16,0xc6b58e);
      box(0,9.48,side*2.17,630,.22,.16,0x18262e);
    }
    for(let x=-265;x<270;x+=5){
      box(x,10,0,.18,1.27,4.46,0x25313b);
      if(Math.abs(x%90)===45){
        box(x,4.8,0,.95,9.6,1.2,steel);
        box(x,8.96,0,1.21,.85,4.15,steel);
        physics.createStaticBox(x,4.8,-180,.475,4.8,.6);
      }
    }
    const track=batch();
    track.position.z=-180;
    track.castShadow=true;

    for(let n=0;n<5;n++){
      const x=(n-2)*14;
      box(x,0,0,13.61,2.56,2.93,0xe4e2ce);
      box(x,-1.31,0,13.1,.48,2.22,steel);
      box(x,1.36,0,11,.22,2.47,0x72848a);
      box(x,-.59,0,13.65,.34,2.98,0xdd351e);
      box(x,.49,0,13.68,1.17,2.34,0x172c3b);
      for(const side of [-1,1]){
        for(let i=0;i<9;i++){
          const px=x+(i-4)*1.47;
          if(i===1||i===7)box(px,-.05,side*1.48,1.37,2.37,.06,0xe5b537);
          box(px,.46,side*1.52,1.19,.94,.036,0x183346);
          box(px,.81,side*1.55,1.13,.18,.024,0x6588a2);
        }
      }
    }
    this.train=batch();
    this.train.position.copy(this.point);
    this.body=physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-216,12.25,-180));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(34.9,1.5,1.51)
      .setCollisionGroups(packCollisionGroups(CollisionGroup.PROP,CollisionGroup.ALL)),this.body);

    const red=new THREE.MeshStandardMaterial({color:0xc63922});
    const white=new THREE.MeshStandardMaterial({color:0xffedc9});
    const hull=new THREE.Mesh(new THREE.SphereGeometry(1,24,12),white);
    hull.scale.set(14,4.65,4.65);
    const band=new THREE.Mesh(new THREE.CylinderGeometry(4.75,4.75,3.6,24),red);
    band.rotation.z=Math.PI*.5;
    const fin=new THREE.Mesh(new THREE.BoxGeometry(4.2,10,.46),red);
    fin.position.x=-11;
    const cabin=new THREE.Mesh(new THREE.BoxGeometry(5.2,1.96,2.1),new THREE.MeshStandardMaterial({color:steel}));
    cabin.position.y=-4.5;
    this.blimp.add(hull,band,fin,cabin);
    this.blimp.position.set(-77,155,-161);
    scene.add(this.blimp);
  }
  emergency(x:number){
    this.point.x=x;
    if(Math.abs(this.body.translation().x-x)>4)this.body.setTranslation(this.point,true);
    this.body.setNextKinematicTranslation(this.point);
    this.train.position.copy(this.point);
  }
  step(dt:number){
    this.time+=dt;
    this.point.x+=dt*24;
    if(this.point.x>365){
      this.point.x=-365;
      this.body.setTranslation(this.point,true);
    }
    this.body.setNextKinematicTranslation(this.point);
    this.train.position.copy(this.point);
    this.blimp.position.set(196*Math.sin(this.time*.043-.4),155+Math.sin(this.time*.27)*2,-173*Math.cos(this.time*.043-.4));
    this.blimp.rotation.y=.4-this.time*.043;
  }
}
