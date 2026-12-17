import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type StreetModel={size:T.Vector3,parts:{geometry:T.BufferGeometry,material:T.Material}[]};

// Original street furniture, batched once per model and instanced across Midtown.
export function streets(){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.81});
  const parts:T.BufferGeometry[]=[];
  function add(geo:T.BufferGeometry,tint:number,x:number,y:number,z:number){
    const g=geo.index?geo.toNonIndexed():geo;
    g.translate(x,y,z);
    const rgb=new T.Color(tint);
    const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let i=0;i<colors.count;i++)colors.setXYZ(i,rgb.r,rgb.g,rgb.b);
    g.setAttribute('color',colors);
    parts.push(g);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,c:number){
    add(new T.BoxGeometry(w,h,d),c,x,y,z);
  }
  function cylinder(y:number,r:number,b:number,h:number,c:number){
    add(new T.CylinderGeometry(r,b,h,12),c,0,y,0);
  }
  function finish():StreetModel{
    const geometry=mergeGeometries(parts);
    parts.length=0;
    geometry.computeBoundingBox();
    return {parts:[{geometry,material}],size:geometry.boundingBox!.getSize(new T.Vector3())};
  }
  const metal=0x434952,asphalt=0x424955,paint=0xece5d6;
  box(0,.09,0,18,.18,18,asphalt);
  for(const side of [-1,1]){
    box(0,.183,side*8,18,.006,.11,paint);
    box(0,.184,side*8.63,18,.008,.74,0x353942);
    for(let i=-1;i<=1;i++)box(i*6,.183,side*5.56,3,.006,.12,paint);
  }
  const roadStraight=finish();
  box(0,.09,0,18,.18,18,asphalt);
  for(const s of [-1,1])for(let k=-6;k<=6;k++){
    box(s*7.55,.183,k,2.24,.006,.49,paint);
    box(k,.183,s*7.55,.49,.006,2.24,paint);
  }
  const roadCross=finish();
  box(0,.18,0,18,.36,18,0xaaa9a3);
  const tileLow=finish();
  function tree(h:number){
    cylinder(.39*h,.099,.21,.78*h,0x584738);
    for(let k=0;k<6;k++){
      const a=k*2.42,r=h*(.254+.021*(k%3));
      const shape=new T.IcosahedronGeometry(r,0).scale(1,1.23,1).rotateY(a);
      add(shape,[0x395f3e,0x456e49,0x527c49,0x609343,0x77a045,0x93ad4a][k],
        Math.sin(a)*h*.155,h*(.62+k*.07),Math.cos(a)*h*.138);
    }
    return finish();
  }
  const treeLarge=tree(6.2),treeSmall=tree(4.2);
  cylinder(.49,.142,.188,.98,metal);
  cylinder(3.78,.062,.098,6.25,metal);
  box(0,6.83,-1.08,.127,.133,2.31,metal);
  box(0,6.8,-2.32,.42,.19,1.24,0x293542);
  box(0,6.69,-2.32,.36,.07,1.17,0xffe8bd);
  const lampCurved=finish();
  cylinder(2,.063,.115,4,metal);
  box(0,3.74,.11,.42,1.09,.34,0xe29e28);
  box(0,3.74,.29,.34,1.04,.05,0x222732);
  for(let i=0;i<3;i++)add(new T.SphereGeometry(.122,8,5),[0x34835e,0x80562b,0xdd4532][i],0,3.43+i*.31,.287);
  const trafficLight=finish();
  for(const x of [-1,1])for(const z of [-1,1])box(x,1.2,z,.15,2.4,.15,metal);
  cylinder(3.84,1.77,1.77,3,0x895038);
  for(let k=0;k<5;k++)cylinder(2.62+k*.64,1.8,1.8,.1,metal);
  cylinder(5.79,.05,2,.92,metal);
  const waterTower=finish();
  box(0,.86,0,3,1.72,2.12,0x9bacae);
  for(let i=0;i<6;i++)box(0,.38+.184*i,1.07,2.45,.11,.04,metal);
  const roofTank=finish();
  box(0,.58,0,1.82,1.1,1.07,0x1c5b53);
  box(0,1.16,0,1.93,.14,1.17,metal);
  const dumpster=finish();
  box(0,.055,0,.54,.11,.54,metal);
  cylinder(.416,.046,.24,.723,0xff481f);
  cylinder(.47,.123,.155,.11,paint);
  const cone=finish();
  box(0,.345,0,3,.69,1,0x987d70);
  box(0,.908,0,2.83,.46,.93,0x527144);
  const planter=finish();
  return {roadStraight,roadCross,tileLow,treeLarge,treeSmall,lampCurved,trafficLight,waterTower,roofTank,dumpster,cone,planter};
}
