declare module 'n8ao' {
  import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
  import type { Scene, PerspectiveCamera } from 'three';
  export class N8AOPass extends Pass {
    constructor(scene:Scene,camera:PerspectiveCamera,width:number,height:number);
    autoDetectTransparency:boolean;
    configuration:{
      gammaCorrection:boolean; halfRes:boolean; aoRadius:number;
      distanceFalloff:number; intensity:number; depthMips:boolean;
    };
    setQualityMode(mode:'Performance'|'Low'|'Medium'|'High'):void;
  }
}
