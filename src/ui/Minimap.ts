import { sites } from '../world/Landmarks';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { AmbientTraffic } from '../world/AmbientTraffic';
import { BuildingFootprint, ParkFootprint } from '../world/BlockoutCity';

export interface MinimapMarker {
  x: number;
  z: number;
  color: string;
  pulse?: boolean;
}

/**
 * GTA-style bottom-left rotating radar minimap rendered onto a 2D canvas.
 * Shows city streets, building footprints, parks, live traffic dots,
 * North indicator, player heading arrow, and edge-clamped mission waypoints.
 */
export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly size = 176;
  private readonly half = 88;
  private readonly radius = 82;
  private readonly viewRadiusMeters = 135; // World meters visible from center to edge
  private readonly scratchVeh = { x: 0, z: 0 };
  private elapsed = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly buildings: BuildingFootprint[],
    private readonly parks: ParkFootprint[],
  ) {
    this.canvas = canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.size * dpr;
    this.canvas.height = this.size * dpr;
    this.canvas.style.width = `${this.size}px`;
    this.canvas.style.height = `${this.size}px`;

    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to acquire 2D context for Minimap');
    ctx.scale(dpr, dpr);
    this.ctx = ctx;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    cameraYaw: number,
    traffic: AmbientTraffic,
    marker: MinimapMarker | null,
  ): void {
    this.elapsed += dt;
    const ctx = this.ctx;
    const scale = this.radius / this.viewRadiusMeters;

    ctx.clearRect(0, 0, this.size, this.size);

    // Clip to circular GTA radar
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.half, this.half, this.radius, 0, Math.PI * 2);
    ctx.clip();

    // Asphalt base
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, this.size, this.size);

    // Rotate world around player so "up" on minimap matches camera forward
    ctx.save();
    ctx.translate(this.half, this.half);
    ctx.rotate(cameraYaw);

    const px = playerPos.x;
    const pz = playerPos.z;

    // Draw city avenue grid lines
    const pitch = CONFIG.world.blockSize + CONFIG.world.streetWidth;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = CONFIG.world.streetWidth * scale;
    const extent = 4600;
    for (let i = -51; i <= 51; i++) {
      const road = i * pitch;
      ctx.beginPath();
      ctx.moveTo((road - px) * scale, (-extent - pz) * scale);
      ctx.lineTo((road - px) * scale, (extent - pz) * scale);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo((-extent - px) * scale, (road - pz) * scale);
      ctx.lineTo((extent - px) * scale, (road - pz) * scale);
      ctx.stroke();
    }

    // Draw pocket parks
    ctx.fillStyle = '#3c6e31';
    for (let i = 0; i < this.parks.length; i++) {
      const p = this.parks[i];
      const dx = p.x - px;
      const dz = p.z - pz;
      if (Math.abs(dx) > this.viewRadiusMeters + 30 || Math.abs(dz) > this.viewRadiusMeters + 30) {
        continue;
      }
      ctx.fillRect(
        (dx - p.w * 0.5) * scale,
        (dz - p.d * 0.5) * scale,
        p.w * scale,
        p.d * scale,
      );
    }

    // Draw building footprints
    ctx.fillStyle = '#303f58';
    ctx.strokeStyle = '#435671';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const dx = b.x - px;
      const dz = b.z - pz;
      if (Math.abs(dx) > this.viewRadiusMeters + 35 || Math.abs(dz) > this.viewRadiusMeters + 35) {
        continue;
      }
      const rx = (dx - b.w * 0.5) * scale;
      const rz = (dz - b.d * 0.5) * scale;
      const rw = b.w * scale;
      const rd = b.d * scale;
      ctx.fillRect(rx, rz, rw, rd);
      ctx.strokeRect(rx, rz, rw, rd);
    }

    // Draw live moving vehicle dots
    ctx.fillStyle = 'rgba(145, 218, 244, 0.67)';
    const vCount = traffic.getVehicleCount();
    for (let i = 0; i < vCount; i++) {
      traffic.getVehicleXZ(i, this.scratchVeh);
      const dx = this.scratchVeh.x - px;
      const dz = this.scratchVeh.z - pz;
      if (dx * dx + dz * dz > this.viewRadiusMeters * this.viewRadiusMeters) continue;
      ctx.fillRect(dx * scale - 1.5, dz * scale - 1.5, 3, 3);
    }

    ctx.font='bold 11px sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    for(const site of sites){
      const dx=site.x-px,dz=site.z-pz;
      if(dx*dx+dz*dz>this.viewRadiusMeters**2)continue;
      const kind=site.type;
      const icon=kind==='school'?'S':kind==='hospital'?'+':kind==='bank'?'$':'';
      if(!icon)continue;
      ctx.save();
      ctx.translate(dx*scale,dz*scale);
      ctx.rotate(-cameraYaw);
      ctx.fillStyle=kind==='hospital'?'#ff6969':kind==='school'?'#ffce49':'#9be8be';
      ctx.fillText(icon,0,0);
      ctx.restore();
    }
    ctx.restore(); // End world rotation

    // Draw mission waypoint (edge-clamped to radar rim when far away)
    if (marker) {
      const dx = marker.x - px;
      const dz = marker.z - pz;
      const cos = Math.cos(cameraYaw);
      const sin = Math.sin(cameraYaw);
      const rotX = dx * cos - dz * sin;
      const rotZ = dx * sin + dz * cos;

      let mx = rotX * scale;
      let mz = rotZ * scale;
      const distPx = Math.hypot(mx, mz);
      const maxRim = this.radius - 9;
      if (distPx > maxRim) {
        mx = (mx / distPx) * maxRim;
        mz = (mz / distPx) * maxRim;
      }

      const pulse = marker.pulse ? 1 + Math.sin(this.elapsed * 6) * 0.25 : 1;
      ctx.beginPath();
      ctx.arc(this.half + mx, this.half + mz, 5.5 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = marker.color;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // Center player chevron (pointing up = camera look direction)
    ctx.save();
    ctx.translate(this.half, this.half);
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fillStyle = '#50ffe1';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // End circular clip

    // Outer GTA radar bezel ring
    ctx.beginPath();
    ctx.arc(this.half, this.half, this.radius, 0, Math.PI * 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.stroke();

    // Rotating 'N' North badge along the outer rim (-Z in world space)
    const northAngle = cameraYaw - Math.PI * 0.5;
    const nx = this.half + Math.cos(northAngle) * (this.radius - 1);
    const ny = this.half + Math.sin(northAngle) * (this.radius - 1);
    ctx.beginPath();
    ctx.arc(nx, ny, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#f9cb77';
    ctx.stroke();
    ctx.fillStyle = '#f9cb77';
    ctx.font = 'bold 9px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }
}
