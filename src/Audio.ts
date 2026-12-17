// Synthesize wind and short cues locally. Unlock only on a user gesture.
export class GameAudio {
  private context?:AudioContext;
  private wind?:GainNode;
  private filter?:BiquadFilterNode;
  private enabled = true;
  private readonly music=new Audio('/sound/two-taps.mp3');
  private menu=true;
  private voice?:AudioBufferSourceNode;
  private ticket=0;
  talking=false;
  private hornCooldown=0;

  constructor(){
    this.music.loop=true;
    this.music.volume=.53;
    const unlock=(event:Event)=>{
      if(event.target instanceof Element && event.target.closest('#sound'))return;
      if(!this.enabled || !this.menu)return;
      this.resume();
      void this.music.play().then(()=>{
        document.removeEventListener('pointerdown',unlock);
        document.removeEventListener('keydown',unlock);
        this.showState();
      }).catch(()=>this.showState());
    };
    document.addEventListener('pointerdown',unlock);
    document.addEventListener('keydown',unlock);
    void this.music.play().catch(()=>this.showState());
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.music.pause();
      else if(this.enabled && this.menu)void this.music.play().catch(()=>this.showState());
    });
  }

  private showState(){
    const el=document.getElementById('sound-label');
    if(el)el.textContent=!this.enabled?'Sound off':this.music.paused?'Play music':'Sound on';
  }

  setMenu(open:boolean){
    this.menu=open;
    if(!open)this.music.pause();
    else if(this.enabled && !document.hidden)void this.music.play().catch(()=>this.showState());
  }

  silence(){
    this.ticket++;
    this.voice?.stop();
    this.voice=undefined;
    this.talking=false;
  }

  async line(scene:number|string,index:number){
    this.silence();
    const ctx=this.context;
    if(!this.enabled || !ctx)return;
    const ticket=this.ticket;
    this.talking=true;
    try{
      const data=await fetch('/sound/'+scene+'-'+index+'.mp3?v=canal2');
      const buffer=await ctx.decodeAudioData(await data.arrayBuffer());
      if(ticket!==this.ticket)return;
      const source=this.voice=ctx.createBufferSource();
      source.buffer=buffer;
      source.connect(ctx.destination);
      source.onended=()=>{if(ticket===this.ticket)this.talking=false};
      source.start();
    }catch{if(ticket===this.ticket)this.talking=false}
  }

  horn(distance:number,pan:number){
    const ctx=this.context;
    if(!ctx || !this.enabled || distance>34 || ctx.currentTime<this.hornCooldown)return;
    this.hornCooldown=ctx.currentTime+2.8;
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=Math.max(-1,Math.min(1,pan));
    stereo.connect(ctx.destination);
    const t=ctx.currentTime;
    for(const hz of [405,510]){
      const tone=ctx.createOscillator(), amp=ctx.createGain();
      tone.type='sawtooth';
      tone.frequency.value=hz;
      amp.gain.setValueAtTime(0,t).linearRampToValueAtTime(.031*(1-distance/35),t+.028)
        .setTargetAtTime(0,t+.21,.03);
      tone.connect(amp).connect(stereo);
      tone.start();tone.stop(t+.4);
    }
  }


  public resume() {
    if (!this.enabled || !window.AudioContext) return;
    if (!this.context) {
      const ctx = this.context = new AudioContext();
      const buffer = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      this.filter = ctx.createBiquadFilter();
      this.wind = ctx.createGain();
      this.wind.gain.value = 0;
      noise.connect(this.filter).connect(this.wind).connect(ctx.destination);
      noise.start();
    }
    void this.context.resume();
  }

  public pause() {
    this.silence();
    this.update(0);
    if(!this.enabled){
      this.music.pause();
      void this.context?.suspend();
    }
  }

  public toggle() {
    this.enabled = !this.enabled || this.music.paused;
    if(!this.enabled) this.pause();
    else {this.resume();void this.music.play().catch(()=>this.showState());}
    return this.enabled;
  }

  public cue(from:number,to:number,duration:number) {
    const ctx = this.context;
    if(!ctx || !this.enabled) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from,t).exponentialRampToValueAtTime(to,t+duration);
    gain.gain.setValueAtTime(.001,t).linearRampToValueAtTime(.12,t+.01)
      .exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(t+duration);
  }

  public update(speed:number) {
    if(!this.context || !this.enabled) return;
    const t = this.context.currentTime, f = Math.min(1,speed/50);
    this.wind?.gain.setTargetAtTime(f*f*.23,t,.09);
    this.filter?.frequency.setTargetAtTime(180+f*950,t,.12);
  }
}
