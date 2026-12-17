import * as T from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { BuildingFootprint, ParkFootprint } from './BlockoutCity';

type Place='school'|'hospital'|'bank'|'park'|'power'|'arcade'|'lab';
export type Site={type:Place,x:number,z:number,h:number,turn:number,name:string};
// Each lot is on the same 90 m grid as the surrounding towers. Local +Z is the entrance.
export const sites:Site[]=[
  {type:'hospital',x:28,z:118,h:68,turn:-1,name:'MERCY HOSPITAL'},
  {type:'hospital',x:-28,z:118,h:68,turn:1,name:'MERCY  •  PEDIATRICS'},
  {type:'school',x:-28,z:152,h:16,turn:1,name:'MIDTOWN HIGH SCHOOL'},
  {type:'park',x:28,z:152,h:0,turn:-1,name:'Riverside Park'},
  {type:'school',x:118,z:-152,h:16,turn:-1,name:'P.S.  27   •   EAST SIDE'},
  {type:'bank',x:118,z:-28,h:22,turn:0,name:'FEDERAL RESERVE'},
  {type:'bank',x:-152,z:62,h:19,turn:0,name:'UNION BANK'},
  {type:'power',x:28,z:-118,h:14,turn:0,name:'MIDTOWN   /   POWER EXCHANGE'},
  {type:'arcade',x:-62,z:-118,h:30,turn:0,name:'G L A S S    A R C A D E'},
  {type:'lab',x:28,z:-28,h:57,turn:0,name:'VALE INSTITUTE'},
  {type:'park',x:118,z:28,h:0,turn:0,name:'Liberty Gardens'},
  {type:'park',x:-118,z:118,h:0,turn:1,name:'West End Green'},
];
export const siteAt=(x:number,z:number)=>sites.find(s=>Math.round(x)===s.x && Math.round(z)===s.z);
const ink=0x162634,steel=0x46525a,glass=0x365569,trim=0xd5d4c9,brick=0x994f3b,red=0xc52534;
const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,16),leaf=new T.IcosahedronGeometry(1,1);
const surface=new T.MeshStandardMaterial({roughness:.68});
const signs=new Map<string,T.MeshBasicMaterial>();

// Instancing keeps all the individual window frames, steps, railings and foliage
// in just a few draw calls per block. Text is drawn once, never in the game loop.
class Block {
  group=new T.Group();
  private models=new Map<T.BufferGeometry,{matrix:T.Matrix4,tint:number}[]>();
  constructor(parent:T.Group,x:number,z:number,turn=0){
    this.group.position.set(x,.36,z);this.group.rotation.y=turn*Math.PI/2;
    parent.add(this.group);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,rz=0,shape:T.BufferGeometry=cube){
    if(!this.models.has(shape))this.models.set(shape,[]);
    const matrix=new T.Matrix4().makeRotationZ(rz).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    this.models.get(shape)!.push({matrix,tint});
  }
  sign(label:string,bg:string,x:number,y:number,z:number,w:number,h:number,angle=0,fg='#faf8ed'){
    if(typeof document==='undefined')return;
    const key=label+bg+fg;
    let material=signs.get(key);
    if(!material){
      const c=document.createElement('canvas');
      c.width=768;c.height=Math.max(64,Math.min(768,Math.round(c.width*h/w)));
      const ctx=c.getContext('2d')!;
      ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold '+Math.floor(c.height*.64)+'px '+(label.includes('BANK')||label.includes('RESERVE')?'Georgia':'Arial');
      ctx.fillText(label,c.width*.5,c.height*.54,c.width*.92);
      const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      material=new T.MeshBasicMaterial({map,side:T.DoubleSide});signs.set(key,material);
    }
    const plane=new T.Mesh(new T.PlaneGeometry(w,h),material);
    plane.position.set(x,y,z);plane.rotation.y=angle;this.group.add(plane);
  }
  finish(){
    const col=new T.Color();
    for(const [shape,list] of this.models){
      const batch=new T.InstancedMesh(shape,surface,list.length);
      list.forEach(({matrix,tint},i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,col.setHex(tint))});
      batch.receiveShadow=batch.castShadow=true;this.group.add(batch);
    }
    this.models.clear();
  }
}

