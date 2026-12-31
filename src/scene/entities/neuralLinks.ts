import * as THREE from 'three';
import type { AgentNode, NeuralLinkDef } from '../../types/agent';
import { STATUS_META } from '../../utils/agentLogic';
import { groundHeightAt } from '../terrain';

interface LinkRuntime {
  def: NeuralLinkDef;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh;
  tubeMat: THREE.MeshBasicMaterial;
  packets: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    t: number;
    dir: 1 | -1;
    speed: number;
  }>;
  statusColor: THREE.Color;
  targetColor: THREE.Color;
  isBlocked: boolean;
  isWorking: boolean;
}

interface BurstPacket {
  curve: THREE.CatmullRomCurve3;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  dir: 1 | -1;
  speed: number;
}

const _tmpVec = new THREE.Vector3();

export class NeuralLinksSystem {
  public readonly group = new THREE.Group();
  private links = new Map<string, LinkRuntime>();
  private bursts: BurstPacket[] = [];
  private packetGeo: THREE.SphereGeometry;
  private burstGeo: THREE.OctahedronGeometry;
  private visible = true;

  constructor() {
    this.packetGeo = new THREE.SphereGeometry(0.11, 10, 8);
    this.burstGeo = new THREE.OctahedronGeometry(0.22, 0);
  }

  public sync(
    agents: AgentNode[],
    linkDefs: NeuralLinkDef[],
    hoveredId: string | null,
    selectedId: string | null,
  ): void {
    const agentMap = new Map(agents.map((a) => [a.id, a]));
    const activeIds = new Set(linkDefs.map((l) => l.id));

    // Remove deleted links
    for (const [id, runtime] of this.links.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(runtime.tube);
        runtime.tube.geometry.dispose();
        runtime.tubeMat.dispose();
        runtime.packets.forEach((p) => {
          this.group.remove(p.mesh);
          p.mat.dispose();
        });
        this.links.delete(id);
      }
    }

    const focusId = hoveredId ?? selectedId;

    for (const def of linkDefs) {
      const from = agentMap.get(def.fromId);
      const to = agentMap.get(def.toId);
      if (!from || !to) continue;

      let runtime = this.links.get(def.id);
      if (!runtime) {
        const yFrom =
          groundHeightAt(from.position[0], from.position[2]) +
          (from.isOrchestrator ? 3.25 : 2.35);
        const yTo =
          groundHeightAt(to.position[0], to.position[2]) +
          (to.isOrchestrator ? 3.25 : 2.35);

        const p0 = new THREE.Vector3(from.position[0], yFrom, from.position[2]);
        const p3 = new THREE.Vector3(to.position[0], yTo, to.position[2]);
        const mid = new THREE.Vector3().addVectors(p0, p3).multiplyScalar(0.5);
        const span = p0.distanceTo(p3);
        const archBoost = def.kind === 'hierarchy' ? 2.4 + span * 0.14 : 1.55 + span * 0.12;
        mid.y = Math.max(yFrom, yTo) + archBoost;

        const p1 = new THREE.Vector3().lerpVectors(p0, mid, 0.58);
        const p2 = new THREE.Vector3().lerpVectors(mid, p3, 0.42);

        const curve = new THREE.CatmullRomCurve3([p0, p1, mid, p2, p3]);
        const tubeGeo = new THREE.TubeGeometry(
          curve,
          36,
          def.kind === 'hierarchy' ? 0.056 : 0.038,
          6,
          false,
        );
        const color = new THREE.Color(STATUS_META[to.status].color);
        const tubeMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: def.kind === 'hierarchy' ? 0.62 : 0.44,
          depthWrite: false,
        });
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        this.group.add(tube);

        const packets: LinkRuntime['packets'] = [];
        const pCount = def.kind === 'hierarchy' ? 2 : 1;
        for (let i = 0; i < pCount; i++) {
          const mat = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(this.packetGeo, mat);
          this.group.add(mesh);
          packets.push({
            mesh,
            mat,
            t: (i / pCount) * 0.8 + Math.random() * 0.2,
            dir: i % 2 === 0 ? 1 : -1,
            speed: 0.25 + (i % 2) * 0.08,
          });
        }

