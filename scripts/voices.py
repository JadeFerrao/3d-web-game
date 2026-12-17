"""Offline asset bake. Run with kokoro-onnx, scipy and lameenc, passing the model and voice bank paths."""
import json, sys
import numpy as np
import lameenc
from scipy import signal
from kokoro_onnx import Kokoro

def mp3(path, data, rate):
    encoder = lameenc.Encoder()
    encoder.set_channels(data.ndim)
    encoder.set_in_sample_rate(rate)
    encoder.set_bit_rate(96 if data.ndim == 1 else 192)
    encoder.set_quality(2)
    with open('src/public/sound/'+path+'.mp3','wb') as out:
        out.write(encoder.encode((np.clip(data,-1,1)*32760).astype('<i2').tobytes())+encoder.flush())

def bake():
    engine=Kokoro(*sys.argv[1:3])
    cast={'Kai':('am_puck',1.04),'Mom':('af_heart',1.02),'Pilot':('am_echo',1.09),
      'Vale':('bm_george',.98),'Dreadweight':('am_onyx',.94),'Voltra':('af_kore',1.04),
      'Mirage':('bf_emma',.96),'Tidebreaker':('am_fenrir',.91),'Swarm':('bf_lily',.9)}
    cast.update({'Nina':('af_bella',1.0),'Dev':('bm_daniel',1.02),
                 'Lena':('bf_isabella',1.04),'Sam':('am_michael',1.07)})
    scenes=dict(enumerate(json.load(open('src/campaign/dialogue.json'))))
    scenes['city']={'talk': json.load(open('src/campaign/residents.json'))}
    for i,scene in scenes.items():
      for phase,lines in scene.items():
        for j,(name,line) in enumerate(lines):
            if len(sys.argv)>3 and str(i) not in sys.argv[3:] and f'{i}-{phase}-{j}' not in sys.argv[3:]: continue
            voice,speed=cast[name]
            x,sr=engine.create(line,voice=voice,speed=speed,lang='en-gb' if voice.startswith('b') else 'en-us')
            x=signal.sosfilt(signal.butter(2,85,fs=sr,btype='high',output='sos'),x)
            x=np.tanh(x*.157/np.sqrt(np.mean(x*x)))
            if name in ('Swarm','Pilot','Dreadweight'):
                x=signal.sosfilt(signal.butter(2,[175,6100],fs=sr,btype='bandpass',output='sos'),x)
                # Helmet reflections
                for ms,gain in [(28,.15),(56,.08)]:
                    d=int(ms*sr/1000)
                    x[d:]+=x[:-d]*gain
            mp3(f'kai-{i}-{phase}-{j}',x*.89,sr)
            print(name,i,j,len(x)/sr,flush=True)

if __name__=='__main__': bake()
