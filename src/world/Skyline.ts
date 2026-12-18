import * as THREE from 'three';
import type { Weather } from './Weather';
import type { BuildingFootprint } from './BlockoutCity';

// The sky and glass use the same atmospheric palette in display space.
const atmosphere = `
  uniform vec3 sun;
  uniform float daylight,dusk,rain,clockTime;
  vec3 horizon(vec3 d) {
    float warmth = pow(max(0., dot(d, sun)), 6.);
    vec3 day=mix(vec3(.79,.877,.92),vec3(1.,.964,.804),warmth);
    vec3 gold=mix(vec3(.89,.49,.37),vec3(1.,.81,.48),warmth);
    return mix(mix(vec3(.095,.146,.26),mix(day,gold,dusk),daylight),
      mix(vec3(.081,.112,.194),vec3(.52,.61,.68),daylight),rain);
  }
`;

export function addSky(scene: THREE.Scene, weather:Weather) {
  // Precompute tileable noise. Four filtered samples replace per-pixel noise loops.
  const data = new Uint8Array(256*256);
  let seed = 42;
  for (let i=0; i<data.length; i++) {
    seed = Math.imul(seed,1664525)+1013904223 | 0;
    data[i] = seed >>> 24;
  }
  const noise = new THREE.DataTexture(data,256,256,THREE.RedFormat);
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.needsUpdate = true;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800,32,20),new THREE.ShaderMaterial({
    depthWrite:false, side:THREE.BackSide,
    uniforms:{...weather.sky,clouds:{value:noise}},
    vertexShader:`
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader:atmosphere+`
      uniform sampler2D clouds;
      varying vec3 dir;
      void main(){
        vec3 d = normalize(dir);
        float h = max(d.y,0.);
        float s = max(0.,dot(d,sun));
        float r = length(d-sun);
        vec3 sky = mix(horizon(d),vec3(.21,.658,.895),smoothstep(-.08,.48,h));
        sky = mix(sky,vec3(.07,.35,.74),smoothstep(.32,.98,h));
        sky=mix(sky,vec3(.185,.225,.46),dusk*smoothstep(.02,.65,h));
        sky=mix(sky,mix(vec3(.018,.034,.094),horizon(d),exp(-h*5.)),(1.-daylight));
        sky=mix(sky,vec3(.086,.104,.149)+daylight*.27,rain*smoothstep(.0,.27,h));
        vec2 stars=floor(d.xz/(h+.1)*340.);
        float star=fract(sin(dot(stars,vec2(65.7,32.3)))*13484.);
        sky+=vec3(.75,.81,1.)*smoothstep(.998,.9999,star)*(1.-daylight)*h;
        float moon=length(d-normalize(vec3(-sun.x,-sun.y,-.48)));
        sky+=vec3(.7,.84,1.)*(1.-daylight)*(1.-smoothstep(.033,.036,moon)+.31*exp(-moon*12.));
        vec2 p = d.xz*vec2(.014,.021)/(h+.105)+clockTime*.00058;
        float n = texture2D(clouds,p).r*.57+texture2D(clouds,p*2.4).r*.26
          +texture2D(clouds,p*6.).r*.115+texture2D(clouds,p*14.).r*.055;
        float shade = texture2D(clouds,p+vec2(.0012,-.0006)).r;
        vec3 cloud = mix(vec3(.75,.867,.925),vec3(1.,.998,.94),smoothstep(.16,.51,shade));
        cloud*=mix(vec3(.076,.1,.19),mix(vec3(1.),vec3(1.,.64,.42),dusk),daylight)*(1.-.53*rain);
        sky = mix(sky,cloud,smoothstep(.48-.21*rain,.67-.16*rain,n)*smoothstep(.005,.12,h));
        sky += (vec3(.26,.18,.087)*pow(s,13.) + vec3(1.,.69,.35)*exp(-r*14.))*daylight*(1.-rain);
        sky = mix(sky,vec3(1.,1.,.97),(1.-smoothstep(.032,.034,r))*(1.-rain));
        #ifndef TONE_MAPPING
          sky = pow(max(sky,vec3(0.)),vec3(2.2));
        #endif
        gl_FragColor = vec4(sky,1.);
      }
    `
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 100;
  scene.add(sky);
}

export function buildSkyline(group: THREE.Group, buildings: BuildingFootprint[], weather:Weather, rng:()=>number) {
  const towers = [...buildings];
  const glass = new THREE.ShaderMaterial({
    uniforms:weather.sky,
    vertexShader:`
      varying vec3 world, norm, size, local;
      varying float seed;
      void main(){
        size = vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
        local = (position+.5)*size;
        world = (instanceMatrix*vec4(position,1.)).xyz;
        norm = normal;
        seed = fract(dot(instanceMatrix[3].xz, vec2(.0423,.137)));
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader:atmosphere+`
      varying vec3 world, norm, size, local;
      varying float seed;
      float random(vec2 p){
        vec3 q = fract(vec3(p.xyx)*.1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 eye = world-cameraPosition;
        vec3 dir = normalize(eye);
        vec3 ref = reflect(dir,norm);
        float side = abs(norm.z);
        float w = mix(size.z,size.x,side);
        float x = mix(local.z,local.x,side);
        float y = local.y;
        float edge = min(x,w-x);
        float top = size.y-y;
        float up = smoothstep(0.,85.,world.y);
        float light = max(dot(norm,sun),0.);
        float lit = smoothstep(.025,.14,light);
        float dist=length(eye);
        float high = smoothstep(.0,70.,y);
        bool brick = seed<.37;
        bool office = seed>.67;
        vec3 stone = brick ? mix(vec3(.625,.306,.24),vec3(.934,.602,.402),seed*2.6)
          : mix(vec3(.954,.883,.72),vec3(.98,.955,.89),seed);
        if(office) stone=mix(vec3(.35,.52,.58),vec3(.179,.31,.416),high);
        vec3 exposure = mix(vec3(.55,.642,.77),vec3(1.066,1.,.895),lit);
        exposure *= .78+.22*up;
        vec3 color = stone*exposure;
        vec3 roomLight=vec3(0.);
        if(abs(norm.y)<.5){
          vec2 grid = round(vec2(w/(office?1.87:brick?3.29:2.73), size.y/(brick?3.58:3.87)));
          vec2 st=vec2(x/w,y/size.y)*grid;
          vec2 cell=floor(st);
          vec2 uv=fract(st);
          vec2 frame=min(uv,1.-uv);
          float room=random(cell+seed*47.);
          float tint=random(vec2(cell.y,seed));
          // A second skyline reflected in the sky-facing panes.
          float skyline=random(vec2(floor((ref.x+ref.z)*37.),seed));
          float skylineEdge = .26*skyline - .13 + .19*(1.-high);
          float skyMask = smoothstep(skylineEdge-.01,skylineEdge+.01,ref.y);
          vec3 glass=mix(vec3(.08,.169,.24),vec3(.149,.35,.48),high);
          glass+=skyMask*mix(vec3(.32,.425,.46),vec3(.125,.326,.483),smoothstep(.06,.84,ref.y));
          glass += vec3(.18,.157,.11)*smoothstep(.58,.655,fract((ref.x-ref.z+ref.y)*3.))*skyMask;
          glass+=vec3(.72,.587,.22)*pow(max(0.,dot(sun,ref)),52.);
          glass*=.79+.29*room;
          if(room>.69 && !office) glass=mix(glass,stone*exposure,.5*step(.52+.18*tint,uv.y));
          if(brick && dist<85.) {
            vec2 bond=vec2(x*2.8+.5*mod(floor(y*6.),2.),y*6.);
            color *= .89+.11*step(.072,min(fract(bond.x),fract(bond.y)));
          }
          vec2 margin = office?vec2(.026,.065):brick?vec2(.237,.179):vec2(.14,.14);
          float windowEdge=min(frame.x-margin.x,frame.y-margin.y);
          if(windowEdge>-.029) color = stone*exposure*1.19;
          if(windowEdge>-.006) color = vec3(.089,.156,.198);
          if(windowEdge>.016){
            color = glass;
            float blinds=.5+.5*step(.19,fract(uv.y*14.));
            float glow=step(.58,room)*(.52+.4*uv.y)*blinds;
            roomLight=mix(vec3(1.,.68,.32),vec3(.54,.8,1.),step(.84,tint))*glow;
            if(!office && (abs(uv.y-.51)<.015 || abs(uv.x-.5)<.012))roomLight*=.18;
            color+=vec3(.61,.285,.13)*dusk*skyMask*lit;
            color*=.88+.12*smoothstep(.03,.145,frame.x);
            color*=.85+.15*smoothstep(.04,.149,frame.y);
            if(!office && (abs(uv.y-.51)<.015 || abs(uv.x-.5)<.012)) color*=.56;
            if(uv.y>1.-margin.y-.063 || uv.x<margin.x+.051) color*=.65;
          }
          if(!office && frame.x>.075 && abs(uv.y-margin.y+.035)<.022) color=vec3(.92,.87,.72)*exposure;
          if(!office && mod(cell.y,5.)==0. && uv.y<.105) color=stone*exposure*(uv.y>.055?1.14:.48);
          if(edge<.38 || top<1.05) color=stone*exposure;
          if(top<.22) color=exposure;
          if(y<4.12) {
            color=glass*.73;
            roomLight=vec3(.65,.41,.209)*step(.11,fract(x*.53))*(1.-step(3.56,y))*step(.58,y);
            if(fract(x*.53)<.07 || y<.59 || y>3.76)color=stone*exposure;
            if(y>2.6 && y<2.79) color*=.19;
          }
          color *= .74+.26*smoothstep(0.,.86,edge);
          color *= .72+.28*smoothstep(0.,8.,y);
        } else {
          vec2 plan=local.xz-size.xz*.5;
          vec2 parapet=size.xz*.5-abs(plan);
          color=mix(vec3(.35,.398,.424),vec3(.758,.746,.68),seed);
          color*=.88+.12*step(.032,min(fract(local.x*.43),fract(local.z*.43)));
          float lip=min(parapet.x,parapet.y);
          color*=.64+.36*smoothstep(.31,1.,lip);
          if(lip<.32) color=vec3(.932,.896,.774);
          if(seed>.74){
            vec2 mark=abs(plan-vec2(3.5,-3.));
            if(length(mark)<6.16)color=vec3(.175,.347,.326);
            if(abs(length(mark)-5.68)<.154 || (abs(mark.x-1.66)<.39 && mark.y<2.8)
               || (mark.x<1.66 && mark.y<.41)) color=vec3(1.,.829,.263);
          } else {
            vec2 panes=fract(plan*.41);
            if(plan.x>1. && plan.x<8. && abs(plan.y)<6.)
              color=mix(vec3(.28,.35,.378),vec3(.255,.461,.565),
                step(.076,min(panes.x,panes.y))*(.77+.23*panes.x));
          }
        }
        color*=mix(vec3(.175,.232,.36),mix(vec3(1.),vec3(1.11,.79,.68),dusk),daylight);
        color*=1.-.27*rain;
        color+=roomLight*(1.-daylight+.13*rain);
        vec3 mist=mix(horizon(dir)*.78,horizon(dir),smoothstep(100.,540.,dist));
        color = mix(color,mist,1.-exp(-dist*dist*.0000049-dist*(.00182+.0035*rain)));
        #ifndef TONE_MAPPING
          color = pow(max(color,vec3(0.)),vec3(2.2));
        #endif
        gl_FragColor = vec4(color,1.);
      }
    `
  });
  const cube = new THREE.BoxGeometry();
  const mesh = new THREE.InstancedMesh(cube,glass,towers.length);
  mesh.castShadow = true;
  const trims = new THREE.InstancedMesh(cube,new THREE.MeshStandardMaterial({color:0x828487}),towers.length*5);
  const matrix = new THREE.Matrix4();
  let count = 0;
  const detail = (x:number,y:number,z:number,w:number,h:number,d:number) => {
    trims.setMatrixAt(count++,matrix.makeScale(w,h,d).setPosition(x,y,z));
  };
  towers.forEach(({w,d,h,x,z},i)=>{
    mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,h/2+.36,z));
    detail(x,h+.21,z,w+.37,.26,d+.37);
    if (rng()<.66) {
      detail(x-w*.22,h+1.44,z+d*.2,w*.28,2.2,d*.28);
      if (h>72) detail(x-w*.22,h+6,z+d*.2,.22,12,.22);
    }
    if(i<buildings.length) {
      detail(x,4.26,z,w+1.23,.36,d+1.23);
      detail(x,h-1.34,z,w+.46,.3,d+.46);
    }
  });
  trims.count = count;
  group.add(mesh,trims);
  return glass;
}

