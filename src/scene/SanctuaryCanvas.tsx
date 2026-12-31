import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AgentNode,
  LeavesDensity,
  NeuralLinkDef,
  PulseRequest,
  TokenUsage,
} from '../types/agent';
import {
  formatTokenCount,
  getConnectedAgentIds,
  STATUS_META,
  summarizeUsage,
} from '../utils/agentLogic';
import { createSanctuaryTextures } from './textures';
import { buildSanctuaryEnvironment } from './entities/environment';
import {
  type AgentAvatarInstance,
  createAgentAvatar,
} from './entities/agentAvatar';
import { NeuralLinksSystem } from './entities/neuralLinks';
import { FallingLeavesSystem } from './entities/fallingLeaves';
import { groundHeightAt } from './terrain';

interface SanctuaryCanvasProps {
  agents: AgentNode[];
  links: NeuralLinkDef[];
  usage: TokenUsage;
  selectedAgentId: string | null;
  hoveredAgentId: string | null;
  neuralView: boolean;
  leavesDensity: LeavesDensity;
  focusResetNonce: number;
  pulseRequest: PulseRequest | null;
  onSelectAgent: (id: string | null) => void;
  onHoverAgent: (id: string | null) => void;
}

const OVERVIEW_CAM_POS = new THREE.Vector3(-2.6, 12.2, 30.8);
const OVERVIEW_TARGET = new THREE.Vector3(-2.2, 2.2, 1.4);

