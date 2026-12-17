import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { MissionSystem, missions, dialogue } from '../src/ui/MissionSystem';
import { Drivers } from '../src/world/Drivers';
import { AmbientTraffic } from '../src/world/AmbientTraffic';
import { MotorPool } from '../src/world/MotorPool';
import { BlockoutCity } from '../src/world/BlockoutCity';

async function simulate() {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  // Reproduce the deterministic city colliders without a DOM or a GPU.
  const city = await BlockoutCity.create(scene, physics);
  const player = await PlayerController.create(scene,physics,new THREE.Vector3(0,48.91,115.4));

  const dt = 1/60, pos = new THREE.Vector3(), cam = new THREE.Vector3();
  const forward = new THREE.Vector3(0,-.15,-1).normalize();
  const keys = new Set();
  const input = { isKeyDown: k=>keys.has(k), isSwingHeld:()=>keys.has('KeyF'), isShiftDown:()=>keys.has("ShiftLeft"),
    wasKeyJustPressed:k=>keys.has(k) };
  function tick(){
    player.fixedUpdate(dt,input,cam,forward,0);
    physics.step(dt);
    player.updateVisuals(dt,1,input,cam,forward,0);
    player.getPosition(pos);
    cam.set(pos.x,pos.y+1,pos.z+4);

  }
  for(let i=0;i<10;i++) tick();
  assert(player.isGrounded());
  for (const pump of [true,false]) {
    player.reset();

    keys.clear();
    if(pump) keys.add('KeyW');
    keys.add('KeyF');
    let peak = 0;
    for(let i=0;i<720 && pos.z>-192;i++){
      tick();
      peak = Math.max(peak,player.getSpeed());
      assert(Math.abs(pos.x)<12 && pos.y>12,'Clear walls and street '+pos.toArray());
      assert(player.getSpeed()<56,'Respect speed cap');
    }
    assert(pos.z<-191,'Cross Midtown');
    assert(peak>35,'Swing builds momentum');
    player.reset();
    keys.clear();
    tick();
  }

  keys.add('Space');
  tick();
  keys.clear();
  assert(player.rigidBody.linvel().y>10,'Jump off the launch deck');
  player.reset();
  keys.add('KeyF');
  for(let i=0;i<60;i++) tick();
  assert(player.isSwinging());
  const before = player.rigidBody.linvel();
  keys.clear();
  tick();
  assert(!player.isSwinging());
  const after = player.rigidBody.linvel();
  assert(Math.abs(before.z-after.z)<.01 && Math.abs(before.y-after.y)<.5,'Release preserves momentum');

  player.reset();
  keys.add('KeyF');
  for(let i=0;i<60;i++) tick();
  keys.add('Space');
  tick();
  keys.delete('Space');
  assert(player.rigidBody.linvel().y>8,'Launch off the rope');
  for(let i=0;i<12;i++) tick();
  assert(!player.isSwinging(),'Do not reattach on the same hold after a launch');
  keys.clear();
  player.reset();
  player.rigidBody.setTranslation({x:0,y:1.1,z:0},true);
  for(let i=0;i<12;i++) tick();
  assert(player.isGrounded(),'Land on asphalt');
  keys.add('KeyF');
  for(let i=0;i<80;i++) tick();
  assert(pos.y>4 && pos.z<-18,'Swing from street level');

  // The boost must actually clear the skyline, and a held jump must arrest the descent.
  keys.add('Space');
  let apex=0;
  for(let i=0;i<220;i++) {
    tick();
    apex=Math.max(apex,pos.y);
  }
  assert(apex>120,'Launch above the tallest nearby roofs, got '+apex);
  assert.equal(player.getStateLabel(),'GLIDE');
  assert(player.rigidBody.linvel().y>=-7);
  keys.clear();
  player.reset();
  const tower = city.buildingFootprints.find(b=>b.x>0 && b.x<32 && b.z>0 && b.z<32);
  player.rigidBody.setTranslation({x:tower.x,y:1.26,z:tower.z+tower.d*.5+1.2},true);
  keys.add('KeyW');
  for(let i=0;i<30;i++)tick();
  assert.equal(player.getStateLabel(),'CLIMB');
  keys.add('Space');
  tick();
  assert(player.rigidBody.linvel().z>10,'Kick away from building');
  keys.delete('Space');
  player.reset();
  player.rigidBody.setTranslation({x:tower.x,y:1.26,z:tower.z+tower.d*.5+1.2},true);
  keys.add('ShiftLeft');
  for(let i=0;i<360 && pos.y<tower.h+1;i++)tick();
  assert(pos.y>tower.h+.9,'Clear roof lip');
  keys.clear();
  for(let i=0;i<65;i++)tick();
  assert(player.isGrounded() && pos.y>tower.h,'Land on roof');
  player.reset();
  player.rigidBody.setTranslation({x:0,y:1.1,z:4},true);
  player.reset(true);
  keys.add('KeyD');
  for(let i=0;i<136;i++)tick();
  assert.equal(player.getStateLabel(),'CLIMB');
  assert(pos.y>6,'Side entry drives the player up the wall');
  keys.clear();
  for(let i=0;i<20;i++)tick();
  const grip=pos.clone();
  for(let i=0;i<180;i++)tick();
  assert(Math.abs(grip.y-pos.y)<.2,'Idle wall drift '+(pos.y-grip.y));
  keys.add('KeyA');
  for(let i=0;i<30;i++)tick();
  assert(Math.abs(pos.z-grip.z)>1.6,'Strafe along the wall');
  keys.clear();
  keys.add('KeyV');
  tick();
  assert.notEqual(player.getStateLabel(),'CLIMB');
  keys.clear();
  player.reset();
  keys.add('KeyD');
  for(let i=0;i<260 && pos.y<69.4;i++)tick();
  keys.clear();
  for(let i=0;i<40;i++)tick();
  assert(pos.y>69 && player.isGrounded(),'East tower access from launch platform '+pos.toArray());
  keys.clear();
  player.reset();player.rigidBody.setTranslation({x:0,y:1.1,z:4},true);
  tick();
  const pool=new MotorPool(scene,physics,1);
  pool.drive(0,3.4,1,0,true);
  const carTick=()=>{pool.interact(dt,player,input,forward,0);tick()};
  keys.add('KeyG');
  carTick();
  keys.clear();
  carTick();
  assert(player.carrying && pool.position(0).y>2.8);
  keys.add('KeyG');
  carTick();
  keys.clear();
  for(let i=0;i<100;i++)carTick();
  assert(!player.carrying && pool.position(0).z<-15);
  assert(pool.isDamaged(0),'Impact crumples car');
  pool.reset();
  pool.drive(0,3,4,0,true);
  keys.add('KeyX');
  carTick();
  assert(pool.isDamaged(0),'Smash dents car');
  keys.clear();
  console.log('Launch apex',apex.toFixed(1),'m. Wall climb, kick-off, mantle, glide, vehicle throw and damage passed.');

  keys.clear();
  player.reset(true);
  player.swinger.helicopter=new THREE.Vector3(0,65,93);
  keys.add('KeyY');tick();keys.clear();
  for(let i=0;i<180;i++)tick();
  assert(player.swinger.hanging && pos.y>42,'Moving helicopter winch');
  keys.add('KeyY');tick();keys.clear();assert(!player.swinger.hanging);
  player.reset(true);
  forward.set(.32,.8,-.48).normalize();
  tick();keys.add('KeyF');
  for(let i=0;i<95;i++)tick();
  assert(pos.y>20,'High aim gains altitude '+pos.y);
  keys.clear();
  for(const x of [540,980,2600,4100,0]){
    city.updateDetail(new THREE.Vector3(x,10,0));
    assert(city.buildingFootprints.some(b=>Math.abs(b.x-x)<60));
    assert(city.buildingFootprints.length<395);
  }
  let impact=0;
  player.onLand=speed=>{impact=Math.max(impact,speed)};
  player.reset(false,new THREE.Vector3(0,105,45));
  for(let i=0;i<220;i++)tick();
  assert(impact>71 && player.isGrounded(),'High fall registers lethal impact speed '+impact);
  impact=0;
  player.reset(false,new THREE.Vector3(0,29,45));
  const press=input.wasKeyJustPressed;
  keys.add('Space');
  tick();
  input.wasKeyJustPressed=()=>false;
  for(let i=0;i<360;i++){tick();if(player.isGrounded())break}
  input.wasKeyJustPressed=press;
  keys.clear();
  for(let i=0;i<110;i++)tick();
  assert(impact<12 && player.isGrounded(),'Wingsuit cushions the landing '+impact);
  const heights=[];
  for(const name of ['Iron Man','Hulk','Captain America','Black Widow']){
    player.wear(name);
    player.reset(false,new THREE.Vector3(0,1.1,40));
    player.swinger.helicopter=new THREE.Vector3(0,60,40);
    for(let i=0;i<8;i++)tick();
    keys.add('KeyF');keys.add('KeyY');keys.add('Space');tick();
    input.wasKeyJustPressed=()=>false;
    let top=0;
    for(let i=0;i<100;i++){
      tick();
      assert(!player.isSwinging()&&!player.isAnchorAvailable());
      assert(!['GLIDE','CLIMB','HELICOPTER'].includes(player.getStateLabel()));
      top=Math.max(pos.y,top);
    }
    heights.push(top);
    keys.clear();
    if(name==='Iron Man'){
      for(let j=0;j<30;j++)tick();
      assert.equal(player.getStateLabel(),'FLIGHT');
      assert(Math.abs(player.rigidBody.linvel().y)<.1);
      keys.add('ControlLeft');
      for(let j=0;j<200;j++)tick();
      assert(player.isGrounded());
    }
    input.wasKeyJustPressed=press;keys.clear();
  }
  assert(heights[0]>30 && heights[1]>25 && heights[2]<5 && heights[3]<3,JSON.stringify(heights));
  player.wear('Skyhook');
  console.log('Free roam web lockout, Iron Man flight and distinct jumps passed.');
  const pair=new MotorPool(scene,physics,2);
  player.reset(false,new THREE.Vector3(0,1.1,41));
  forward.set(0,-.06,-1).normalize();
  pair.drive(0,3,40,0,true);pair.drive(1,0,17,0,true);
  const throwTick=()=>{pair.interact(dt,player,input,forward,0);tick()};
  keys.add('KeyG');throwTick();keys.clear();throwTick();
  keys.add('KeyG');throwTick();keys.clear();
  for(let i=0;i<75;i++)throwTick();
  assert(pair.isDamaged(0)&&pair.isDamaged(1),'Aimed car throw damages both vehicles');
  console.log('Hard fall, wingsuit landing and aimed car collision passed.');
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const mission=new MissionSystem();
  assert(!mission.select(1));
  for(const chapter of dialogue)for(const lines of Object.values(chapter))for(const [,line] of lines){
    assert(line.split(' ').length<15,line);
  }
  const step=(code,hold=false,where=mission.spawn,aim=forward)=>mission.update(dt,where,aim,new Set(code?[code]:[]),hold);
  for(let i=0;i<missions.length;i++){
    assert.equal(mission.index,i);
    assert.equal(mission.phase,'intro');
    mission.advance();
    assert.equal(mission.phase,'fight');
    assert.equal(mission.activeScript,undefined);
    if(i===5){
      for(let j=0;j<160;j++)step('',false);
      assert(mission.target.z<mission.origin.z-1);
      for(let j=0;j<145;j++)step('',true);
      assert(mission.busVelocity>0 && mission.tension>.9);
      for(let j=0;j<160;j++)step('',false);
      assert(mission.busVelocity<0 && mission.tension<.1);
      mission.retry();
    }
    if(i===0){
      mission.update(17,pos,forward,new Set(),false);
      assert.equal(mission.phase,'fight');
    assert.equal(mission.activeScript,undefined);assert.equal(mission.elapsed,0);
    }
    let retries=0;
    for(let j=0;j<2800 && mission.action;j++){
      assert.equal(mission.activeScript,undefined);
      const where=mission.phase==='climb'?mission.origin:i===8?mission.target:mission.spawn;
      const aim=mission.target.clone().sub(where).normalize();
      const k=mission.key;
      step('Key'+(i===2 && mission.boost?'J':k),true,where,aim);
      if(mission.notice.includes('expired'))retries++;
    }
    assert(!retries && mission.phase==='end','Playable '+mission.m.title);
    assert.equal(new MissionSystem().checkpoint.index,i);
    mission.advance();
  }
  assert.equal(mission.phase,'choice');
  for(const destroy of [false,true]){
    const finale=new MissionSystem();finale.select(9,'choice');
    finale.choose(destroy);assert.equal(finale.phase,destroy?'destroy':'save');
    finale.advance();assert.equal(finale.index,10);
  }
  console.log('Ten missions, locks, saved stages, dialogue lengths, both endings, streamed blocks and helicopter passed.');
  const traffic=new AmbientTraffic(scene,physics);
  const visit=(z)=>traffic.update(dt,new THREE.Vector3(-10.25,1.2,z),true);
  visit(121);assert.equal(traffic.talk(),0);
  visit(61);assert.equal(traffic.talk(),-2);
  for(let i=0;i<340;i++)visit(121);
  assert.equal(traffic.talk(),1);
  assert.equal(traffic.takeReward(),250);
  console.log('Lost dog quest passed.');
  checkTraffic();
  console.log('Passed swing, release, launch, ground contact, all missions and free patrol.');
}
function checkTraffic(){
  const cars=[];
  const drivers=new Drivers({
    reset(){cars.length=0},isDriving(){return true},
    drive(i,x,z,yaw){cars[i]={x,z,vertical:Math.abs(Math.sin(yaw))<.1}}
  });
  let horns=0;
  drivers.onHorn=()=>horns++;
  for(let tick=0;tick<10800;tick++){
    const player=tick>180 && tick<700?{x:3.4,y:1,z:100}:undefined;
    drivers.step(1/60,tick>1000 && tick<1610?[{x:94,z:3.4}]:[],player);
    for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
      const a=cars[i],b=cars[j];
      if(Math.abs(a.x-b.x)>8.4 || Math.abs(a.z-b.z)>8.4)continue;
      const aL=2.02+drivers.cars[i].extra,bL=2.02+drivers.cars[j].extra;
      const aW=aL>3?1.18:.875,bW=bL>3?1.18:.875;
      if(Math.abs(a.x-b.x)>=(a.vertical?aW:aL)+(b.vertical?bW:bL) ||
         Math.abs(a.z-b.z)>=(a.vertical?aL:aW)+(b.vertical?bL:bW))continue;
      assert.fail(JSON.stringify({tick,i,j,a,b}));
    }
  }
  assert(horns>0,'Driver warns a blocking pedestrian');
  assert(drivers.cars.filter(c=>c.speed>1).length>35,'Vehicles keep moving');
  for(const [x,z,radius] of [[118,.5,15],[-90,-149,45],[0,102.5,23],[11.6,120.5,15]]){
    drivers.closure={x,z,radius};
    drivers.reset();
    for(let step=0;step<1800;step++){
      drivers.step(1/60,[]);
      for(const car of cars)assert(Math.abs(car.x-x)>radius || Math.abs(car.z-z)>radius,'Traffic enters incident');
    }
  }
  console.log('Street closures passed.');
  console.log('180 seconds of simulated traffic, pedestrian braking and horns passed.');
}
await simulate();
