import * as THREE from 'three';
import type { AgentNode } from '../../types/agent';
import { STATUS_META } from '../../utils/agentLogic';
import { groundHeightAt } from '../terrain';

export interface AgentAvatarInstance {
  id: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  scarfLeft: THREE.Mesh;
  scarfRight: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  auraMat: THREE.MeshBasicMaterial;
  beaconGroup: THREE.Group;
  beaconDiamond: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  exclamationGroup: THREE.Group;
  runeGroup: THREE.Group;
  hitbox: THREE.Mesh;
  targetColor: THREE.Color;
  currentColor: THREE.Color;
  baseY: number;
  status: AgentNode['status'];
  phase: number;
  isOrchestrator: boolean;
  updateVisualState: (agent: AgentNode, dimFactor: number) => void;
  updateAnimation: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const _sharedKasaPoints = [
  new THREE.Vector2(0.0, 0.36),
  new THREE.Vector2(0.22, 0.24),
  new THREE.Vector2(0.56, 0.06),
  new THREE.Vector2(0.68, -0.02),
  new THREE.Vector2(0.64, -0.045),
];

const _sharedRobePoints = [
  new THREE.Vector2(0.0, 0.0),
  new THREE.Vector2(0.42, 0.0),
  new THREE.Vector2(0.36, 0.42),
  new THREE.Vector2(0.26, 0.86),
  new THREE.Vector2(0.22, 1.05),
  new THREE.Vector2(0.0, 1.08),
];

export function createAgentAvatar(
  agent: AgentNode,
  contactShadowMap: THREE.CanvasTexture,
  phaseSeed: number,
  isSoftwareGl: boolean,
): AgentAvatarInstance {
  const isOrch = Boolean(agent.isOrchestrator);
  const scale = isOrch ? 1.28 : 1.0;

  const root = new THREE.Group();
  const baseY = groundHeightAt(agent.position[0], agent.position[2]);
  root.position.set(agent.position[0], baseY, agent.position[2]);
  root.rotation.y = agent.facingAngle;

  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Soft grounded contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.68 * scale, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);
  disposables.push(shadowGeo, shadowMat);

