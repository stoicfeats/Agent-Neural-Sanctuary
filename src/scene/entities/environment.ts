import * as THREE from 'three';
import type { SanctuaryTextures } from '../textures';
import {
  groundHeightAt,
  isInPond,
  POND_CENTER_X,
  POND_CENTER_Z,
  POND_RADIUS_X,
  POND_RADIUS_Z,
  POND_WATER_Y,
  SHRINE_CENTER_X,
  SHRINE_CENTER_Z,
  SHRINE_TOP_Y,
} from '../terrain';

export interface AnimatedTreeRef {
  canopy: THREE.Group;
  baseRotZ: number;
  baseRotX: number;
  phase: number;
  amp: number;
}

export interface KoiFishRef {
  group: THREE.Group;
  tail: THREE.Mesh;
  angle: number;
  speed: number;
  rx: number;
  rz: number;
  depthOffset: number;
  phase: number;
}

export interface EnvironmentHandle {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

function makeCurvedRoof(
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.Material,
  ridgeMat: THREE.Material,
  trimMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();

  // Main sloped hip roof built as tapered extruded / custom curved pyramid
  const segW = 6;
  const segD = 6;
  const geo = new THREE.PlaneGeometry(width, depth, segW, segD);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = Math.abs(x) / (width * 0.5); // 0 center -> 1 edge
    const nz = Math.abs(z) / (depth * 0.5);
    const edgeFactor = Math.max(nx, nz * 0.92);
    // Concave Japanese eaves slope with subtle upturned corners
    const slope = Math.pow(1 - Math.min(1, edgeFactor), 1.38) * height;
    const cornerFlare = Math.pow(nx * nz, 2.2) * height * 0.24;
    pos.setY(i, slope + cornerFlare);
  }
  geo.computeVertexNormals();
  const roofMesh = new THREE.Mesh(geo, roofMat);
  roofMesh.castShadow = castShadow;
  roofMesh.receiveShadow = true;
  g.add(roofMesh);

  // Dark fascia underside skirt so roof feels thick and grounded
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.92, 0.14, depth * 0.92),
    trimMat,
  );
  skirt.position.y = -0.02;
  skirt.castShadow = castShadow;
  g.add(skirt);

  // Top ridge beam + upturned ornamental finials (shibi)
  const ridgeLen = width * 0.52;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.18, 0.22), ridgeMat);
  ridge.position.y = height + 0.04;
  ridge.castShadow = castShadow;
  g.add(ridge);

  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.09, 0.28, 6),
      ridgeMat,
    );
    finial.position.set(side * (ridgeLen * 0.5 + 0.05), height + 0.15, 0);
    finial.rotation.z = side * -0.25;
    g.add(finial);
  }

  return g;
}

function makeMachiyaBuilding(
  opts: {
    w: number;
    d: number;
    h: number;
    stories?: 1 | 2;
    openFront?: boolean;
    hasAwning?: boolean;
    hasLantern?: boolean;
  },
  mats: {
    wood: THREE.Material;
    darkWood: THREE.Material;
    plaster: THREE.Material;
    shoji: THREE.Material;
    roof: THREE.Material;
    ridge: THREE.Material;
    lanternGlow: THREE.Material;
    stone: THREE.Material;
  },
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const { w, d, h, stories = 1, openFront = false, hasAwning = false, hasLantern = true } = opts;

  // Stone plinth foundation (deep enough so it never floats on sloped soil)
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.65, d + 0.45), mats.stone);
  base.position.y = 0.02;
  base.receiveShadow = true;
  base.castShadow = castShadow;
  g.add(base);

  // Engawa wooden deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.14, d + 0.85), mats.wood);
  deck.position.set(0, 0.36, 0.14);
  deck.receiveShadow = true;
  deck.castShadow = castShadow;
  g.add(deck);

  // Main ground floor body
  if (openFront) {
    // Back half wall + open garden pavilion posts
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), mats.plaster);
    backWall.position.set(0, 0.43 + h * 0.5, -d * 0.46);
    backWall.castShadow = castShadow;
    g.add(backWall);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.72, h * 0.68), mats.shoji);
    screen.position.set(0, 0.43 + h * 0.45, -d * 0.46 + 0.09);
    g.add(screen);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.plaster);
    body.position.set(0, 0.43 + h * 0.5, 0);
    body.castShadow = castShadow;
    body.receiveShadow = true;
    g.add(body);

    // Front glowing shoji door/window panels
    const shojiFront = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, h * 0.72), mats.shoji);
    shojiFront.position.set(0, 0.43 + h * 0.42, d * 0.5 + 0.015);
    g.add(shojiFront);

    // Side glowing window accents
    for (const side of [-1, 1]) {
      const shojiSide = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.52, h * 0.46), mats.shoji);
      shojiSide.position.set(side * (w * 0.5 + 0.015), 0.43 + h * 0.52, 0);
      shojiSide.rotation.y = side * (Math.PI / 2);
      g.add(shojiSide);
    }
  }

  // Timber corner pillars
  const pillarGeo = new THREE.BoxGeometry(0.16, h + 0.08, 0.16);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, mats.darkWood);
      p.position.set(sx * (w * 0.49), 0.43 + h * 0.5, sz * (d * 0.49));
      p.castShadow = castShadow;
      g.add(p);
    }
  }

  // Optional 2nd floor for Guildhouse / two-story Machiya
  let roofBaseY = 0.43 + h;
  if (stories === 2) {
    // Mid-floor eave ledge
    const ledge = makeCurvedRoof(
      w + 1.15,
      d + 1.1,
      0.52,
      mats.roof,
      mats.ridge,
      mats.darkWood,
      castShadow,
    );
    ledge.position.y = roofBaseY - 0.08;
    g.add(ledge);

    const h2 = h * 0.82;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h2, d * 0.86), mats.plaster);
    upper.position.y = roofBaseY + h2 * 0.5 + 0.18;
    upper.castShadow = castShadow;
    g.add(upper);

    const upperShoji = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.64, h2 * 0.56),
      mats.shoji,
    );
    upperShoji.position.set(0, roofBaseY + h2 * 0.52 + 0.18, d * 0.43 + 0.015);
    g.add(upperShoji);

    roofBaseY = roofBaseY + h2 + 0.18;
  }

  // Top curved tile roof
  const topRoof = makeCurvedRoof(
    w + 1.55,
    d + 1.5,
    stories === 2 ? 1.15 : 1.05,
    mats.roof,
    mats.ridge,
    mats.darkWood,
    castShadow,
  );
  topRoof.position.y = roofBaseY - 0.04;
  g.add(topRoof);

  // Optional front canvas awning (noren overhang)
  if (hasAwning) {
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.86, 0.06, 0.72),
      new THREE.MeshStandardMaterial({ color: '#7a3f35', roughness: 0.9 }),
    );
    awning.position.set(0, 0.43 + h * 0.72, d * 0.5 + 0.34);
    awning.rotation.x = 0.28;
    g.add(awning);
  }

  // Hanging glowing paper lantern (chōchin)
  if (hasLantern) {
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.3, 10),
      mats.lanternGlow,
    );
    lantern.position.set(w * 0.34, 0.43 + h * 0.68, d * 0.5 + 0.44);
    g.add(lantern);
  }

  return g;
}

