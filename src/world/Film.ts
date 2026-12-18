import {Vector2, type WebGLRenderer, type PerspectiveCamera, type Scene} from 'three';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {SMAAPass} from 'three/examples/jsm/postprocessing/SMAAPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {N8AOPass} from 'n8ao';
import {CONFIG} from '../config';

// Loaded only on request. N8AO supplies both scene color and depth in one draw.
export function cinematic(renderer:WebGLRenderer,scene:Scene,camera:PerspectiveCamera){
  const composer=new EffectComposer(renderer);
  const size=renderer.getDrawingBufferSize(new Vector2());
  const ao=new N8AOPass(scene,camera,size.x,size.y);
  ao.setQualityMode('Performance');
  ao.autoDetectTransparency=false;
  Object.assign(ao.configuration,{
    gammaCorrection:false, halfRes:true, aoRadius:1.45,
    distanceFalloff:.8, intensity:2.2, depthMips:false,
  });
  composer.addPass(ao);
  const {bloomStrength,bloomRadius,bloomThreshold}=CONFIG.postProcessing;
  composer.addPass(new UnrealBloomPass(size,bloomStrength,bloomRadius,bloomThreshold));
  composer.addPass(new SMAAPass(size.x,size.y));
  composer.addPass(new OutputPass());
  return composer;
}
