import {CharacterMesh} from '../player/CharacterMesh';

export class Cast {
  private models=new Map<string,CharacterMesh>();
  get(role:string){
    let model=this.models.get(role);
    if(!model){
      model=new CharacterMesh(['Voltra','Mom','Pilot'].includes(role),role==='Kai'?undefined:role);
      this.models.set(role,model);
    }
    return model;
  }
}