function makeStoneLantern(
  stoneMat: THREE.Material,
  glowMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.22, 6), stoneMat);
  base.position.y = 0.11;
  base.castShadow = castShadow;
  g.add(base);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.65, 6), stoneMat);
  post.position.y = 0.54;
  post.castShadow = castShadow;
  g.add(post);

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.12, 6), stoneMat);
  platform.position.y = 0.91;
  g.add(platform);

  const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), glowMat);
  firebox.position.y = 1.1;
  g.add(firebox);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.26, 6), stoneMat);
  roof.position.y = 1.35;
  roof.castShadow = castShadow;
  g.add(roof);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), stoneMat);
  finial.position.y = 1.5;
  g.add(finial);

  return g;
}

function makeToriiGate(
  vermilionMat: THREE.Material,
  darkMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();

  // Two stone pillar bases + vermilion pillars
  for (const side of [-1, 1]) {
    const px = side * 1.48;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.55, 10), darkMat);
    base.position.set(px, 0.27, 0);
    g.add(base);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 3.65, 12), vermilionMat);
    pillar.position.set(px, 2.08, 0);
    pillar.castShadow = castShadow;
    pillar.rotation.z = side * 0.04;
    g.add(pillar);
  }

  // Lower horizontal beam (nuki)
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.2, 0.18), vermilionMat);
  nuki.position.set(0, 3.15, 0);
  nuki.castShadow = castShadow;
  g.add(nuki);

  // Center plaque tablet
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.12), darkMat);
  plaque.position.set(0, 3.55, 0.06);
  g.add(plaque);

  // Upper curved lintel (kasagi)
  const lintelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.35, 4.18, 0),
    new THREE.Vector3(-1.2, 3.92, 0),
    new THREE.Vector3(0, 3.88, 0),
    new THREE.Vector3(1.2, 3.92, 0),
    new THREE.Vector3(2.35, 4.18, 0),
  ]);
  const kasagi = new THREE.Mesh(
    new THREE.TubeGeometry(lintelCurve, 20, 0.16, 8, false),
    vermilionMat,
  );
  kasagi.castShadow = castShadow;
  g.add(kasagi);

  // Dark cap along top of kasagi
  const capCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.45, 4.3, 0),
    new THREE.Vector3(-1.2, 4.05, 0),
    new THREE.Vector3(0, 4.01, 0),
    new THREE.Vector3(1.2, 4.05, 0),
    new THREE.Vector3(2.45, 4.3, 0),
  ]);
  const cap = new THREE.Mesh(
    new THREE.TubeGeometry(capCurve, 20, 0.11, 8, false),
    darkMat,
  );
  g.add(cap);

  return g;
}