function lawn(b:Block){
  const box=b.box.bind(b);
  box(0,.01,0,29,.04,29,0x678544);
  for(let i=0;i<12;i++)box(i*2.4-13.2,.036,0,2.4,.013,28.94,i%2?0x75954f:0x6b9047);
  box(0,.057,0,3.4,.026,29,0xb7a88c);box(0,.064,0,29,.026,3.3,0xb7a88c);
  box(0,.125,0,3.85,.16,3.85,0xdbd9ca,0,cylinder);
  box(0,.238,0,3.46,.18,3.46,0x328397,0,cylinder);
  for(let k=0;k<3;k++)box(0,.32+k*.58,0,1.22-k*.32,.36,1.22-k*.32,trim,0,cylinder);
  box(0,.94,0,.22,1.7,.22,steel,0,cylinder);
  for(const s of [-1,1])for(const j of [-1,1]){
    for(let k=0;k<6;k++)box(s*(3.4+k*1.85),.31,j*13.8,1.79,.53,.79,0x446539);
    for(let i=0;i<3;i++)box(s*6,.54+i*.23,j*2.39,3,.13,.16,0x875439);
    box(s*6,.487,j*2.05,3,.13,.72,0xac7345);
    for(const x of [-1,1])box(s*6+x,.26,j*2.05,.14,.53,.55,steel);
  }
  // Small play area with slide, climbing frame and safety flooring.
  box(7,.071,-7,8,.04,8,0xb97556);
  for(const s of [-1,1]){
    box(8+s*.68,1.38,-7,.105,2.7,.11,0xf2af36);
    for(let k=0;k<7;k++)box(8,.33+k*.32,-7,1.36,.08,.13,0x25566f);
    box(6.34,1.26,-7+s*.59,4.03,.25,.12,0xf3bb24,.55);
  }
  box(6.34,1.18,-7,4.04,.16,1.17,0x3b89a9,.55);
}
function facade(b:Block,s:Site){
  const {type,h,name}=s;
  const bank=type==='bank',school=type==='school',hospital=type==='hospital',power=type==='power';
  const box=b.box.bind(b),sign=b.sign.bind(b);
  const color=school?brick:bank?0xcabda5:power?0x686f72:hospital?0xe3e5dd:0x2d465a;
  const edge=bank?0xf3e4c6:school?0xdabfa2:hospital?0x819ea6:0x778896;
  const floor=bank?5:3.68;
  const height=h-.3;
  box(0,height*.5,0,26,height,26,color);
  box(0,h-.27,0,26.33,.54,26.33,edge);
  box(0,h-.018,0,25.7,.04,25.7,steel);
  for(const side of [-1,1]){
    for(let row=0,y=6.1;y<height-.72;y+=floor,row++){
      const band=bank||school?.28:.16;
      box(0,y-1.32,side*13.065,26.26,band,.2,edge);
      box(side*13.065,y-1.32,0,.2,band,26.26,edge);
      for(let k=-4;k<=4;k++){
        const x=k*2.8;
        if(bank&&Math.abs(k)<3&&row<2)continue;
        const light=(row*291+k*137+s.x+side*3)%11;
        const pane=light===0?0xced6ce:light%4===0?0x53778a:light%3===0?0x466377:glass;
        const span=bank?1.59:school?2.06:2.61;
        box(x,y,13.045*side,span,.64*floor,.087,pane);
        box(side*13.045,y,x,.087,.64*floor,span,pane);
        box(x,y,13.117*side,.073,.65*floor,.09,ink);
        box(side*13.117,y,x,.09,.65*floor,.075,ink);
        if(!hospital || row<4){
          box(x,y+.74,13.12*side,span,.071,.075,ink);
          box(side*13.12,y+.74,x,.075,.071,span,ink);
        }
      }
    }
    for(let j=0;j<4;j++){
      box(side*(4.76+2.3*j),2.1,13.04,2,3.55,.094,glass);
      box(13.04*side,2.1,side*(1.4+j*2.9),.094,3.53,2.6,glass);
    }
    box(side*1.52,1.85,13.1,2.91,3.7,.16,ink);
    box(side*1.52,2,13.21,2.71,3.22,.052,0x577587);
    box(side*.32,1.44,13.28,.063,.91,.068,trim);
    for(let k=0;k<3;k++)box(side*(5+k*2.91),.51,13.73,.19,1.02,.19,steel);
  }
  if(bank){
    for(let k=-3;k<=3;k++)box(k*3.5,.57,14.5,3.45,1.16,2,0xad9e8a);
    for(let k=0;k<6;k++)box(0,k*.18+.1,17.44-k*.48,24,.2,.5,edge);
    for(let k=-3;k<=3;k++){
      if(!k)continue;
      const x=k*3.48;
      box(x,5.45,15,.54,8.7,.54,edge,0,cylinder);
      for(const y of [1.26,9.62])box(x,y,15,1.56,.54,1.52,edge);
    }
    box(0,10.72,14.45,24,1.68,3.67,0xdbc7a4);
    box(0,11.81,14.45,25,.52,4,edge);
    sign(name,'#d9c5a2',0,10.72,16.31,20,1.58,0,'#312e2c');
    for(const x of [-1,1])box(x*6,13.39,15.45,12.9,.45,1.87,edge,-x*.237);
    for(let k=0;k<6;k++)box(0,12.21+k*.48,14.64,23-k*3.87,.5,1.59,0xc3b292);
    box(0,2.52,15.51,4.7,2.92,.08,0x443b2c);
    box(0,2.52,15.59,.071,2.9,.08,0xe8bc77);
  }else if(hospital){
    box(0,4.32,15.3,18,.8,5,0x911f2e);
    sign(s.x>0?'✚   EMERGENCY':'CHILDREN’S WARD','#b32030',0,4.33,17.84,16,.98);
    for(const x of [-8,8])box(x,2.1,17,.33,4.2,.33,steel);
    const side=-Math.sign(s.x);
    box(side*13.23,51,0,.28,2.45,23,0x126277);
    sign(name,'#126277',side*13.39,51,0,22,2.28,side*Math.PI/2);
    for(const y of [8,51]){
      box(0,y,13.23,23,2.45,.28,0x126277);
      sign(name,'#126277',0,y,13.391,22,2.28);
      box(-10.31,y+3,13.22,3.53,1.25,.33,red);box(-10.31,y+3,13.22,1.25,3.53,.36,red);
    }
    box(0,h+.064,0,9,.113,9,0x2a6264,0,cylinder);
    for(const x of [-2.2,2.2])box(x,h+.133,0,1.18,.06,8,white);
    box(0,h+.145,0,4.4,.06,1.31,white);
  }else if(school){
    box(0,8.25,13.61,8,16.45,1.31,0x854032);
    box(0,2.03,14.34,5.63,4,.2,ink);
    for(let k=-1;k<=1;k++)box(k*1.76,2.15,14.51,1.55,3.22,.15,0x4b7886);
    box(0,4.2,15.48,8,.4,3.36,edge);
    sign(name,'#1e3d4f',0,5.79,14.34,12.3,1.51);
    for(const x of [-3.34,3.34])box(x,2,16.74,.39,4,.39,edge);
    sign('P S','#174157',0,11.03,14.29,3.6,3.6,0,'#f6cf60');
    for(const x of [-1,1])box(6.1*x,16.31,0,13,.78,26,edge);
  }else{
    box(0,4.03,15,18,.55,4.5,edge);
    sign(name,power?'#cb6c15':type==='lab'?'#152d39':'#1a5d6c',0,5.72,13.31,21.8,2.12);
    if(power)for(const side of [-1,1])for(let k=0;k<3;k++){
      const x=side*(5.6+k*2.56);
      box(x,1.58,15,2.15,3.16,2.35,steel);
      for(let j=0;j<9;j++)box(x-.87+j*.21,1.61,16.18,.09,2.67,.31,0x93a5a6);
      for(let j=0;j<5;j++)box(x,3.36+j*.21,15,.28,.16,.28,0x966f52,0,cylinder);
    }
    if(type==='arcade')for(let k=-6;k<=6;k++){
      box(1.66*k,2.02,16.86,.057,4.1,.068,trim);box(1.66*k,4.64,15,.06,.09,4.1,trim);
    }
    if(type==='lab')for(const x of [-1,1])box(10.66*x,h*.5,13.17,.46,h,.25,0x82d8c8);
  }
}
const white=0xf4f2dd;

