import * as THREE from 'three';

export interface SanctuaryTextures {
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  roofMap: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  roofRoughness: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  shojiMap: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  lanternHaloMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isSRGB: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution procedural PBR CanvasTexture library (wood, slate kawara tiles,
 * mossy Kamakura stone, glowing shoji screens, painterly earth terrain, radial contact
 * shadow, and soft additive lantern bloom halos).
 */
export function createSanctuaryTextures(maxAnisotropy: number): SanctuaryTextures {
  const aniso = Math.min(16, Math.max(1, maxAnisotropy));

  // 1. 512px Cedar Wood Planks (Albedo + Bump + Roughness)
  const [wC, wCtx] = makeCanvas(512, 512);
  const [wbC, wbCtx] = makeCanvas(512, 512);
  const [wrC, wrCtx] = makeCanvas(512, 512);
  wCtx.fillStyle = '#6c4932';
  wCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 512, 512);
  wrCtx.fillStyle = '#c4c4c4';
  wrCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 10; i++) {
    const ph = 512 / 10;
    const y = i * ph;
    const tone = 92 + ((i * 23) % 28);
    const pGrad = wCtx.createLinearGradient(0, y, 0, y + ph);
    pGrad.addColorStop(0, `rgb(${tone + 14}, ${tone - 12}, ${tone - 36})`);
    pGrad.addColorStop(0.5, `rgb(${tone + 26}, ${tone - 4}, ${tone - 28})`);
    pGrad.addColorStop(1, `rgb(${tone + 8}, ${tone - 18}, ${tone - 40})`);
    wCtx.fillStyle = pGrad;
    wCtx.fillRect(0, y, 512, ph - 2);

    // Dark plank seam
    wCtx.fillStyle = '#2d1a10';
    wCtx.fillRect(0, y + ph - 3, 512, 3);
    wbCtx.fillStyle = '#181818';
    wbCtx.fillRect(0, y + ph - 3, 512, 3);
    wrCtx.fillStyle = '#f2f2f2';
    wrCtx.fillRect(0, y + ph - 3, 512, 3);

    // Vertical end-joint notch
    const jointX = ((i * 173 + 90) % 420) + 46;
    wCtx.fillStyle = 'rgba(42, 22, 12, 0.72)';
    wCtx.fillRect(jointX, y, 2, ph);
    wbCtx.fillStyle = '#242424';
    wbCtx.fillRect(jointX, y, 2, ph);

    // Organic fine wood grain fibers
    for (let g = 0; g < 26; g++) {
      const gy = y + 2 + ((g * 9 + i * 5) % (ph - 6));
      wCtx.strokeStyle =
        g % 3 === 0 ? 'rgba(42,22,10,0.26)' : g % 2 === 0 ? 'rgba(182,134,90,0.14)' : 'rgba(65,38,20,0.16)';
      wCtx.lineWidth = g % 4 === 0 ? 1.5 : 1;
      wCtx.beginPath();
      wCtx.moveTo(0, gy);
      wCtx.bezierCurveTo(
        170,
        gy + Math.sin(g + i * 1.4) * 3.5,
        340,
        gy - Math.cos(g * 0.8 + i) * 3.2,
        512,
        gy,
      );
      wCtx.stroke();

      wbCtx.strokeStyle = g % 2 === 0 ? 'rgba(55,55,55,0.38)' : 'rgba(205,205,205,0.28)';
      wbCtx.beginPath();
      wbCtx.moveTo(0, gy);
      wbCtx.lineTo(512, gy);
      wbCtx.stroke();

      wrCtx.strokeStyle = g % 2 === 0 ? 'rgba(165,165,165,0.45)' : 'rgba(220,220,220,0.32)';
      wrCtx.beginPath();
      wrCtx.moveTo(0, gy);
      wrCtx.lineTo(512, gy);
      wrCtx.stroke();
    }

    // Subtle knot every other plank
    if (i % 2 === 0) {
      const kx = (i * 197 + 120) % 440;
      const ky = y + ph * 0.5;
      wCtx.fillStyle = 'rgba(46, 26, 14, 0.36)';
      wCtx.beginPath();
      wCtx.ellipse(kx, ky, 9, 4.5, 0.1, 0, Math.PI * 2);
      wCtx.fill();
    }
  }
  const woodMap = configureTexture(wC, true, aniso, 2.2, 2.2);
  const woodBump = configureTexture(wbC, false, aniso, 2.2, 2.2);
  const woodRoughness = configureTexture(wrC, false, aniso, 2.2, 2.2);

  // 2. 512px Dark Kawara Ceramic Roof Tiles (Albedo + Bump + Roughness)
  const [rC, rCtx] = makeCanvas(512, 512);
  const [rbC, rbCtx] = makeCanvas(512, 512);
  const [rrC, rrCtx] = makeCanvas(512, 512);
  rCtx.fillStyle = '#252b36';
  rCtx.fillRect(0, 0, 512, 512);
  rbCtx.fillStyle = '#383838';
  rbCtx.fillRect(0, 0, 512, 512);
  rrCtx.fillStyle = '#8a8a8a';
  rrCtx.fillRect(0, 0, 512, 512);

  const tileRows = 10;
  const tileCols = 10;
  const th = 512 / tileRows;
  const tw = 512 / tileCols;
  for (let row = 0; row < tileRows; row++) {
    const offset = row % 2 === 0 ? 0 : tw * 0.5;
    for (let col = -1; col <= tileCols; col++) {
      const tx = col * tw + offset;
      const ty = row * th;
      const shade = 42 + ((row * 11 + col * 17 + 40) % 20);
      const grad = rCtx.createLinearGradient(tx, ty, tx + tw, ty);
      grad.addColorStop(0, `rgb(${shade - 12}, ${shade - 7}, ${shade + 4})`);
      grad.addColorStop(0.45, `rgb(${shade + 20}, ${shade + 26}, ${shade + 38})`);
      grad.addColorStop(0.65, `rgb(${shade + 12}, ${shade + 16}, ${shade + 26})`);
      grad.addColorStop(1, `rgb(${shade - 14}, ${shade - 9}, ${shade + 2})`);
      rCtx.fillStyle = grad;
      rCtx.fillRect(tx + 1.5, ty + 1.5, tw - 3, th - 4);
      // Tile lip overlap shadow
      rCtx.fillStyle = 'rgba(12, 16, 22, 0.78)';
      rCtx.fillRect(tx, ty + th - 5, tw, 5);
      // Occasional subtle moss/lichen dust near ridge seams
      if ((row * 3 + col) % 7 === 0) {
        rCtx.fillStyle = 'rgba(92, 118, 82, 0.22)';
        rCtx.beginPath();
        rCtx.arc(tx + tw * 0.4, ty + th - 9, 8, 0, Math.PI * 2);
        rCtx.fill();
      }

      const bGrad = rbCtx.createLinearGradient(tx, ty, tx + tw, ty);
      bGrad.addColorStop(0, '#222222');
      bGrad.addColorStop(0.5, '#ececec');
      bGrad.addColorStop(1, '#222222');
      rbCtx.fillStyle = bGrad;
      rbCtx.fillRect(tx + 1.5, ty + 1.5, tw - 3, th - 5);

      const roughGrad = rrCtx.createLinearGradient(tx, ty, tx + tw, ty);
      roughGrad.addColorStop(0, '#b8b8b8');
      roughGrad.addColorStop(0.5, '#585858'); // smooth glazed tile crest catches golden dusk light!
      roughGrad.addColorStop(1, '#b8b8b8');
      rrCtx.fillStyle = roughGrad;
      rrCtx.fillRect(tx + 1.5, ty + 1.5, tw - 3, th - 4);
    }
  }
  const roofMap = configureTexture(rC, true, aniso, 2.5, 2.5);
  const roofBump = configureTexture(rbC, false, aniso, 2.5, 2.5);
  const roofRoughness = configureTexture(rrC, false, aniso, 2.5, 2.5);

  // 3. 512px Kamakura Stonework & Moss Lichen
  const [sC, sCtx] = makeCanvas(512, 512);
  const [sbC, sbCtx] = makeCanvas(512, 512);
  sCtx.fillStyle = '#404c3b';
  sCtx.fillRect(0, 0, 512, 512);
  sbCtx.fillStyle = '#242424';
  sbCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    const ry = row * (512 / 8);
    const shift = (row % 2) * 44;
    for (let col = -1; col < 6; col++) {
      const rx = col * 88 + shift;
      const g = 104 + ((row * 19 + col * 29 + 60) % 34);
      const sg = sCtx.createRadialGradient(rx + 42, ry + 28, 6, rx + 42, ry + 28, 52);
      sg.addColorStop(0, `rgb(${g + 12}, ${g + 14}, ${g + 6})`);
      sg.addColorStop(1, `rgb(${g - 18}, ${g - 15}, ${g - 20})`);
      sCtx.fillStyle = sg;
      sCtx.beginPath();
      sCtx.roundRect(rx + 4, ry + 4, 80, 54, 10);
      sCtx.fill();

      // Surface pebble speckles
      for (let sp = 0; sp < 14; sp++) {
        const sx = rx + 10 + ((sp * 17 + col * 7) % 68);
        const sy = ry + 10 + ((sp * 13 + row * 11) % 42);
        sCtx.fillStyle = sp % 2 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(20,24,20,0.16)';
        sCtx.fillRect(sx, sy, 2, 2);
      }

      sbCtx.fillStyle = `rgb(${150 + ((row * 13 + col * 7) % 55)}, ${150 + ((row * 13 + col * 7) % 55)}, ${150 + ((row * 13 + col * 7) % 55)})`;
      sbCtx.beginPath();
      sbCtx.roundRect(rx + 4, ry + 4, 80, 54, 10);
      sbCtx.fill();

      // Mossy corner patina
      if ((row + col) % 2 === 0) {
        sCtx.fillStyle = 'rgba(78, 114, 66, 0.36)';
        sCtx.beginPath();
        sCtx.arc(rx + 14, ry + 14, 14, 0, Math.PI * 2);
        sCtx.fill();
      }
    }
  }
  const stoneMap = configureTexture(sC, true, aniso, 2.2, 2.2);
  const stoneBump = configureTexture(sbC, false, aniso, 2.2, 2.2);

  // 4. Shoji Glowing Paper Lattice (higher detail kumiko grid)
  const [shC, shCtx] = makeCanvas(512, 512);
  const glowGrad = shCtx.createRadialGradient(256, 300, 30, 256, 256, 360);
  glowGrad.addColorStop(0, '#fff4de');
  glowGrad.addColorStop(0.55, '#ffd8a0');
  glowGrad.addColorStop(1, '#e8a662');
  shCtx.fillStyle = glowGrad;
  shCtx.fillRect(0, 0, 512, 512);
  // Subtle rice paper fibers
  for (let i = 0; i < 220; i++) {
    const fx = (i * 89.3) % 512;
    const fy = (i * 131.7) % 512;
    shCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(180,120,70,0.08)';
    shCtx.fillRect(fx, fy, 12, 1);
  }
  shCtx.fillStyle = '#3f2618';
  for (let i = 0; i <= 4; i++) {
    shCtx.fillRect(i * 128 - 5, 0, 10, 512);
  }
  for (let j = 0; j <= 6; j++) {
    shCtx.fillRect(0, j * (512 / 6) - 4, 512, 8);
  }
  shCtx.lineWidth = 22;
  shCtx.strokeStyle = '#2d1a0f';
  shCtx.strokeRect(0, 0, 512, 512);
  const shojiMap = configureTexture(shC, true, aniso, 1, 1);

  // 5. 512px Rich Painterly Mossy Earth + Fallen Sakura/Maple Petals
  const [gC, gCtx] = makeCanvas(512, 512);
  gCtx.fillStyle = '#4e6643';
  gCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1100; i++) {
    const px = (i * 197.3) % 512;
    const py = (i * 313.7) % 512;
    const rad = 5 + (i % 24);
    const pick = i % 6;
    if (pick === 0) gCtx.fillStyle = 'rgba(104, 138, 82, 0.26)';
    else if (pick === 1) gCtx.fillStyle = 'rgba(56, 78, 48, 0.30)';
    else if (pick === 2) gCtx.fillStyle = 'rgba(116, 118, 78, 0.16)';
    else if (pick === 3) gCtx.fillStyle = 'rgba(78, 62, 48, 0.14)';
    else if (pick === 4) gCtx.fillStyle = 'rgba(244, 178, 194, 0.12)'; // subtle scattered sakura blush
    else gCtx.fillStyle = 'rgba(218, 124, 62, 0.08)'; // subtle fallen autumn maple
    gCtx.beginPath();
    gCtx.arc(px, py, rad, 0, Math.PI * 2);
    gCtx.fill();
  }
  const groundMap = configureTexture(gC, true, aniso, 9, 9);

  // 6. Radial Soft Contact Shadow Disc
  const [csC, csCtx] = makeCanvas(128, 128);
  const radGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  radGrad.addColorStop(0, 'rgba(14, 18, 12, 0.62)');
  radGrad.addColorStop(0.55, 'rgba(14, 18, 12, 0.26)');
  radGrad.addColorStop(1, 'rgba(14, 18, 12, 0.0)');
  csCtx.fillStyle = radGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(csC);
  contactShadowMap.needsUpdate = true;

  // 7. Additive Soft Golden Lantern Glow Halo Sprite
  const [lhC, lhCtx] = makeCanvas(128, 128);
  const lGrad = lhCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  lGrad.addColorStop(0, 'rgba(255, 224, 165, 0.92)');
  lGrad.addColorStop(0.28, 'rgba(255, 174, 86, 0.48)');
  lGrad.addColorStop(0.65, 'rgba(255, 140, 64, 0.12)');
  lGrad.addColorStop(1, 'rgba(255, 140, 64, 0.0)');
  lhCtx.fillStyle = lGrad;
  lhCtx.fillRect(0, 0, 128, 128);
  const lanternHaloMap = new THREE.CanvasTexture(lhC);
  lanternHaloMap.colorSpace = THREE.SRGBColorSpace;
  lanternHaloMap.needsUpdate = true;

  return {
    woodMap,
    woodBump,
    woodRoughness,
    roofMap,
    roofBump,
    roofRoughness,
    stoneMap,
    stoneBump,
    shojiMap,
    groundMap,
    contactShadowMap,
    lanternHaloMap,
    dispose: () => {
      woodMap.dispose();
      woodBump.dispose();
      woodRoughness.dispose();
      roofMap.dispose();
      roofBump.dispose();
      roofRoughness.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
      shojiMap.dispose();
      groundMap.dispose();
      contactShadowMap.dispose();
      lanternHaloMap.dispose();
    },
  };
}
