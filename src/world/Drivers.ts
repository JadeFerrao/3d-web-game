import {isBus} from './SchoolBus';
import { CONFIG } from '../config';
import type { MotorPool } from './MotorPool';

type Point={x:number,z:number};
type Driver={
  axis:'x'|'z'; dir:number; lane:number; along:number;
  extra:number;cruise:number; speed:number; blocked:number;
};
const pitch=CONFIG.world.blockSize+CONFIG.world.streetWidth;
const limit=pitch*(CONFIG.world.gridHalfExtent+1);
const span=2*limit;
const wrap=(v:number)=>v-span*Math.floor((v+limit)/span);
// Keep the nearest copy of each route in the physics world. All lane and
// braking calculations stay in route coordinates, even at a streaming seam.
export function nearby(v:number,center:number){return v+span*Math.round((center-v)/span)}


export class Drivers {
  readonly cars:Driver[]=[];
  private clock=0;
  private cx=0;
  private cz=0;
  closure:(Point & {radius:number})|null=null;
  // Distance along this lane to the incident perimeter, measured from the bumper.
  private clearance(v:Driver){
    const site=this.closure;
    if(!site)return Infinity;
    const vertical=v.axis==='z';
    if(Math.abs((vertical?site.x:site.z)-v.lane)>site.radius+1.2)return Infinity;
    return wrap((vertical?site.z:site.x)-v.along)*v.dir-site.radius-3-v.extra;
  }
  onHorn?:(x:number,z:number)=>void;
  constructor(private fleet:MotorPool){
    this.reset();
  }
  reset(){
    this.fleet.reset();
    this.clock=this.cx=this.cz=0;
    this.cars.length=0;
    const avenues=[0,-1,1,-2,2];
    // One car per lane per block, away from the crosswalks, plus curb parking.
    for(let i=0;i<CONFIG.traffic.vehicleCount;i++){
      const slot=i-1, laneId=Math.max(0,slot%20);
      const axis=i===19 || laneId%4<2?'z':'x';
      const dir=i===19 || laneId%2?1:-1;
      const lane=i===19?-6.86:i===0?6.25:avenues[Math.floor(laneId/4)]*pitch+dir*(axis==='z'?-3.4:3.4);
      const along=i===19?152:i===0?126:wrap((Math.floor(slot/20)+1)*pitch+30+(i*13%33));
      const cruise=i===0||i===19?0:isBus(i)?8.1:8+(i*7%13)*.48;
      const car:Driver={extra:isBus(i)?2.18:0,axis,dir,lane,along,cruise,speed:cruise,blocked:0};
      const gap=this.clearance(car);
      if(this.closure && gap<0 && gap> -2*(this.closure.radius+3+car.extra)){
        car.along+=dir*gap;
        car.speed=0;
      }
      this.cars.push(car);
      this.move(i,car,true);
    }
  }
  private move(i:number,v:Driver,init=false,braking=false){
    const vertical=v.axis==='z';
    this.fleet.drive(i,nearby(vertical?v.lane:v.along,this.cx),nearby(vertical?v.along:v.lane,this.cz),
      vertical?(v.dir>0?0:Math.PI):v.dir*Math.PI/2,init,braking);
  }
  step(dt:number,people:Point[],player?:Point & {y:number}){
    this.cx=player?.x??0;this.cz=player?.z??0;
    this.clock=(this.clock+dt)%22;
    const obstacles:Point[]=[];
    for(let i=0;i<this.cars.length;i++)if(!this.fleet.isDriving(i)){
      const p=this.fleet.position(i);
      if(p.y<1.9)obstacles.push(p);
    }
    for(let i=0;i<this.cars.length;i++){
      const v=this.cars[i];
      if(!this.fleet.isDriving(i))continue;
      if(!v.cruise){this.move(i,v);continue}
      const vertical=v.axis==='z';
      const phase=(this.clock+(vertical?0:11))%22;
      const distance=(pitch-((v.dir*v.along+span)%pitch))%pitch;
      const stopLine=11.6+v.extra;
      const clearance=this.clearance(v);
      let room=clearance>=-.001?clearance:Infinity, person=Infinity;
      // Vehicles already past the line finish crossing during the clearance phase.
      if(distance>=stopLine-.001 && distance<=pitch/2 && phase>=8)
        room=Math.min(room,Math.max(0,distance-stopLine));
      for(let j=0;j<this.cars.length;j++){
        if(i===j || !this.fleet.isDriving(j))continue;
        const other=this.cars[j];
        if(v.axis===other.axis){
          if(v.lane!==other.lane)continue;
          const gap=(v.dir*(other.along-v.along)+span)%span;
          room=Math.min(room,gap-5.85-v.extra-other.extra);
        }else{
          const gap=(other.lane-v.along)*v.dir;
          // Cross traffic (including stalled queues) has priority once in the box.
          if(gap>0 && gap<32 && Math.abs(other.along-v.lane)<7+other.extra){
            room=Math.min(room,gap-3.65-v.extra);
          }
        }
      }
      for(const p of obstacles){
        if(Math.abs(wrap((vertical?p.x:p.z)-v.lane))>3.2)continue;
        const gap=wrap((vertical?p.z:p.x)-v.along)*v.dir;
        if(gap>0)room=Math.min(room,gap-5.2-v.extra);
      }
      for(let k=-1;k<people.length;k++){
        const p=k<0?player:people[k];
        if(!p || (k<0 && player!.y>2.5) || Math.abs(wrap((vertical?p.x:p.z)-v.lane))>1.68)continue;
        const gap=wrap((vertical?p.z:p.x)-v.along)*v.dir;
        if(gap>0)person=Math.min(person,gap-3.65-v.extra);
      }
      if(person<3 && person<room && v.speed<2){
        v.blocked+=dt;
        if(v.blocked>1.1){
          this.onHorn?.(nearby(vertical?v.lane:v.along,this.cx),nearby(vertical?v.along:v.lane,this.cz));
          v.blocked=-6;
        }
      }else v.blocked=0;
      room=Math.max(0,Math.min(room,person));
      // Braking envelope plus a hard travel bound for queues, even across wrap.
      const desired=Math.min(v.cruise,Math.sqrt(12*room),room*2.6);
      v.speed=Math.min(room/dt,Math.max(v.speed-9*dt,Math.min(desired,v.speed+3.8*dt)));
      if(v.speed<.01 && room<.005)v.speed=0;
      v.along=wrap(v.along+v.dir*v.speed*dt);
      this.move(i,v,false,v.speed<.5 || v.speed>desired+.01);
    }
  }
}
