import {landmarks,siteAt,sites} from './Landmarks';
import * as THREE from 'three';
import { Districts } from './Districts';
import { Weather } from './Weather';
import { Transit } from './Transit';
import { addSky, buildSkyline, pavement } from './Skyline';
import { streets, StreetModel } from './Streets';
import { CONFIG } from '../config';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface ParkFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class BlockoutCity {
  private districts!:Districts;
  readonly treeHooks:THREE.Vector3[]=[];
  public readonly transit:Transit;
  public readonly group = new THREE.Group();
  public readonly buildingFootprints: BuildingFootprint[] = [];
  public readonly parkFootprints: ParkFootprint[] = [];

  private readonly nearby: { mesh: THREE.InstancedMesh; matrices: THREE.Matrix4[] }[] = [];
  private readonly lastCull = new THREE.Vector3(1e4,0,0);
  readonly weather:Weather;
  private readonly dummy = new THREE.Object3D();

  private constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
  ) {
    scene.fog = new THREE.Fog(0xc2deeb,75,470);
    this.weather=new Weather(scene);
    addSky(scene,this.weather);
    this.setupLighting();
    this.buildHorizonGround();
    this.transit=new Transit(scene,physics);
    scene.add(this.group);
  }

  public static async create(
    scene: THREE.Scene,
    physics: PhysicsWorld,
  ): Promise<BlockoutCity> {
    const city = new BlockoutCity(scene, physics);
    city.populateCity();
    return city;
  }

  public updateDetail(player: THREE.Vector3): void {
    if (player.distanceToSquared(this.lastCull) < 64) return;
    this.lastCull.copy(player);
    this.districts.update(player.x,player.z);
    for (const {mesh, matrices} of this.nearby) {
      mesh.count = 0;
      for (const m of matrices) {
        const dx = m.elements[12]-player.x, dz = m.elements[14]-player.z;
        if(dx*dx+dz*dz<155*155) mesh.setMatrixAt(mesh.count++,m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private setupLighting() {
    const sun=this.weather.key;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 960;
    const extent = 310;
    sun.shadow.camera.left = -extent;
    sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent;
    sun.shadow.camera.bottom = -extent;
    sun.shadow.bias = -0.0005;


  }

  private buildHorizonGround(): void {
    const size = CONFIG.world.groundSize;
    const groundGeo = new THREE.PlaneGeometry(size, size);
    groundGeo.rotateX(-Math.PI / 2);

    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x3b414c,
      roughness: 0.92,
      metalness: 0.02,
    });

    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = 0.0;
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);

    // Rapier ground plane aligned to asphalt top (y = 0.18m)
    const roadTopY = 0.18;
    this.physics.createStaticBox(
      0,
      roadTopY - 1.0,
      0,
      size * 0.5,
      1.0,
      size * 0.5,
      0.8,
    );
  }

  private populateCity(): void {
    const rng = createRng(42026);
    const { blockSize, streetWidth, gridHalfExtent, groundTopY } = CONFIG.world;
    const pitch = blockSize + streetWidth; // 72 + 18 = 90m

    const {roadStraight,roadCross,tileLow,treeLarge,treeSmall,lampCurved,
      trafficLight,waterTower,roofTank,dumpster,cone}=streets();

    // Instance buckets keyed by StreetModel
    const buckets = new Map<StreetModel, InstanceTransform[]>();
    const pushInst = (asset: StreetModel, xf: InstanceTransform): void => {
      if((asset===treeSmall || asset===treeLarge || asset===lampCurved) &&
        sites.some(s=>s.turn===0 && Math.abs(s.x-xf.x)<12 && Math.abs(s.z+16.6-xf.z)<4))return;
      if(Math.abs(xf.x+90)<17 && Math.abs(xf.z+180)<21 &&
        [treeLarge,treeSmall,lampCurved,trafficLight].includes(asset))return;
      let arr = buckets.get(asset);
      if (!arr) {
        arr = [];
        buckets.set(asset, arr);
      }
      arr.push(xf);
      if(asset===treeSmall||asset===treeLarge)this.treeHooks.push(new THREE.Vector3(xf.x,xf.y+.8*asset.size.y,xf.z));
    };

    // 1) Modular Road Grid & Intersections (exact 18m x 18m tiling, zero overlap/z-fighting)
    for (let ix = -gridHalfExtent - 1; ix <= gridHalfExtent + 1; ix++) {
      for (let iz = -gridHalfExtent - 1; iz <= gridHalfExtent + 1; iz++) {
        const cx = ix * pitch;
        const cz = iz * pitch;

        // Crossroad intersection tile
        pushInst(roadCross, { x: cx, y: 0, z: cz, sx: 1, sy: 1, sz: 1, rotY: 0 });

        // Traffic lights on intersection corners (sitting on sidewalk height)
        if (Math.abs(ix) <= gridHalfExtent && Math.abs(iz) <= gridHalfExtent) {
          const corner = streetWidth * 0.5 + 0.6;
          pushInst(trafficLight, {
            x: cx - corner,
            y: groundTopY,
            z: cz - corner,
            sx: 1,
            sy: 1,
            sz: 1,
            rotY: 0,
          });
          pushInst(trafficLight, {
            x: cx + corner,
            y: groundTopY,
            z: cz + corner,
            sx: 1,
            sy: 1,
            sz: 1,
            rotY: Math.PI,
          });
        }

        // 4 straight Z-running road tiles between this intersection and iz + 1
        if (iz <= gridHalfExtent) {
          for (let step = 1; step <= 4; step++) {
            const rz = cz + step * streetWidth;
            pushInst(roadStraight, { x: cx, y: 0, z: rz, sx: 1, sy: 1, sz: 1, rotY: Math.PI * 0.5 });
            if (step === 2 || step === 4) {
              pushInst(lampCurved, {
                x: cx - streetWidth * 0.5 - 0.5,
                y: groundTopY,
                z: rz,
                sx: 1,
                sy: 1,
                sz: 1,
                rotY: Math.PI * 0.5,
              });
              pushInst(lampCurved, {
                x: cx + streetWidth * 0.5 + 0.5,
                y: groundTopY,
                z: rz,
                sx: 1,
                sy: 1,
                sz: 1,
                rotY: -Math.PI * 0.5,
              });
            }
          }
        }

        // 4 straight X-running road tiles between this intersection and ix + 1
        if (ix <= gridHalfExtent) {
          for (let step = 1; step <= 4; step++) {
            const rx = cx + step * streetWidth;
            pushInst(roadStraight, {
              x: rx,
              y: 0,
              z: cz,
              sx: 1,
              sy: 1,
              sz: 1,
              rotY: 0,
            });
            if (step === 2 || step === 4) {
              pushInst(lampCurved, {
                x: rx,
                y: groundTopY,
                z: cz - streetWidth * 0.5 - 0.5,
                sx: 1,
                sy: 1,
                sz: 1,
                rotY: 0,
              });
              pushInst(lampCurved, {
                x: rx,
                y: groundTopY,
                z: cz + streetWidth * 0.5 + 0.5,
                sx: 1,
                sy: 1,
                sz: 1,
                rotY: Math.PI,
              });
            }
          }
        }
      }
    }

    // 2) City Blocks: tile-low block base + buildings + pocket parks + props
    for (let ix = -gridHalfExtent - 1; ix <= gridHalfExtent; ix++) {
      for (let iz = -gridHalfExtent - 1; iz <= gridHalfExtent; iz++) {
        const blockCenterX = (ix + 0.5) * pitch;
        const blockCenterZ = (iz + 0.5) * pitch;

        // 4x4 tile-low floor slabs covering exact 72m x 72m block (y = 0 -> top = 0.36m)
        for (let tx = 0; tx < 4; tx++) {
          for (let tz = 0; tz < 4; tz++) {
            const px = blockCenterX - blockSize * 0.5 + (tx + 0.5) * streetWidth;
            const pz = blockCenterZ - blockSize * 0.5 + (tz + 0.5) * streetWidth;
            pushInst(tileLow, { x: px, y: 0, z: pz, sx: 1, sy: 1, sz: 1, rotY: 0 });
          }
        }

        // Raised sidewalk physics slab for the block (top at 0.36m)
        this.physics.createStaticBox(
          blockCenterX,
          0.18 + (groundTopY - 0.18) * 0.5,
          blockCenterZ,
          blockSize * 0.5,
          (groundTopY - 0.18) * 0.5,
          blockSize * 0.5,
          0.0,
        );

        // Perimeter sidewalk trees
        const curbOffset = blockSize * 0.5 - 2.4;
        for (const t of [-22, 0, 22]) {
          pushInst(rng() < 0.65 ? treeLarge : treeSmall, {
            x: blockCenterX + t,
            y: groundTopY,
            z: blockCenterZ - curbOffset,
            sx: 1,
            sy: 1,
            sz: 1,
            rotY: rng() * Math.PI * 2,
          });
          pushInst(rng() < 0.65 ? treeLarge : treeSmall, {
            x: blockCenterX + t,
            y: groundTopY,
            z: blockCenterZ + curbOffset,
            sx: 1,
            sy: 1,
            sz: 1,
            rotY: rng() * Math.PI * 2,
          });
        }

        // Subdivide 72x72m block into 2x2 building lots
        const lotOffset = blockSize * 0.235;
        const subOffsets = [
          [-lotOffset, -lotOffset],
          [lotOffset, -lotOffset],
          [-lotOffset, lotOffset],
          [lotOffset, lotOffset],
        ];

        for (const [ox, oz] of subOffsets) {
          const lotX = blockCenterX + ox;
          const lotZ = blockCenterZ + oz;
          const distFromOrigin = Math.hypot(lotX, lotZ);

          if(siteAt(lotX,lotZ))continue;
          // Pocket park plazas (~15% of outer/mid lots)
          if (Math.abs(lotX)>33 && distFromOrigin > 72 && rng() < 0.15) {
            this.parkFootprints.push({ x: lotX, z: lotZ, w: 26, d: 26 });
            continue;
          }

          const worldW = 23 + rng()*5;
          const worldD = 23 + rng()*5;
          const central = Math.abs(lotX) < 33;
          const worldH = central
            ? (lotZ > 100 && lotZ < 140 ? 68 : 67+rng()*53)
            : 20 + Math.pow(rng(),1.8)*100;

          // Exact Rapier static box collider matching normalized model bounds
          this.physics.createStaticBox(
            lotX,
            groundTopY + worldH * 0.5,
            lotZ,
            worldW * 0.5,
            worldH * 0.5,
            worldD * 0.5,
            0.0,
          );
          this.buildingFootprints.push({
            x: lotX,
            z: lotZ,
            w: worldW,
            h: worldH,
            d: worldD,
          });

          // Add rooftop water towers / tanks on flat-roofed buildings
          if (rng() < 0.45) {
            pushInst(rng() < 0.55 ? waterTower : roofTank, {
              x: lotX + (rng() - 0.5) * worldW * 0.3,
              y: groundTopY + worldH,
              z: lotZ + (rng() - 0.5) * worldD * 0.3,
              sx: 1,
              sy: 1,
              sz: 1,
              rotY: rng() * Math.PI * 2,
            });
          }

          // Alleyway dumpster / construction cones near select buildings
          if (rng() < 0.25) {
            const dx = lotX + worldW * 0.5 + 1.4;
            const dz = lotZ + (rng() - 0.5) * 6;
            pushInst(dumpster, {
              x: dx,
              y: groundTopY,
              z: dz,
              sx: 1,
              sy: 1,
              sz: 1,
              rotY: Math.PI * 0.5,
            });
            this.physics.createStaticBox(
              dx,
              groundTopY + dumpster.size.y * 0.5,
              dz,
              dumpster.size.z * 0.5,
              dumpster.size.y * 0.5,
              dumpster.size.x * 0.5,
              0.4,
            );
          } else if (rng() < 0.2) {
            pushInst(cone, {
              x: lotX - worldW * 0.5 - 1.2,
              y: groundTopY,
              z: lotZ + 3,
              sx: 1,
              sy: 1,
              sz: 1,
              rotY: 0,
            });
          }
        }
      }
    }

    const glass=buildSkyline(this.group,this.buildingFootprints,this.weather,rng);

    // The start deck spans two real towers and opens onto the central avenue.
    const deck = new THREE.Mesh(new THREE.BoxGeometry(34,1.5,10),
      pavement(new THREE.MeshStandardMaterial({color:0x828787,metalness:.36,roughness:.4}),this.weather));
    deck.position.set(0,47.25,119);
    deck.receiveShadow = true;
    this.group.add(deck);
    this.physics.createStaticBox(0,47.25,119,17,.75,5);
    const stripe = new THREE.MeshBasicMaterial({color:0xffb828,toneMapped:false});
    for (const z of [114.18,123.82]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(33,.06,.18),stripe);
      line.position.set(0,48,z);
      this.group.add(line);
    }

    const lampTransforms = buckets.get(lampCurved) ?? [];
    for(const lamp of lampTransforms) lamp.rotY+=Math.PI;
    this.populateStreets(rng);
    landmarks(this.group,this.physics,this.buildingFootprints,this.parkFootprints,this.treeHooks);
    const streetMaterial=pavement(new THREE.MeshStandardMaterial({roughness:.84}),this.weather);
    this.districts=new Districts(this.group,this.physics,glass,streetMaterial,this.buildingFootprints,this.treeHooks);
    // Build one InstancedMesh per unique (StreetModel, material) part!
    for (const [asset, transforms] of buckets.entries()) {
      if (transforms.length === 0) continue;
      for (const part of asset.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, transforms.length);
        const cull = asset !== roadStraight && asset !== roadCross && asset !== tileLow;
        if(!cull) inst.material = pavement(part.material,this.weather);
        const matrices: THREE.Matrix4[] = [];
        if(cull) {
          inst.frustumCulled = false;
          this.nearby.push({mesh:inst,matrices});
        }
        inst.castShadow = false;
        inst.receiveShadow = true;

        for (let i = 0; i < transforms.length; i++) {
          const xf = transforms[i];
          this.dummy.position.set(xf.x, xf.y, xf.z);
          this.dummy.rotation.set(0, xf.rotY, 0);
          this.dummy.scale.set(xf.sx, xf.sy, xf.sz);
          this.dummy.updateMatrix();
          inst.setMatrixAt(i, this.dummy.matrix);
          if(cull) matrices.push(this.dummy.matrix.clone());
        }
        inst.instanceMatrix.needsUpdate = true;
        this.group.add(inst);
      }
    }
  }

  private populateStreets(rng:()=>number) {
    const boxes:THREE.Matrix4[]=[], colors:number[]=[];
    const foliage:THREE.Matrix4[]=[], leaves:number[]=[];
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
      boxes.push(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
      colors.push(c);
    };
    for(const {x,z,w,h,d} of this.buildingFootprints) {
      const awning = [0xb33124,0x204649,0xf6b532,0x225580,0x34504a][Math.floor(rng()*5)];
      for(const side of [-1,1]){
        const fx=x+side*(w*.5+.58),fz=z+side*(d*.5+.58);
        box(fx,3.65,z,1.7,.49,d*.92,awning);
        box(x,3.65,fz,w*.92,.49,1.7,awning);
        box(fx,3.48,z,1.77,.081,d*.92,0xffebc6);
        box(x,3.48,fz,w*.92,.081,1.77,0xffebc6);
        if(h<60) for(let y=7;y<h-4;y+=7.1) {
          box(fx,y,z,1.12,.2,5,0x332e2b);
          box(fx+side*.52,y+.57,z,.104,.95,5,0x3b4546);
        }
      }
    }
    for(let i=-2;i<=2;i++)for(let j=-3;j<=2;j++)for(const side of [-1,1]){
      for(const offset of [16,46,66]){
        const x=i*90+side*10.43,z=j*90+offset;
        if(Math.abs(x)<12 && z>100 && z<165)continue;
        if(Math.abs(x+90)<12 && Math.abs(z+180)<28)continue;
        const height=4.45+rng()*2.4;
        this.treeHooks.push(new THREE.Vector3(x,height+1,z));
        box(x,height*.46,z,.26,height,.26,0x553e2c);
        for(let k=0;k<6;k++){
          const r=1.54+rng()*.91;
          const a=k*Math.PI*.4;
          foliage.push(new THREE.Matrix4().makeScale(r,r*.94,r).setPosition(x+Math.sin(a),height+(k===5?1.74:rng()),z+Math.cos(a)*1.44));
          leaves.push([0x386648,0x5a833b,0x6d9839,0x86aa40,0x7ca947,0xa1b947][k]);
        }
      }
    }
    function batch(geometry:THREE.BufferGeometry,matrices:THREE.Matrix4[],palette:number[]) {
      const m=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({flatShading:true}),matrices.length);
      matrices.forEach((matrix,i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,new THREE.Color(palette[i]))});
      m.receiveShadow=m.castShadow=true;
      return m;
    }
    this.group.add(batch(new THREE.BoxGeometry(),boxes,colors),batch(new THREE.IcosahedronGeometry(1),foliage,leaves));
  }
}
