import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chromium',headless:true});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.setDefaultTimeout(12000);
  const dir='screenshots/skyhook/';
  fs.mkdirSync(dir,{recursive:true});
  await p.addInitScript(()=>localStorage.setItem('skyhook.story.v1',JSON.stringify({
    unlocked:5,score:4000,checkpoint:{index:5,phase:'fight'}
  })));
  await p.goto(process.argv[2]||'http://localhost:5173/');
  await p.click('#play');
  const waitFor=(s,t)=>p.waitForFunction(([s,t])=>document.querySelector(s).textContent.includes(t),[s,t]);
  await waitFor('#mission-title','High Water');
  await p.keyboard.down('m');
  await waitFor('#alt','BRACED');
  await p.waitForFunction(()=>parseFloat(document.querySelector('#progress').textContent)>1.35);
  await p.screenshot({path:dir+'rescue.jpg',quality:96});
  await p.keyboard.up('m');
  await waitFor('#objective','Hold M');
  await p.waitForTimeout(1200);
  await p.keyboard.down('m');
  await waitFor('#alt','BRACED');
  await p.waitForSelector('#skip');
  await p.keyboard.up('m');
  assert.equal(await p.locator('#speaker').textContent(),'Kai');
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('skyhook.story.v1')).checkpoint.phase),'end');
  assert.deepEqual(errors,[]);
  console.log('Brake, pull, release, reattach and rescue passed.');
}finally{await browser.close()}