        runtime = {
          def,
          curve,
          tube,
          tubeMat,
          packets,
          statusColor: color.clone(),
          targetColor: color.clone(),
          isBlocked: to.status === 'blocked',
          isWorking: to.status === 'working',
        };
        this.links.set(def.id, runtime);
      }

      // Dynamic status tint & focus emphasis
      const statusSource = def.kind === 'hierarchy' ? to : from.status === 'blocked' ? from : to;
      runtime.targetColor.set(STATUS_META[statusSource.status].color);
      runtime.isBlocked = statusSource.status === 'blocked';
      runtime.isWorking = statusSource.status === 'working';

      const isConnected =
        !focusId || def.fromId === focusId || def.toId === focusId;
      const baseOpacity = def.kind === 'hierarchy' ? 0.5 : 0.34;
      runtime.tubeMat.opacity = isConnected
        ? focusId
          ? 0.88
          : baseOpacity
        : 0.09;
      runtime.packets.forEach((p) => {
        p.mat.opacity = isConnected ? 0.96 : 0.14;
      });
    }
  }

  public triggerBurst(fromId: string, toId: string, hexColor?: string): void {
    let matched: LinkRuntime | undefined;
    let dir: 1 | -1 = 1;
    for (const runtime of this.links.values()) {
      if (runtime.def.fromId === fromId && runtime.def.toId === toId) {
        matched = runtime;
        dir = 1;
        break;
      }
      if (runtime.def.fromId === toId && runtime.def.toId === fromId) {
        matched = runtime;
        dir = -1;
        break;
      }
    }
    if (!matched) return;
    const mat = new THREE.MeshBasicMaterial({
      color: hexColor ?? '#fff0cc',
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.burstGeo, mat);
    this.group.add(mesh);
    this.bursts.push({
      curve: matched.curve,
      mesh,
      mat,
      t: dir === 1 ? 0 : 1,
      dir,
      speed: 0.95,
    });
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
  }

  public update(dt: number, elapsed: number): void {
    if (!this.visible) return;
    const clampedDt = Math.min(dt, 0.1);

    for (const runtime of this.links.values()) {
      runtime.statusColor.lerp(runtime.targetColor, Math.min(1, clampedDt * 6));
      runtime.tubeMat.color.copy(runtime.statusColor);

      const speedMult = runtime.isWorking ? 1.35 : runtime.isBlocked ? 0.55 : 0.72;
      for (const p of runtime.packets) {
        p.mat.color.copy(runtime.statusColor);
        p.t += p.dir * p.speed * speedMult * clampedDt;
        if (p.t > 1) p.t -= 1;
        if (p.t < 0) p.t += 1;

        runtime.curve.getPointAt(Math.max(0, Math.min(1, p.t)), _tmpVec);
        // Subtle jitter when blocked
        if (runtime.isBlocked) {
          _tmpVec.y += Math.sin(elapsed * 22 + p.t * 14) * 0.05;
        }
        p.mesh.position.copy(_tmpVec);
        const s = runtime.isWorking ? 1.15 : runtime.isBlocked ? 1.25 : 0.85;
        p.mesh.scale.setScalar(s);
      }
    }

    // Update one-shot energy bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t += b.dir * b.speed * clampedDt;
      if (b.t >= 1 || b.t <= 0) {
        this.group.remove(b.mesh);
        b.mat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      b.curve.getPointAt(b.t, _tmpVec);
      b.mesh.position.copy(_tmpVec);
      b.mesh.rotation.y += clampedDt * 6;
      b.mesh.rotation.x += clampedDt * 4;
      b.mesh.scale.setScalar(1.0 + Math.sin(b.t * Math.PI) * 0.65);
    }
  }

  public dispose(): void {
    for (const runtime of this.links.values()) {
      runtime.tube.geometry.dispose();
      runtime.tubeMat.dispose();
      runtime.packets.forEach((p) => p.mat.dispose());
    }
    this.links.clear();
    this.bursts.forEach((b) => b.mat.dispose());
    this.bursts = [];
    this.packetGeo.dispose();
    this.burstGeo.dispose();
  }
}
