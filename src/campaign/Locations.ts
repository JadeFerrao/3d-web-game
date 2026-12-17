import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// One batch of architecture and one sign atlas per encounter.
export function location(index:number){
  const root=new T.Group();
  const boxes:T.BufferGeometry[]=[];
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0)=>{
    const g=new T.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z);
    const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    const tint=new T.Color(color);
    for(let i=0;i<colors.count;i++)colors.setXYZ(i,tint.r,tint.g,tint.b);
    boxes.push(g.setAttribute('color',colors));
  };
  const sign=(label:string,color:string,x:number,y:number,z:number,w:number,h:number)=>{
    const c=document.createElement('canvas');
    c.width=1024;c.height=192;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='white';ctx.font='italic 900 108px Arial';ctx.textAlign='center';
    ctx.fillText(label,512,134,950);
    ctx.fillRect(0,181,1024,5);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const panel=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    panel.position.set(x,y,z);root.add(panel);
  };
  const steel=0x354251,ivory=0xe0ded1,red=0xd33131;
  if(index===8){
    root.rotation.y=-Math.PI/2;
    box(0,5,-2.9,16,.31,3.4,steel,-.13);
    box(-7.3,2.9,-2.2,.47,5.9,.47,ivory);
    box(6.8,2,-2.4,.6,4.4,.6,steel,-.36);
    sign('+   MERCY   /   EMERGENCY','#b3202a',0,5.25,-1.09,12,1.85);
    root.children[0].rotation.z=-.13;
    for(let i=0;i<5;i++)box(-3+i*1.2,1.23,-2.1,.1,3.7,.12,steel,.4+i*.43);
    box(-5,.95,1,2.3,1.7,4.9,ivory);
    box(-5,2.07,.14,2.3,1.23,3.18,ivory);
    box(-5,1.88,1.99,2.26,.84,1.49,0x183247);
    box(-5,2.44,2.04,2.02,.2,.4,red);
    box(-5,.83,3.49,2.31,.24,.1,red);
    for(const s of [-1,1]){
      box(-5+s*.85,1.32,3.5,.45,.23,.12,0xffe78d);
      box(-5+s*.91,.39,2.67,.48,.78,.7,steel);
    }
  }else if(index===9){
    for(const s of [-1,1]){
      box(5*s,2.6,-2.3,1.7,5.2,1.8,steel);
      for(let j=0;j<6;j++)box(5*s,.58+j*.66,-1.34,1.23,.28,.18,0x9fe243);
      box(5*s,5.4,-2.3,2,.47,2.2,ivory);
      box(5*s,6.7,-2.3,.28,2.6,.28,steel);
    }
    sign('V A L E    /    GENETICS','#201a33',0,5.2,-2.28,8.35,1.36);
  }
  if(boxes.length){
    root.add(new T.Mesh(mergeGeometries(boxes),new T.MeshStandardMaterial({vertexColors:true})));
    boxes.forEach(g=>g.dispose());
  }
  return root;
}