function makeStylizedTree(
  palette: string[],
  scale: number,
  trunkMat: THREE.Material,
  castShadow: boolean,
): { group: THREE.Group; canopy: THREE.Group } {
  const group = new THREE.Group();

  // Slightly bent trunk
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.25, 0),
    new THREE.Vector3(0.08 * scale, 1.0 * scale, 0.04 * scale),
    new THREE.Vector3(-0.06 * scale, 2.15 * scale, -0.05 * scale),
  ]);
  const trunk = new THREE.Mesh(
    new THREE.TubeGeometry(trunkCurve, 8, 0.16 * scale, 7, false),
    trunkMat,
  );
  trunk.castShadow = castShadow;
  group.add(trunk);

  // Multi-layered stylized foliage canopy clusters
  const canopy = new THREE.Group();
  canopy.position.set(0, 2.2 * scale, 0);
  const puffOffsets: Array<[number, number, number, number]> = [
    [0, 0.45, 0, 1.15],
    [-0.82, 0.05, 0.42, 0.85],
    [0.78, 0.12, 0.35, 0.82],
    [0.12, 0.08, -0.78, 0.86],
    [-0.4, 0.65, -0.35, 0.72],
  ];

  const baseGeo = new THREE.DodecahedronGeometry(1.0, 1);
  puffOffsets.forEach(([ox, oy, oz, rad], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: palette[idx % palette.length],
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });
    const puff = new THREE.Mesh(baseGeo, mat);
    puff.position.set(ox * scale, oy * scale, oz * scale);
    puff.scale.set(rad * scale * 1.1, rad * scale * 0.68, rad * scale * 1.04);
    puff.rotation.set(idx * 0.4, idx * 1.1, idx * 0.3);
    puff.castShadow = castShadow;
    puff.receiveShadow = true;
    canopy.add(puff);
  });

  group.add(canopy);
  return { group, canopy };
}

