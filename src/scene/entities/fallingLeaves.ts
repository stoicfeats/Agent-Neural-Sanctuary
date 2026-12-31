import * as THREE from 'three';
import type { LeavesDensity } from '../../types/agent';
import { groundHeightAt } from '../terrain';

interface ParticleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  swayAmp: number;
  swayFreq: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  baseScale: number;
  groundY: number;
  restTimer: number;
}

const MAX_LEAVES = 620;
const DENSITY_COUNTS: Record<LeavesDensity, number> = {
  calm: 180,
  breeze: 380,
  lush: MAX_LEAVES,
};

// Mixed Spring Sakura + Fresh Jade + Warm Autumn Maple palette
const FOLIAGE_PALETTE = [
  '#ffb7c5', // Sakura blush pink
  '#ffc8d5', // Soft cherry petal
  '#ffb7c5', // Sakura weight
  '#7ec88b', // Spring jade leaf
  '#9ad6a1', // Fresh young leaf
  '#e67e22', // Autumn amber maple
  '#d9534f', // Autumn crimson momiji
  '#f0a454', // Golden apricot leaf
];

const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export class FallingLeavesSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly particles: ParticleState[] = [];
  private activeCount: number;

  constructor(initialDensity: LeavesDensity = 'breeze') {
    this.activeCount = DENSITY_COUNTS[initialDensity];

    // Custom softly cupped petal/leaf geometry (4 triangles, double-sided)
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      0, 0, 0.14,
      0.085, 0.024, 0,
      -0.085, 0.024, 0,
      0, -0.012, -0.14,
    ]);
    const indices = [0, 1, 2, 2, 1, 3];
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.geometry = geo;

    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: new THREE.Color('#1f1515'),
      emissiveIntensity: 0.07,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_LEAVES);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.count = this.activeCount;

    for (let i = 0; i < MAX_LEAVES; i++) {
      const p = this.createParticle(true);
      this.particles.push(p);
      _tmpColor.set(FOLIAGE_PALETTE[i % FOLIAGE_PALETTE.length]);
      // Subtle brightness tweak per leaf
      _tmpColor.offsetHSL((Math.random() - 0.5) * 0.02, 0, (Math.random() - 0.5) * 0.06);
      this.mesh.setColorAt(i, _tmpColor);
      this.writeInstanceMatrix(i, p, 1);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private createParticle(randomizeHeight: boolean): ParticleState {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 22.0;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const groundY = groundHeightAt(x, z);
    const y = randomizeHeight
      ? groundY + 0.5 + Math.random() * 14.5
      : 12.5 + Math.random() * 6.5;
    return {
      x,
      y,
      z,
      vx: -0.28 - Math.random() * 0.25,
      vy: -(0.52 + Math.random() * 0.45),
      vz: 0.14 + Math.random() * 0.22,
      phase: Math.random() * Math.PI * 2,
      swayAmp: 0.5 + Math.random() * 0.85,
      swayFreq: 0.75 + Math.random() * 0.85,
      rotX: Math.random() * Math.PI * 2,
      rotY: Math.random() * Math.PI * 2,
      rotZ: Math.random() * Math.PI * 2,
      rotSpeedX: (Math.random() - 0.5) * 1.9,
      rotSpeedY: (Math.random() - 0.5) * 1.4,
      rotSpeedZ: (Math.random() - 0.5) * 1.8,
      baseScale: 0.55 + Math.random() * 0.52,
      groundY,
      restTimer: 0,
    };
  }

  private resetParticle(p: ParticleState): void {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 21.0;
    p.x = Math.cos(angle) * radius + 3.0;
    p.z = Math.sin(angle) * radius - 1.0;
    p.groundY = groundHeightAt(p.x, p.z);
    p.y = 13.5 + Math.random() * 6.0;
    p.restTimer = 0;
  }

  private writeInstanceMatrix(i: number, p: ParticleState, scaleFactor: number): void {
    _dummyObj.position.set(p.x, p.y, p.z);
    _dummyObj.rotation.set(p.rotX, p.rotY, p.rotZ);
    const s = p.baseScale * scaleFactor;
    _dummyObj.scale.set(s, s, s);
    _dummyObj.updateMatrix();
    this.mesh.setMatrixAt(i, _dummyObj.matrix);
  }

  public setDensity(density: LeavesDensity): void {
    this.activeCount = DENSITY_COUNTS[density];
    this.mesh.count = this.activeCount;
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.1);
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.particles[i];
      if (p.y <= p.groundY + 0.08) {
        p.restTimer += clampedDt;
        const fade = Math.max(0.001, 1 - p.restTimer / 1.4);
        this.writeInstanceMatrix(i, p, fade);
        if (p.restTimer >= 1.4) {
          this.resetParticle(p);
        }
        continue;
      }

      const swayX = Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;
      const swayZ = Math.cos(elapsed * p.swayFreq * 0.8 + p.phase) * p.swayAmp * 0.65;
      p.x += (p.vx + swayX * 0.45) * clampedDt;
      p.z += (p.vz + swayZ * 0.45) * clampedDt;
      p.y += p.vy * clampedDt;
      p.rotX += p.rotSpeedX * clampedDt;
      p.rotY += p.rotSpeedY * clampedDt;
      p.rotZ += p.rotSpeedZ * clampedDt;

      // Soft ground check
      if (p.y < p.groundY + 0.08) {
        p.y = p.groundY + 0.08;
      }
      this.writeInstanceMatrix(i, p, 1);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
