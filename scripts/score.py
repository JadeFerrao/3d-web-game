"""Midtown / title music. Offline synthesis, 24 bars in D minor at 105 BPM."""
from voices import mp3, np, signal
sr=44100
beat=60/105
N=round(beat*96*sr)
bus=np.zeros((N,2))
rng=np.random.default_rng(1229)
def put(at,x,level,pan=0):
    i=round(at*beat*sr)%N
    y=x[:,None]*level*np.array([1-pan,1+pan])
    k=min(N-i,len(y))
    bus[i:i+k]+=y[:k]
    if k<len(y):bus[:len(y)-k]+=y[k:]
def clock(length):return np.arange(round(sr*length))/sr
def noise(t,lo,hi):
    return signal.sosfilt(signal.butter(2,[lo,hi],fs=sr,btype='bandpass',output='sos'),rng.normal(size=len(t)))
def note(at,n,d,g,kind,p=0):
    t=clock(d*beat)
    u=2*np.pi*t*(440*2**((n-69)/12))
    fade=np.minimum(1,(t[-1]-t)/.05)
    if kind=='strings':
        y=0
        for detune in [-.009,-.004,0,.003,.008]:
            v=u*(1+detune)+rng.random()*6+.12*np.sin(32*t)
            y+=sum(np.sin(h*v)/h**1.4 for h in range(1,9))
        y*=np.sin(np.pi*t/t[-1])**.65*.226
    if kind=='pluck':
        y=(np.sin(u+.6*np.exp(-11*t)*np.sin(2*u))+.32*np.sin(2.01*u)+.13*np.sin(3*u))*np.exp(-4.2*t)
    if kind=='bass':
        y=np.tanh(1.6*np.sin(u)+.5*np.sin(u*2)+.24*np.sin(u*3))*np.exp(-1.15*t)
    if kind=='horn':
        v=u+.08*np.sin(30*t)
        y=np.tanh(1.1*np.sin(v)+.4*np.sin(2*v)+.3*np.sin(3.004*v)+.15*np.sin(4*v))*np.minimum(1,t*11)*np.exp(-1.45*t)
    put(at,y*fade*np.minimum(1,t*240),g,p)
t=clock(.72)
kick=np.sin(2*np.pi*(48*t-3.7*np.exp(-42*t)))*np.exp(-8*t)+noise(t,1000,7400)*.5*np.exp(-130*t)
snare=(noise(t,1200,9200)*np.exp(-14*t)*1.5+np.sin(1170*t)*np.exp(-22*t))
chords=[[38,53,57,60,64],[34,53,57,60,65],[41,53,57,60,67],[36,52,55,62,64]]
for bar in range(24):
    b=bar*4
    root,*ch=chords[bar%4]
    big=8<=bar<20
    for i,key in enumerate(ch):
        note(b-.25,key,5.4,.083 if big else .064,'strings',(-1)**i*.55)
    for j,k in enumerate([0,2,1,3,2,1,3,2]):
        if bar>=20 and j%2:continue
        note(b+j*.5,ch[k]+12,.97,.08 if j%3 else .116,'pluck',np.sin(j)*.53)
    if big:
        for delay,k,length in [(0,0,1.5),(1.5,2,.86),(2.5,3,1.4)]:
            note(b+delay,ch[k],length,.142,'horn')
            note(b+delay,ch[k]+12,length,.076,'horn',.32)
    for delay,d in [(0,1.3),(1.5,.45),(2.75,.65),(3.5,.42)]:
        if bar>=20 and delay:continue
        note(b+delay,root-12 if root>39 else root,d,.24,'bass')
    for k in [0,1.5,2.75] if bar<20 else [0]:
        put(b+k,kick,.58)
    if bar<20:
        for k in [1,3]:
            put(b+k+.013,snare,.235)
            put(b+k+.039,snare,.09,-.53)
        for j in range(8):
            put(b+j*.5+rng.uniform(0,.025),noise(t,6900,15200)*np.exp(-t*(18 if j==7 else 45)),.064 if j%2 else .035,.32)
    if bar%4==3:
        put(b+2,noise(t,1900,7000)*(t/.72)**3,.132,-.29)
        put(b+4,noise(t,6200,17000)*np.exp(-5*t),.134,.52)
        for j in range(3):put(b+3.25+j*.25,snare,.04+j*.032)
for delay,g in [(.375,.143),(.75,.081),(.021,.12),(.058,.084),(.18,.063)]:
    bus+=np.roll(bus[:,::-1],round(sr*delay*beat),axis=0)*g
mp3('midtown',.78*np.tanh(bus*1.28),sr)
