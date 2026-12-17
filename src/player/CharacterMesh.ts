import {uniform} from './Uniforms';
import {roster} from './Roster';
import { damp, dampAngle } from 'maath/easing';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SwingVisualState } from './WebSwinger';

export type CharacterAnimState = 'idle' | 'walk' | 'sprint' | 'jump' | 'flight' | 'fall' | 'swing' | 'dive' | 'climb' | 'glide';

const cloth = 0x151d2a, plate = 0x303d51, edge = 0x7a8fa2, black = 0x080d16;
const red = 0xeb2333, darkRed = 0x661327, cream = 0xfff4da;
const plasma = cream;
const down = new THREE.Vector3(0,-1,0);
const material = new THREE.MeshStandardMaterial({ vertexColors:true, metalness:0, roughness:.84 });
material.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec3 N = inverseTransformDirection(normal,viewMatrix);
    float key = dot(N,normalize(vec3(-.72,1.,-.41)));
    float rim = max(0.,1.-max(0.,dot(normal,normalize(vViewPosition))));
    vec3 ink = mix(vec3(.38,.46,.62),vec3(.69,.78,.89),smoothstep(-.48,-.43,key));
    ink = mix(ink,vec3(1.5,1.32,1.1),smoothstep(.09,.12,key));
    ink += smoothstep(.68,.71,key)*.34;
    float glint=pow(max(0.,dot(N,normalize(vec3(.45,.71,.53)))),16.);
    outgoingLight = vColor.rgb*mix(ink,vec3(.4+max(key,0.)*1.15),.48) + outgoingLight*.19;
    outgoingLight += vec3(.32,.51,.76)*(glint*.48+.32*pow(rim,3.));
    outgoingLight += vec3(.98,.76,.43)*smoothstep(.68,.77,rim)*max(0.,key);
    outgoingLight *= 1.-.88*smoothstep(.77,.86,rim);
    #include <opaque_fragment>
  `);
};
const outline = new THREE.MeshBasicMaterial({side:THREE.BackSide,color:0x101726});
outline.onBeforeCompile = shader=>{
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal*.0032;');
};

// Each articulated segment batches its shell, fabric, trims and fittings.
type Ring = [y: number, width: number, depth: number, color: number, z?: number];
export class Part extends THREE.Group {
  private pieces: THREE.BufferGeometry[] = [];
  constructor(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    super();
    parent.add(this);
    this.position.set(x, y, z);
  }
  addPiece(g: THREE.BufferGeometry, tint: number) {
    const c = new THREE.Color(tint);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    this.pieces.push(g);
  }
  shell(...rings: Ring[]) {
    for (let j = 1; j < rings.length; j++) {
      const points: number[] = [], indices: number[] = [];
      for (const [y, w, d, , z = 0] of [rings[j-1], rings[j]]) {
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8;
          points.push(Math.sin(a)*w, y, Math.cos(a)*d + z);
        }
      }
      for (let i = 0; i < 16; i++) {
        const k = (i + 1) % 16;
        indices.push(i, i+16, k, k, i+16, k+16);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      this.addPiece(g,rings[j][3]);
    }
    return this;
  }
  pad(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    this.addPiece(new THREE.SphereGeometry(1,12,8).scale(w,h,d).translate(x,y,z),color);
    return this;
  }
  strip(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rotation=0) {
    this.addPiece(new THREE.BoxGeometry(w,h,d).rotateZ(rotation).translate(x,y,z),color);
    return this;
  }
  // Beveled triangular plates, point order independent.
  plate(points:number[][], tint:number, depth=.008) {
    const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
    const g=new THREE.ExtrudeGeometry(shape,{depth,bevelSize:.0018,bevelThickness:.002,bevelSegments:1});
    const p=g.attributes.position;
    // Map the planar outline onto the curved chest or helmet.
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i);
      let nearest=points[0],d=Infinity;
      for(const pt of points){
        const diff=(pt[0]-x)**2+(pt[1]-y)**2;
        if(diff<d){nearest=pt;d=diff}
      }
      p.setZ(i,p.getZ(i)+nearest[2]);
    }
    g.computeVertexNormals();
    g.setIndex(Array.from({length:p.count},(_,i)=>i));
    this.addPiece(g,tint);
    return this;
  }
  tube(points:number[][], radius:number, color:number){
    const curve=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    this.addPiece(new THREE.TubeGeometry(curve,12,radius,7,false),color);
    return this;
  }
  replaceSkin(){
    for(const c of [...this.children])if(c instanceof THREE.Mesh && (c.material===outline||c.material===material)){
      if(c.material===material)c.geometry.dispose();
      this.remove(c);
    }
    return this;
  }
  finish() {
    const geometry = mergeGeometries(this.pieces);
    this.add(new THREE.Mesh(geometry,material), new THREE.Mesh(geometry,outline));
    this.pieces = [];
    return this;
  }
}

function limb(hips: Part, torso: Part, side: number) {
  const x = -side;
  const thigh = new Part(hips, x*.096).shell(
    [.05,.06,.075,cloth],[-.09,.107,.113,cloth],[-.21,.11,.113,cloth],
    [-.225,.096,.103,black],[-.244,.095,.102,plate],[-.255,.093,.1,black],
    [-.385,.069,.075,cloth],[-.435,.065,.067,black]
  ).pad(x*.077,-.16,0,.045,.109,.08,plate)
    .strip(x*.11,-.169,0,.04,.12,.126,black).strip(x*.13,-.14,0,.015,.032,.121,edge)
    .strip(x*.14,-.154,.035,.01,.035,.016,red).finish();
  const shin = new Part(thigh,0,-.435).shell(
    [0,.066,.065,black],[-.105,.083,.089,plate,-.015],[-.125,.083,.087,black,-.015],
    [-.164,.081,.084,plate,-.012],[-.33,.052,.061,cloth],[-.344,.055,.063,edge],
    [-.357,.056,.064,black],[-.371,.055,.064,plasma],[-.43,.055,.066,black]
  ).pad(0,0,0,.071,.074,.073,black).pad(0,0,.054,.076,.094,.043,plate)
    .strip(0,-.192,-.09,.022,.112,.024,edge).finish();
  const boot = new Part(shin,0,-.43).shell(
    [.064,.067,.076,red],[0,.073,.081,darkRed],[-.04,.076,.14,cloth,.052],
    [-.071,.071,.14,black,.052],[-.085,.072,.14,red,.052],[-.094,.07,.139,black,.052],
    [-.095,.001,.001,black,.052]
  ).pad(0,-.032,.134,.067,.034,.06,plate)
    .strip(0,.005,-.08,.039,.105,.014,red).strip(x*.071,-.027,.046,.01,.027,.113,red)
    .strip(0,-.005,.094,.111,.014,.048,black).finish();
  const arm = new Part(torso,x*.228,.446).shell(
    [.04,.061,.06,plate],[-.08,.091,.096,cloth],[-.18,.086,.088,plate],
    [-.2,.09,.09,red],[-.28,.069,.075,cloth],[-.31,.052,.053,black]
  ).pad(0,0,0,.102,.101,.114,darkRed).pad(x*.013,.022,0,.099,.089,.115,black)
   .pad(x*.017,.03,0,.1,.086,.117,plate).pad(0,-.039,0,.105,.016,.111,red).finish();
  const forearm = new Part(arm,0,-.31).shell(
    [0,.052,.054,black],[-.063,.082,.085,plate],[-.082,.082,.084,black],
    [-.211,.052,.056,cloth],[-.236,.05,.053,black],[-.25,.051,.054,plasma],
    [-.273,.048,.048,black]
  ).pad(0,0,0,.055,.058,.056,cloth).strip(x*.056,-.16,0,.038,.19,.066,black)
   .strip(x*.077,-.16,0,.009,.132,.024,plasma).pad(0,-.31,.007,.047,.064,.058,black)
   .pad(x*.029,-.316,.006,.028,.043,.049,plate)
   .pad(-x*.041,-.323,.047,.024,.044,.024,cloth);
  const fingers=new Part(forearm,0,-.345,.004);
  for(let i=0;i<4;i++){
    const z=.047-.029*i;
    fingers.addPiece(new THREE.CapsuleGeometry(.014,.058-i*.004,3,7)
      .rotateX((i-1.5)*.19).translate(0,-.034,z),cloth);
    fingers.pad(0,-.058+i*.002,z+(1.5-i)*.008,.014,.022,.014,plate);
  }
  fingers.finish();
  forearm.finish();
  const hand = new THREE.Object3D();
  hand.position.set(0,-.33,0);
  forearm.add(hand);
  return {side, thigh, shin, boot, arm, forearm, hand, fingers};
}

export class CharacterMesh {
  public readonly root = new THREE.Group();
  private readonly hips = new Part(this.root,0,.95).pad(0,0,0,.187,.124,.128,cloth)
    .shell([.11,.161,.115,plate],[.092,.171,.123,edge],[.032,.18,.133,black],[.014,.177,.129,plate])
    .strip(0,.062,-.128,.101,.052,.024,plate).finish();
  private readonly torso = new Part(this.hips);
  private readonly head = new Part(this.torso,0,.64,.024);
  private readonly limbs = [limb(this.hips,this.torso,1),limb(this.hips,this.torso,-1)];
  private readonly ribbons: THREE.Mesh[] = [];
  private readonly aim = new THREE.Vector3();
  private readonly target = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();
  private readonly rotation = new THREE.Quaternion();
  private readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.26,.86),new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      varying vec2 tex;
      void main(){
        tex=uv;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 tex;
      void main(){
        vec2 p = tex-.5;
        gl_FragColor = vec4(.007,.009,.025,.78*exp(-dot(p,p)*21.));
      }
    `
  }));
  private phase = 0;
  private time = 0;
  private impact = 0;
  private previousVy = 0;

  private readonly eyes=new Part(this.head,0,.072,0);
  private readonly lips=new Part(this.head,0,-.014,0);
  private readonly fins:Part[]=[];
  private readonly jets:THREE.Group[]=[];
  private readonly wings=new THREE.Group();
  private canopy=0;
  private roll=0;
  brace=0;
  smash=0;
  dodge(){this.roll=.61}
  get rolling(){return this.roll>0}
  private lastGround=false;
  private readonly palm=new THREE.Vector3();
  constructor(private readonly partner=false, readonly rival?:string) {
    this.shadow.rotation.x = -Math.PI/2;
    this.shadow.position.y = .021;
    this.root.add(this.shadow);
    if(rival && (roster.some(r=>r.name===rival)||rival==='Officer'||rival==='Sergeant')){
      uniform(rival,this.root,this.hips,this.torso,this.head,this.eyes,this.lips,this.limbs);
      if(rival==='Iron Man'){
        for(const {boot} of this.limbs){
          const jet=new THREE.Group();
          for(const core of [true,false]){
            const cone=new THREE.Mesh(new THREE.ConeGeometry(core?.047:.083,1,14).rotateX(Math.PI).translate(0,-.5,0),
              new THREE.MeshBasicMaterial({color:core?0xe9ffff:0x51caff,transparent:true,opacity:core?.94:.48,depthWrite:false,blending:THREE.AdditiveBlending}));
            cone.scale.y=core?.32:.49;
            jet.add(cone);
          }
          jet.position.set(0,-.088,.023);
          boot.add(jet);this.jets.push(jet);
        }
      }
      return;
    }
    const rook=rival==='Dreadweight',ghost=rival==='Mirage',vale=rival==='Vale';
    const officer=rival==='Officer',pilot=rival==='Pilot',voltra=rival==='Voltra';
    const hero=!partner&&!rival, water=rival==='Tidebreaker', nurse=rival==='Mom';
    const base=officer?0x152235:pilot?0x364c41:vale?0x302b40:water?0x06394a:nurse?0x358a94:hero?0x122441:rook?0x493f35:ghost?0x251c31:partner?0x3d3552:0x07406a;
    const armor=officer?0x263857:pilot?0x455e53:vale?0xaba4c1:water?0x039fb8:nurse?0x54a5b0:hero?0x1256a4:rook?0xcd761e:ghost?0x483446:partner?0xec9746:0x098497;
    const light=officer?0xdab15e:pilot?0xeddabe:vale?0x9cfa54:water?0x7bffff:hero?0xf0f4fc:rook?0xffc050:ghost?0xf82c25:partner?cream:0xbcffff;
    const dark=officer||pilot?0x101727:rook?0x272627:ghost?0x150f21:partner?0x3f2843:0x102944;
    // Color the entire rig before batching the costume pieces.
    const palette=new Map([[red,armor],[darkRed,dark],[cloth,base],[plate,armor],[cream,light],[edge,light]]);
    const replacement=new THREE.Color();
    for(const part of [this.hips]){
      part.traverse(node=>{
        if(!(node instanceof THREE.Mesh) || node.material!==material)return;
        const attr=node.geometry.attributes.color;
        for(let i=0;i<attr.count;i++){
          const col=palette.get(replacement.fromBufferAttribute(attr,i).getHex());
          if(col!==undefined) {
            replacement.setHex(col);
            attr.setXYZ(i,replacement.r,replacement.g,replacement.b);
          }
        }
      });
    }
    this.torso.shell([.654,.076,.078,dark],[.563,.098,.092,base],
      [.495,.216,.133,armor],[.407,.235,.149,base],[.32,.193,.125,base],
      [.207,.15,.108,base],[.113,.155,.111,base],[.054,.16,.115,dark]);
    this.torso.pad(0,.556,-.003,.109,.07,.104,dark);
    if(rook){
      this.root.scale.set(1.65,1.26,1.42);
      this.torso.strip(0,.321,-.113,.538,.48,.232,black)
        .strip(0,.324,.099,.437,.313,.169,0x655341)
        .strip(0,.334,.19,.354,.206,.034,black);
      for(let i=0;i<6;i++)this.torso.strip(0,.26+i*.03,.208,.28,.013,.023,0x9b7956);
      this.head.pad(0,.05,0,.187,.201,.165,0xad6221);
      for(const [r,z,c] of [[.168,.082,black],[.154,.115,0x997145],[.123,.124,0x192328],[.1,.135,0x482313]]){
        this.head.addPiece(new THREE.CylinderGeometry(r,r,.077,24).rotateX(Math.PI/2).translate(0,.054,z),c);
      }
      this.head.pad(0,.053,.166,.083,.083,.039,0xce3e0a)
        .pad(0,.053,.19,.046,.046,.033,0xffdb56)
        .pad(0,.053,.22,.018,.018,.007,cream);
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        this.head.pad(.14*Math.cos(a),.054+.14*Math.sin(a),.158,.01,.01,.009,edge);
      }
      for(const {arm,forearm,side} of this.limbs){
        const x=-side;
        this.torso.tube([[.106*x,.54,.08],[.22*x,.606,.065],[.246*x,.4,.203],[.156*x,.24,.155]],.026,black)
          .strip(.21*x,.632,-.15,.091,.385,.108,0x36373b)
          .strip(.21*x,.798,-.15,.096,.064,.115,armor);
        new Part(arm).strip(x*.06,0,0,.252,.233,.335,armor)
          .strip(x*.06,-.079,0,.26,.052,.344,black)
          .strip(x*.06,.04,.17,.171,.033,.017,cream).finish();
        const piston=new Part(forearm).strip(0,-.157,0,.217,.307,.224,black)
          .strip(0,-.148,.022,.243,.224,.227,armor).pad(0,-.345,0,.125,.119,.14,0x433c34);
        for(let j=-1;j<=1;j++)piston.strip(j*.07,-.16,.14,.025,.147,.013,black,-.42);
        piston.finish();
      }
    }else if(ghost){
      this.root.scale.set(.84,1.09,.9);
      this.head.shell([.34,.001,.001,black,-.109],[.253,.089,.105,0x3d2735,-.06],
        [.164,.18,.206,0x281c2a],[.044,.204,.177,0x211622],[-.112,.208,.141,black],
        [-.16,.172,.14,black]).pad(0,.046,.134,.151,.156,.091,0x0e0a13);
      for(let i=0;i<6;i++)this.head.pad(0,.037-i*.02,.191,.116-i*.007,.026,.042,i%2?0x382c40:0x523951);
      for(const x of [-1,1]){
        this.head.plate([[x*.014,.089,.237],[x*.108,.121,.201],[x*.063,.072,.221],[x*.027,.068,.236]],0xff5417)
          .plate([[x*.086,.16,.174],[x*.033,.199,.183],[x*.188,.133,.153],[x*.162,-.109,.103],[x*.123,.119,.157]],0x66102a);
        this.torso.plate([[x*.015,.127,.152],[x*.127,.544,.189],[x*.317,.674,.084],[x*.2,.318,.098],[x*.265,-.243,.081]],0x96142a)
          .strip(x*.052,.277,.161,.023,.443,.016,red,-x*.54);
        const wing=new Part(this.torso,x*.16,.42,-.12);
        for(let j=0;j<4;j++)wing.plate([[0,.098,0],[x*(.93-j*.121),.66-j*.364,-.24],
          [x*(.53-j*.082),.229-j*.317,-.22],[x*.03,-.18,-.021]],j%2?0x7c1530:0x251726,.027);
        wing.finish();
        this.fins.push(wing);
      }
      for(const {arm,side} of this.limbs){
        const tip=new Part(arm);
        tip.addPiece(new THREE.ConeGeometry(.062,.244,7).rotateZ(side*.42).translate(-side*.044,.107,0),red);
        tip.finish();
      }
    }else{
      if(partner&&!officer&&!pilot)this.root.scale.set(.91,.96,.92);
      if(nurse){
        this.head.pad(.046,.168,.049,.085,.05,.081,0x2b171e);
        for(const {arm} of this.limbs)arm.scale.set(.79,.96,.79);
        for(const x of [-1,1])this.torso.tube([[x*.081,.539,.093],[0,.426,.147]],.009,cream);
      }
      if(officer||nurse||pilot){
        this.torso.pad(0,.336,.014,.216,.229,.142,base)
          .strip(-.105,.38,.143,.085,.058,.012,nurse?cream:light);
        if(nurse){
          this.torso.strip(-.105,.38,.155,.012,.052,.008,red).strip(-.105,.38,.155,.048,.012,.008,red);
        }else{
          this.torso.strip(.112,.359,.164,.09,.09,.02,black)
            .strip(.13,.437,.164,.01,.09,.01,black);
          for(let j=0;j<4;j++)this.torso.strip(.11,.34+.012*j,.177,.06,.004,.005,armor);
        }
      }else{
      for(const x of [-1,1]){
        this.torso.pad(x*.095,.403,.09,.116,.092,.062,armor);
        for(let j=0;j<3;j++)this.torso.pad(x*.049,.166+j*.052,.087+j*.01,.055,.037,.033,base);
        for(const f of [-1,1]){
          this.torso.plate([[0,.406,f*.178],[x*.217,.505,f*.108],[x*.168,.43,f*.139],[x*.022,.316,f*.156]],light)
            .tube([[x*.057,.304,f*.141],[x*.147,.345,f*.103],[x*.194,.382,f*.087]],.006,light)
            .tube([[x*.142,.152,f*.059],[x*.109,.231,f*.099],[x*.139,.28,f*.102]],.005,armor);
        }
        if(partner)this.torso.strip(x*.163,.337,.124,.054,.352,.048,dark,-x*.29);
      }
      if(voltra){
        this.torso.pad(0,.548,0,.19,.074,.16,0xe55727);
        for(const f of [-1,1])this.torso.plate([[.078,.509,f*.192],[-.089,.306,f*.185],[.006,.306,f*.183],[-.063,.156,f*.169],[.113,.353,f*.183],[.022,.353,f*.186]],0xffeb56);
      }
      else for(const f of [-1,1])this.torso.plate([[0,.465,f*.187],[.042,.375,f*.185],[0,.229,f*.147],[-.042,.375,f*.185]],0xe2ffff);
      }
      if(hero){
        // Aerodynamic hood, swept lens bezels and ceramic jaw guard.
        this.head.shell([.217,.001,.001,base],[.205,.056,.059,base],
          [.175,.094,.098,base],[.129,.117,.132,base],[.066,.121,.141,base],
          [.018,.108,.121,base,.012],[-.051,.079,.108,dark,.016],
          [-.09,.046,.072,dark,.033],[-.09,.001,.001,dark])
          .pad(0,.165,-.007,.015,.054,.129,0xee5133);
        for(const x of [-1,1]){
          this.head.plate([[x*.007,.096,.146],[x*.115,.153,.073],[x*.105,.044,.085],
            [x*.041,.022,.142],[x*.014,.045,.15]],black)
            .plate([[x*.017,.083,.158],[x*.11,.128,.108],[x*.09,.063,.128],
              [x*.044,.041,.149],[x*.027,.053,.157]],0xe9fcff)
            .plate([[x*.004,.018,.143],[x*.102,.037,.082],[x*.081,-.047,.096],[x*.019,-.074,.118]],armor)
            .tube([[x*.112,.068,.043],[x*.114,.09,-.04],[x*.037,.114,-.129],[0,.079,-.14]],.008,0xf45932)
            .pad(x*.116,.066,-.007,.016,.043,.041,dark);
          this.torso.tube([[x*.12,.195,-.082],[x*.154,.285,-.094],[x*.195,.376,-.092],[x*.217,.445,0]],.012,0xec4526);
          for(const f of [-1,1])this.torso.plate([[x*.008,.359,f*.193],[x*.107,.336,f*.124],[x*.066,.293,f*.146],[x*.011,.204,f*.138]],0xf04a29);
          this.addWing();
        }
        this.wings.visible=false;
        this.hips.add(this.wings);
      }else{
      const skin=pilot?0xd59a72:officer?0x985e41:vale?0xb88061:partner?0x995338:0xdf9362;
      const hair=vale?0x9196a0:partner?0x2b171e:0x101a29;
      this.head.shell([.206,.001,.001,skin],[.187,.071,.084,skin],[.135,.106,.119,skin],
        [.073,.106,.115,skin,.009],[.031,.098,.112,skin,.012],
        [-.024,.088,.096,skin,.019],[-.065,.056,.069,skin,.036],[-.071,.002,.002,skin,.046])
        .pad(0,.041,.124,.014,.029,.015,skin)
        .pad(0,.027,.136,.018,.01,.012,skin)
        .pad(0,.096,-.049,.121,.126,.109,hair)
        .pad(0,.174,-.007,.119,.077,.127,hair);
      this.lips.pad(0,0,.125,.034,.007,.006,0x461b1e)
        .pad(0,-.004,.128,.023,.003,.004,0xbc6463);
      for(const x of [-1,1]){
        this.eyes.pad(x*.046,0,.114,.031,.014,.008,0xfff1dd)
          .pad(x*.043,0,.121,.011,.012,.004,0x123543)
          .pad(x*.043,0,.125,.006,.008,.002,black)
          .pad(x*.04,.004,.127,.003,.003,.001,cream);
        this.head.strip(x*.046,.098,.119,.066,.009,.008,hair,x*(nurse?.04:.174));
        if(nurse||officer)this.head.pad(x*.108,.057,.004,.014,.033,.024,skin);
        else this.head.pad(x*.111,.06,-.017,.025,.061,.058,base)
          .pad(x*.129,.063,-.016,.012,.044,.042,armor)
          .strip(x*.137,.077,-.026,.009,.084,.016,light,0);
        if(!partner)this.head.plate([[x*.092,.045,.087],[x*.117,.133,.04],[x*.146,.219,-.092],
          [x*.125,.012,.006]],base);
        else this.head.pad(x*.099,.14,-.012,.027,.085,.11,hair);
      }
      if(officer){
        this.head.pad(0,.187,-.001,.137,.09,.143,base)
          .pad(0,.16,.102,.132,.014,.109,black)
          .pad(0,.201,.137,.026,.027,.005,light);
      }else if(pilot){
        this.head.pad(0,.148,-.037,.147,.138,.16,cream)
          .pad(0,.128,.073,.139,.05,.083,black)
          .tube([[.118,.06,0],[.139,-.013,.06],[.058,-.021,.123]],.009,black);
      }else if(nurse){
        this.head.pad(0,.184,-.127,.085,.083,.092,hair);
      }else if(partner){
        this.head.pad(0,.188,-.123,.123,.112,.114,hair)
          .tube([[.114,.059,.012],[.121,-.002,.074],[.055,-.017,.124]],.005,black)
          .pad(.048,-.017,.128,.017,.009,.009,black);
      }else{
        for(let j=-4;j<=4;j++){
          const c=j%2?hair:0x202e40;
          this.head.addPiece(new THREE.ConeGeometry(.045,.174,8)
            .rotateX(-.84).rotateZ(-.44+j*.056).translate(j*.022,.21-.003*j*j,.033),c);
        }
        this.head.plate([[-.097,.176,.081],[.079,.195,.099],[.021,.12,.132],[-.036,.153,.124],[-.086,.125,.085]],hair);
      }
      if(vale){
        this.head.pad(0,-.043,.055,.083,.047,.061,0x404050);
        for(const x of [-1,1]){
          this.head.strip(x*.046,.078,.124,.087,.007,.011,black);
          this.torso.tube([[x*.073,.53,.119],[x*.179,.403,.144],[x*.091,.207,.143]],.018,light);
        }
      }
      if(water)for(const x of [-1,1]){
        this.torso.pad(x*.186,.432,-.076,.144,.156,.122,0x1b848e);
        this.head.plate([[0,.076,.144],[x*.144,.188,.048],[x*.107,.024,.123]],0x15b7d6);
      }
      if(nurse){
        this.torso.tube([[.079,.537,.105],[.154,.492,.13],[.145,.322,.163],[.112,.284,.168]],.009,0x183245)
          .pad(.108,.28,.166,.029,.029,.009,0xaab9be);
      }
      this.lips.finish();this.eyes.finish();
      }
    }
    this.torso.finish();this.head.finish();
    for (let i=0;i<(ghost?2:0);i++) {
      const geo = new THREE.PlaneGeometry(1,1,16,2);
      const ribbon = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
        color:i?darkRed:red, emissive: 0x260005, side: THREE.DoubleSide
      }));
      ribbon.frustumCulled = false;
      this.torso.add(ribbon);
      this.ribbons.push(ribbon);
    }
  }

  private addWing(){
    const geo=new THREE.PlaneGeometry(1,1,10,5);
    const colors=[];
    for(let j=0;j<6;j++)for(let k=0;k<=10;k++)
      colors.push(...new THREE.Color(j===5||k===10?0xf24929:k===7||j===4?0xe6fbff:k%2?0x125593:0x103b72).toArray());
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const panel=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.48}));
    panel.frustumCulled=false;
    this.wings.add(panel);
  }

  private deploy(open:boolean,dt:number){
    if(!this.wings.children.length)return;
    this.canopy=THREE.MathUtils.damp(this.canopy,open?1:0,13,dt);
    this.wings.visible=this.canopy>.02;
    if(!this.wings.visible)return;
    this.limbs.forEach(({hand,side},i)=>{
      const geo=(this.wings.children[i] as THREE.Mesh).geometry;
      const p=geo.attributes.position;
      const tip=this.hips.worldToLocal(hand.getWorldPosition(this.palm));
      for(let row=0;row<6;row++)for(let col=0;col<=10;col++){
        const a=col/10,b=row/5,t=a*this.canopy;
        const span=(1-b)*tip.x-b*side*.265;
        const height=(1-b)*tip.y-b*.644;
        p.setXYZ(row*11+col,THREE.MathUtils.lerp(-side*.12,span,t),
          THREE.MathUtils.lerp(.45-b*.79,height,t),-.043+t*(1-b)*tip.z-.118*Math.sin(a*Math.PI));
      }
      p.needsUpdate=true;geo.computeVertexNormals();
    });
  }
  public getHandWorldPos(out: THREE.Vector3, side: number) {
    return this.limbs[side === 1 ? 0 : 1].hand.getWorldPosition(out);
  }

  public update(dt:number, state:CharacterAnimState, velocity:THREE.Vector3, rope:SwingVisualState, handSide:number, carrying=false, throwTime=0) {
    this.time += dt;
    const speed = Math.hypot(velocity.x,velocity.z);
    const brace=this.brace;
    const smash=this.smash;
    const climb = state==='climb';
    const run = state === 'walk' || state === 'sprint';
    const ground = run || state === 'idle';
    if(ground&&!this.lastGround&&this.previousVy < -5 && this.rival!=='Hulk' && this.rival!=='Iron Man')this.roll=.61;
    this.lastGround=ground;
    this.roll=ground?Math.max(0,this.roll-dt):0;
    const rollPhase=this.roll>0?1-this.roll/.61:0;
    const tuck=Math.sin(rollPhase*Math.PI);
    for(const jet of this.jets){
      jet.visible=state==='flight';
      jet.scale.y=(.8+Math.min(1.1,speed/60))+.12*Math.sin(this.time*32);
    }
    this.shadow.visible = ground;
    const swing = state === 'swing';
    const rise = THREE.MathUtils.clamp(velocity.y / 21,-1,1);
    const flight=state==='flight';
    const freefall=(state==='dive'||state==='glide') && !roster.some(r=>r.name===this.rival);
    const bank=rope.bankAngle;
    // Rotate the pelvis and shoulder girdle together in the air, keeping
    // the knees downstream of the torso even in a nearly vertical dive.
    dampAngle(this.hips.rotation,'x',flight?Math.min(1.37,speed*.036):freefall?(state==='glide'?1.24:1.65):swing?-.18*rise:0,.089,dt);
    if(this.roll>0)this.hips.rotation.x=rollPhase*2*Math.PI;
    dampAngle(this.hips.rotation,'z',swing?bank*.33:0,.103,dt);

    const blend = 1-Math.exp(-dt*(ground ? 26 : 12));
    if (ground && this.previousVy < -6) this.impact = Math.min(.27,-this.previousVy*.011);
    this.previousVy = velocity.y;
    this.impact *= Math.exp(-dt*8);
    if (climb) this.phase += dt*Math.min(16,Math.hypot(speed,velocity.y)*2.4)*Math.sign(velocity.y||1);
    if (run) this.phase += dt * Math.min(21, 7+speed*1.06);
    const stride = Math.min(1,speed/8);
    const height = ground ? (run ? .868+.053*Math.cos(2*this.phase) : .94) - this.impact-.139*brace-.287*smash : .92;
    this.hips.position.y += (height-this.hips.position.y)*blend;
    if(this.roll>0)this.hips.position.y=.94-.42*tuck;
    const lean = flight?.08:climb ? .09 : freefall ? .06 : swing ? .17 - rise*.49 : ground ? .08 + .25*stride + this.impact*2 : .57-rise*.51;
    dampAngle(this.torso.rotation,'x',lean-.43*brace+1.11*smash,.085,dt);
    this.torso.rotation.z += ((swing ? rope.bankAngle*.43 : 0)-this.torso.rotation.z)*blend;
    const twist = brace?.29*brace:run ? .18*Math.sin(this.phase) : swing ? -.29*handSide : .042*Math.sin(this.time*2);
    this.torso.rotation.y += (twist-this.torso.rotation.y)*blend;
    this.head.rotation.x=this.roll>0?.83*tuck:-this.torso.rotation.x*.62-(freefall?1.5:flight?Math.min(2,speed*.06):0)*.36;
    for (const {side,thigh,shin,boot,arm,forearm,fingers} of this.limbs) {
      const phase = this.phase + (side===1 ? 0 : Math.PI);
      const lead = side === handSide;
      let hip:number, knee:number, armPitch:number, spread:number, elbow:number;
      dampAngle(fingers.rotation,'z',freefall || climb || (swing&&!lead)?0:side*1.35,.055,dt);
      if(flight){
        knee=.1;hip=-.08+side*.05;armPitch=.26;elbow=-.05;spread=.31;
      }else if(freefall){
        knee=.26+.13*Math.sin(this.time*3+side);
        hip=-.13+side*.076;
        armPitch=.08;
        elbow=-.12;
        spread=1.47+.075*Math.cos(this.time*2.9+side);
      }else if(climb) {
        // Two-link contact targets in wall space. Opposite hands and feet
        // clear the surface on the recovery stroke, then plant against it.
        const pull=Math.sin(phase);
        const reach=.31-.1*Math.max(0,Math.cos(phase));
        const drop=.54-.215*pull;
        knee=2*Math.acos(Math.min(1,Math.hypot(reach,drop)/.865));
        hip=-Math.atan2(reach,drop)-knee*.5;
        const y=.21-.235*pull,z=.39-.12*Math.max(0,-Math.cos(phase));
        elbow=-2*Math.acos(Math.min(1,Math.hypot(y,z)/.64));
        armPitch=-Math.atan2(z,-y)-elbow*.5-.09;
        spread=.08;
      } else if (ground) {
        // Two-link solve, with the foot planted during stance and lifted on return.
        const reach = run ? .416*stride*Math.sin(phase) : .072*side;
        const lift = run ? Math.max(0,Math.cos(phase))**2*.35*stride : 0;
        const drop = height - .094 - lift;
        knee = 2*Math.acos(Math.min(1,Math.hypot(drop,reach)/.865));
        hip = -Math.atan2(reach,drop)-knee*.5;
        armPitch = run ? .56 + Math.sin(phase)*stride : .34 + .04*Math.cos(this.time*2+side);
        spread = .17;
        elbow = run ? -1.42 : -.38-this.impact;
      } else {
        const sway = Math.sin(this.time*4.2)*.16*side;
        const extension = swing ? THREE.MathUtils.clamp((rope.anchorPoint.y-this.root.position.y)/48,0,1) : 0;
        knee = swing ? (lead?1.74:.49)+.37*rise+sway+.24*rope.ropeTension : (lead ? 1.34 : .56) + .36*rise + sway;
        hip = (lead ? -.9 : .12) - rise*.8 - extension*(lead ? .44 : .05) + sway - (swing && lead ? .38 : 0);
        armPitch = swing ? .8 : .25 + rise*.34;
        spread = swing ? .97 : 1.37 - .22*rise;
        elbow = swing ? -.34 : -.19;
      }
      if(brace>0 || smash>0){
        hip=THREE.MathUtils.lerp(hip,brace?-.61-side*.44:-.94,brace||smash);
        knee=THREE.MathUtils.lerp(knee,brace?.92+side*.32:1.55,brace||smash);
      }
      if(this.roll>0){hip=-2.42*tuck;knee=2.64*tuck;armPitch=-1.72*tuck;spread=.21;elbow=-1.2*tuck;}
      thigh.rotation.x += (hip-thigh.rotation.x)*blend;
      thigh.rotation.z += (-side*(brace || smash?.36:flight?.085:freefall ? .24 : climb ? .18 : ground ? .044 : lead ? .61 : .26)-thigh.rotation.z)*blend;
      damp(shin.rotation,'x',knee,ground ? .034 : .068,dt);
      boot.rotation.x += ((climb ? .19-hip-knee : ground ? -hip-knee : .48)-boot.rotation.x)*blend;
      if(brace>.02){
        armPitch=-.82+.075*side+.085*Math.sin(this.time*5);
        elbow=-.62+.14*side;spread=.064;
      }else if(smash>.01){
        armPitch=-1.19;elbow=-.12;spread=.4;
      }else if(this.rival==='Hulk' && throwTime>0 && !carrying){
        armPitch=-2.78;elbow=-.37;spread=.62;
      }else if(carrying || (throwTime>0 && (!this.rival || side===(this.rival==='Captain America'?-1:1)))){
        armPitch = carrying ? -2.89 : -1.33;
        spread = .22;
        elbow = -.25;
      }
      if (swing && lead && !carrying) {
        arm.getWorldPosition(this.aim);
        this.aim.subVectors(rope.anchorPoint,this.aim).normalize();
        this.torso.getWorldQuaternion(this.rotation);
        this.aim.applyQuaternion(this.rotation.invert());
        this.target.setFromUnitVectors(down,this.aim);
        elbow = -.08;
      } else {
        this.target.setFromEuler(this.angles.set(armPitch,0,-side*spread,'ZXY'));
      }
      // Curl the fingers around a taut line and spread them on a dive.
      const grip=swing && lead || carrying || brace>.1 || smash>.1;
      fingers.rotation.x=THREE.MathUtils.damp(fingers.rotation.x,grip?-1.43:ground?-.38:-.12,23,dt);
      arm.quaternion.slerp(this.target,1-Math.exp(-22*dt));
      forearm.rotation.x += (elbow-forearm.rotation.x)*blend;
    }

    this.deploy(state==='glide',dt);
    this.animateCloth(Math.min(1,speed/18));
  }

  public pose(time:number,talking:boolean,portrait=false) {
    this.time = time;
    this.torso.rotation.set(0,0,0);
    this.hips.rotation.set(0,0,0);
    this.hips.position.y=.95;
    this.wings.visible=false;
    for(const jet of this.jets)jet.scale.y=.92+.14*Math.sin(time*29);
    this.shadow.visible = false;
    this.torso.rotation.x = .06+.019*Math.sin(time*2.5);
    this.head.rotation.y = (this.partner ? .21 : -.23)+Math.sin(time*1.4)*.08;
    this.head.rotation.x = (portrait?.22:.04)+Math.sin(time*7)*(talking?.058:.013);
    this.eyes.scale.y=1-.94*Math.pow(Math.max(0,Math.cos(time*1.82)),120);
    this.lips.scale.y=talking?.87+.44*Math.sin(time*21)+.21*Math.sin(time*31):.48;
    for(const wing of this.fins)wing.rotation.y=Math.sign(wing.position.x)*(.24+.32*Math.sin(time*3.7));
    for(const {arm,forearm,side,thigh,shin} of this.limbs) {
      arm.rotation.set(.29,0,-side*.18);
      forearm.rotation.x = -.51;
      if(talking && side===1) {
        arm.rotation.x = -.47+.2*Math.sin(time*4);
        forearm.rotation.x = -1.54+.28*Math.cos(time*3);
      }
      thigh.rotation.x = -.16;
      shin.rotation.x = .32;
      if(portrait && this.rival==='Hulk'){
        arm.rotation.set(-2.76,0,-side*.94);
        forearm.rotation.x=-.81;
        thigh.rotation.z=-side*.38;
        for(const f of this.limbs)f.fingers.rotation.z=f.side*1.47;
      }else if(portrait && this.rival==='Iron Man'){
        arm.rotation.set(.37,0,-side*.43);
        forearm.rotation.x=-.16;
        thigh.rotation.x=side===1?-.44:.15;
        shin.rotation.x=side===1?.69:.32;
      }else if(portrait && this.rival==='Captain America'){
        arm.rotation.set(-.07,0,-side*.39);
        forearm.rotation.x=side===1?-1.18:-1.14;
        thigh.rotation.z=-side*.21;
      }else if(portrait) {
        arm.rotation.x = side===1 ? -.36 : .51;
        arm.rotation.z = side===1 ? -.2 : .45;
        forearm.rotation.x = side===1 ? -1.09 : -.72;
        thigh.rotation.x = side===1 ? -1.41 : .32;
        shin.rotation.x = side===1 ? 1.68 : .67;
      }
    }
    this.animateCloth(.65);
  }

  private animateCloth(flow:number) {
    for (let i=0;i<this.ribbons.length;i++) {
      const geo = this.ribbons[i].geometry;
      const pos = geo.attributes.position;

      for (let n=0;n<pos.count;n++) {
        const t = (n%17)/16, across = Math.floor(n/17)-1;
        const wave = this.time*(4+flow*8) - t*7+i;
        pos.setXYZ(n,
          .092+t*(.27+.12*i+.08*Math.sin(wave)) + across*.046*(1-t*.65),
          .566 + t*(-.38+flow*.52+.082*Math.sin(wave)) + across*.035,
          -.07 - t*(.36+flow*.6-i*.134) + across*across*.018);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
  }
}
