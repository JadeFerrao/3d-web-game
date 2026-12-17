import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chromium',headless:true});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(6500);
  let errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,180))});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  const url=process.argv[2]||'http://127.0.0.1:5174/';
  const dir='screenshots/skyhook/';
  fs.mkdirSync(dir,{recursive:true});
  const snap=async n=>{await p.waitForTimeout(420);await p.screenshot({path:dir+n+'.jpg',quality:94})};
  await p.goto(url);
  await p.click('#select');assert.equal(await p.locator('[data-index]').count(),10);
  assert.equal(await p.locator('[data-index]:disabled').count(),9);
  await p.click('#missions .back');await snap('menu');
  for(let i=0;i<4;i++){
    await p.click('#team');
    await p.click('[data-hero="'+i+'"]');
    await snap('hero'+i);
    await p.click('#deploy');await p.waitForSelector('#hud');
    await snap('street'+i);
    assert(await p.locator('#brief').isHidden());
    assert(await p.locator('#marker').isHidden());
    await p.keyboard.press('y');
    await p.keyboard.down('f');
    await p.waitForFunction(attack=>document.querySelector('#ally').textContent.includes(attack),['Repulsor','Smash','Shield','Widow'][i]);
    assert(!/HOOK|SWING|GLIDE|HELICOPTER/.test(await p.locator('#alt').textContent()));
    assert(!/Swing|Web shot|Hook helicopter/.test(await p.locator('#tips').textContent()));
    await p.screenshot({path:dir+'power'+i+'.jpg',quality:94});
    await p.keyboard.up('f');
    if(i===3){
      await p.keyboard.down('Control');
      await p.waitForFunction(()=>document.querySelector('#alt').textContent.includes('ROLL'));
      await p.keyboard.up('Control');
    }
    console.log(await p.locator('#vitals b').textContent());
    await p.keyboard.press('Escape');
  }
  await p.evaluate(()=>localStorage.setItem('skyhook.story.v1',JSON.stringify({unlocked:9,score:2200,checkpoint:{index:9,phase:'choice'}})));
  await p.reload();await p.click('#play');await p.click('#live');await p.click('#skip');
  await p.waitForSelector('#finish');await snap('complete');
  await p.click('#again');await p.click('#reset-confirm');
  await p.waitForSelector('#skip');
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('skyhook.story.v1'))),
    {unlocked:0,score:0,checkpoint:{index:0,phase:'intro'},ending:''});
  await p.keyboard.press('Escape');await p.click('#select');
  assert.equal(await p.locator('[data-index]:disabled').count(),9);
  assert.deepEqual(errors,[]);
  console.log('Hero selection, free roam and reset passed.');
}finally{await browser.close()}