// Place the architecture in the world so that patrols, dialogue and action
// scenes all see the same buildings, including their physical roofs.
export function landmarks(parent:T.Group,physics:PhysicsWorld,buildings:BuildingFootprint[],parks:ParkFootprint[],hooks:T.Vector3[]){
  for(const s of sites){
    if(!s.h){parks.push({x:s.x,z:s.z,w:29,d:29});continue}
    const b=new Block(parent,s.x,s.z,s.turn);
    facade(b,s);b.finish();
    physics.createStaticBox(s.x,.36+s.h/2,s.z,13,s.h/2,13,0);
    buildings.push({x:s.x,z:s.z,w:26,h:s.h,d:26});
  }
  for(const p of parks){
    const site=siteAt(p.x,p.z);
    const b=new Block(parent,p.x,p.z,site?.turn);
    lawn(b);
    if(site){
      b.sign(site.name,'#25493c',4.9,1.32,14.41,6.2,1.11);
      for(const x of [2.3,7.5])b.box(x,.93,14.3,.12,1.86,.14,steel);
    }
    for(const x of [-11,-5,5,11])for(const z of [-10,6,11]){
      if(x>0&&z<0)continue;
      const h=4.1+Math.cos(x*z*3);
      b.box(x,h/2,z,.17,h,.17,0x55432b,0,cylinder);
      for(let i=0;i<4;i++){
        b.box(x+Math.sin(i*2),h+i*.54,z+Math.cos(i*2),1.87,1.81,1.93,
          [0x375f41,0x567842,0x638d42,0x81a049][i],i,leaf);
      }
      hooks.push(b.group.localToWorld(new T.Vector3(x,h+1,z)));
    }
    b.finish();
  }
  const helipad=new Block(parent,0,119);
  helipad.sign('✚    MERCY MEDICAL CENTER    /    AIR RESCUE','#167280',0,46.8,5.09,24,1.28);
  helipad.sign('MERCY   /   EMERGENCY   ↓','#b42127',0,46.8,-5.09,21,1.28,Math.PI);
  for(const s of [-1,1]){
    helipad.box(s*1.6,47.69,0,.66,.044,5.4,white);
    for(let j=0;j<6;j++)helipad.box(s*(3+j*2.3),47.79,4.66,.24,.22,.24,red);
  }
  helipad.box(0,47.695,0,3.4,.04,.76,white);
  helipad.finish();

  const station=new Block(parent,-140,-180);
  for(const s of [-1,1]){
    station.box(0,10.2,4.46*s,37,1.15,4.6,steel);
    station.box(0,10.81,2.57*s,37,.12,.48,0xffb72b);
    for(let k=-2;k<=2;k++)station.box(k*8,12.61,s*5.6,.16,4.3,.16,steel);
    station.box(0,14.84,4.66*s,37,.32,4.06,0x476572);
    station.sign('CROSSRAIL   •   MIDTOWN','#13263a',-8,13,5.42*s,11,1.32,-Math.PI/2);
    station.sign('CROSSRAIL   /   EASTBOUND   →','#1c3851',0,10.05,s*6.8,20,1.17,s<0?Math.PI:0);
    physics.createStaticBox(-140,10.56,-180+s*4.46,18.5,.575,2.3);
  }
  station.finish();
  const square=new Block(parent,0,90);
  for(const s of [-1,1]){
    square.box(s*12.5,14,-11,6.4,28,.93,ink);
    for(let k=0;k<6;k++){
      square.sign(['BROADWAY','NY • 24','SHOWTIME','STUDIO 9','TIMES SQ','LIVE'][k],
        ['#b72129','#114473','#bb761b','#792441','#3b3764','#b21a23'][k],s*12.5,2.4+k*4.58,-10.49,6.06,4.42);
    }
    square.sign('TIMES SQUARE','#175847',s*10.1,4.6,5,4.65,.78);
    square.box(s*11.8,2.39,4.89,.105,4.78,.105,steel);
  }
  square.finish();
  canalCrossing(parent,physics);
  const spire=new Block(parent,0,-294.5);
  for(const x of [-16,-9,9,16])spire.box(x,105,.41,.63,210,.88,0x708692);
  for(const y of [8,80,160,203])spire.sign('M E R I D I A N    /    S P I R E','#162638',0,y,.15,18,2.16);
  spire.finish();
}