// Share the scanned materials across intersections, street tiles and sidewalks.
let streetMaps:THREE.Texture[]|undefined;
function pavementMaps(){
  if(!streetMaps){
    const loader=new THREE.TextureLoader();
    streetMaps=['asphalt','asphalt-normal','asphalt-arm','concrete'].map(name=>{
      const map=loader.load('/materials/'+name+'.jpg');
      if(name==='asphalt' || name==='concrete')map.colorSpace=THREE.SRGBColorSpace;
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.anisotropy=4;
      return map;
    });
  }
  return streetMaps;
}

export function pavement(source: THREE.Material,weather:Weather) {
  const mat=source.clone() as THREE.MeshStandardMaterial;
  if(typeof document==='undefined')return mat;
  const [albedo,normal,arm,concrete]=pavementMaps();
  mat.normalMap=normal;
  mat.normalScale.set(.42,.42);
  mat.roughnessMap=arm;
  mat.aoMap=arm;
  mat.aoMapIntensity=.34;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,weather.sky,{asphalt:{value:albedo},concrete:{value:concrete}});
    shader.vertexShader='varying vec3 street;\n'+shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      street=worldPosition.xyz;
      vNormalMapUv=vRoughnessMapUv=vAoMapUv=street.xz/5.8;
    `);
    shader.fragmentShader='uniform sampler2D asphalt, concrete; uniform float rain,daylight; varying vec3 street;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 grain=texture2D(asphalt,vNormalMapUv).rgb;
        vec3 cement=texture2D(concrete,street.xz/3.6).rgb;
        float paint=smoothstep(.16,.46,diffuseColor.r);
        vec3 surface=street.y>.3 ? cement*5.2 : mix(grain*8.,vec3(.93),paint);
        diffuseColor.rgb*=mix(vec3(1.),clamp(surface,.25,2.25),.82);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,max(.14,roughnessFactor*.37),rain);
      `).replace('#include <opaque_fragment>',`
      vec2 block=abs(mod(street.xz+45.,90.)-45.);
      float curb=min(block.x,block.y);
      float n=fract(52.982*fract(dot(floor(street.xz*32.),vec2(.06711,.00584))));
      outgoingLight *= .91+.11*n;
      if(street.y>.3){
        vec2 tile=fract(street.xz*.56);
        outgoingLight*=.78+.22*smoothstep(.0,.016,min(tile.x,tile.y));
        outgoingLight*=1.-.49*smoothstep(10.,16.,curb);
      } else if(max(block.x,block.y)>9.){
        if(abs(curb-.154)<.054) outgoingLight=vec3(.79,.439,.064);
        if(curb<.093) outgoingLight=vec3(.085,.09,.1);
      }
      float along=max(block.x,block.y);
      float lamps=length(vec2(curb-8.,mod(along,18.)-9.));
      outgoingLight+=vec3(1.,.55,.18)*exp(-lamps*.57)*(1.-daylight);
      float reflectivity=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      float ripple=sin(street.x*3.5+street.z*.33+sin(street.z*1.4))+sin(street.z*2.7+street.x*.42);
      float shine=.17+.12*n+.065*ripple+.57*exp(-.19*lamps)*smoothstep(4.,9.,curb);
      outgoingLight=mix(outgoingLight,outgoingLight*.56+vec3(.126,.188,.27)*(.18+shine*reflectivity),rain);
      #include <opaque_fragment>
    `);
  };
  return mat;
}
