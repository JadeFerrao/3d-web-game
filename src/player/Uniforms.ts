import * as T from 'three';
import type {Part} from './CharacterMesh';

type Limb={side:number,thigh:Part,shin:Part,arm:Part,forearm:Part,boot:Part,fingers:Part};
const black=0x10131d,red=0xc41d22,gold=0xf4a83b,white=0xf0f2ea,blue=0x154780;
function star(part:Part,r:number,y:number,z:number){
  part.plate(Array.from({length:10},(_,k)=>{
    const a=k*Math.PI/5,s=k%2?r*.43:r;
    return [s*Math.sin(a),y+s*Math.cos(a),z];
  }),white);
}
// Alternate silhouettes use the same articulated joint positions as the traversal rig.
export function uniform(role:string,root:T.Group,hips:Part,body:Part,head:Part,eyes:Part,lips:Part,limbs:Limb[]){
  const iron=role==='Iron Man',hulk=role==='Hulk',cap=role==='Captain America',widow=role==='Black Widow';
  const patrol=role==='Officer',sergeant=role==='Sergeant',police=patrol||sergeant;
  const skin=hulk?0x4d9342:patrol?0x945232:sergeant?0xc4855c:0xe4a077;
  const suit=iron?red:hulk?skin:cap?blue:widow?0x1c212d:patrol?0x1c3454:0x4b6480;
  const pants=hulk?0x533661:police?0x15233a:suit;
  const boot=hulk?skin:iron||cap?red:black;
  const glove=hulk||police?skin:boot;
  const belt=cap?0x72442c:black;
  root.scale.set(...(hulk?[1.48,1.26,1.38]:widow?[.82,.97,.88]:patrol?[.94,.99,.98]:sergeant?[.87,.94,.91]:[1,1,1]) as [number,number,number]);
  hips.replaceSkin().pad(0,0,0,hulk?.216:.18,.127,.127,pants)
    .shell([.111,.169,.126,pants],[.042,.184,.139,hulk?pants:belt],[.008,.178,.131,pants]);
  if(!hulk)hips.strip(0,.075,.14,.094,.054,.016,iron?gold:widow?red:0xc3b597);
  const shoulders=hulk?.3:police?.197:.231;
  body.shell([.655,.074,.078,skin],[.555,.094,.086,hulk||police||widow?skin:suit],
    [.485,shoulders,.14,suit],[.4,shoulders+.009,.16,suit],[.29,shoulders*.84,.132,suit],
    [.183,widow?.13:hulk?.2:.162,.11,suit],[.092,.166,.116,suit],[.055,.175,.116,suit]);
  if(iron){
    head.shell([.216,.018,.02,red],[.2,.083,.089,red],[.15,.117,.119,red],[.033,.119,.128,red],
      [-.067,.084,.099,red,.024],[-.084,.056,.068,0x94161c,.036],[-.084,.001,.001,red]);
    head.plate([[-.101,.151,.091],[-.051,.177,.124],[-.035,.133,.144],[.035,.133,.144],
      [.051,.177,.124],[.101,.151,.091],[.105,.059,.099],[.059,-.044,.133],[.043,-.063,.128],
      [-.043,-.063,.128],[-.059,-.044,.133],[-.105,.059,.099]],gold)
      .strip(0,-.033,.145,.092,.008,.012,black);
    body.plate([[-.094,.425,.183],[.094,.425,.183],[0,.303,.183]],black)
      .plate([[-.07,.412,.196],[.07,.412,.196],[0,.328,.196]],0xc6ffff);
    for(let j=0;j<3;j++)body.pad(0,.149+j*.054,.104,.125,.039,.04,j%2?0xa31618:red);
  }else{
    const hair=hulk?0x10241b:widow?0x991f11:0x322124;
    const jaw=hulk?.115:widow?.067:.087;
    head.shell([.204,.023,.033,skin],[.174,.086,.09,skin],[.116,.11,.122,skin],
      [.048,.109,.118,skin,.009],[-.023,jaw,.102,skin,.018],[-.068,jaw*.78,.073,skin,.039],[-.069,.004,.004,skin,.045])
      .pad(0,.034,.125,.016,.029,.015,skin).pad(0,.02,.135,.02,.012,.015,skin);
    lips.pad(0,0,.124,hulk?.074:.035,hulk?.036:.007,.006,widow?0x9d2224:0x4a1d1a);
    if(hulk)lips.strip(0,.013,.13,.111,.015,.008,white).strip(0,-.014,.13,.095,.011,.008,white);
    if(cap){
      head.pad(0,.117,-.015,.127,.113,.145,blue)
        .strip(0,.151,.135,.014,.072,.01,white,-.35).strip(.024,.151,.135,.014,.072,.01,white,.35)
        .strip(.012,.143,.137,.031,.011,.009,white);
      star(body,.109,.399,.177);star(body,.095,.399,-.177);
      body.shell([.304,.205,.147,white],[.108,.175,.122,white]);
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5;
        body.addPiece(new T.BoxGeometry(.058,.193,.016).rotateY(a).translate(.185*Math.sin(a),.205,.137*Math.cos(a)),red);
      }
    }else{
      head.pad(0,.162,-.015,.125,.077,.139,hair).pad(0,.092,-.074,.12,.127,.077,hair);
      if(hulk)for(let j=-4;j<=4;j++)
        head.addPiece(new T.ConeGeometry(.048,.123,6).rotateZ(-j*.13).rotateX(-.52).translate(j*.024,.207-j*j*.002,.036),hair);
      if(widow){
        head.pad(0,.061,-.111,.154,.193,.079,hair);
        body.strip(0,.294,.15,.014,.342,.018,0xb8bac0);
        hips.plate([[-.032,.099,.154],[.032,.099,.154],[0,.072,.156]],black)
          .plate([[-.032,.046,.154],[.032,.046,.154],[0,.072,.156]],black);
      }
      if(police){
        head.shell([.246,.114,.111,suit],[.205,.139,.155,suit],[.145,.121,.129,black])
          .pad(0,.239,0,.118,.02,.119,suit).pad(0,.145,.112,.13,.014,.102,black)
          .pad(0,.203,.156,.026,.029,.005,gold);
        if(sergeant)head.pad(0,.06,-.153,.082,.083,.067,hair);
        body.strip(0,.315,.093,.362,.31,.138,0x172437)
          .strip(0,.327,-.116,.367,.307,.108,0x172437)
          .pad(.089,.402,.174,.035,.042,.007,gold)
          .strip(-.085,.41,.176,.091,.069,.029,black)
          .strip(-.113,.479,.174,.007,.109,.006,black);
        const badge=new T.Mesh(new T.PlaneGeometry(.314,.081),new T.MeshBasicMaterial({map:patch()}));
        badge.position.set(0,.386,-.176);badge.rotation.y=Math.PI;body.add(badge);
      }
    }
    for(const x of [-1,1]){
      const z=cap?.154:.119;
      eyes.pad(x*.045,0,z,.031,.013,.007,white).pad(x*.045,0,z+.006,.011,.012,.004,hulk?0x20350a:0x213442)
        .pad(x*.043,.004,z+.01,.003,.003,.002,white);
      head.strip(x*.049,.098,z,.068,hulk?.023:.009,.009,hair,x*(hulk?.34:.14))
        .pad(x*.109,.057,0,.017,.032,.024,skin);
      if(cap)head.plate([[0,.128,.143],[x*.11,.132,.09],[x*.119,.029,.083],[x*.043,.037,.135],[0,.051,.145]],blue)
        .strip(x*.12,.105,-.006,.011,.033,.084,white);
      if(widow)for(let k=0;k<4;k++)
        head.tube([[x*.027,.192,.061],[x*.102,.136,.08-k*.036],[x*(.116+.008*k),.048,.044-.04*k],
          [x*.129,-.049,.05-.041*k],[x*.154,-.094,.022-.034*k]],.027,k%2?hair:0xc3421b);
    }
    eyes.finish();lips.finish();
  }
  for(const {arm,forearm,thigh,shin,boot:foot,side,fingers} of limbs){
    const x=-side;
    if(iron){
      head.plate([[.008*x,.083,.154],[.098*x,.106,.119],[.086*x,.064,.128],[.016*x,.056,.155]],black)
        .plate([[x*.017,.079,.165],[x*.088,.093,.142],[x*.079,.074,.144],[x*.022,.065,.165]],0xcaffff)
        .pad(x*.116,.063,0,.019,.061,.063,0x981315);
      body.pad(x*.121,.428,.096,.131,.09,.077,red)
        .strip(x*.128,.394,-.139,.095,.229,.056,0x8c151a,-x*.19)
        .strip(x*.126,.397,-.17,.024,.153,.012,gold,-x*.19);
    }
    if(hulk){
      body.pad(x*.142,.403,.106,.162,.115,.093,skin)
        .pad(x*.132,.387,-.092,.172,.17,.101,skin);
      for(let k=0;k<3;k++)body.pad(x*.067,.15+.069*k,.116,.072,.047,.047,skin);
    }
    if(widow||cap)body.strip(x*.127,.409,-.132,.042,.264,.023,belt,x*.45);
    if(widow)body.tube([[x*.078,.541,.088],[x*.045,.462,.153],[0,.39,.168]],.014,black);
    if(police||widow||cap)for(const j of [1,2])
      hips.strip(x*(.06+j*.045),.054,.111,.047,.086,.057,belt);
    arm.position.x=x*shoulders;
    const r=hulk?.146:police||widow?.074:.093;
    const upper=iron?gold:suit;
    arm.replaceSkin().pad(0,0,0,r*1.16,r*1.07,r*1.17,suit)
      .pad(0,-.153,0,r,.178,r,upper).pad(0,-.291,0,r*.67,.068,r*.7,upper);
    if(police)arm.strip(x*r,-.072,0,.014,.079,.066,gold).pad(0,-.24,0,r*.89,.116,r*.9,skin);
    if(iron)arm.pad(0,.03,0,.128,.089,.127,red);
    arm.finish();
    forearm.replaceSkin().shell([.015,r*.69,r*.69,glove],[-.076,r,r,glove],[-.221,r*.72,r*.72,glove],
      [-.246,r*.72,r*.72,iron?gold:widow?0xb68743:glove],[-.285,r*.59,r*.59,glove])
      .pad(0,-.32,0,r*.78,r*.84,r*.75,glove).pad(-x*r*.58,-.317,.033,r*.34,r*.54,r*.37,glove);
    if(widow)for(let k=0;k<5;k++)forearm.strip(x*.055,-.15+k*.019,0,.036,.012,.092,0xd5a150);
    if(iron)forearm.pad(-x*.067,-.319,.012,.009,.039,.037,0xe0ffff);
    if(cap&&x>0){
      const shield=new T.Group();shield.name='shield';
      const front=new T.MeshStandardMaterial({color:red,metalness:.25});
      for(const [k,tint] of [red,white,red,blue].entries()){
        const mesh=new T.Mesh(new T.CylinderGeometry(.375-k*.072,.375-k*.072,.033,48).rotateX(Math.PI/2),
          k===0?front:new T.MeshStandardMaterial({color:tint}));
        mesh.position.z=k*.023;shield.add(mesh);
      }
      const emblem=new T.Shape();
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5,l=j%2?.06:.144;
        if(!j)emblem.moveTo(0,l);else emblem.lineTo(Math.sin(a)*l,Math.cos(a)*l);
      }
      const mesh=new T.Mesh(new T.ShapeGeometry(emblem),new T.MeshBasicMaterial({color:white}));
      mesh.position.z=.093;shield.add(mesh);
      shield.position.set(.14,-.418,.144);shield.rotation.set(1.18,.34,0);
      forearm.add(shield);
    }
    forearm.finish();
    fingers.replaceSkin();
    for(let j=0;j<4;j++)fingers.pad(0,-.032,(j-1.5)*r*.32,r*.16,r*.52,r*.18,glove);
    fingers.finish();
    const w=hulk?.146:widow?.092:.105;
    thigh.position.x=x*(hulk?.131:.095);
    thigh.replaceSkin().shell([.053,w*.73,w*.82,pants],[-.104,w,w,pants],[-.26,w*.94,w,pants],
      [-.301,w*.94,w*.93,iron?gold:pants],[-.399,w*.69,w*.68,hulk?skin:iron?gold:pants],[-.445,w*.62,w*.65,boot]);
    if(hulk)for(let k=-2;k<=2;k++)thigh.plate([[k*.039-.031,-.278,.135],[k*.039+.031,-.278,.135],[k*.039,-.354+.016*(k%2),.119]],pants);
    if(police||widow)thigh.strip(x*.093,-.182,0,.059,.187,.124,black).pad(0,-.184,0,w+.005,.027,w+.007,black);
    thigh.finish();
    shin.replaceSkin().pad(0,0,0,w*.69,.078,w*.74,boot);
    shin.shell([0,w*.64,w*.63,pants],[-.097,w*.84,w*.88,police?pants:boot],[-.153,w*.82,w*.92,police?pants:boot],
        [-.356,w*.55,w*.6,police?pants:boot],[-.443,w*.56,w*.62,boot]);
    if(iron)shin.pad(0,-.16,.073,.051,.148,.033,gold);
    shin.finish();
    foot.replaceSkin().pad(0,-.028,.053,w*.77,.069,.151,boot)
      .pad(0,-.068,.054,w*.79,.023,.147,hulk?skin:black).finish();
  }
  hips.finish();body.finish();head.finish();
}
let policePatch:T.CanvasTexture|undefined;
function patch(){
  if(policePatch || typeof document==='undefined')return policePatch??null;
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
  const g=canvas.getContext('2d')!;g.fillStyle='#0c1723';g.fillRect(0,0,256,64);
  g.fillStyle='white';g.font='bold 56px Arial';g.textAlign='center';g.fillText('POLICE',128,53);
  policePatch=new T.CanvasTexture(canvas);policePatch.colorSpace=T.SRGBColorSpace;return policePatch;
}
