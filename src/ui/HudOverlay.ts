import * as THREE from 'three';
import { roster } from '../player/Roster';
import { CONFIG } from '../config';
import { missions, MissionStatus, MissionSystem } from './MissionSystem';

export interface DebugSnapshot {
  fps:number; frameMs:number; drawCalls:number; triangles:number; geometries:number;
  playerPos:THREE.Vector3; speed:number; stateLabel:string; grounded:boolean;
  swinging:boolean; anchorReady:boolean; bloomEnabled:boolean;
}

const icon = (path:string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const target = icon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>');
const keyboard = icon('<rect x="1.5" y="5" width="21" height="14" rx="2"/><path d="M5 9h.3m3.2 0h.3m3.2 0h.3m3.2 0h.3m3.1 0h.3M5 12h.3m3.2 0h.3m3.2 0h.3m3.2 0h.3m3.1 0h.3M8 15.5h8"/>');
const arrow = icon('<path d="m6 5 7 7-7 7m7-14 7 7-7 7"/>');
const pin = icon('<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/>');
const expand = icon('<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>');
const controls = [
  ['W A S D','Move and pump'],['Mouse / Q E','Look and steer'],['Hold F / Left click','Swing and chain lines'],
  ['Space','Jump / high launch / skip scene'],['Hold Space','Glide while falling'],['Shift','Sprint / reel / fast climb'],
  ['W into wall','Climb · A / D sideways · S down'],['G','Lift or throw a car'],['X','Smash a nearby car'],
  ['M','Hold train or anchor bus'],['H','Boost against Dreadweight'],['T','Talk / call Pepper'],['J','Web strike / break window'],['C','Call Voltra after Sparks'],['V','Drop from wall'],['Y','Hook helicopter / detach'],
  ['N','Advance time / weather'],['Ctrl','Dive in midair'],['R','Lift rubble during Just Kai'],['W / Q / E / F','Mission prompts override normal keys'],['B','Cinematic graphics'],['F3 / `','Performance stats'],['Esc','Pause'],
];

export class HudOverlay {
  public readonly minimapCanvas:HTMLCanvasElement;
  private readonly projection = new THREE.Vector3();
  private readonly nodes: Record<string,HTMLElement> = {};
  private debugVisible:boolean = CONFIG.debug.showStatsOnStart;
  private elapsed = 0;
  private mapTime = 0;
  private panel = 'home';
  private selection=0;
  activeHero=0;
  get preview(){
    if(this.panel==='roster')return roster[this.selection].name;
    if(this.panel==='home' && !this.nodes.play.matches(':hover, :focus-visible'))return 'team';
    return '';
  }

  constructor(private readonly root:HTMLElement, start:(index?:number)=>void, sound:()=>boolean,private campaign:MissionSystem,respawn:()=>void) {
    root.innerHTML = `
    <section class="menu">
      <div id="home" class="menu-content">
        <div class="issue"><span>◆</span> ISSUE 01 &nbsp; / &nbsp; MIDTOWN</div>
        <h1>SKY<span>HOOK</span></h1>
        <div class="subtitle">Borrowed Sky</div>
        <nav>
          <button class="lock-cta" id="play">${icon('<path fill="currentColor" stroke="none" d="M5 2v20l16-10Z"/>')}<span id="play-label">${campaign.unlocked || campaign.checkpoint.phase!=='intro'?'Continue story':'Play story'}</span>${arrow}</button>
          <button id="continue" hidden>${arrow} Continue story</button>
          <button id="patrol">${pin} Free roam</button>
          <button id="team">${icon('<path d="M12 2 15 8 22 9 17 14 18 21 12 18 6 21 7 14 2 9 9 8Z"/>')} Heroes</button>
          <button id="select">${target} Missions</button>
          <button id="help">${keyboard} Controls</button>
        </nav>
      </div>
      <div class="panel menu-content" id="roster" hidden>
        <h2>Free roam heroes</h2>
        ${roster.map((r,i)=>`<button data-hero="${i}" style="--accent:${r.color}"><span>${r.name}<small>${r.detail}</small></span>${arrow}</button>`).join('')}
        <button id="deploy">Explore as Iron Man</button>
        <button class="back">← &nbsp; Back</button>
      </div>
      <div class="panel menu-content" id="finish" hidden>
        <div class="kicker">Campaign complete</div>
        <h2>Borrowed Sky</h2>
        <p id="outcome"></p>
        <button id="explore">Free roam ${arrow}</button>
        <button id="again">Reset story</button>
        <button class="back">← &nbsp; Main menu</button>
      </div>
      <div class="panel menu-content" id="confirm" hidden>
        <h2>Reset story?</h2>
        <p>This clears your ending, XP and chapter progress. You’ll start at Late Shift.</p>
        <button id="reset-confirm">Reset and play ${arrow}</button>
        <button class="back">← &nbsp; Cancel</button>
      </div>
      <div class="panel menu-content" id="missions" hidden>
        <h2>Missions</h2>
        ${missions.map((m,i)=>
          `<button data-index="${i}"><b>${String(i+1).padStart(2,'0')}</b><span>${m.title}<small>${m.objective}</small></span>${arrow}</button>`).join('')}
        <button class="back">← &nbsp; Back</button>
      </div>
      <div class="panel menu-content" id="controls" hidden>
        <h2>Controls</h2>
        ${controls.map(([key,desc])=>`<div class="binding"><kbd>${key}</kbd> ${desc}</div>`).join('')}
        <button class="back">← &nbsp; Back</button>
      </div>
      <footer>
        <button id="sound" aria-pressed="true">${icon('<path d="M2 10v4m4-9v14m4-11v8m4-14v20m4-15v10m4-7v4"/>')} <span id="sound-label">Sound on</span></button>
        <button id="reset" hidden>Reset story</button>
        <button id="full" aria-label="Toggle fullscreen" title="Toggle fullscreen">${expand}</button>
        <div class="location">${pin} Midtown <span></span> <time class="city-clock">07:18</time></div>
      </footer>
    </section>
    <section id="cinematic">

      <div id="decision" hidden><button id="tape">1 &nbsp; Save cure data</button><button id="live">2 &nbsp; Destroy archive</button></div>
      <div id="dialogue"><strong id="speaker"></strong><div id="caption"></div></div>
      <button id="skip">Skip scene &nbsp; [Space] ${arrow}</button>
    </section>
    <section id="hud">
      <div id="vitals"><b>SKYHOOK</b><span id="hp">100</span><div><i id="life"></i></div><small id="ally"></small></div>
      <div id="warning"></div>
      <div class="brief" id="brief">
        <div class="kicker"><img src="/mark.svg" alt=""><span id="number"></span></div>
        <div class="line"><strong id="mission-title"></strong><b id="progress"></b></div>
        <div id="objective"></div><div id="timebar"><meter id="charge" min="0" max="1"></meter><b id="timer"></b></div>
      </div>
      <div id="speech" hidden><b></b><span></span></div>
      <div id="toast" role="status"></div>
      <time class="city-clock"></time>
      <div id="reticle"></div>
      <div id="marker"></div>
      <div id="debug-body" hidden></div>
      <canvas id="minimap-canvas"></canvas>
      <div class="speed"><strong id="speed"></strong> km/h<div class="track"><i id="meter"></i></div><span id="alt"></span></div>
      <div id="tips"><kbd>F</kbd> Hold to swing &nbsp; <kbd>Space</kbd> Launch &nbsp; <kbd>Esc</kbd> Menu</div>
    </section><section id="defeat" hidden><small>VITAL SIGNS LOST</small><h2>Skyhook down</h2><p id="cause"></p><button id="revive">Respawn &nbsp; ↵</button></section>`;
    root.querySelectorAll<HTMLElement>('[id]').forEach(el=>this.nodes[el.id]=el);
    const n = this.nodes;
    this.minimapCanvas = n['minimap-canvas'] as HTMLCanvasElement;
    n.revive.onclick=respawn;
    n.play.onclick = ()=>start();
    n.continue.onclick=()=>start(-1);
    n.patrol.onclick = ()=>start(missions.length);
    n.team.onclick=()=>{this.open('roster');this.pick(this.activeHero)};
    root.querySelectorAll<HTMLButtonElement>('[data-hero]').forEach(b=>b.onclick=()=>this.pick(Number(b.dataset.hero)));
    n.deploy.onclick=()=>{
      this.activeHero=this.selection;
      start(campaign.phase==='roam'?undefined:missions.length);
    };
    n.reset.hidden=!campaign.complete;
    if(campaign.complete){
      n['play-label'].textContent='Free roam';
      n.patrol.hidden=true;
    }
    n.reset.onclick=n.again.onclick=()=>this.open('confirm');
    n['reset-confirm'].onclick=()=>{
      if(!campaign.complete)return;
      campaign.resetCampaign();
      n.reset.hidden=true;
      this.activeHero=0;
      start(0);
    };
    n.explore.onclick=()=>start(missions.length);
    n.select.onclick = ()=>this.open('missions');
    n.help.onclick = ()=>this.open('controls');
    root.querySelectorAll<HTMLButtonElement>('.back').forEach(b=>b.onclick=()=>this.open('home'));
    root.querySelectorAll<HTMLButtonElement>('[data-index]').forEach(b=>b.onclick=()=>start(Number(b.dataset.index)));
    n.sound.onclick = ()=>{
      const on = sound();
      n.sound.setAttribute('aria-pressed',String(on));
      n['sound-label'].textContent = on ? 'Sound on' : 'Sound off';
    };
    n.full.hidden = !document.fullscreenEnabled;
    n.full.onclick = ()=> {
      const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      action.catch(()=>n.full.hidden = true);
    };
    root.classList.add('paused');
    window.addEventListener('keydown',e=>{
      if(!root.classList.contains('paused') || e.repeat) return;
      if(e.code==='Escape') this.open('home');
      if(e.code==='Enter' && this.panel==='home' && !(e.target instanceof HTMLButtonElement)) start();
    });
  }

  private pick(index:number){
    this.selection=index;
    this.root.querySelectorAll<HTMLButtonElement>('[data-hero]').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    this.nodes.deploy.textContent='Explore as '+roster[index].name;
  }
  finished(){
    this.nodes.outcome.textContent=(this.campaign.ending==='save'?'The cure is safe at Mercy. The donor records are sealed.':'The archive is gone. Elise’s next chance rests with volunteers.')+'   ·   '+this.campaign.score+' XP';
    this.open('finish');
  }
  public defeat(reason:string){
    const hero=this.campaign.phase==='roam'?roster[this.activeHero].name:'Skyhook';
    this.nodes.defeat.querySelector('h2')!.textContent=hero+' down';
    this.nodes.defeat.hidden=!reason;
    if(reason){this.nodes.hp.textContent='0';this.nodes.life.style.width='0%'}
    this.nodes.cause.textContent=reason;
  }
  private open(id:string) {
    if(id==='missions')this.root.querySelectorAll<HTMLButtonElement>('[data-index]').forEach(button=>{
      const index=Number(button.dataset.index);
      button.disabled=!this.campaign.allowed(index);
      button.querySelector('b')!.textContent=button.disabled?'🔒':index<this.campaign.unlocked?'✓':String(index+1).padStart(2,'0');
    });
    if(id==='controls'){
      const free=this.campaign.phase==='roam';
      const entries=free?[
        ['W A S D','Move'],['Mouse / Q E','Look and steer'],['F / Click / J','Use selected hero’s attack'],
        ['Iron Man','Space to ascend, release to hover, Ctrl to descend, Shift to boost'],
        ['Hulk','Space to leap. Smash in midair to dive into the ground'],
        ['G / X','Iron Man or Hulk only · lift, throw or smash nearby cars'],
        ['Captain America','Throw a returning shield · reduced collision and attack damage'],
        ['Black Widow','Stun with Widow’s Bite · Ctrl to dodge'],
        ['T','Talk to residents'],['N','Advance time and weather'],['B','Cinematic graphics'],['Esc','Pause and change heroes']
      ]:controls;
      const panel=this.nodes.controls;
      panel.querySelector('h2')!.textContent=free?'Free roam controls':'Story controls';
      panel.querySelectorAll('.binding').forEach(row=>row.remove());
      panel.querySelector('.back')!.insertAdjacentHTML('beforebegin',entries.map(([key,desc])=>
        `<div class="binding"><kbd>${key}</kbd> ${desc}</div>`).join(''));
    }
    this.nodes.reset.hidden=!this.campaign.complete || id!=='home';
    this.nodes[this.panel].hidden = true;
    this.nodes[id].hidden = false;
    this.panel = id;
  }

  public pause(paused:boolean) {
    const hero=this.campaign.phase==='roam'?roster[this.activeHero].name:'Skyhook';
    this.nodes.vitals.querySelector('b')!.textContent=hero.toUpperCase();
    this.root.classList.toggle('paused',paused);
    if(paused) {
      this.open('home');
      this.nodes['play-label'].textContent = 'Resume';
      this.nodes.continue.hidden=this.campaign.phase!=='roam' || this.campaign.checkpoint.phase==='roam';
      this.nodes.patrol.hidden=this.campaign.phase==='roam';
    } else {
      (document.activeElement as HTMLElement)?.blur();
      this.elapsed = 0;
    }
  }

  private speechTime=0;
  clearSpeech(){this.nodes.speech.hidden=true;this.speechTime=0}
  say(speaker:string,line:string){
    this.nodes.speech.hidden=false;
    this.nodes.speech.querySelector('b')!.textContent=speaker;
    this.nodes.speech.querySelector('span')!.textContent=line;
    this.speechTime=1.35+line.split(' ').length*.32;
  }
  public resetTips(){this.elapsed=0}

  public toggleDebug() {
    this.debugVisible = !this.debugVisible;
    this.nodes['debug-body'].hidden = !this.debugVisible;
  }

  public update(dt:number,s:DebugSnapshot,m:MissionStatus,camera:THREE.Camera,carHint:string,health:number,wanted:boolean,cooldown:number) {
    const n = this.nodes;
    this.elapsed += dt;
    if((this.speechTime-=dt)<=0)this.nodes.speech.hidden=true;
    if (m.message) {
      n.toast.textContent = m.message;
      n.toast.animate([{opacity:0,transform:'translate(-50%,12px)'},{opacity:1,offset:.1},
        {opacity:1,offset:.77},{opacity:0,transform:'translate(-50%,0)'}],2300);
    }
    n.reticle.className = s.swinging ? 'active' : s.anchorReady ? 'ready' : '';
    n.marker.hidden = !m.target || this.campaign.index===4 || m.target.distanceTo(s.playerPos)<3;
    if(m.target) {
      const dist = m.target.distanceTo(s.playerPos);
      const p = this.projection.copy(m.target).applyMatrix4(camera.matrixWorldInverse);
      const behind = p.z>=0;
      if (behind) {p.x = p.x<0 ? -1000 : 1000; p.z = -1; p.y=0;}
      p.applyMatrix4(camera.projectionMatrix);
      n.marker.style.left = THREE.MathUtils.clamp(50+p.x*50,7,93)+'%';
      n.marker.style.top = THREE.MathUtils.clamp(50-p.y*50-(this.campaign.index===5?14:7),10,86)+'%';
      n.marker.textContent = (p.x<-.86?'◀  ':'')+Math.round(dist)+' m'+(p.x>.86?'  ▶':'');
    }
    this.mapTime += dt;
    if(this.mapTime<.075) return;
    this.mapTime = 0;
    const c=this.campaign;
    n.brief.hidden=c.phase==='roam';
    n.hp.textContent=String(Math.ceil(health));
    n.life.style.width=health+'%';
    const kit=c.phase==='roam'?roster[this.activeHero]:undefined;
    n.ally.textContent=kit && cooldown>0?kit.attack+'  '+cooldown.toFixed(1)+' s':wanted?'POLICE PURSUIT':c.powerless?'POWERS OFFLINE':c.canCall?
      c.cooldown>0?'VOLTRA   '+Math.ceil(c.cooldown)+' s':'C   CALL VOLTRA':'';
    n.warning.textContent=c.danger?(c.index===3?'DANGER  /  Q':'DANGER  /  JUMP'):'';
    n.warning.hidden=!c.danger;
    n.timebar.hidden=!c.action;
    (n.charge as HTMLMeterElement).value=c.value/c.goal;
    n.timer.textContent=Math.ceil(c.remaining)+' s';
    const hint=kit?(carHint?carHint+'   /   F  '+kit.attack:kit.hint):s.stateLabel==='HELICOPTER'?'Y  Release helicopter   /   Space  Launch':
      s.stateLabel==='GLIDE'?'Release Space to fold wings   /   Ctrl  Dive':
      s.stateLabel==='CLIMB'?'W S  Climb   /   Space  Kick off   /   V  Drop':
      s.swinging?'Aim upward to climb   /   Shift  Reel in   /   Space  Launch':
      !s.grounded && s.playerPos.y>80?'Space  Wingsuit   /   Ctrl  Dive':
      c.action?c.m.objective:carHint || (this.elapsed<10?'F  Swing   /   J  Web shot   /   Y  Hook helicopter':'');
    n.tips.hidden=!hint;
    n.tips.textContent=hint;
    n.number.textContent = (missions[m.index] ? 'Mission '+String(m.index+1).padStart(2,'0') : 'Midtown') + '   /   '+m.score+' XP';
    n['mission-title'].textContent = m.title;
    n.objective.textContent=m.objective;
    n.vitals.querySelector('b')!.textContent=(c.phase==='roam'?roster[this.activeHero].name:'Skyhook').toUpperCase();
    n.progress.textContent = m.progress;
    n.speed.textContent = Math.round(s.speed*3.6).toString();
    n.meter.style.transform = 'scaleX('+Math.min(1,s.speed/54)+')';
    n.alt.textContent = Math.max(0,Math.round(s.playerPos.y-.9))+' m ALT  /  '+s.stateLabel;
    if(this.debugVisible) {
      const p = s.playerPos;
      n['debug-body'].textContent = `FPS: ${s.fps.toFixed(0)} (${s.frameMs.toFixed(1)} ms)\nDraw calls: ${s.drawCalls} · ${s.triangles.toLocaleString()} triangles\nPos: ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}\nState: ${s.stateLabel} | Ground: ${s.grounded?'YES':'NO'} | Cinematic: ${s.bloomEnabled?'ON':'OFF'}`;
    }
  }
}
