import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const browser = await chromium.launch({channel:'chromium',headless:true});
const output = 'screenshots/skyhook';
fs.mkdirSync(output,{recursive:true});
try {
  const page = await browser.newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on('console', m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,1400))}});
  page.on('pageerror', e=>{errors.push(e.message); if(errors.length<3) console.log(e.message)});
  await page.addInitScript(()=>{
    const Native=window.Audio;
    window.Audio=class extends Native{
      constructor(url){super(url);if(url?.includes('two-taps'))window.score=this}
    };
    const start=AudioBufferSourceNode.prototype.start;
    window.voices=0;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(!this.loop && this.buffer?.duration>.6)window.voices++;
      return start.apply(this,args);
    };
  });
  await page.goto(process.env.GAME_URL || process.argv[2] || 'http://127.0.0.1:5174/');
  await page.waitForSelector('#play');
  const snap = name => page.screenshot({path:output+'/'+name+'.jpg',quality:93});
  const debug = () => page.locator('#debug-body').textContent();
  const waitFor = (selector,text,timeout=5000) => page.waitForFunction(([s,t])=>
    document.querySelector(s)?.textContent.includes(t),[selector,text],{timeout});
  console.log(await page.evaluate(()=>{
    const gl = document.querySelector('canvas').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  }));
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(1200);
  await snap('title');
  await page.click('#select');
  assert.equal(await page.locator('[data-index]:disabled').count(),9);
  await snap('missions');
  await page.waitForFunction(()=>window.score?.currentTime>0 && !window.score.paused);
  await page.click('#missions .back');
  await page.click('#help');
  await page.click('#controls .back');
  if(process.argv.includes('--patrol')){
    await page.click('#patrol');
    await waitFor('#mission-title','Free roam');
    assert(await page.evaluate(()=>window.score.paused));
    await page.keyboard.press('y');await page.keyboard.down('f');
    await waitFor('#ally','Repulsor');await page.keyboard.up('f');
    assert(!/HELICOPTER|SWING/.test(await page.locator('#alt').textContent()));
    await page.keyboard.down('Space');await waitFor('#alt','FLIGHT');
    await page.waitForFunction(()=>parseInt(document.querySelector('#alt').textContent)>24);
    await page.keyboard.up('Space');await snap('hover');
    await page.keyboard.down('Control');await waitFor('#alt','IDLE');await page.keyboard.up('Control');
    assert.deepEqual(errors,[]);
    console.log('Free roam, repulsor, hover and landing passed');
  }else{
  await page.click('#play');
  await page.waitForTimeout(900);
  await snap('story');
  await page.waitForTimeout(1600);
  await snap('dialogue');
  await page.waitForFunction(()=>window.voices>=2);
  assert(await page.evaluate(()=>window.score.paused));
  const key=async(code,n=1,delay=130)=>{
    for(let i=0;i<n;i++){await page.keyboard.press(code,{delay:40});await page.waitForTimeout(delay)}
  };
  const stage=async(title,shot)=>{
    await page.waitForSelector('#skip',{timeout:5000});
    await key('Space');
    await waitFor('#mission-title',title);
    await page.waitForTimeout(400);
    await snap(shot);console.log(title);
  };
  const next=async(...args)=>{
    await page.waitForSelector('#skip',{timeout:5000});
    await key('Space');await stage(...args);
  };
  await stage('Late Shift','heli');
  await key('Escape');await page.click('#patrol');await waitFor('#mission-title','Free roam');
  await key('Escape');await page.click('#continue');await waitFor('#mission-title','Late Shift');
  await key('w',7);
  await next('Runaway','train');
  await page.keyboard.down('m');await page.waitForSelector('#skip',{timeout:15000});await page.keyboard.up('m');
  await next('Heavy Money','bank');
  await key('h');await key('j',4,345);
  await next('Sparks','sparks');
  for(let i=0;i<3;i++){
    await page.waitForSelector('#warning',{timeout:5000});await key('q');
    if(i!==2)await page.waitForSelector('#warning',{state:'hidden'});
  }
  await next('Now You See Me','mirage');
  await key('e');
  await waitFor('#progress','1 / 3');
  const aim=async x=>{
    await page.evaluate(dx=>document.dispatchEvent(new MouseEvent('mousemove',{movementX:dx,buttons:2,bubbles:true})),x);
    await page.waitForTimeout(250);
  };
  await aim(-154);await key('e');
  await waitFor('#progress','2 / 3');
  await aim(154);await aim(154);await key('e');
  await next('High Water','flood');
  await page.keyboard.down('m');await waitFor('#objective','Pulling');await page.waitForTimeout(1100);await snap('rescue');
  await page.waitForSelector('#skip',{timeout:16000});await page.keyboard.up('m');
  await next('Times Square','swarm');
  await key('c');await key('f',4,385);
  await next('The Mask Slips','theft');
  await key('j',3,385);
  await next('Just Kai','rubble');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>parseInt(document.querySelector('#marker').textContent)<4,null,{timeout:9000});
  await page.keyboard.up('w');
  await key('r',10);
  await next('Borrowed Sky','spire');
  await key('j',3,385);
  await waitFor('#objective','Scale');
  await page.keyboard.down('Shift');await page.keyboard.down('w');
  await waitFor('#alt','CLIMB',6000);await snap('climb');
  await waitFor('#objective','Nullwright',30000);
  await page.keyboard.up('w');await page.keyboard.up('Shift');await snap('summit');
  await page.waitForSelector('#revive',{timeout:24000});
  assert.equal(await page.locator('#hp').textContent(),'0');
  await snap('respawn');
  await page.click('#revive');
  await waitFor('#hp','100');await waitFor('#objective','Nullwright');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('skyhook.story.v1')).checkpoint.phase),'summit');
  console.log('Summit death and respawn passed');
  await key('c');await key('j',3,380);
  await page.waitForSelector('#skip',{timeout:4000});await key('Space');
  await page.waitForSelector('#decision');await snap('choice');
  await key('1');await key('Space');await page.click('#explore');await waitFor('#mission-title','Free roam');
  await key('Escape');
  await page.click('#select');
  assert.equal(await page.locator('[data-index]:disabled').count(),0);
  await page.click('#missions .back');await page.click('#play');await key('Backquote');
  await page.waitForTimeout(500);await snap('roam');
  await page.keyboard.down('Space');await waitFor('#alt','FLIGHT');await page.waitForTimeout(330);await snap('jets');await page.keyboard.up('Space');
  console.log(await debug());
  await page.keyboard.down('Control');await waitFor('#alt','IDLE');await page.keyboard.up('Control');
  await key('n',4);await snap('weather');
  console.log('Iron Man flight and landing passed');
  assert.deepEqual(errors,[]);
  }
}catch(e){console.log(e.message);throw e;
}finally{await browser.close()}
