import * as THREE from 'three';
import chapters from '../campaign/missions.json';
import script from '../campaign/dialogue.json';

export const missions=chapters;
export const freeRoam=missions.length;
export type Dialogue=Record<string,string[][]>;
export const dialogue=script as unknown as Dialogue[];
export type Phase='intro'|'fight'|'climb'|'summit'|'end'|'choice'|'save'|'destroy'|'roam';
export type Checkpoint={index:number,phase:Phase};
const store='skyhook.story.v1';
const isAction=(p:Phase)=>p==='fight'||p==='summit'||p==='climb';
export interface MissionStatus{
  title:string;objective:string;progress:string;score:number;message:string;hit:boolean;
  index:number;target:THREE.Vector3|null;
}
export class MissionSystem {
  index=0;
  phase:Phase='intro';
  checkpoint:Checkpoint={index:0,phase:'intro'};
  unlocked=0;
  ending='';
  score=0;
  value=0;
  elapsed=0;
  shot=0;
  boost=0;
  dodge=0;
  danger=false;
  ally=0;
  cooldown=0;
  hit=false;
  damage=0;
  notice='';
  mid=false;
  subtitle?:string;
  busVelocity=0;
  tension=0;
  private wave=-1;
  private savedWave=-1;
  readonly target=new THREE.Vector3();
  readonly origin=new THREE.Vector3();
  readonly spawn=new THREE.Vector3();
  constructor(){
    try{
      const data=JSON.parse(localStorage.getItem(store)??'null');
      if(data && Number.isInteger(data.unlocked)){
        this.unlocked=Math.max(0,Math.min(freeRoam,data.unlocked));
        this.ending=data.ending??'';
        this.score=data.score||0;
        if(this.allowed(data.checkpoint?.index))this.checkpoint=data.checkpoint;
      }
    }catch{/* Private browsing can deny storage. Keep in-memory checkpoints. */}
  }
  get complete(){return this.unlocked===freeRoam && !!this.ending}
  resetCampaign(){
    if(!this.complete)return;
    this.score=this.unlocked=this.ally=this.cooldown=0;
    this.ending='';
    this.checkpoint={index:0,phase:'intro'};
    this.select(0);
  }
  get m(){return missions[this.index]}
  get action(){return isAction(this.phase)}
  get powerless(){return this.index===8 || this.index===7 && this.phase==='end'}
  get canCall(){return !this.powerless && this.index>=4 && this.index<freeRoam}
  get key(){return this.phase==='climb'?'':this.m?.key??''}
  get goal(){return this.phase==='summit'?5:this.m?.goal??1}
  get trainSpeed(){return 28*(1-this.value/this.goal)}
  get seconds(){return this.phase==='climb'?95:this.m?.seconds??0}
  get remaining(){return Math.max(0,this.seconds-this.elapsed)}
  get cycle(){return this.elapsed%2.65}
  get real(){return [1,0,2][Math.floor(this.value)%3]}
  get opponent(){return this.action && [2,3,6,7,9].includes(this.index) && this.phase!=='climb'?this.target:null}
  get activeScript(){return this.action?undefined:dialogue[this.index]?.[this.phase]}
  allowed(index:number){return Number.isInteger(index) && index>=0 && (index===freeRoam || index<=this.unlocked)}
  private save(){
    // Replays leave the furthest unfinished chapter intact.
    if(this.index===freeRoam || this.index<this.checkpoint.index && this.index<this.unlocked)return;
    this.checkpoint={index:this.index,phase:this.phase};
    try{localStorage.setItem(store,JSON.stringify({checkpoint:this.checkpoint,unlocked:this.unlocked,score:this.score,ending:this.ending}))}catch{}
  }
  select(index:number,phase:Phase='intro'){
    if(!this.allowed(index))return false;
    this.index=index;
    this.ally=this.cooldown=0;
    this.enter(index===freeRoam?'roam':phase);
    return true;
  }
  private enter(phase:Phase){
    this.phase=phase;
    if(phase==='roam')this.ally=0;
    this.elapsed=this.value=this.boost=this.shot=this.dodge=0;
    this.busVelocity=this.index===5?-.76:0;
    this.tension=0;
    this.wave=this.savedWave=-1;
    this.mid=this.danger=false;this.hit=false;this.damage=0;this.subtitle=undefined;
    this.notice='';
    this.spawn.fromArray(this.m?.spawn??[0,1.1,181]);
    this.origin.fromArray(this.m?.target??[0,1,0]);
    if(phase==='climb'){this.spawn.set(0,1.1,-275);this.origin.set(0,211.26,-312)}
    if(phase==='summit'||(this.index===9 && !this.action && phase!=='intro')){
      this.spawn.set(0,211.26,-298);this.origin.set(0,211.26,-316);
    }
    this.target.copy(this.origin);
    if(this.index===5 && phase==='end')this.target.z+=this.goal;
    this.save();
  }
  retry(){
    if(this.action)this.enter(this.phase);
    else if(this.phase==='roam')this.enter('roam');
  }
  advance(){
    switch(this.phase){
      case 'intro':this.enter('fight');break;
      case 'end':
        if(this.index===9)this.enter('choice');
        else this.select(this.index+1);
        break;
      case 'save':case 'destroy':
        this.ending=this.phase;
        this.unlocked=freeRoam;
        this.save();
        this.select(freeRoam);
        this.checkpoint={index:freeRoam,phase:'roam'};
        try{localStorage.setItem(store,JSON.stringify({checkpoint:this.checkpoint,unlocked:this.unlocked,score:this.score,ending:this.ending}))}catch{}
        break;
    }
  }
  choose(destroy:boolean){if(this.phase==='choice')this.enter(destroy?'destroy':'save')}
  private finish(){
    if(this.index===9 && this.phase==='fight'){this.enter('climb');return}
    if(this.phase==='climb'){this.enter('summit');return}
    if(this.index===this.unlocked){
      this.score+=500+150*this.index;
      this.unlocked=Math.min(9,this.index+1);
    }
    this.enter('end');
  }
  update(dt:number,pos:THREE.Vector3,aim:THREE.Vector3,pressed:Set<string>,hold:boolean){
    this.hit=false;this.damage=0;this.notice='';this.subtitle=undefined;
    this.shot=Math.max(0,this.shot-dt);
    this.cooldown=Math.max(0,this.cooldown-dt);
    this.ally=Math.max(0,this.ally-dt);
    this.boost=Math.max(0,this.boost-dt);
    this.dodge=Math.max(0,this.dodge-dt);
    if(pressed.has('KeyC') && this.canCall && !this.cooldown){
      this.ally=7;this.cooldown=24;this.notice='Voltra · Charged webs for 7 seconds';
    }
    if(!this.action)return;
    this.elapsed+=dt;
    if(this.remaining<=0){
      this.retry();this.notice='Time expired · Retrying this scene';return;
    }
    const i=this.index;
    const t=this.elapsed;
    const dist=this.origin.distanceTo(pos);
    if(this.phase==='climb'){
      this.value=THREE.MathUtils.clamp((pos.y-1)/210,0,1)*this.goal;
      if(pos.y>=210.8 && dist<20)this.finish();
      return;
    }
    if(i===0)this.target.y=51-t*2.68+this.value*1.45;
    if(i===1)this.target.x+=this.trainSpeed*dt;

    if(i===4){
      this.target.x=this.origin.x+(this.real-1)*5;
      this.target.y=1.53;
    }
    const attack=[2,3,6,7,9].includes(i);
    const wave=Math.floor(t/2.65);
    this.danger=attack && this.cycle>=1.07 && this.cycle<2.09;
    const tap=pressed.has('Key'+this.key);
    const before=this.value;
    const power=this.ally?2:1;
    if(i===0 && tap && dist<57)this.value++;
    if(i===1 && hold)this.value+=dt;
    if(i===5){
      // Positive Z leads back to dry ground. The web can pull but cannot push.
      const distance=pos.distanceTo(this.target);
      const braced=hold && distance<38 && pos.z>this.target.z+4.4 && pos.y<2 &&
        Math.abs(pos.x-this.origin.x)<11.8 && pos.z< -132;
      this.tension=THREE.MathUtils.damp(this.tension,braced?1:0,braced?4.4:8,dt);
      const current=-.64-.14*Math.sin(t*1.6);
      const drag=(current-this.busVelocity)*1.42;
      const pull=this.tension*(this.ally?3.95:2.82);
      this.busVelocity+=(drag+pull)*dt;
      this.target.z+=this.busVelocity*dt;
      this.value=Math.max(0,this.target.z-this.origin.z);
      if(this.target.z<-168){
        this.retry();this.notice='Bus swept under the tracks · Retrying this scene';return;
      }
    }
    if(i===2 && tap){this.boost=6;this.notice='Strength active · J to bind'}
    if(i===3 && tap && this.danger && this.savedWave!==wave){
      this.savedWave=wave;this.dodge=.5;this.value++;
    }
    if(i===4 && tap){
      const ray=this.target.clone().sub(pos);
      ray.y=0;
      const correct=ray.length()<32 && ray.normalize().dot(new THREE.Vector3(aim.x,0,aim.z).normalize())>.985;
      if(!this.exposed)this.notice='Wait for your danger sense';
      else if(correct && this.shot===0)this.value++;
      else if(!correct){this.damage=9;this.notice='Decoy · Line up the amber pulse'}
    }
    if(i===6 && tap && !this.shot && dist<40)this.value+=power;
    if((i===2||i===7||i===9) && pressed.has('KeyJ') && !this.shot){
      if(i===2 && !this.boost)this.notice='Press H to overload the gravity field';
      else if(dist>32)this.notice='Move within 32 m';
      else this.value+=power;
    }
    if(i===8 && tap && dist<4.35)this.value++;
    if(attack && this.cycle>=2.09 && wave!==this.wave){
      this.wave=wave;
      if(i===3?this.savedWave!==wave:Math.abs(pos.y-this.spawn.y)<.9 && dist<34){
        this.damage=i===9?26:16;
        this.notice=i===3?'Dodge during the amber flash':'Incoming pulse · Jump when the warning flashes';
      }
    }
    if(this.value>before){
      this.hit=![1,5].includes(i);
      if(this.hit)this.shot=.29;
      if(!this.mid && this.value>=this.goal*.36){
        this.mid=true;this.subtitle=this.phase==='summit'?'summit':'mid';
      }
    }
    if(this.value>=this.goal)this.finish();
  }
  get exposed(){return this.elapsed%3.2<2.52}
  status():MissionStatus{
    let objective=this.m?.prompt??'Free roam';
    if(this.phase==='climb')objective='Scale Meridian Spire · W against wall + Shift';
    else if(this.index===5 && this.action){
      objective=this.tension>.5?'Keep holding M · '+(this.busVelocity<0?'Braking against the current':'Pulling toward dry ground'):this.m.prompt;
    }
    else if(this.index===2 && this.boost)objective='Tap J to bind Dreadweight · '+Math.ceil(this.boost)+' s boost';
    else if(this.index===3)objective=this.danger?'Q  ·  Dodge now!':'Wait for the amber flash';
    else if(this.index===9 && this.phase==='summit')objective='J · Web Nullwright   /   C · Call Voltra';
    const progress=this.phase==='climb'?Math.floor(100*this.value/this.goal)+'%':
      this.index===5?this.value.toFixed(1)+' / '+this.goal+' m':this.m?Math.floor(this.value)+' / '+this.goal:'';
    return {title:this.m?.title??'Free roam',objective,progress,score:this.score,index:this.index,
      target:this.m?this.target:null,message:this.notice,hit:this.hit};
  }
}
