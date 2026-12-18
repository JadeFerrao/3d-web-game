import * as THREE from 'three';

const smooth=THREE.MathUtils.smoothstep;
export class Weather {
  hour=7.3;
  storm=false;
  private stormStrength=0;
  readonly sky={
    sun:{value:new THREE.Vector3()},
    daylight:{value:1},dusk:{value:0},rain:{value:0},clockTime:{value:0}
  };
  private shadowAt=-10;
  private drops:THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>;
  private color=new THREE.Color();
  private lastMinute=-1;
  private fill=new THREE.HemisphereLight(0xe0f3ff,0xd4c4a7,1.88);
  private bounce=new THREE.DirectionalLight(0x9cc6ed,.62);
  readonly key=new THREE.DirectionalLight(0xffefd1,3.2);
  constructor(private scene:THREE.Scene){
    this.bounce.position.set(-10,18,8);
    scene.add(this.key,this.key.target,this.fill,this.bounce);
    const vertices=new Float32Array(6*1800);
    for(let i=0;i<vertices.length;i+=6){
      vertices[i]=Math.random()*42-21;
      vertices[i+1]=Math.random()*26-13;
      vertices[i+2]=Math.random()*42-21;
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(vertices,3));
    this.drops=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({
      color:0xb8dff9,transparent:true,depthWrite:false
    }));
    this.drops.frustumCulled=false;
    scene.add(this.drops);
    this.update(0,this.key.position.clone());
  }
  next(){
    this.hour=[7.3,12,15,18.25,21.8,23.6].find(v=>v>this.hour+.4)??7.3;
    this.shadowAt=-10;
  }
  update(dt:number,eye:THREE.Vector3,renderer?:THREE.WebGLRenderer){
    const u=this.sky;
    u.clockTime.value+=dt;
    this.hour=(this.hour+dt/20)%24;
    const h=this.hour,a=(h-6)*Math.PI/12;
    const height=Math.sin(a);
    const day=u.daylight.value=smooth(height,-.3,.25);
    const dusk=u.dusk.value=1-smooth(Math.abs(height),.015,.39);
    const night=1-day;
    this.stormStrength=THREE.MathUtils.damp(this.stormStrength,this.storm?1:0,2.4,dt);
    const rain=u.rain.value=Math.max(this.stormStrength,1-smooth(Math.abs(h-15),.39,1.25),
      1-smooth(Math.abs(h-21.75),.46,1.32));
    const sun=u.sun.value.set(-Math.cos(a)*.85,height,-.48).normalize();
    // Move the shadow volume with the streamed city, in steps to avoid shimmer.
    const target=this.key.target.position;
    const recenter=target.distanceToSquared(eye)>80*80;
    if(recenter)target.copy(eye);
    this.key.position.copy(sun).multiplyScalar(480);
    this.key.position.y=Math.max(38,this.key.position.y);
    if(height<0)this.key.position.y=38-height*310;
    this.key.position.add(target);
    this.key.color.setHex(0xffefd1).lerp(this.color.setHex(0xff9953),dusk)
      .lerp(this.color.setHex(0x83b6ff),night);
    this.key.intensity=(.62+day*2.61)*(1-rain*.76);
    this.fill.color.setHex(0xc5e5ff).lerp(this.color.setHex(0x7688d9),night);
    this.fill.groundColor.setHex(0xeacfb8).lerp(this.color.setHex(0x78527d),night);
    this.fill.intensity=(.48+1.32*day)*(1-rain*.27);
    this.bounce.intensity=.34+.28*day;
    this.scene.environmentIntensity=(.045+.19*day)*(1-.33*rain);
    if(this.scene.fog instanceof THREE.Fog){
      this.scene.fog.color.setHex(0xc2deeb).lerp(this.color.setHex(0xffad80),dusk)
        .lerp(this.color.setHex(0x213357),night);
      this.scene.fog.far=470-165*rain;
    }
    if(renderer && (recenter || Math.abs(h-this.shadowAt)>.041)){
      renderer.shadowMap.needsUpdate=true;
      this.shadowAt=h;
    }
    this.drops.visible=rain>.01;
    if(this.drops.visible){
      this.drops.material.opacity=rain*.44;
      this.drops.position.copy(eye);
      const p=this.drops.geometry.attributes.position;
      for(let i=0;i<p.count;i+=2){
        const y=(p.getY(i)+39-dt*27)%26-13;
        const x=(p.getX(i)+63+dt*4)%42-21;
        p.setXYZ(i,x,y,p.getZ(i));
        p.setXYZ(i+1,x-.089,y+.53,p.getZ(i));
      }
      p.needsUpdate=true;
    }
    const minute=Math.floor(h*60);
    if(minute!==this.lastMinute && typeof document!=='undefined'){
      const label=String(Math.floor(h)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
      document.querySelectorAll('.city-clock').forEach(el=>el.textContent=label+
        (rain>.22?'  /  Rain':dusk>.45?h<12?'  /  Dawn':'  /  Dusk':day<.5?'  /  Night':''));
      this.lastMinute=minute;
    }
  }
}