  // 2. Dynamic Status Aura Ring flat on ground
  const initialColor = new THREE.Color(STATUS_META[agent.status].color);
  const auraGeo = new THREE.RingGeometry(0.56 * scale, 0.72 * scale, 28);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = new THREE.MeshBasicMaterial({
    color: initialColor,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const auraRing = new THREE.Mesh(auraGeo, auraMat);
  auraRing.position.y = 0.035;
  root.add(auraRing);
  disposables.push(auraGeo, auraMat);

  // Animated body group
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(scale);
  root.add(bodyGroup);

  // 3. Draped kimono / hakama robe silhouette (LatheGeometry)
  const robeGeo = new THREE.LatheGeometry(_sharedRobePoints, 16);
  const robeMat = new THREE.MeshStandardMaterial({
    color: agent.robeColor,
    roughness: 0.78,
    metalness: 0.06,
  });
  const robe = new THREE.Mesh(robeGeo, robeMat);
  robe.castShadow = !isSoftwareGl;
  robe.receiveShadow = true;
  bodyGroup.add(robe);
  disposables.push(robeGeo, robeMat);

  // 4. Sash belt (obi) accent
  const obiGeo = new THREE.CylinderGeometry(0.285, 0.305, 0.14, 16);
  const obiMat = new THREE.MeshStandardMaterial({
    color: isOrch ? '#d9a44a' : '#d8cfc0',
    roughness: 0.45,
    metalness: isOrch ? 0.65 : 0.08,
  });
  const obi = new THREE.Mesh(obiGeo, obiMat);
  obi.position.y = 0.72;
  bodyGroup.add(obi);
  disposables.push(obiGeo, obiMat);

  // 5. Glowing Zen Core Chest Crystal / Mini Lantern
  const coreGeo = new THREE.OctahedronGeometry(0.11, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 1.75,
    roughness: 0.2,
    metalness: 0.3,
  });
  const coreCrystal = new THREE.Mesh(coreGeo, coreMat);
  coreCrystal.position.set(0, 0.9, 0.26);
  bodyGroup.add(coreCrystal);
  disposables.push(coreGeo, coreMat);

  // 6. Calm Scholar Head & Minimalist Visor
  const headGeo = new THREE.SphereGeometry(0.21, 14, 12);
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ede3d6',
    roughness: 0.55,
    metalness: 0.05,
  });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 1.24;
  head.castShadow = !isSoftwareGl;
  bodyGroup.add(head);
  disposables.push(headGeo, headMat);

  const visorGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.065, 14, 1, true, -0.95, 1.9);
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#1b2029',
    roughness: 0.2,
    metalness: 0.8,
  });
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.y = 1.25;
  bodyGroup.add(visor);
  disposables.push(visorGeo, visorMat);

  // 7. Iconic Woven Kasa Straw Hat (LatheGeometry)
  const kasaGeo = new THREE.LatheGeometry(_sharedKasaPoints, 20);
  const kasaMat = new THREE.MeshStandardMaterial({
    color: isOrch ? '#d8b46d' : '#c69e66',
    roughness: 0.82,
    metalness: isOrch ? 0.22 : 0.02,
    side: THREE.DoubleSide,
  });
  const kasa = new THREE.Mesh(kasaGeo, kasaMat);
  kasa.position.y = 1.37;
  kasa.castShadow = !isSoftwareGl;
  bodyGroup.add(kasa);
  disposables.push(kasaGeo, kasaMat);

  // Orchestrator Golden Halo Ring around hat
  if (isOrch) {
    const haloGeo = new THREE.TorusGeometry(0.74, 0.028, 8, 32);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshStandardMaterial({
      color: '#f2c86b',
      emissive: '#e09f38',
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.85,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.y = 1.48;
    bodyGroup.add(halo);
    disposables.push(haloGeo, haloMat);
  }

  // 8. Floating fluttering scarf ribbons
  const scarfGeo = new THREE.BoxGeometry(0.11, 0.025, 0.56);
  scarfGeo.translate(0, 0, -0.28);
  const scarfMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 0.35,
    roughness: 0.65,
  });
  const scarfLeft = new THREE.Mesh(scarfGeo, scarfMat);
  scarfLeft.position.set(-0.14, 1.04, -0.14);
  scarfLeft.rotation.set(-0.35, 0.22, 0);
  bodyGroup.add(scarfLeft);

  const scarfRight = new THREE.Mesh(scarfGeo, scarfMat);
  scarfRight.position.set(0.14, 1.04, -0.14);
  scarfRight.rotation.set(-0.42, -0.22, 0);
  bodyGroup.add(scarfRight);
  disposables.push(scarfGeo, scarfMat);

  // 9. Orbiting Holographic Scroll / Rune Tiles (shown while Working)
  const runeGroup = new THREE.Group();
  runeGroup.position.y = 1.05;
  const runeGeo = new THREE.BoxGeometry(0.16, 0.22, 0.02);
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#99f6e4',
    emissive: initialColor,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.82,
    roughness: 0.2,
  });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const rune = new THREE.Mesh(runeGeo, runeMat);
    rune.position.set(Math.cos(a) * 0.72, (i % 2) * 0.14 - 0.05, Math.sin(a) * 0.72);
    rune.rotation.y = -a + Math.PI / 2;
    runeGroup.add(rune);
  }
  bodyGroup.add(runeGroup);
  disposables.push(runeGeo, runeMat);

  // 10. Overhead Status Diamond Beacon (+ subtle `!` glyph for Needs Review / Blocked)
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = (isOrch ? 2.55 : 2.15) * scale;
  const beaconMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.3,
  });
  const diamondGeo = new THREE.OctahedronGeometry(0.16 * (isOrch ? 1.15 : 1), 0);
  const beaconDiamond = new THREE.Mesh(diamondGeo, beaconMat);
  beaconDiamond.scale.set(0.85, 1.3, 0.85);
  beaconGroup.add(beaconDiamond);

  const exclamationGroup = new THREE.Group();
  const barGeo = new THREE.BoxGeometry(0.06, 0.24, 0.06);
  const dotGeo = new THREE.BoxGeometry(0.065, 0.065, 0.065);
  const bar = new THREE.Mesh(barGeo, beaconMat);
  bar.position.y = 0.38;
  const dot = new THREE.Mesh(dotGeo, beaconMat);
  dot.position.y = 0.19;
  exclamationGroup.add(bar, dot);
  exclamationGroup.visible = agent.status === 'needs_review' || agent.status === 'blocked';
  beaconGroup.add(exclamationGroup);
  root.add(beaconGroup);
  disposables.push(diamondGeo, barGeo, dotGeo, beaconMat);

  // Invisible generous raycast proxy hitbox for effortless click/hover picking
  const hitGeo = new THREE.CylinderGeometry(0.82 * scale, 0.82 * scale, 2.75 * scale, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitbox = new THREE.Mesh(hitGeo, hitMat);
  hitbox.position.y = 1.35 * scale;
  hitbox.userData = { agentId: agent.id };
  root.add(hitbox);
  disposables.push(hitGeo, hitMat);

  const targetColor = initialColor.clone();
  const currentColor = initialColor.clone();
  let status = agent.status;
  let currentDim = 1.0;

  return {
    id: agent.id,
    root,
    bodyGroup,
    scarfLeft,
    scarfRight,
    coreMat,
    auraMat,
    beaconGroup,
    beaconDiamond,
    beaconMat,
    exclamationGroup,
    runeGroup,
    hitbox,
    targetColor,
    currentColor,
    baseY,
    status,
    phase: phaseSeed,
    isOrchestrator: isOrch,
    updateVisualState: (nextAgent, dimFactor) => {
      status = nextAgent.status;
      targetColor.set(STATUS_META[nextAgent.status].color);
      currentDim = dimFactor;
      exclamationGroup.visible =
        nextAgent.status === 'needs_review' || nextAgent.status === 'blocked';
      runeGroup.visible = nextAgent.status === 'working';
    },
    updateAnimation: (dt, elapsed) => {
      const clampedDt = Math.min(dt, 0.1);
      // Smooth color transition
      currentColor.lerp(targetColor, Math.min(1, clampedDt * 6));
      coreMat.color.copy(currentColor);
      coreMat.emissive.copy(currentColor);
      auraMat.color.copy(currentColor);
      beaconMat.color.copy(currentColor);
      beaconMat.emissive.copy(currentColor);
      scarfMat.color.copy(currentColor);
      scarfMat.emissive.copy(currentColor);
      runeMat.emissive.copy(currentColor);

      // Gentle fluttering scarf ribbons
      const flutter = Math.sin(elapsed * 2.8 + phaseSeed) * 0.14;
      scarfLeft.rotation.x = -0.35 + flutter;
      scarfRight.rotation.x = -0.42 - flutter * 0.9;

      // Status-specific idle/working/attention choreography
      if (status === 'working') {
        bodyGroup.position.y = Math.sin(elapsed * 2.2 + phaseSeed) * 0.04;
        runeGroup.rotation.y += clampedDt * 1.15;
        coreMat.emissiveIntensity = (1.5 + Math.sin(elapsed * 3.8 + phaseSeed) * 0.35) * currentDim;
        auraMat.opacity = (0.55 + Math.sin(elapsed * 2.6 + phaseSeed) * 0.18) * currentDim;
        beaconDiamond.rotation.y += clampedDt * 1.6;
        beaconGroup.position.y = (isOrch ? 2.6 : 2.15) * scale + Math.sin(elapsed * 2.5 + phaseSeed) * 0.06;
      } else if (status === 'needs_review') {
        const hop = Math.abs(Math.sin(elapsed * 3.4 + phaseSeed)) * 0.11;
        bodyGroup.position.y = hop;
        coreMat.emissiveIntensity = (1.8 + Math.sin(elapsed * 5.0) * 0.5) * currentDim;
        auraMat.opacity = (0.52 + Math.sin(elapsed * 4.5) * 0.32) * currentDim;
        beaconDiamond.rotation.y += clampedDt * 2.4;
        beaconGroup.position.y = (isOrch ? 2.72 : 2.28) * scale + hop * 0.8;
      } else if (status === 'blocked') {
        const pulse = Math.pow(Math.abs(Math.sin(elapsed * 5.2)), 2);
        bodyGroup.position.y = Math.sin(elapsed * 1.8 + phaseSeed) * 0.025;
        coreMat.emissiveIntensity = (1.1 + pulse * 1.6) * currentDim;
        auraMat.opacity = (0.35 + pulse * 0.55) * currentDim;
        beaconDiamond.rotation.y += clampedDt * 3.6;
        beaconGroup.position.y = (isOrch ? 2.65 : 2.2) * scale + pulse * 0.08;
      } else {
        // Calm hovering meditation pose for Idle / Completed
        const hover = 0.08 + Math.sin(elapsed * 1.3 + phaseSeed) * 0.05;
        bodyGroup.position.y = hover;
        coreMat.emissiveIntensity = 1.05 * currentDim;
        auraMat.opacity = 0.36 * currentDim;
        beaconDiamond.rotation.y += clampedDt * 0.65;
        beaconGroup.position.y = (isOrch ? 2.55 : 2.1) * scale + hover * 0.5;
      }
      beaconMat.emissiveIntensity = coreMat.emissiveIntensity;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