// Crossrail runs east-west above Canal Street. The station concourse spans
// the intersection. Leave both traffic lanes open below the platform.
function canalCrossing(parent:T.Group,physics:PhysicsWorld){
  const b=new Block(parent,-90,-180);
  const box=b.box.bind(b);
  const solid=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{
    box(x,y,z,w,h,d,color);
    physics.createStaticBox(x-90,y+.36,z-180,w/2,h/2,d/2);
  };
  const bone=0xc2b8a1, dark=0x263439, iron=0x365651, mortar=0x6c5749;
  // The rail bed already has a collider. Tie both platforms into its outer edges.
  solid(0,8.62,0,56,1.0,24,dark);
  for(const s of [-1,1]){
    solid(0,9.67,7.06*s,56,1.22,9.68,0x8a8579);
    box(0,10.30,2.53*s,56,.045,.43,0xeebf56);
    for(let j=-28;j<=28;j++)box(j,10.93,11.82*s,.058,1.34,.058,dark);
    for(const y of [10.45,11.02,11.60])box(0,y,s*11.82,56.1,.082,.1,dark);
    for(let j=-2;j<=2;j++){
      const x=j*12;
      box(x,11.98,s*8.5,.108,3.4,.108,iron);
      box(x,13.72,s*8.5,2.6,.15,.42,ink);
      box(x,13.62,s*8.5,2.42,.08,.34,0xffecc6);
    }
    // Concrete shoulder walls, rusticated foundations and glazed brick courses.
    for(const side of [-1,1]){
      const x=side*18.75;
      solid(x,4.06,s*10.52,18.5,8.12,2.94,mortar);
      box(x,.87,s*12.04,18.63,1.74,.19,0x756f63);
      for(let r=0;r<13;r++)for(let j=0;j<15;j++){
        const px=side*(10.13+j*1.22+.43*(r%2));
        box(px,2+r*.47,s*12.04,1.193,.444,.128,[0x8b5141,0x9c5a47,0x96513d,0x854b38][(r*7+j*13)%4]);
      }
      for(const col of [10.2,14.6,23.2]){
        box(side*col,4.03,s*12.15,1.31,8.12,.64,bone);
        for(const y of [.84,1.68,5.12,7.64])box(side*col,y,s*12.16,1.56,.29,.78,0x8f8878);
        box(side*(col-.42),3.75,s*12.49,.13,3.5,.085,0x746d60);
      }
      // Black and yellow clearance boards on the leading edge of each pier.
      box(side*9.93,2.42,s*12.56,.71,2.85,.1,0x151b1b);
      for(let k=0;k<5;k++)box(side*9.93,1.36+.53*k,s*12.63,.74,.24,.06,0xfdb83f,side*.51);
      b.sign('4.8 m','#ecae29',side*10.18,5.91,s*12.55,1.6,.84,s===1?0:Math.PI,'#10171a');
      box(side*7.76,8.58,s*12.19,.52,.78,.32,0x131815);
      box(side*7.76,8.58,s*12.39,.3,.45,.11,0xf7ab28);
    }
    // Curved stone ring with independent voussoirs, backed by a barrel vault.
    for(let j=-15;j<=15;j++){
      const x=j*.62;
      const y=7.21-.027*x*x;
      box(x,(8.16+y)*.5,s*11.77,.64,8.16-y,.62,mortar);
      box(x,y+.32,s*12.21,.67,.71,.46,j%4?bone:0xa89e89,-Math.atan(.054*x));
    }
    box(0,7.42,s*12.34,1.02,1.06,.42,0xe1d6bc);
    box(0,9.15,s*12.04,56,2.07,.48,iron);
    for(let j=-27;j<28;j+=2)box(j,9.15,s*12.34,.109,2.02,.14,0x203637);
    for(const y of [8.1,9.84,10.18])box(0,y,s*12.1,56,.154,.77,0x263e3b);
    b.sign('CANAL STREET','#113934',0,9,s*12.55,10.56,1.48,s===1?0:Math.PI);
    for(const x of [-17,17])b.sign('CROSSRAIL   •   PLATFORM  2','#163250',x,9,s*12.55,10.1,1.24,s===1?0:Math.PI);
  }
  for(let i=-9;i<=9;i++){
    const y=7.21-.027*i*i;
    solid(i,(8.13+y)/2,0,1,8.13-y,23.92,i%2?0x252a2b:0x2a3030);
  }
  for(let j=-3;j<=3;j++){
    for(const x of [-5,5]){
      box(x,6.27,j*3.52,1.73,.21,.66,0x141c20);
      box(x,6.14,j*3.52,1.54,.123,.54,0xffd290);
    }
    for(const s of [-1,1])box(8.29*s,5.2,j*3.52,.24,.24,3.61,0x66483b);
  }
  b.finish();
}
