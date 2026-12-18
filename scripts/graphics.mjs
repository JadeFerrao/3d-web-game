import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chromium',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[], maps=new Set();
  const fail=msg=>{errors.push(msg);console.log(msg.slice(0,950))};
  page.on('pageerror',err=>fail(err.message));
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('effects unavailable'))fail(m.text())});
  page.on('response',r=>{
    if(!r.ok())fail(r.url());
    if(r.url().includes('/materials/'))maps.add(r.url());
  });
  fs.mkdirSync('screenshots/skyhook',{recursive:true});
  const shot=async name=>{
    await page.waitForTimeout(2200);
    console.log(name,await page.locator('#debug-body').textContent());
    await page.screenshot({path:'screenshots/skyhook/'+name+'.jpg',quality:94});
  };
  await page.goto(process.argv[2]||'http://127.0.0.1:4174/');
  await page.click('#patrol',{timeout:12000});
  await page.waitForSelector('#hud');
  await page.keyboard.press('Backquote');
  await shot('standard');
  await page.keyboard.press('b');
  await page.locator('#debug-body').filter({hasText:'Cinematic: ON'}).waitFor({timeout:12000});
  await shot('cinematic');
  assert.match(await page.locator('#debug-body').textContent(),/Cinematic: ON/);
  await page.setViewportSize({width:1140,height:710});
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await shot('wet');
  await page.keyboard.press('b');
  await page.waitForTimeout(400);
  assert.match(await page.locator('#debug-body').textContent(),/Cinematic: OFF/);
  assert.equal(maps.size,5);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
