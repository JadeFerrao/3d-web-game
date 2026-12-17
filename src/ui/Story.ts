import * as THREE from 'three';
import { roster } from '../player/Roster';
import { Cast } from '../campaign/Cast';
import type { GameAudio } from '../Audio';
import type { MissionSystem } from './MissionSystem';
import type { CharacterMesh } from '../player/CharacterMesh';

export class Story {
  readonly camera=new THREE.PerspectiveCamera(42,1,.045,1400);
  private cast=new Cast();
  private hero=this.cast.get('Kai');
  private stage=new THREE.Group();
  private rope=new THREE.Mesh(new THREE.CylinderGeometry(.013,.013,1,8),new THREE.MeshBasicMaterial({color:0xffffff}));
  private hand=new THREE.Vector3();
  private velocity=new THREE.Vector3();
  private up=new THREE.Vector3(0,1,0);
  private swing={anchorPoint:new THREE.Vector3(),active:true,ropeTension:.86,bankAngle:.15,previewAnchorAvailable:false};
  private time=0;
  private elapsed=0;
  private line=0;
  private gap=0;
  private caption:HTMLElement;
  private decision:HTMLElement;
  private speaker:HTMLElement;
  active=false;
  get choosing(){return this.m.phase==='choice'}
  constructor(scene:THREE.Scene,private root:HTMLElement, private audio:GameAudio,private m:MissionSystem,
    private done:()=>void){
    this.stage.add(this.rope,this.hero.root);scene.add(this.stage);
    this.caption=root.querySelector('#caption')!;
    this.speaker=root.querySelector('#speaker')!;
    this.decision=root.querySelector('#decision')!;
    root.querySelector('#tape')!.addEventListener('click',()=>this.choose(false));
    root.querySelector('#live')!.addEventListener('click',()=>this.choose(true));
    root.querySelector('#skip')!.addEventListener('click',()=>this.skip());
  }
  start(){
    this.audio.silence();
    this.active=!!this.m.activeScript || this.choosing;
    this.stage.visible=this.active;
    this.root.classList.toggle('cinema',this.active);
    this.decision.hidden=!this.choosing;
    this.root.querySelector<HTMLElement>('#skip')!.hidden=this.choosing;
    this.root.querySelector<HTMLElement>('#dialogue')!.hidden=this.choosing;
    this.line=0;
    if(this.active&&!this.choosing)this.speak();
  }
  private speak(){
    this.gap=this.elapsed=0;
    this.caption.textContent='';
    this.speaker.textContent=this.m.activeScript![this.line][0];
    void this.audio.line('kai-'+this.m.index+'-'+this.m.phase,this.line);
  }
  skip(){
    if(!this.active || this.choosing)return;
    this.m.advance();this.done();
  }
  choose(destroy:boolean){
    if(!this.choosing)return;
    this.m.choose(destroy);this.done();
  }
  pause(){this.audio.silence()}
  resume(){this.stage.visible=this.active;if(this.active&&!this.choosing)this.speak()}
  // Pendulum fly-in. The camera catches up as Kai passes the bottom of the arc.
  private entrance(dt:number,cover:boolean,aspect:number){
    const a=this.hero,cam=this.camera;
    const clock=cover?this.time:this.elapsed;
    const angle=cover?.54*Math.sin(clock*.85-.94):Math.min(.68,clock*.94-.83);
    const z=26*Math.sin(angle),y=26*(1-Math.cos(angle));
    a.root.visible=true;
    a.root.position.set(0,y,z);
    a.root.rotation.set(.1,-.37+.19*Math.sin(clock),-.17);
    this.swing.anchorPoint.set(-12,26,0).add(this.stage.position);
    this.velocity.set(0,14*Math.sin(angle),21);
    a.update(dt,'swing',this.velocity,this.swing,1);
    this.connectLine(a);
    const distance=cover?2.14+4*Math.exp(-clock*3)+.25*Math.sin(clock):2.8+5*Math.exp(-clock*2.7);
    const offset=cover && aspect>=1?distance*aspect*.152:0;
    cam.position.set(-offset+.24*Math.cos(clock),104.15+y,90+z+distance);
    cam.lookAt(-offset,104.16+y,90+z);
  }

  private connectLine(a:CharacterMesh){
    a.getHandWorldPos(this.hand,1);
    this.stage.worldToLocal(this.hand);
    const dir=this.velocity.subVectors(this.swing.anchorPoint,this.hand).sub(this.stage.position);
    this.rope.scale.y=dir.length();
    this.rope.position.copy(this.hand).addScaledVector(dir,.5);
    this.rope.quaternion.setFromUnitVectors(this.up,dir.normalize());
  }


