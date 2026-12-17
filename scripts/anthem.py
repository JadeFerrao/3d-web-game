"""Two Taps. Original orchestral opening, 96 bpm, D minor. Render offline."""
from voices import mp3, signal, np
sr=44100
beat=.625
rng=np.random.default_rng(274)
clock=lambda length: np.arange(round(length*sr))/sr
bus=np.zeros((sr*55,2))
def put(at,y,vol,pan):
    start=round(at*beat*sr)
    end=min(start+len(y),len(bus))
    if end>start:bus[start:end]+=vol*y[:end-start,None]*np.sqrt([1-pan,1+pan])
def noise(t,lo,hi):
    return signal.sosfilt(signal.butter(2,[lo,hi],fs=sr,btype='bandpass',output='sos'),rng.normal(size=len(t)))
def play(at,pitch,duration,gain,kind,pan=0):
    dur=duration*beat
    bow=kind=='bow'
    voices=4 if bow else 3
    t=clock(dur+(.34 if bow else .18))
    freq=440*2**((pitch-69)/12)
    attack=.09 if bow else .044
    env=(1-np.exp(-t/attack))*np.exp(-np.maximum(t-dur,0)/(.06 if bow else .035))
    env*=.9+.1*np.sin(t*4.7)
    for j in range(voices):
        f=freq*(1+rng.normal(0,.003))
        phase=2*np.pi*f*(t+.00014*np.sin((32+rng.normal()*2)*t)-.0016*(1-np.exp(-t*28)))
        phase+=rng.random()*5
        y=np.zeros_like(t)
        for k in range(1,min(20,int(12000/f))):
            if bow:amp=(.52+.8*np.exp(-((k*f-2300)/950)**2))/k**.86
            else:amp=(.46+1.37*np.exp(-((k*f-640)/390)**2))/k**.84
            y+=amp*np.sin(k*phase+(.13*k if not bow else rng.uniform(-2,2)))
        y+=noise(t,1500,4900)*(.071 if bow else .045)
        y=y*env
        put(at+rng.uniform(.002,.045),y,gain/np.sqrt(voices),pan+(j-(voices-1)/2)*.14)
def drum(at,power):
    t=clock(2)
    y=0
    for hz,w in [(44,1),(70,.7),(93,.6),(163,.25),(241,.23)]:
        y+=w*np.sin(2*np.pi*hz*(t-.013*np.exp(-58*t)))*np.exp(-t*(3+hz/47))
    y+=noise(t,95,850)*5*np.exp(-10*t)+noise(t,1300,5500)*1.5*np.exp(-51*t)
    put(at,y,.39*power,0)
def snare(at,v):
    t=clock(.7)
    put(at,(noise(t,300,10200)*1.5+np.sin(1104*t))*np.exp(-15*t),v*.225,.27)
def crash(at):
    t=clock(3.6)
    put(at,noise(t,4500,16000)*np.exp(-1.49*t),.102,-.26)
    if at>0:put(at-2,noise(clock(1.25),1300,9900)*np.linspace(0,.113,round(1.25*sr))**1.4,.9,.34)
# Two signal strokes answered by a rising fourth. The final phrase resolves in D major.
chords=[[38,45,53,57,64],[34,41,50,53,60],[41,48,57,60,65],[36,43,52,55,62],
        [38,45,53,57,62],[34,41,50,57,65],[43,50,55,58,65],[33,40,52,57,61]]
theme=[[(0,57,.64),(.75,57,.48),(1.5,62,2.3)],[(0,65,1.3),(1.5,64,.4),(2,62,1.9)],
       [(0,60,1.35),(1.5,65,.4),(2,69,1.7)],[(0,67,2.8),(3,64,.8)],
       [(0,65,1.36),(1.5,69,.38),(2,74,1.8)],[(0,72,1.4),(1.5,69,.4),(2,65,1.8)],
       [(0,67,1.8),(2,70,.7),(3,69,.8)],[(0,64,2),(2,61,1.9)]]
for i in range(20):
    b=i*4
    ch=chords[i%8] if i<16 else [chords[1],chords[6],chords[7],[38,45,54,57,62]][i-16]
    if i in [0,2,4,8,12,16,19]:crash(b)
    drum(b,1.02)
    if i<19:
        for offset in [.75,2.5,3.5] if i%2==0 else [1.5,2]:drum(b+offset,.67)
        for n in ([2,3.5] if i%4!=3 else [2,2.5,3,3.25,3.5,3.75]):snare(b+n,.72)
    for j,key in enumerate(ch):
        play(b,key,3.9 if i!=19 else 5,.101,'bow',-.48+.19*j)
    play(b,ch[0]-12,3.8,.167,'brass',-.14)
    if i<19:
        for j,n in enumerate([0,1,2,1,3,2,1,2]):
            play(b+j*.5,ch[n]+12,.27,.084,'bow',-.48 if j%2 else .42)
    melody=theme[i%8] if i<16 else [[(0,65,2),(2,69,2)],[(0,70,2),(2,67,2)],[(0,64,2),(2,61,2)],[(0,62,5)]][i-16]
    for start,key,length in melody:
        play(b+start,key-12,length,.175,'brass',.12)
        play(b+start,key,length,.125,'brass',-.08)
        if 8<=i:play(b+start,key+12,length,.105,'bow',-.24)
# Stereo early reflections, then a diffuse concert hall tail.
for ch in range(2):
    t=clock(3.6)
    ir=noise(t,86,8500)*np.exp(-t*2.68)
    ir[:1200]=0
    ir*=.58/np.linalg.norm(ir)
    for d,g in [(0,1),(.021,.17),(.047,.16),(.066,.12)]:ir[int(d*sr)]+=g
    bus[:,ch]=signal.fftconvolve(bus[:,ch],ir)[:len(bus)]
bus=np.tanh(bus*.91)*.94
mp3('two-taps',bus,sr)