export function buildSanctuaryEnvironment(
  textures: SanctuaryTextures,
  isSoftwareGl: boolean,
): EnvironmentHandle {
  const group = new THREE.Group();
  const castShadow = !isSoftwareGl;
  const animatedTrees: AnimatedTreeRef[] = [];
  const koiFish: KoiFishRef[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Atmospheric Golden-Hour Spring-to-Dusk Sky Dome
  const skyGeo = new THREE.SphereGeometry(125, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#222a48') },
      uMid: { value: new THREE.Color('#9c6b78') },
      uHorizon: { value: new THREE.Color('#edb284') },
      uGround: { value: new THREE.Color('#5a4647') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.18, 0.72, h);
          col = mix(uHorizon, uMid, t1);
          col = mix(col, uZenith, t2);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, -0.35, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Subtle glowing dusk sun disc near the western horizon behind hills
  const sunGeo = new THREE.CircleGeometry(8.5, 28);
  const sunMat = new THREE.MeshBasicMaterial({
    color: '#ffd6a3',
    transparent: true,
    opacity: 0.78,
    fog: false,
  });
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  sunDisc.position.set(28, 12, -72);
  sunDisc.lookAt(0, 0, 0);
  group.add(sunDisc);
  disposables.push(sunGeo, sunMat);

  // Shared PBR Materials Library
  const mats = {
    wood: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.055,
      roughnessMap: textures.woodRoughness,
      roughness: 0.82,
      metalness: 0.05,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      color: '#342218',
      roughness: 0.68,
      metalness: 0.1,
    }),
    plaster: new THREE.MeshStandardMaterial({
      color: '#dfd6c8',
      roughness: 0.92,
      metalness: 0.01,
    }),
    shoji: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.shojiMap,
      emissive: new THREE.Color('#ffba6b'),
      emissiveMap: textures.shojiMap,
      emissiveIntensity: 1.05,
      roughness: 0.6,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roofMap,
      bumpMap: textures.roofBump,
      bumpScale: 0.085,
      roughnessMap: textures.roofRoughness,
      roughness: 0.56,
      metalness: 0.24,
    }),
    ridge: new THREE.MeshStandardMaterial({
      color: '#252932',
      roughness: 0.36,
      metalness: 0.55,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: '#e0b35e',
      roughness: 0.24,
      metalness: 0.88,
    }),
    vermilion: new THREE.MeshStandardMaterial({
      color: '#b83c30',
      roughness: 0.42,
      metalness: 0.12,
    }),
    stone: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.07,
      roughness: 0.88,
      metalness: 0.04,
    }),
    lanternGlow: new THREE.MeshStandardMaterial({
      color: '#ffe2ad',
      emissive: new THREE.Color('#ff9d3b'),
      emissiveIntensity: 1.55,
      roughness: 0.35,
    }),
    trunk: new THREE.MeshStandardMaterial({
      color: '#4c382c',
      roughness: 0.92,
      metalness: 0.02,
    }),
  };
  Object.values(mats).forEach((m) => disposables.push(m));

  // 2. Sculpted Continuous Hillside Terrain (no floating slab!)
  const terrainGeo = new THREE.PlaneGeometry(180, 180, 88, 88);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);
  const cMoss = new THREE.Color('#536b47');
  const cHill = new THREE.Color('#3f5140');
  const cShrineGrass = new THREE.Color('#647b52');
  const cPondBed = new THREE.Color('#4f4f42');
  const tmpC = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const y = groundHeightAt(x, z);
    tPos.setY(i, y);

    if (y < POND_WATER_Y + 0.08) {
      tmpC.copy(cPondBed);
    } else if (Math.hypot(x - SHRINE_CENTER_X, z - SHRINE_CENTER_Z) < 6.5) {
      tmpC.copy(cShrineGrass);
    } else if (Math.hypot(x, z) > 22) {
      tmpC.copy(cHill);
    } else {
      tmpC.copy(cMoss);
    }
    tColors[i * 3] = tmpC.r;
    tColors[i * 3 + 1] = tmpC.g;
    tColors[i * 3 + 2] = tmpC.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.groundMap,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // 3. Central Elevated Shrine Retaining Terrace & Staircase
  const terraceWall = new THREE.Mesh(
    new THREE.CylinderGeometry(4.9, 5.4, 1.35, 16),
    mats.stone,
  );
  terraceWall.position.set(SHRINE_CENTER_X, SHRINE_TOP_Y - 0.68, SHRINE_CENTER_Z);
  terraceWall.receiveShadow = true;
  terraceWall.castShadow = castShadow;
  group.add(terraceWall);

  // Wide stone staircase leading down from shrine south toward the Torii gate
  for (let s = 0; s < 6; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.28, 0.62),
      mats.stone,
    );
    step.position.set(0, SHRINE_TOP_Y - 0.14 - s * 0.26, 2.35 + s * 0.46);
    step.receiveShadow = true;
    step.castShadow = castShadow;
    group.add(step);
  }

  // Grand Vermilion Torii Gate framing the shrine approach
  const torii = makeToriiGate(mats.vermilion, mats.ridge, castShadow);
  torii.position.set(0, groundHeightAt(0, 5.35) - 0.06, 5.35);
  group.add(torii);

  // 4. Central Master Orchestrator Shrine Pavilion (placed just behind Claude-Core)
  const shrine = new THREE.Group();
  shrine.position.set(SHRINE_CENTER_X, SHRINE_TOP_Y, SHRINE_CENTER_Z - 1.55);

  const shrineDeck = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.28, 3.1), mats.wood);
  shrineDeck.position.y = 0.14;
  shrineDeck.receiveShadow = true;
  shrineDeck.castShadow = castShadow;
  shrine.add(shrineDeck);

  const shrineHall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.15, 2.1), mats.vermilion);
  shrineHall.position.y = 1.35;
  shrineHall.castShadow = castShadow;
  shrine.add(shrineHall);

  const shrineShoji = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 1.5), mats.shoji);
  shrineShoji.position.set(0, 1.3, 1.07);
  shrine.add(shrineShoji);

  // Sacred golden bell & shimenawa beam
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), mats.gold);
  bell.position.set(0, 2.18, 1.24);
  shrine.add(bell);

  // Lower shrine eaves
  const shrineLowerRoof = makeCurvedRoof(5.6, 4.1, 1.05, mats.roof, mats.ridge, mats.darkWood, castShadow);
  shrineLowerRoof.position.y = 2.42;
  shrine.add(shrineLowerRoof);

  // Upper ornate tier + golden finial
  const shrineUpperWall = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.88, 1.45), mats.plaster);
  shrineUpperWall.position.y = 3.25;
  shrine.add(shrineUpperWall);

  const shrineUpperRoof = makeCurvedRoof(3.55, 2.65, 1.02, mats.roof, mats.gold, mats.darkWood, castShadow);
  shrineUpperRoof.position.y = 3.65;
  shrine.add(shrineUpperRoof);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 0.72, 8), mats.gold);
  spire.position.y = 4.95;
  shrine.add(spire);
  group.add(shrine);

  // 5. Six District Workstations & Machiya Townhouses (matching pre-loaded agents)
  const districts: Array<{
    x: number;
    z: number;
    rot: number;
    opts: Parameters<typeof makeMachiyaBuilding>[0];
  }> = [
    // second-brain-distiller — West Archive Tea House
    { x: -11.8, z: -3.2, rot: 1.35, opts: { w: 3.3, d: 2.5, h: 1.9, hasAwning: true } },
    // project-mini — Timber Craft Workshop
    { x: -10.8, z: 7.4, rot: 0.92, opts: { w: 3.4, d: 2.4, h: 1.85, hasAwning: true } },
    // learning-tutor — East Garden Study Pavilion
    { x: 11.4, z: -4.8, rot: -1.62, opts: { w: 3.1, d: 2.6, h: 1.85, openFront: true } },
    // code-architect — Two-story Lantern Guildhouse
    { x: 12.6, z: 3.6, rot: -1.25, opts: { w: 3.2, d: 2.6, h: 1.85, stories: 2 } },
  ];

  for (const d of districts) {
    const house = makeMachiyaBuilding(d.opts, mats, castShadow);
    const groundY = groundHeightAt(d.x, d.z);
    house.position.set(d.x, groundY - 0.14, d.z);
    house.rotation.y = d.rot;
    group.add(house);
  }

  // Secondary ambient village houses tucked in background for town richness
  const bgHouses = [
    { x: -5.8, z: -12.6, rot: 0.25, w: 3.0, d: 2.2, h: 1.75 },
    { x: 6.4, z: -12.4, rot: -0.35, w: 3.2, d: 2.3, h: 1.85 },
  ];
  for (const bh of bgHouses) {
    const m = makeMachiyaBuilding({ w: bh.w, d: bh.d, h: bh.h, hasLantern: true }, mats, castShadow);
    m.position.set(bh.x, groundHeightAt(bh.x, bh.z) - 0.12, bh.z);
    m.rotation.y = bh.rot;
    group.add(m);
  }

  // Wooden Garden Overlook Decks & Desks for South stations
  const overlookSpots = [
    { x: -4.2, z: 10.6, rot: 2.6 }, // research-scout
    { x: 7.6, z: 10.2, rot: -2.4 }, // qa-evaluator
  ];
  for (const spot of overlookSpots) {
    const deck = new THREE.Group();
    const gy = groundHeightAt(spot.x, spot.z);
    deck.position.set(spot.x, gy, spot.z);
    deck.rotation.y = spot.rot;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 2.0), mats.wood);
    plat.position.y = 0.04;
    plat.receiveShadow = true;
    deck.add(plat);
    // Low scholar writing desk
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.56), mats.darkWood);
    deskTop.position.set(0, 0.52, 0.58);
    deck.add(deskTop);
    const deskScroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: '#e9dcc6', roughness: 0.8 }),
    );
    deskScroll.rotation.z = Math.PI / 2;
    deskScroll.position.set(0.18, 0.59, 0.55);
    deck.add(deskScroll);
    group.add(deck);
  }

  // 6. Gently Rippling Koi Pond + Swimming Koi Fish + Lotus Pads
  const waterGeo = new THREE.CircleGeometry(1, 36);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.scale(POND_RADIUS_X * 1.06, 1, POND_RADIUS_Z * 1.06);
  const waterUniforms = {
    uTime: { value: 0 },
  };
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#2c6876',
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.82,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vPondPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vPondPos = transformed;
         transformed.y += sin(transformed.x * 2.2 + uTime * 1.6) * 0.02 + cos(transformed.z * 2.8 - uTime * 1.3) * 0.015;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vPondPos;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float ripple = sin(length(vPondPos.xz) * 4.5 - uTime * 2.1) * 0.5 + 0.5;
         diffuseColor.rgb += vec3(0.05, 0.08, 0.09) * ripple * 0.45;`,
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(POND_CENTER_X, POND_WATER_Y, POND_CENTER_Z);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Lily pads & soft pink lotus flowers
  const padGeo = new THREE.CircleGeometry(0.32, 12, 0, Math.PI * 1.82);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: '#4c7b4d', roughness: 0.7 });
  const lotusMat = new THREE.MeshStandardMaterial({
    color: '#ffc6d4',
    emissive: new THREE.Color('#6b2d3c'),
    emissiveIntensity: 0.2,
    roughness: 0.55,
  });
  const padSpots: Array<[number, number, number]> = [
    [-1.1, 8.2, 1.0],
    [-0.5, 9.5, 0.8],
    [4.4, 8.3, 1.15],
    [4.9, 9.4, 0.75],
    [3.1, 10.6, 0.9],
  ];
  for (const [px, pz, ps] of padSpots) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(px, POND_WATER_Y + 0.025, pz);
    pad.scale.setScalar(ps);
    pad.rotation.y = px * 1.7;
    group.add(pad);
    if (ps > 0.95) {
      const lotus = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), lotusMat);
      lotus.position.set(px, POND_WATER_Y + 0.08, pz);
      lotus.scale.set(1, 0.65, 1);
      group.add(lotus);
    }
  }

  // 7 Swimming Koi Fish beneath the water surface
  const koiColors = ['#e85838', '#f5ede4', '#e8a838', '#d9483b', '#f28b50', '#f4f0e8', '#e66b3c'];
  const fishBodyGeo = new THREE.CapsuleGeometry(0.08, 0.22, 4, 8);
  fishBodyGeo.rotateX(Math.PI / 2);
  const fishTailGeo = new THREE.ConeGeometry(0.08, 0.16, 4);
  fishTailGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 7; i++) {
    const fg = new THREE.Group();
    const fMat = new THREE.MeshStandardMaterial({
      color: koiColors[i],
      roughness: 0.35,
      emissive: new THREE.Color(koiColors[i]),
      emissiveIntensity: 0.15,
    });
    const body = new THREE.Mesh(fishBodyGeo, fMat);
    body.scale.set(0.85, 0.65, 1.1);
    fg.add(body);
    const tail = new THREE.Mesh(fishTailGeo, fMat);
    tail.position.z = -0.22;
    fg.add(tail);
    group.add(fg);
    koiFish.push({
      group: fg,
      tail,
      angle: (i / 7) * Math.PI * 2,
      speed: 0.22 + (i % 3) * 0.09,
      rx: 1.4 + (i % 4) * 0.65,
      rz: 0.8 + (i % 3) * 0.45,
      depthOffset: -0.09 - (i % 2) * 0.05,
      phase: i * 1.4,
    });
  }

  // 7. Arched Wooden Taiko Bridge spanning the Koi Pond
  const bridge = new THREE.Group();
  const bridgeCenterX = POND_CENTER_X;
  const bridgeCenterZ = POND_CENTER_Z;
  const bridgeSpan = 6.2;
  const plankCount = 15;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1) - 0.5;
    const zPos = bridgeCenterZ + t * bridgeSpan;
    const archY = POND_WATER_Y + 0.34 + Math.cos(t * Math.PI) * 0.72;
    const slope = -Math.sin(t * Math.PI) * Math.PI * 0.72 / bridgeSpan;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.44), mats.wood);
    plank.position.set(bridgeCenterX, archY, zPos);
    plank.rotation.x = -slope;
    plank.castShadow = castShadow;
    plank.receiveShadow = true;
    bridge.add(plank);
  }
  // Curved vermilion bridge railings & bronze giboshi caps
  for (const side of [-1, 1]) {
    const rx = bridgeCenterX + side * 0.76;
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8 - 0.5;
      const rz = bridgeCenterZ + t * bridgeSpan;
      const ry = POND_WATER_Y + 0.96 + Math.cos(t * Math.PI) * 0.72;
      railPts.push(new THREE.Vector3(rx, ry, rz));
      if (i % 2 === 0) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 8), mats.vermilion);
        post.position.set(rx, ry - 0.3, rz);
        bridge.add(post);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), mats.gold);
        cap.position.set(rx, ry + 0.05, rz);
        bridge.add(cap);
      }
    }
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    const railTube = new THREE.Mesh(
      new THREE.TubeGeometry(railCurve, 20, 0.05, 6, false),
      mats.vermilion,
    );
    bridge.add(railTube);
  }
  group.add(bridge);

  // 8. Curved Mossy Stepping Stone Pathways connecting every district to the central plaza
  const stoneGeo = new THREE.CylinderGeometry(0.46, 0.54, 0.1, 7);
  const stoneMatOffset = mats.stone.clone();
  stoneMatOffset.polygonOffset = true;
  stoneMatOffset.polygonOffsetFactor = -1;
  disposables.push(stoneGeo, stoneMatOffset);

  const pathCurves: Array<Array<[number, number]>> = [
    [[0, 5.2], [0, 6.2], [-2.0, 7.6], [-4.2, 10.6]], // Torii -> research-scout
    [[0, 5.2], [-3.2, 3.8], [-6.8, 1.0], [-9.4, -2.4]], // Torii -> second-brain-distiller
    [[-3.0, 4.4], [-5.8, 5.4], [-8.4, 6.2]], // Plaza -> project-mini
    [[0, 5.2], [3.6, 3.2], [6.6, -0.8], [8.8, -4.0]], // Torii -> learning-tutor
    [[3.6, 3.6], [7.0, 3.8], [10.0, 3.6]], // Plaza -> code-architect
    [[2.0, 12.2], [4.6, 11.4], [7.6, 10.2]], // Bridge -> qa-evaluator
  ];
  for (const pts of pathCurves) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([px, pz]) => new THREE.Vector3(px, 0, pz)));
    const count = Math.ceil(curve.getLength() / 1.05);
    for (let i = 0; i <= count; i++) {
      const p = curve.getPoint(i / count);
      if (isInPond(p.x, p.z)) continue;
      const st = new THREE.Mesh(stoneGeo, stoneMatOffset);
      st.position.set(p.x + Math.sin(i * 2.1) * 0.1, groundHeightAt(p.x, p.z) + 0.04, p.z);
      st.scale.set(0.85 + (i % 3) * 0.12, 1, 0.72 + (i % 2) * 0.18);
      st.rotation.y = i * 1.1;
      st.receiveShadow = true;
      group.add(st);
    }
  }

  // 9. Traditional Stone Lanterns (Tōrō) emitting soft warm amber glow
  const lanternCoords: Array<[number, number]> = [
    [-2.4, 5.2],
    [2.4, 5.2],
    [-2.6, 1.2],
    [2.6, 1.2],
    [-7.4, -0.6],
    [-6.6, 7.6],
    [6.8, -2.5],
    [7.8, 4.9],
    [-2.4, 10.4],
    [5.8, 9.6],
  ];
  const haloMat = new THREE.SpriteMaterial({
    map: textures.lanternHaloMap,
    color: '#ffbe6e',
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(haloMat);

  for (const [lx, lz] of lanternCoords) {
    const l = makeStoneLantern(mats.stone, mats.lanternGlow, castShadow);
    const ly = groundHeightAt(lx, lz) - 0.04;
    l.position.set(lx, ly, lz);
    group.add(l);

    // Soft additive bloom halo around each glowing stone lantern firebox
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(lx, ly + 1.12, lz);
    halo.scale.set(1.9, 1.9, 1);
    group.add(halo);
  }

  // Soft shrine interior radiance glow halo
  const shrineHalo = new THREE.Sprite(haloMat);
  shrineHalo.position.set(SHRINE_CENTER_X, SHRINE_TOP_Y + 1.4, SHRINE_CENTER_Z - 0.2);
  shrineHalo.scale.set(5.2, 3.8, 1);
  group.add(shrineHalo);

  // Stylized Instanced Grass Tufts hugging hillside & pond banks for rich 4K micro-detail
  const grassGeo = new THREE.ConeGeometry(0.09, 0.36, 4);
  grassGeo.translate(0, 0.16, 0);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.9,
    metalness: 0.0,
    flatShading: true,
  });
  const grassCount = 190;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  const gDummy = new THREE.Object3D();
  let gi = 0;
  for (let i = 0; i < 340 && gi < grassCount; i++) {
    const ang = i * 2.39996;
    const rad = 3.2 + Math.sqrt(i / 340) * 16.5;
    const gx = Math.cos(ang) * rad;
    const gz = Math.sin(ang) * rad;
    if (isInPond(gx, gz)) continue;
    if (Math.hypot(gx - SHRINE_CENTER_X, gz - SHRINE_CENTER_Z) < 5.0) continue;
    const gy = groundHeightAt(gx, gz);
    const gs = 0.72 + (i % 4) * 0.18;
    gDummy.position.set(gx, gy - 0.02, gz);
    gDummy.rotation.set(((i % 3) - 1) * 0.12, ang, ((i % 2) - 0.5) * 0.14);
    gDummy.scale.set(gs, gs, gs);
    gDummy.updateMatrix();
    grassInst.setMatrixAt(gi, gDummy.matrix);
    const gTint = new THREE.Color(i % 3 === 0 ? '#5c7c4a' : i % 3 === 1 ? '#4a683e' : '#738e54');
    grassInst.setColorAt(gi, gTint);
    gi++;
  }
  grassInst.count = gi;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);
  disposables.push(grassGeo, grassMat);

  // Floating Golden Dusk Fireflies / Warm Dust Motes around pond & lanterns
  const fireflyCount = 42;
  const ffPositions = new Float32Array(fireflyCount * 3);
  const ffBase: Array<[number, number, number, number]> = [];
  for (let i = 0; i < fireflyCount; i++) {
    const fx = (Math.sin(i * 4.1) * 11.5);
    const fz = (Math.cos(i * 3.3) * 10.5) + 2.0;
    const fy = groundHeightAt(fx, fz) + 0.65 + (i % 5) * 0.42;
    ffPositions[i * 3] = fx;
    ffPositions[i * 3 + 1] = fy;
    ffPositions[i * 3 + 2] = fz;
    ffBase.push([fx, fy, fz, i * 0.85]);
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPositions, 3));
  const ffMat = new THREE.PointsMaterial({
    map: textures.lanternHaloMap,
    color: '#ffe099',
    size: 0.45,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  group.add(fireflies);
  disposables.push(ffGeo, ffMat);

  // 10. Multi-layered Swaying Sakura, Spring Jade & Autumn Maple Trees
  const sakuraPalette = ['#f59db0', '#ffb8c8', '#e888a0'];
  const jadePalette = ['#508e59', '#67a66c', '#3e7548'];
  const autumnPalette = ['#d15d26', '#bf3a34', '#de8233'];

  const treeSpecs: Array<[number, number, number, string[]]> = [
    // Inner town signature framing trees (mix of Spring Sakura, Jade & Autumn Momiji)
    [-7.4, -5.8, 1.15, sakuraPalette],
    [6.1, -0.8, 1.2, autumnPalette],
    [-12.6, -7.8, 1.35, sakuraPalette],
    [-13.8, 2.4, 1.15, autumnPalette],
    [13.4, -8.2, 1.3, sakuraPalette],
    [14.2, -0.8, 1.1, jadePalette],
    [-9.6, 12.6, 1.25, autumnPalette],
    [11.4, 11.4, 1.2, sakuraPalette],
    [-2.4, -7.8, 1.35, jadePalette],
    [3.0, -7.8, 1.4, autumnPalette],
    [-10.2, -10.4, 1.45, jadePalette],
    [9.8, -10.4, 1.4, sakuraPalette],
    [-15.4, 9.8, 1.35, jadePalette],
    [15.8, 7.6, 1.4, autumnPalette],
    [-6.8, 13.8, 1.05, sakuraPalette],
    [9.2, 13.6, 1.1, jadePalette],
  ];

  treeSpecs.forEach(([tx, tz, sc, pal], idx) => {
    const { group: tg, canopy } = makeStylizedTree(pal, sc, mats.trunk, castShadow);
    tg.position.set(tx, groundHeightAt(tx, tz) - 0.05, tz);
    tg.rotation.y = idx * 1.4;
    group.add(tg);
    animatedTrees.push({
      canopy,
      baseRotZ: 0,
      baseRotX: 0,
      phase: idx * 0.9,
      amp: 0.025 + (idx % 3) * 0.01,
    });
  });

  // 11. Segmented Bamboo Clusters framing the shrine & north ridge
  const bambooMat = new THREE.MeshStandardMaterial({
    color: '#5a8f58',
    roughness: 0.65,
    metalness: 0.04,
  });
  const bambooGeo = new THREE.CylinderGeometry(0.055, 0.075, 4.8, 6);
  const bambooCenters: Array<[number, number]> = [
    [-4.8, -5.2],
    [4.8, -5.4],
    [-13.2, -11.5],
    [12.8, -11.2],
    [0, -13.6],
  ];
  const bambooCount = bambooCenters.length * 7;
  const bambooInst = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooCount);
  const dummy = new THREE.Object3D();
  let bi = 0;
  for (const [cx, cz] of bambooCenters) {
    for (let k = 0; k < 7; k++) {
      const bx = cx + Math.sin(k * 2.3) * 1.05;
      const bz = cz + Math.cos(k * 1.9) * 0.9;
      const hScale = 0.8 + (k % 3) * 0.25;
      dummy.position.set(bx, groundHeightAt(bx, bz) + 2.2 * hScale, bz);
      dummy.rotation.set((k % 2 - 0.5) * 0.07, k * 1.2, ((k + 1) % 2 - 0.5) * 0.07);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      bambooInst.setMatrixAt(bi++, dummy.matrix);
    }
  }
  bambooInst.instanceMatrix.needsUpdate = true;
  bambooInst.computeBoundingSphere();
  group.add(bambooInst);
  disposables.push(bambooGeo, bambooMat);

  // 12. Low Mossy Garden Boulders around Pond & Shrine Edge
  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#6b7068',
    roughness: 0.92,
    flatShading: true,
  });
  const rockCoords: Array<[number, number, number]> = [
    [-2.1, 8.8, 1.1],
    [-1.4, 10.6, 0.85],
    [5.8, 7.6, 1.25],
    [5.4, 10.8, 0.9],
    [-4.8, 0.4, 0.85],
    [4.6, 0.2, 0.9],
    [-3.6, -4.6, 1.1],
    [3.8, -4.6, 1.0],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const r = new THREE.Mesh(rockGeo, rockMat);
    r.position.set(rx, groundHeightAt(rx, rz) + 0.12 * rs, rz);
    r.scale.set(rs * 1.25, rs * 0.65, rs);
    r.rotation.set(rx, rz, 0.4);
    r.castShadow = castShadow;
    r.receiveShadow = true;
    group.add(r);
  }
  disposables.push(rockGeo, rockMat);

  // 13. Distant Hillside Layered Cedar Silhouette Forest Ring (InstancedMesh)
  const cedarGeoLower = new THREE.ConeGeometry(1.65, 3.8, 7);
  const cedarGeoUpper = new THREE.ConeGeometry(1.12, 3.4, 7);
  const cedarMat = new THREE.MeshStandardMaterial({
    color: '#344c42',
    roughness: 0.96,
    flatShading: true,
  });
  const cedarCount = 68;
  const cedarInstLower = new THREE.InstancedMesh(cedarGeoLower, cedarMat, cedarCount);
  const cedarInstUpper = new THREE.InstancedMesh(cedarGeoUpper, cedarMat, cedarCount);
  for (let i = 0; i < cedarCount; i++) {
    const ang = (i / cedarCount) * Math.PI * 2 + Math.sin(i * 5.7) * 0.12;
    const rad = 25 + (i % 4) * 5.4 + Math.cos(i * 3.1) * 2.5;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const s = 0.82 + (i % 5) * 0.16;
    const gy = groundHeightAt(cx, cz);

    dummy.position.set(cx, gy + 1.5 * s, cz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    cedarInstLower.setMatrixAt(i, dummy.matrix);

    dummy.position.set(cx, gy + 3.4 * s, cz);
    dummy.rotation.set(0, i * 0.7 + 0.5, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    cedarInstUpper.setMatrixAt(i, dummy.matrix);

    const tint = new THREE.Color('#344c42').offsetHSL((i % 3 - 1) * 0.03, 0, (i % 4 - 2) * 0.03);
    cedarInstLower.setColorAt(i, tint);
    cedarInstUpper.setColorAt(i, tint.clone().offsetHSL(0, 0, 0.04));
  }
  cedarInstLower.instanceMatrix.needsUpdate = true;
  cedarInstUpper.instanceMatrix.needsUpdate = true;
  if (cedarInstLower.instanceColor) cedarInstLower.instanceColor.needsUpdate = true;
  if (cedarInstUpper.instanceColor) cedarInstUpper.instanceColor.needsUpdate = true;
  cedarInstLower.computeBoundingSphere();
  cedarInstUpper.computeBoundingSphere();
  group.add(cedarInstLower, cedarInstUpper);
  disposables.push(cedarGeoLower, cedarGeoUpper, cedarMat);

  return {
    group,
    update: (dt: number, elapsed: number) => {
      waterUniforms.uTime.value = elapsed;

      // Gentle canopy sway in the spring-autumn breeze
      for (let i = 0; i < animatedTrees.length; i++) {
        const t = animatedTrees[i];
        t.canopy.rotation.z = t.baseRotZ + Math.sin(elapsed * 0.9 + t.phase) * t.amp;
        t.canopy.rotation.x = t.baseRotX + Math.cos(elapsed * 0.65 + t.phase) * t.amp * 0.7;
      }

      // Swimming Koi fish smoothly orbiting beneath lily pads
      for (let i = 0; i < koiFish.length; i++) {
        const fish = koiFish[i];
        fish.angle += dt * fish.speed;
        const x = POND_CENTER_X + Math.cos(fish.angle) * fish.rx;
        const z = POND_CENTER_Z + Math.sin(fish.angle) * fish.rz;
        const nx = POND_CENTER_X + Math.cos(fish.angle + 0.05) * fish.rx;
        const nz = POND_CENTER_Z + Math.sin(fish.angle + 0.05) * fish.rz;
        fish.group.position.set(x, POND_WATER_Y + fish.depthOffset, z);
        fish.group.lookAt(nx, POND_WATER_Y + fish.depthOffset, nz);
        fish.tail.rotation.y = Math.sin(elapsed * 6.5 + fish.phase) * 0.35;
      }

      // Gently drifting golden dusk fireflies
      const fpAttr = ffGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fireflyCount; i++) {
        const [bx, by, bz, ph] = ffBase[i];
        fpAttr.setXYZ(
          i,
          bx + Math.sin(elapsed * 0.65 + ph) * 0.45,
          by + Math.sin(elapsed * 1.1 + ph * 1.4) * 0.25,
          bz + Math.cos(elapsed * 0.55 + ph) * 0.45,
        );
      }
      fpAttr.needsUpdate = true;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