  render(dt:number,renderer:THREE.WebGLRenderer,scene:THREE.Scene,cover=false,preview=''){
    this.stage.visible=true;
    this.time+=dt;
    for(const c of this.stage.children)c.visible=false;
    const cam=this.camera;
    cam.aspect=innerWidth/innerHeight;
    cam.fov=cover?42:47;
    cam.updateProjectionMatrix();
    this.stage.position.set(0,103,90);
    if(cover && preview==='team'){
      const distance=Math.max(4.2,7.5/cam.aspect)+.12*Math.sin(this.time*.66);
      const halfWidth=distance*Math.tan(cam.fov*Math.PI/360)*cam.aspect;
      const offset=cam.aspect>=1?.46:0;
      // Back row rises above the shield and foreground figures.
      const poses=[
        [-.317,.19,.06,.23],[-.086,.06,-.52,.07],[.056,-.217,.30,-.52],[.381,-.156,1.02,-.63]
      ];
      for(const [i,member] of roster.entries()){
        const model=this.cast.get(member.name);
        if(model.root.parent!==this.stage)this.stage.add(model.root);
        const [x,y,z,yaw]=poses[i];
        model.root.visible=true;
        model.root.position.set((x+offset)*(1-z/distance)*halfWidth,y+(i===0?.077:.012)*Math.sin(this.time*2+i),z);
        model.root.rotation.set(0,yaw+.042*Math.sin(this.time+i),0);
        model.pose(this.time,false,true);
      }
      cam.position.set(0,103.85,90+distance);
      cam.lookAt(0,104,90);
    }else if(cover && preview){
      const model=preview==='Skyhook'?this.hero:this.cast.get(preview);
      this.stage.add(model.root);
      model.root.visible=true;
      model.root.position.set(0,.035*Math.sin(this.time*2),0);
      model.root.rotation.set(0,-.22+.42*Math.sin(this.time*.85),0);
      model.pose(this.time,false,true);
      const distance=model.root.scale.y*(preview==="Hulk"?3.39:2.96);
      const offset=cam.aspect>=1?distance*cam.aspect*.169:0;
      cam.position.set(-offset,104.08,90+distance);
      cam.lookAt(-offset,103+model.root.scale.y,90);
    }else if(cover){
      this.rope.visible=true;
      this.entrance(dt,true,cam.aspect);
    }else{
      this.elapsed+=dt;
      const [name,text]=this.m.activeScript?.[this.line]??['Kai',''];
      const opening=this.line===0 && this.m.phase==='intro' && this.elapsed<1.58;
      if(opening && this.m.index===0){
        cam.position.set(-6+this.elapsed*2,54,72);
        cam.lookAt(0,50,97);
      }else if(opening && this.m.index===5){
        cam.position.set(-83-this.elapsed*2,5.5,-145);
        cam.lookAt(-90,3.6,-168);
      }else if(opening){
        const focus=this.m.target;
        const distance=this.m.index===1?29:this.m.index===6?22:12;
        cam.position.set(focus.x+distance*.62-this.elapsed*3,focus.y+4,focus.z+distance);
        cam.lookAt(focus.x,focus.y+(this.m.index===6?4:.55),focus.z);
      }else{
        const role=this.choosing?'Kai':name;
        const a=this.cast.get(role);
        // Keep the speaker in the district where the exchange takes place.
        this.stage.position.copy(this.m.spawn);
        this.stage.position.y-=.9;
        if(role==='Mom' || role==='Pilot')this.stage.position.set(-7,.4,107);
        if(role==='Vale' && this.m.index<8)this.stage.position.set(28,.36,-10);
        if(role==='Swarm'){
          cam.position.copy(this.m.target).add(this.velocity.set(4,6,13));
          cam.lookAt(0,6,90);
        }else{
          this.stage.add(a.root);a.root.visible=true;
          const sign=role==='Kai'?1:-1;
          a.root.position.set(0,0,0);
          a.root.rotation.set(0,-sign*.24,0);
          a.pose(this.time,this.audio.talking);
          const y=1.56*a.root.scale.y;
          cam.position.set(-sign*.43,y+.051,1.21*a.root.scale.y-.026*Math.min(this.elapsed,5)).add(this.stage.position);
          cam.lookAt(this.stage.position.x,this.stage.position.y+y-.127,this.stage.position.z);
        }
      }
      this.caption.textContent=text.slice(0,Math.ceil(this.elapsed*42));
    }
    renderer.render(scene,cam);
    if(cover || this.choosing)return;
    const script=this.m.activeScript!;
    if(!this.audio.talking)this.gap+=dt;
    const duration=.64+script[this.line][1].split(' ').length*.31;
    if(this.elapsed>duration && (this.gap>.21 || this.elapsed>duration+7)){
      if(++this.line>=script.length)this.skip();else this.speak();
    }
  }
}
