import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Driver 19 waits in the school pickup bay. The rest follow regular traffic lights.
export function isBus(i:number){return i===19 || i===22 || i===28 || i===47 || i===69 || i===82}
export function schoolBus(damaged=false){
  const parts:T.BufferGeometry[]=[];
  const yellow=damaged?0x9e6321:0xffad0c,black=0x181c20,glass=0x243846;
  const add=(g:T.BufferGeometry,x:number,y:number,z:number,c:number)=>{
    const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    const color=new T.Color(c);
    for(let i=0;i<attr.count;i++)attr.setXYZ(i,color.r,color.g,color.b);
    g.setAttribute('color',attr);
    parts.push(g.translate(x,y-1.48,z));
  }
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>add(new T.BoxGeometry(w,h,d),x,y,z,c);
  box(0,1,0,2.31,1.17,8.17,yellow);
  box(0,1.98,-.56,2.33,1.73,7.1,yellow);
  box(0,2.905,-.56,2.36,.134,7.18,0xf3e1b8);
  box(0,1.95,3.01,2.13,.94,.051,glass);
  box(0,1.96,3.05,.06,.94,.047,black);
  box(0,.989,4.103,1.06,.68,.06,black);
  for(let j=0;j<5;j++)box(0,.78+j*.108,4.15,1,.034,.035,0xa39f90);
  for(const s of [-1,1]){
    box(0,.445,s*4.11,2.37,.25,.2,black);
    for(const y of [.68,1.19,1.53,2.57])box(1.17*s,y,-.56,.03,.064,7.11,black);
    for(let j=0;j<8;j++){
      box(1.17*s,2.07,j*.847-3.59,.036,.86,.786,black);
      box(1.192*s,2.07,j*.847-3.59,.01,.789,.715,glass);
      box(1.2*s,2.25,j*.847-3.59,.02,.033,.722,0x8a9594);
    }
    box(.49*s,2,-4.132,.84,.91,.043,glass);
    for(const z of [3.03,-2.74]){
      add(new T.CylinderGeometry(.53,.53,.29,18).rotateZ(Math.PI/2),1.068*s,.531,z,black);
      add(new T.CylinderGeometry(.291,.291,.048,12).rotateZ(Math.PI/2),1.223*s,.531,z,0x979189);
      add(new T.CylinderGeometry(.136,.136,.051,12).rotateZ(Math.PI/2),1.235*s,.531,z,black);
    }
    box(1.27*s,2.19,3.15,.235,.36,.124,black);
    box(.86*s,1.143,4.12,.394,.25,.067,0xfff7e1);
    for(const y of [.91,1.22])box(.91*s,y,-4.122,.258,.169,.076,0xbc2315);
    for(let j=0;j<2;j++)for(const z of [-4.12,3.016])
      box((.81+j*.219)*s,2.68,z,.169,.177,.073,j?0xbd1a10:0xff5d18);
  }
  // The destination board uses solid letter strokes, readable from either end.
  const letters=['7447117','7444447','5557555','7555557','7555557','4444447','0000000','6556556','5555557','7447117'];
  for(const s of [-1,1])for(let k=0;k<letters.length;k++)for(let j=0;j<7;j++){
    const row=Number(letters[k][j]);
    for(let i=0;i<3;i++)if(row & (4>>i))
      box(s*((k-4.5)*.13+(i-1)*.031),2.68+(.03*(3-j)),s===1?3.014:-4.126,.031,.031,.022,black);
  }
  const g=mergeGeometries(parts);
  if(damaged){
    const pos=g.attributes.position;
    for(let i=0;i<pos.count;i++)if(pos.getZ(i)>2.65)pos.setZ(i,2.65+(pos.getZ(i)-2.65)*.62);
    g.computeVertexNormals();
  }
  return g;
}