// Module-scope scratch helpers (zero GC in render loop)
const _projVec = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const SanctuaryCanvas: React.FC<SanctuaryCanvasProps> = ({
  agents,
  links,
  usage,
  selectedAgentId,
  hoveredAgentId,
  neuralView,
  leavesDensity,
  focusResetNonce,
  pulseRequest,
  onSelectAgent,
  onHoverAgent,
}) => {
  const tokens = summarizeUsage(usage);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const badgeRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [webglError, setWebglError] = useState<string | null>(null);

  // Store live props inside refs so Three.js scene mounts ONCE
  const agentsRef = useRef(agents);
  const linksRef = useRef(links);
  const selectedIdRef = useRef(selectedAgentId);
  const hoveredIdRef = useRef(hoveredAgentId);
  const neuralViewRef = useRef(neuralView);
  const onSelectRef = useRef(onSelectAgent);
  const onHoverRef = useRef(onHoverAgent);

  // Mutable bridge for imperative scene updates without tearing down WebGL
  const bridgeRef = useRef<{
    syncAgents: () => void;
    setNeuralVisible: (v: boolean) => void;
    setLeavesDensity: (d: LeavesDensity) => void;
    flyToAgent: (id: string | null) => void;
    triggerBurst: (fromId: string, toId: string, color?: string) => void;
  } | null>(null);

  agentsRef.current = agents;
  linksRef.current = links;
  selectedIdRef.current = selectedAgentId;
  hoveredIdRef.current = hoveredAgentId;
  neuralViewRef.current = neuralView;
  onSelectRef.current = onSelectAgent;
  onHoverRef.current = onHoverAgent;

  // Initial mount of WebGLRenderer & complete 3D sanctuary scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    if (isSoftwareGl) {
      document.documentElement.dataset.softwareGl = 'true';
    } else {
      delete document.documentElement.dataset.softwareGl;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'sanctuary-webgl-canvas');
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Reload to restore the sanctuary.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#c9957d');
    scene.fog = new THREE.FogExp2('#c9957d', 0.0135);

    const camera = new THREE.PerspectiveCamera(
      43,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      200,
    );
    camera.position.copy(OVERVIEW_CAM_POS);

    // Mandatory Studio PMREM Environment Map for crisp gold, water, and dark slate reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced Golden-Hour Spring-to-Dusk Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#7c92ca', '#3d4c37', 0.72);
    hemiLight.position.set(0, 40, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffbe78', 2.3);
    keyLight.position.set(18, 19, 13);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 65;
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 22;
      keyLight.shadow.camera.bottom = -22;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.022;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#b5a9e8', 0.65);
    rimLight.position.set(-16, 12, -16);
    scene.add(rimLight);

    // 4 Selective warm amber PointLights for shrine & lantern warmth
    const lanternLightPositions: Array<[number, number, number, number]> = [
      [0, 3.6, -2.1, 16],
      [-7.6, 2.2, -1.0, 10],
      [8.0, 2.4, 2.4, 11],
      [2.0, 1.8, 9.0, 10],
    ];
    for (const [lx, ly, lz, dist] of lanternLightPositions) {
      const pl = new THREE.PointLight('#ffb566', 4.5, dist, 1.7);
      pl.position.set(lx, ly, lz);
      scene.add(pl);
    }

    // OrbitControls (damped on GPUs, responsive & constrained above ground)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(OVERVIEW_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = true;
    controls.minDistance = 5.5;
    controls.maxDistance = 42;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.455;
    controls.update();

    // Camera transition state
    let transitionActive = false;
    _desiredCamPos.copy(OVERVIEW_CAM_POS);
    _desiredTarget.copy(OVERVIEW_TARGET);

    const onControlStart = () => {
      transitionActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Build Procedural PBR Textures & Environment
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createSanctuaryTextures(maxAniso);
    const environment = buildSanctuaryEnvironment(textures, isSoftwareGl);
    scene.add(environment.group);

    // Neural Pathways System
    const neuralSystem = new NeuralLinksSystem();
    neuralSystem.setVisible(neuralViewRef.current);
    scene.add(neuralSystem.group);

    // Seasonal Falling Leaves & Petals System
    const leavesSystem = new FallingLeavesSystem(leavesDensity);
    scene.add(leavesSystem.mesh);

    // Avatar registry
    const avatars = new Map<string, AgentAvatarInstance>();
    const avatarGroup = new THREE.Group();
    scene.add(avatarGroup);
    let hitboxes: THREE.Mesh[] = [];

    const syncAgents = () => {
      const currentAgents = agentsRef.current;
      const currentLinks = linksRef.current;
      const activeIds = new Set(currentAgents.map((a) => a.id));

      for (const [id, av] of avatars.entries()) {
        if (!activeIds.has(id)) {
          avatarGroup.remove(av.root);
          av.dispose();
          avatars.delete(id);
        }
      }

      const focusId = hoveredIdRef.current ?? selectedIdRef.current;
      const connectedSet = getConnectedAgentIds(focusId, currentLinks);

      currentAgents.forEach((agent, idx) => {
        let av = avatars.get(agent.id);
        if (!av) {
          av = createAgentAvatar(agent, textures.contactShadowMap, idx * 1.15, isSoftwareGl);
          avatars.set(agent.id, av);
          avatarGroup.add(av.root);
        }
        const isHighlighted = !focusId || connectedSet.has(agent.id);
        av.updateVisualState(agent, isHighlighted ? 1.0 : 0.35);
      });

      hitboxes = Array.from(avatars.values()).map((a) => a.hitbox);
      neuralSystem.sync(currentAgents, currentLinks, hoveredIdRef.current, selectedIdRef.current);
    };

    const flyToAgent = (id: string | null) => {
      if (!id) {
        _desiredCamPos.copy(OVERVIEW_CAM_POS);
        _desiredTarget.copy(OVERVIEW_TARGET);
        transitionActive = true;
        return;
      }
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent) return;
      const gy = groundHeightAt(agent.position[0], agent.position[2]);
      const targetY = gy + (agent.isOrchestrator ? 1.85 : 1.35);
      _desiredTarget.set(agent.position[0], targetY, agent.position[2]);

      // Frame from the open plaza side looking gently outward toward the agent
      // so the avatar's pavilion/house acts as a scenic backdrop with zero roof occlusion.
      const len = Math.hypot(agent.position[0], agent.position[2]) || 1;
      const toCenterX = agent.isOrchestrator ? 0.18 : -agent.position[0] / len;
      const toCenterZ = agent.isOrchestrator ? 1.0 : -agent.position[2] / len;
      const sideX = -toCenterZ;
      const sideZ = toCenterX;
      const dist = agent.isOrchestrator ? 7.8 : 5.4;
      _desiredCamPos.set(
        agent.position[0] + toCenterX * dist + sideX * 1.4,
        targetY + (agent.isOrchestrator ? 3.0 : 2.6),
        agent.position[2] + toCenterZ * dist + sideZ * 1.4,
      );
      transitionActive = true;
    };

    bridgeRef.current = {
      syncAgents,
      setNeuralVisible: (v) => neuralSystem.setVisible(v),
      setLeavesDensity: (d) => leavesSystem.setDensity(d),
      flyToAgent,
      triggerBurst: (fromId, toId, color) => neuralSystem.triggerBurst(fromId, toId, color),
    };

    syncAgents();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting pointer interactions (throttled hover, drag-safe click)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return; // Ignore orbit drag
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitboxes, false);
      if (hits.length > 0) {
        const agentId = hits[0].object.userData?.agentId as string | undefined;
        if (agentId) {
          onSelectRef.current(agentId);
          return;
        }
      }
      onSelectRef.current(null);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitboxes, false);
      const hitId = hits.length > 0 ? (hits[0].object.userData?.agentId as string) : null;
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== hoveredIdRef.current) {
        onHoverRef.current(hitId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Update projected HTML overhead badge transforms directly via DOM refs (no setState!)
    const updateOverheadBadges = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      for (const agent of agentsRef.current) {
        const el = badgeRefs.current[agent.id];
        if (!el) continue;
        const av = avatars.get(agent.id);
        if (!av) {
          el.style.opacity = '0';
          continue;
        }
        const heightOffset = agent.isOrchestrator ? 4.85 : 3.05;
        _projVec.set(agent.position[0], av.baseY + heightOffset, agent.position[2]);
        _projVec.project(camera);

        if (_projVec.z > 1 || _projVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;

        if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const focusId = hoveredIdRef.current ?? selectedIdRef.current;
        const connected = !focusId || getConnectedAgentIds(focusId, linksRef.current).has(agent.id);
        el.style.opacity = connected ? '1' : '0.38';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };

    // Frame pacing loop (rAF on GPU, afterDraw on SwiftShader)
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 85);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 85);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (transitionActive) {
        const dampLambda = isSoftwareGl ? 10 : 5.2;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, dampLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, dampLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, dampLambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, dampLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, dampLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, dampLambda, dt);
        if (
          camera.position.distanceTo(_desiredCamPos) < 0.08 &&
          controls.target.distanceTo(_desiredTarget) < 0.08
        ) {
          transitionActive = false;
        }
      }

      controls.update();
      environment.update(dt, elapsed);
      leavesSystem.update(dt, elapsed);
      neuralSystem.update(dt, elapsed);

      for (const av of avatars.values()) {
        av.updateAnimation(dt, elapsed);
      }

      renderer.render(scene, camera);
      updateOverheadBadges();

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      avatars.forEach((a) => a.dispose());
      avatars.clear();
      neuralSystem.dispose();
      leavesSystem.dispose();
      environment.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      bridgeRef.current = null;
    };
  }, []);

  // Push reactive React state changes into the mounted Three.js scene
  useEffect(() => {
    bridgeRef.current?.syncAgents();
  }, [agents, links, selectedAgentId, hoveredAgentId]);

  useEffect(() => {
    bridgeRef.current?.setNeuralVisible(neuralView);
  }, [neuralView]);

  useEffect(() => {
    bridgeRef.current?.setLeavesDensity(leavesDensity);
  }, [leavesDensity]);

  useEffect(() => {
    bridgeRef.current?.flyToAgent(selectedAgentId);
  }, [selectedAgentId, focusResetNonce]);

  useEffect(() => {
    if (pulseRequest) {
      bridgeRef.current?.triggerBurst(
        pulseRequest.fromId,
        pulseRequest.toId,
        pulseRequest.color,
      );
    }
  }, [pulseRequest]);

  if (webglError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#23202d] text-[#f4efe8] p-6">
        <div className="koyo-panel max-w-md rounded-2xl p-6 text-center">
          <h2 className="font-display text-xl mb-2">Sanctuary View Unavailable</h2>
          <p className="text-sm text-[#d4cbc2]">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden">
      {/* Isolated WebGL canvas host */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected Overhead Badges (direct DOM transform updates, zero per-frame React re-render) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-[5]">
        {agents.map((agent) => {
          const meta = STATUS_META[agent.status];
          const isSelected = selectedAgentId === agent.id;
          const circumference = 2 * Math.PI * 7;
          const dashOffset = circumference * (1 - (agent.progress ?? 0) / 100);
          return (
            <button
              key={agent.id}
              ref={(el) => {
                badgeRefs.current[agent.id] = el;
              }}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectAgent(agent.id);
              }}
              onMouseEnter={() => onHoverAgent(agent.id)}
              onMouseLeave={() => onHoverAgent(null)}
              aria-label={`Focus agent ${agent.name}, ${meta.label}${agent.progress === null ? '' : `, ${agent.progress}% progress`}`}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                opacity: 0,
                willChange: 'transform, opacity',
              }}
              className={`koyo-badge pointer-events-auto flex flex-col gap-1 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f5b78d] ${
                isSelected
                  ? 'border-[#f5b78d]/70 bg-[#1a1824]/95'
                  : 'hover:border-white/30'
              }`}
            >
              {agent.isOrchestrator && (
                <div className="w-full min-w-[146px] border-b border-white/10 pb-1 mb-0.5">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-[#c9beb3] font-medium">
                      {tokens.leftPct === null ? 'Tokens today' : 'Tokens left today'}
                    </span>
                    <span
                      className="font-mono tabular-nums font-medium"
                      style={{ color: tokens.color }}
                    >
                      {tokens.leftPct === null
                        ? formatTokenCount(tokens.used)
                        : `${tokens.leftPct}% · ${formatTokenCount(tokens.left ?? 0)}`}
                    </span>
                  </div>
                  {tokens.leftPct !== null && (
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${tokens.leftPct}%`, backgroundColor: tokens.color }}
                      />
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2">
                {/* Static color status dot */}
                <span
                  className="inline-block w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.color }}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium tracking-wide text-[#f5efe8] max-w-[180px] truncate">
                  {agent.name}
                </span>
                {agent.status === 'needs_review' && !agent.isOrchestrator && (
                  <span className="text-[10px] font-semibold text-[#fbbf24] whitespace-nowrap">
                    {meta.shortLabel}
                  </span>
                )}
                {agent.progress !== null && (
                  <>
                {/* Tiny circular progress ring (%) */}
                <span className="relative inline-flex items-center justify-center w-[18px] h-[18px] shrink-0">
                  <svg width="18" height="18" viewBox="0 0 18 18" className="-rotate-90">
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill="none"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="2"
                    />
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill="none"
                      stroke={meta.color}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#cfc7be] shrink-0">
                  {agent.progress}%
                </span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
