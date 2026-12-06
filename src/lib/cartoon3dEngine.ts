import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  CartoonAction,
  CartoonBackgroundType,
  CartoonCharacterSpec,
  CartoonExpression,
  CartoonSceneSpec,
  CartoonStoryProject,
  CartoonTimeOfDay,
  CartoonWeatherType,
} from '../shared/types.ts';
import {
  buildProjectTimeline,
  computeMouthAperture,
  findSceneAtTime,
  getCartoonCanvasDimensions,
  renderCartoonFrameAtTime,
} from './cartoonEngine.ts';

// Module-level zero-GC scratch objects
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

export interface Cartoon3dDiagnostics {
  webglReady: boolean;
  isSoftwareWebGL: boolean;
  rendererLabel: string;
  fallbackTo2d: boolean;
  notice?: string;
}

export function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): {
  isSoftware: boolean;
  rendererLabel: string;
} {
  if (!gl) return { isSoftware: true, rendererLabel: 'none' };
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const label = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftware = /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(
      label
    );
    return { isSoftware, rendererLabel: label || 'WebGL' };
  } catch {
    return { isSoftware: false, rendererLabel: 'WebGL' };
  }
}

let SOFTWARE_SHADING_MODE = false;

function makeMaterial(
  color: string | number,
  roughness = 0.52,
  metalness = 0.08,
  emissive?: string | number,
  emissiveIntensity = 0,
  extra?: Partial<THREE.MeshStandardMaterialParameters>
): THREE.MeshStandardMaterial | THREE.MeshPhongMaterial {
  if (SOFTWARE_SHADING_MODE) {
    const shininess = Math.max(8, Math.round((1 - roughness) * 85));
    const specular =
      metalness >= 0.45 ? 0xfef08a : metalness >= 0.15 ? 0x94a3b8 : 0x334155;
    return new THREE.MeshPhongMaterial({
      color,
      shininess,
      specular,
      ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
      ...(extra?.map ? { map: extra.map } : {}),
      ...(extra?.side !== undefined ? { side: extra.side } : {}),
      ...(extra?.transparent !== undefined ? { transparent: extra.transparent } : {}),
      ...(extra?.opacity !== undefined ? { opacity: extra.opacity } : {}),
      ...(extra?.polygonOffset !== undefined ? { polygonOffset: extra.polygonOffset } : {}),
      ...(extra?.polygonOffsetFactor !== undefined
        ? { polygonOffsetFactor: extra.polygonOffsetFactor }
        : {}),
      ...(extra?.polygonOffsetUnits !== undefined
        ? { polygonOffsetUnits: extra.polygonOffsetUnits }
        : {}),
      ...(extra?.depthWrite !== undefined ? { depthWrite: extra.depthWrite } : {}),
    });
  }
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
    ...extra,
  });
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

// ============================================================================
// PROCEDURAL PBR TEXTURE CACHE (ZERO EXTERNAL ASSETS, SRGBColorSpace)
// ============================================================================

const TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

function getCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const fullKey = `${key}|${repeatX}x${repeatY}`;
  const existing = TEXTURE_CACHE.get(fullKey);
  if (existing) return existing;

  const cvs = document.createElement('canvas');
  cvs.width = width;
  cvs.height = height;
  const ctx = cvs.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  TEXTURE_CACHE.set(fullKey, tex);
  return tex;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  return getCachedCanvasTexture('contact_shadow', 128, 128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.52)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.24)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
}

function getCobblestoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    'cobblestone_street',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const cols = 6;
      const cellH = h / rows;
      const cellW = w / cols;
      const stoneShades = ['#64748b', '#78716c', '#57534e', '#94a3b8', '#6b7280'];
      for (let r = 0; r < rows; r++) {
        const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
        for (let c = -1; c <= cols; c++) {
          const sx = c * cellW + offsetX + 2;
          const sy = r * cellH + 2;
          ctx.fillStyle = stoneShades[(r * 5 + c * 3 + 12) % stoneShades.length];
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(sx, sy, cellW - 4, cellH - 4, 6);
          } else {
            ctx.rect(sx, sy, cellW - 4, cellH - 4);
          }
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(sx + 3, sy + 2, cellW - 10, 3);
        }
      }
    },
    8,
    3,
    maxAnisotropy
  );
}

function getRoyalMarbleTexture(isDarbar: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    isDarbar ? 'royal_marble_darbar' : 'court_marble',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isDarbar ? '#fef3c7' : '#f1f5f9';
      ctx.fillRect(0, 0, w, h);
      const tile = w / 4;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const alt = (x + y) % 2 === 0;
          ctx.fillStyle = isDarbar
            ? alt
              ? '#fde68a'
              : '#fffbeb'
            : alt
            ? '#e2e8f0'
            : '#f8fafc';
          ctx.fillRect(x * tile + 1, y * tile + 1, tile - 2, tile - 2);
          ctx.strokeStyle = isDarbar ? 'rgba(180, 83, 9, 0.25)' : 'rgba(100, 116, 139, 0.22)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x * tile + 6, y * tile + 10);
          ctx.quadraticCurveTo(x * tile + tile * 0.5, y * tile + tile * 0.6, x * tile + tile - 8, y * tile + tile - 6);
          ctx.stroke();
        }
      }
    },
    6,
    6,
    maxAnisotropy
  );
}

function getRoyalCarpetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    'royal_carpet',
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 12;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.lineWidth = 3;
      ctx.strokeRect(28, 28, w - 56, h - 56);
      ctx.fillStyle = '#d97706';
      for (let y = 64; y < h - 40; y += 96) {
        ctx.beginPath();
        ctx.moveTo(w / 2, y - 26);
        ctx.lineTo(w / 2 + 26, y);
        ctx.lineTo(w / 2, y + 26);
        ctx.lineTo(w / 2 - 26, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(w / 2, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d97706';
      }
    },
    1,
    2,
    maxAnisotropy
  );
}

function getMeadowGrassTexture(isNight: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    isNight ? 'meadow_night_v2' : 'meadow_day_v2',
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = isNight ? '#064e3b' : '#16a34a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const x = (i * 83) % w;
        const y = (i * 151) % h;
        ctx.fillStyle =
          i % 7 === 0
            ? isNight
              ? 'rgba(6, 95, 70, 0.55)'
              : 'rgba(74, 222, 128, 0.45)'
            : i % 5 === 0
            ? isNight
              ? 'rgba(4, 120, 87, 0.5)'
              : 'rgba(21, 128, 61, 0.42)'
            : isNight
            ? 'rgba(2, 44, 34, 0.4)'
            : 'rgba(34, 197, 94, 0.42)';
        ctx.fillRect(x, y, 2, 5);
      }
      if (!isNight) {
        const petals = ['rgba(253, 224, 71, 0.75)', 'rgba(244, 114, 182, 0.75)', 'rgba(255, 255, 255, 0.7)'];
        for (let f = 0; f < 14; f++) {
          ctx.fillStyle = petals[f % petals.length];
          ctx.beginPath();
          ctx.arc((f * 61 + 29) % w, (f * 107 + 31) % h, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    5,
    5,
    maxAnisotropy
  );
}

function getFabricTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  return getCachedCanvasTexture(`fabric_${baseHex}_${accentHex}`, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, h - 14, w, 6);
  });
}

function getAwningTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
  return getCachedCanvasTexture(`awning_${stripeA}_${stripeB}`, 128, 64, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
      ctx.fillRect(i * sw, 0, sw + 0.5, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

function getShopSignTexture(label: string, bg: string, fg: string): THREE.CanvasTexture {
  return getCachedCanvasTexture(`sign_${label}_${bg}`, 256, 96, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.font = 'bold 28px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 2);
  });
}

function getSkyGradientTexture(topHex: string, midHex: string, horizonHex: string): THREE.CanvasTexture {
  return getCachedCanvasTexture(`sky_${topHex}_${midHex}_${horizonHex}`, 64, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, topHex);
    grad.addColorStop(0.55, midHex);
    grad.addColorStop(1, horizonHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeBlackboardTexture(text: string): THREE.CanvasTexture {
  return getCachedCanvasTexture(`board_${text.slice(0, 24)}`, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(28, 28, w - 56, h - 56);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = '#dcfce7';
    ctx.font = 'bold 28px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text.slice(0, 26) || 'ZENVORA SCHOOL', 256, 108);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('A · B · C · ક · ખ · ગ · 1 · 2 · 3', 256, 165);
  });
}

function getRiverWaterTexture(isNight: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    isNight ? 'river_water_night' : 'river_water_day',
    256,
    128,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, isNight ? '#0c4a6e' : '#0284c7');
      grad.addColorStop(0.5, isNight ? '#0369a1' : '#38bdf8');
      grad.addColorStop(1, isNight ? '#0c4a6e' : '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 16; i++) {
        const y = 8 + ((i * 19) % (h - 16));
        const x = (i * 37) % w;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(186,230,253,0.3)';
        ctx.lineWidth = i % 3 === 0 ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x - 36, y);
        ctx.quadraticCurveTo(x, y + (i % 2 === 0 ? 5 : -5), x + 36, y);
        ctx.stroke();
      }
    },
    5,
    1,
    maxAnisotropy
  );
}

function getDirtPathTexture(isNight: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    isNight ? 'dirt_path_night' : 'dirt_path_day',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isNight ? '#78350f' : '#d97706';
      ctx.fillRect(0, 0, w, h);
      const tones = isNight
        ? ['#451a03', '#92400e', '#57534e']
        : ['#b45309', '#f59e0b', '#fcd34d', '#92400e'];
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = tones[i % tones.length];
        ctx.beginPath();
        ctx.arc((i * 53) % w, (i * 97) % h, 1.5 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
    },
    4,
    2,
    maxAnisotropy
  );
}

function getMudWallTexture(
  wallHex: string,
  trimHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    `mud_wall_${wallHex}_${trimHex}`,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, w, h);
      // Warm clay lower wainscoting band
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(0, h - 54, w, 54);
      // Folk triangular trim motif along wall border
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, h - 60, w, 6);
      const step = 24;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, h - 60);
        ctx.lineTo(x + step / 2, h - 78);
        ctx.lineTo(x + step, h - 60);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + step / 2, h - 30, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    1,
    1,
    maxAnisotropy
  );
}

function getThatchRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return getCachedCanvasTexture(
    'thatch_roof',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, 0, w, h);
      const straw = ['#d97706', '#f59e0b', '#92400e', '#78350f'];
      for (let x = 0; x < w; x += 5) {
        ctx.fillStyle = straw[(x / 5) % straw.length];
        ctx.fillRect(x, 0, 3, h);
      }
      ctx.fillStyle = 'rgba(69, 26, 3, 0.25)';
      for (let y = 32; y < h; y += 44) {
        ctx.fillRect(0, y, w, 5);
      }
    },
    3,
    2,
    maxAnisotropy
  );
}

// ============================================================================
// PROCEDURAL THREE.JS ANIMATION CLIPS (AnimationClip + AnimationMixer)
// ============================================================================

const CLIP_CACHE = new Map<CartoonAction, THREE.AnimationClip>();

function getActionClip(action: CartoonAction): THREE.AnimationClip {
  const cached = CLIP_CACHE.get(action);
  if (cached) return cached;

  const tracks: THREE.KeyframeTrack[] = [];

  if (action === 'walk') {
    const t = [0, 0.25, 0.5, 0.75, 1.0];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.84, 0.895, 0.84, 0.895, 0.84]),
      new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', t, [0.58, 0, -0.58, 0, 0.58]),
      new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', t, [-0.58, 0, 0.58, 0, -0.58]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[x]', t, [-0.48, 0, 0.48, 0, -0.48]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[x]', t, [0.48, 0, -0.48, 0, 0.48]),
      new THREE.NumberKeyframeTrack('torso.rotation[x]', t, [0.06, 0.02, 0.06, 0.02, 0.06]),
      new THREE.NumberKeyframeTrack('head.rotation[y]', t, [-0.07, 0, 0.07, 0, -0.07])
    );
  } else if (action === 'run') {
    const t = [0, 0.14, 0.28, 0.42, 0.56];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.82, 0.95, 0.82, 0.95, 0.82]),
      new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', t, [0.95, 0, -0.95, 0, 0.95]),
      new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', t, [-0.95, 0, 0.95, 0, -0.95]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[x]', t, [-0.95, 0, 0.95, 0, -0.95]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[x]', t, [0.95, 0, -0.95, 0, 0.95]),
      new THREE.NumberKeyframeTrack('torso.rotation[x]', t, [0.22, 0.17, 0.22, 0.17, 0.22])
    );
  } else if (action === 'sit') {
    const t = [0, 0.9, 1.8];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.54, 0.56, 0.54]),
      new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', t, [-1.35, -1.31, -1.35]),
      new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', t, [-1.35, -1.31, -1.35]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[x]', t, [-0.34, -0.48, -0.34]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[x]', t, [-0.34, -0.22, -0.34]),
      new THREE.NumberKeyframeTrack('torso.rotation[x]', t, [-0.04, 0.02, -0.04]),
      new THREE.NumberKeyframeTrack('head.rotation[y]', t, [-0.09, 0.09, -0.09])
    );
  } else if (action === 'jump') {
    const t = [0, 0.22, 0.55, 0.88, 1.1];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.78, 0.84, 1.48, 0.84, 0.78]),
      new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', t, [0.15, 0, -0.45, 0, 0.15]),
      new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', t, [0.15, 0, 0.35, 0, 0.15]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[z]', t, [0.18, 0.4, 2.3, 0.4, 0.18]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[z]', t, [-0.18, -0.4, -2.3, -0.4, -0.18])
    );
  } else if (action === 'dance') {
    const t = [0, 0.25, 0.5, 0.75, 1.0];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.84, 0.99, 0.84, 0.99, 0.84]),
      new THREE.NumberKeyframeTrack('torso.rotation[z]', t, [-0.16, 0, 0.16, 0, -0.16]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[z]', t, [0.9, 2.1, 1.2, 2.2, 0.9]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[z]', t, [-2.1, -0.9, -2.2, -1.1, -2.1]),
      new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', t, [0.32, -0.15, -0.32, 0.15, 0.32]),
      new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', t, [-0.32, 0.15, 0.32, -0.15, -0.32]),
      new THREE.NumberKeyframeTrack('head.rotation[z]', t, [0.1, -0.05, -0.1, 0.05, 0.1])
    );
  } else if (action === 'wave') {
    const t = [0, 0.3, 0.6, 0.9, 1.2];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.84, 0.87, 0.84, 0.87, 0.84]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[z]', t, [-2.25, -2.75, -2.1, -2.75, -2.25]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[x]', t, [-0.25, -0.25, -0.25, -0.25, -0.25]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[z]', t, [0.22, 0.28, 0.22, 0.28, 0.22]),
      new THREE.NumberKeyframeTrack('head.rotation[z]', t, [0.06, -0.06, 0.06, -0.06, 0.06])
    );
  } else if (action === 'talk') {
    const t = [0, 0.35, 0.7, 1.05, 1.4];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.84, 0.875, 0.84, 0.865, 0.84]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[x]', t, [-0.45, -0.88, -0.35, -0.82, -0.45]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[x]', t, [-0.65, -0.32, -0.96, -0.4, -0.65]),
      new THREE.NumberKeyframeTrack('torso.rotation[y]', t, [-0.08, 0.09, -0.06, 0.08, -0.08]),
      new THREE.NumberKeyframeTrack('head.rotation[x]', t, [-0.04, 0.07, -0.03, 0.06, -0.04])
    );
  } else {
    const t = [0, 1.0, 2.0];
    tracks.push(
      new THREE.NumberKeyframeTrack('pelvis.position[y]', t, [0.84, 0.868, 0.84]),
      new THREE.NumberKeyframeTrack('leftArm.rotation[z]', t, [0.16, 0.22, 0.16]),
      new THREE.NumberKeyframeTrack('rightArm.rotation[z]', t, [-0.16, -0.22, -0.16]),
      new THREE.NumberKeyframeTrack('head.rotation[y]', t, [-0.05, 0.05, -0.05])
    );
  }

  const duration = tracks[0]?.times[tracks[0].times.length - 1] ?? 1.5;
  const clip = new THREE.AnimationClip(`clip_${action}`, duration, tracks);
  CLIP_CACHE.set(action, clip);
  return clip;
}

// ============================================================================
// ARTICULATED PIXAR-STYLE PROCEDURAL 3D CARTOON CHARACTERS (14+ PARTS)
// ============================================================================

interface CharacterRigInstance {
  spec: CartoonCharacterSpec;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<CartoonAction, THREE.AnimationAction>;
  activeAction: CartoonAction;
  headPivot: THREE.Group;
  jawGroup: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  stoolProp: THREE.Group;
  speakerHalo: THREE.Mesh;
  trunkPivot?: THREE.Group;
  tailPivot?: THREE.Group;
  earLeftPivot?: THREE.Group;
  earRightPivot?: THREE.Group;
  wingLeftPivot?: THREE.Group;
  wingRightPivot?: THREE.Group;
  lowerBeakPivot?: THREE.Group;
  currentFacingYaw: number;
  hasPosedOnce: boolean;
}

function deriveIrisColor(spec: CartoonCharacterSpec): string {
  if (spec.species === 'robot') return '#22d3ee';
  const sum = spec.name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const irises = ['#0284c7', '#15803d', '#92400e', '#4f46e5', '#b45309'];
  return irises[sum % irises.length];
}

function buildCartoonCharacterRig(spec: CartoonCharacterSpec): CharacterRigInstance {
  const root = new THREE.Group();
  root.name = `char_${spec.id}`;

  const scaleVal = Math.max(0.75, Math.min(1.3, spec.scale || 1));
  const rigBody = new THREE.Group();
  rigBody.scale.setScalar(scaleVal);
  root.add(rigBody);

  const buildX =
    spec.bodyBuild === 'broad'
      ? 1.2
      : spec.bodyBuild === 'slim'
      ? 0.86
      : spec.bodyBuild === 'compact'
      ? 0.94
      : 1.0;

  // Grounded radial contact shadow so every character feels planted on the floor
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  rigBody.add(contactShadow);

  // Ornate Cushion Stool (visible when sitting)
  const stoolProp = new THREE.Group();
  const stoolCushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.42, 0.13, 20),
    makeMaterial('#991b1b', 0.65, 0.05)
  );
  stoolCushion.position.y = 0.51;
  stoolCushion.castShadow = true;
  const stoolTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.035, 8, 24),
    makeMaterial('#fbbf24', 0.28, 0.72)
  );
  stoolTrim.rotation.x = Math.PI / 2;
  stoolTrim.position.y = 0.46;
  const stoolBase = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.38, 0),
        new THREE.Vector2(0.26, 0.2),
        new THREE.Vector2(0.32, 0.44),
        new THREE.Vector2(0.01, 0.44),
      ],
      18
    ),
    makeMaterial('#78350f', 0.5, 0.12)
  );
  stoolProp.add(stoolCushion, stoolTrim, stoolBase);
  stoolProp.visible = false;
  rigBody.add(stoolProp);

  // Speaker highlight ring
  const speakerHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.68, 36),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  speakerHalo.rotation.x = -Math.PI / 2;
  speakerHalo.position.y = 0.022;
  speakerHalo.visible = false;
  rigBody.add(speakerHalo);

  // Pelvis pivot
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 0.84, 0);
  rigBody.add(pelvis);

  const isAnimalOrBird = spec.species !== 'human' && spec.species !== 'robot';
  const fabricTex = getFabricTexture(spec.shirtColor, spec.accentColor);
  const pantsMat = makeMaterial(
    spec.species === 'human' ? spec.pantsColor : spec.shirtColor,
    isAnimalOrBird ? 0.72 : 0.62,
    spec.species === 'robot' ? 0.52 : 0.04
  );
  const shoeMat = makeMaterial(
    spec.species === 'human' ? '#1e293b' : spec.species === 'deer' ? '#451a03' : spec.accentColor,
    0.42,
    0.16
  );
  const soleMat = makeMaterial(
    isAnimalOrBird ? spec.shirtColor : '#f8fafc',
    0.65,
    0.05
  );
  const shirtMat = isAnimalOrBird
    ? makeMaterial(spec.shirtColor, 0.72, 0.03)
    : makeMaterial(
        '#ffffff',
        spec.species === 'robot' ? 0.3 : 0.6,
        spec.species === 'robot' ? 0.56 : 0.06,
        undefined,
        0,
        { map: fabricTex }
      );
  const skinMat = makeMaterial(
    spec.skinTone,
    spec.species === 'robot' ? 0.25 : 0.48,
    spec.species === 'robot' ? 0.62 : 0.02
  );
  const hairMat = makeMaterial(spec.hairColor, 0.68, 0.04);
  const accentMat = makeMaterial(spec.accentColor, 0.34, 0.28);
  const goldMat = makeMaterial('#fbbf24', 0.22, 0.82);

  // Seamless Pelvis Hip Bridge + Sculpted Legs & Rounded Shoes
  const hipBlock = new THREE.Mesh(
    new THREE.SphereGeometry(0.275 * buildX, 14, 12),
    pantsMat
  );
  hipBlock.scale.set(1.0, 0.56, 0.72);
  hipBlock.position.set(0, 0.02, 0);
  hipBlock.castShadow = true;
  pelvis.add(hipBlock);

  const makeLeg = (name: string, xPos: number) => {
    const legPivot = new THREE.Group();
    legPivot.name = name;
    legPivot.position.set(xPos, 0, 0);

    const legLimb = new THREE.Mesh(new THREE.CapsuleGeometry(0.118, 0.54, 8, 14), pantsMat);
    legLimb.position.y = -0.3;
    legLimb.castShadow = true;
    legPivot.add(legLimb);

    if (!isAnimalOrBird) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.116, 0.07, 14), accentMat);
      cuff.position.y = -0.63;
      legPivot.add(cuff);
    }

    // Sculpted sneaker / mojari / paw / hoof
    const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 6, 12), soleMat);
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(1.05, 1.0, 0.48);
    sole.position.set(0, -0.785, 0.06);
    const shoeUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.105, 0.14, 6, 12),
      spec.species === 'bird' ? makeMaterial('#f59e0b', 0.42, 0.08) : shoeMat
    );
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(1.0, 1.0, 0.72);
    shoeUpper.position.set(0, -0.74, 0.05);
    shoeUpper.castShadow = true;
    legPivot.add(sole, shoeUpper);

    return legPivot;
  };
  pelvis.add(makeLeg('leftLeg', -0.175 * buildX));
  pelvis.add(makeLeg('rightLeg', 0.175 * buildX));

  // Sculpted Layered Torso + Outfit / Fur Details
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.06, 0);
  pelvis.add(torso);

  if (spec.species === 'robot') {
    const torsoCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.68 * buildX, 0.72, 0.44),
      shirtMat
    );
    torsoCore.position.y = 0.38;
    torsoCore.castShadow = true;
    torso.add(torsoCore);

    const chestPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.52 * buildX, 0.44, 0.08),
      accentMat
    );
    chestPlate.position.set(0, 0.44, 0.23);
    const reactor = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 16),
      makeMaterial('#38bdf8', 0.15, 0.4, '#38bdf8', 0.95)
    );
    reactor.position.set(0, 0.44, 0.27);
    torso.add(chestPlate, reactor);
  } else {
    // Organic sculpted silhouette using LatheGeometry
    const torsoPoints = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.32 * buildX, 0.02),
      new THREE.Vector2(0.27 * buildX, 0.28),
      new THREE.Vector2(0.3 * buildX, 0.56),
      new THREE.Vector2(0.22 * buildX, 0.74),
      new THREE.Vector2(0.01, 0.76),
    ];
    const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPoints, 20), shirtMat);
    bodyMesh.scale.z = 0.78;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    torso.add(bodyMesh);

    if (spec.species === 'human') {
      // Belt / Waist Sash with Gold Buckle
      const belt = new THREE.Mesh(
        new THREE.TorusGeometry(0.27 * buildX, 0.038, 10, 24),
        makeMaterial('#1e293b', 0.42, 0.2)
      );
      belt.rotation.x = Math.PI / 2;
      belt.scale.y = 0.8;
      belt.position.y = 0.22;
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.05), goldMat);
      buckle.position.set(0, 0.22, 0.225);
      torso.add(belt, buckle);

      // Jacket collar + front placket + gold buttons
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.17 * buildX, 0.042, 8, 20),
        accentMat
      );
      collar.rotation.x = Math.PI / 2 - 0.18;
      collar.position.set(0, 0.72, 0.02);
      torso.add(collar);

      // Traditional Fitted Sari Pallu / Dupatta drape for female Indian villagers & characters
      const hasFemaleSari = spec.voiceGender === 'female' && spec.hairStyle !== 'crown';

      const placket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.04), accentMat);
      placket.position.set(0, 0.46, 0.215);
      if (!hasFemaleSari) {
        torso.add(placket);
        [0.58, 0.46, 0.34].forEach((by) => {
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), goldMat);
          btn.position.set(0, by, 0.238);
          torso.add(btn);
        });
      }

      if (hasFemaleSari) {
        const sash = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.66, 10),
          accentMat
        );
        sash.scale.set(1.35, 1.0, 0.36);
        sash.position.set(0.0, 0.46, 0.205);
        sash.rotation.z = -0.58;
        torso.add(sash);
      }

      if (spec.hairStyle === 'crown' || spec.accessory === 'crown') {
        const cape = new THREE.Mesh(
          new THREE.ConeGeometry(0.46 * buildX, 0.96, 16, 1, true, Math.PI * 0.72, Math.PI * 0.56),
          makeMaterial('#991b1b', 0.72, 0.05, undefined, 0, { side: THREE.DoubleSide })
        );
        cape.position.set(0, 0.28, -0.06);
        cape.castShadow = true;
        torso.add(cape);
      }

      if (/student|school|kid|backpack/i.test(spec.role) && spec.hairStyle !== 'crown') {
        const pack = new THREE.Mesh(
          new THREE.BoxGeometry(0.4 * buildX, 0.46, 0.2),
          accentMat
        );
        pack.position.set(0, 0.42, -0.25);
        pack.castShadow = true;
        const pocket = new THREE.Mesh(
          new THREE.BoxGeometry(0.26 * buildX, 0.18, 0.08),
          goldMat
        );
        pocket.position.set(0, 0.32, -0.35);
        torso.add(pack, pocket);
      }
    } else {
      // Soft Cream/Gold Chest & Belly Patch for 3D Animals & Birds
      const bellyMat =
        spec.species === 'monkey'
          ? makeMaterial('#fde68a', 0.72, 0.02)
          : spec.species === 'deer'
          ? makeMaterial('#fef3c7', 0.72, 0.02)
          : spec.species === 'bird'
          ? accentMat
          : makeMaterial('#fef3c7', 0.75, 0.02);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22 * buildX, 14, 12), bellyMat);
      belly.scale.set(0.84, 1.12, 0.52);
      belly.position.set(0, 0.39, 0.195);
      torso.add(belly);

      // Dappled Fawn Spots for Deer
      if (spec.species === 'deer') {
        const spotMat = makeMaterial('#fef3c7', 0.75, 0.02);
        [
          [-0.22 * buildX, 0.5, -0.08],
          [0.22 * buildX, 0.46, -0.1],
          [-0.18 * buildX, 0.32, -0.16],
          [0.19 * buildX, 0.34, -0.15],
          [-0.12 * buildX, 0.45, -0.21],
          [0.14 * buildX, 0.54, -0.19],
        ].forEach(([sx, sy, sz]) => {
          const spot = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), spotMat);
          spot.scale.set(0.9, 0.9, 0.45);
          spot.position.set(sx, sy, sz);
          torso.add(spot);
        });
      }
    }

    if (spec.accessory === 'scarf' && !(spec.species === 'human' && spec.voiceGender === 'female')) {
      const scarfRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.22 * buildX, 0.062, 10, 22),
        accentMat
      );
      scarfRing.rotation.x = Math.PI / 2;
      scarfRing.position.y = 0.72;
      const scarfTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 6, 8), accentMat);
      scarfTail.position.set(0.11 * buildX, 0.55, 0.22);
      scarfTail.rotation.z = -0.18;
      torso.add(scarfRing, scarfTail);
    } else if (spec.accessory === 'badge') {
      const starBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), goldMat);
      starBadge.scale.z = 0.35;
      starBadge.position.set(0.13 * buildX, 0.54, 0.23);
      torso.add(starBadge);
    }
  }

  // Articulated Wings (bird) or Tail (monkey/deer/lion/elephant/dog)
  let wingLeftPivot: THREE.Group | undefined;
  let wingRightPivot: THREE.Group | undefined;
  let tailPivot: THREE.Group | undefined;

  if (spec.species === 'bird') {
    const makeWing = (side: -1 | 1) => {
      const wPivot = new THREE.Group();
      wPivot.position.set(side * 0.29 * buildX, 0.54, -0.02);
      const wingPrimary = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), shirtMat);
      wingPrimary.scale.set(0.32, 1.45, 0.85);
      wingPrimary.position.set(side * 0.07, -0.18, 0);
      wingPrimary.rotation.z = side * 0.16;
      wingPrimary.castShadow = true;
      const wingTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), accentMat);
      wingTip.scale.set(0.28, 1.3, 0.65);
      wingTip.position.set(side * 0.11, -0.34, -0.04);
      wingTip.rotation.z = side * 0.22;
      wPivot.add(wingPrimary, wingTip);
      torso.add(wPivot);
      return wPivot;
    };
    wingLeftPivot = makeWing(-1);
    wingRightPivot = makeWing(1);

    // Fanned 3-Feather Tail
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.16, -0.24);
    [-0.28, 0, 0.28].forEach((ang, i) => {
      const feather = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.44, 8),
        i === 1 ? accentMat : shirtMat
      );
      feather.scale.set(1.0, 1.0, 0.32);
      feather.rotation.x = -Math.PI * 0.65;
      feather.rotation.z = ang;
      feather.position.set(Math.sin(ang) * 0.08, 0.06, -0.18);
      tailPivot!.add(feather);
    });
    torso.add(tailPivot);
  } else if (
    spec.species === 'monkey' ||
    spec.species === 'deer' ||
    spec.species === 'lion' ||
    spec.species === 'dog' ||
    spec.species === 'elephant'
  ) {
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.16, -0.25);
    if (spec.species === 'monkey') {
      const monkeyCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.12, -0.22),
        new THREE.Vector3(0.04, 0.42, -0.34),
        new THREE.Vector3(0, 0.62, -0.22),
        new THREE.Vector3(-0.04, 0.56, -0.14),
      ]);
      const mTail = new THREE.Mesh(
        new THREE.TubeGeometry(monkeyCurve, 16, 0.036, 8, false),
        shirtMat
      );
      const mTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), skinMat);
      mTip.position.set(-0.04, 0.56, -0.14);
      tailPivot.add(mTail, mTip);
    } else if (spec.species === 'deer') {
      const deerTail = new THREE.Mesh(
        new THREE.ConeGeometry(0.075, 0.22, 10),
        makeMaterial('#fef3c7', 0.72)
      );
      deerTail.rotation.x = -Math.PI * 0.35;
      deerTail.position.set(0, 0.08, -0.08);
      tailPivot.add(deerTail);
    } else {
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.1, -0.18),
        new THREE.Vector3(0, 0.26, -0.3),
      ]);
      const tailStick = new THREE.Mesh(
        new THREE.TubeGeometry(tailCurve, 10, 0.032, 8, false),
        skinMat
      );
      const tailTip = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 10, 10),
        spec.species === 'lion' ? hairMat : accentMat
      );
      tailTip.position.set(0, 0.26, -0.3);
      tailPivot.add(tailStick, tailTip);
    }
    torso.add(tailPivot);
  }

  // Articulated Sleeved Arms + Cuffs + Sculpted Hands + Optional Role Props (birds use wings instead)
  const makeArm = (name: string, xPos: number, isRightArm: boolean) => {
    const armPivot = new THREE.Group();
    armPivot.name = name;
    armPivot.position.set(xPos, 0.64, 0);
    if (spec.species === 'bird') {
      return armPivot;
    }

    const shoulderPuff = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), shirtMat);
    shoulderPuff.position.y = -0.04;
    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.09, 0.36, 8, 12),
      spec.species === 'human' || spec.species === 'monkey' || spec.species === 'deer'
        ? shirtMat
        : skinMat
    );
    sleeve.position.y = -0.24;
    sleeve.castShadow = true;
    armPivot.add(shoulderPuff, sleeve);

    if (!isAnimalOrBird) {
      const wristCuff = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 8, 16), accentMat);
      wristCuff.rotation.x = Math.PI / 2;
      wristCuff.position.y = -0.43;
      armPivot.add(wristCuff);
    }

    const handMat =
      spec.species === 'deer'
        ? makeMaterial('#451a03', 0.45, 0.08)
        : skinMat;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 12), handMat);
    hand.position.y = -0.52;
    hand.castShadow = true;
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.046, 4, 6), handMat);
    thumb.position.set(isRightArm ? -0.072 : 0.072, -0.5, 0.045);
    thumb.rotation.z = isRightArm ? 0.5 : -0.5;
    armPivot.add(hand, thumb);

    // Role hand props for rich storytelling silhouettes
    if (isRightArm && spec.species === 'human') {
      if (spec.hairStyle === 'wig') {
        // Judge's Wooden Gavel
        const handle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8),
          makeMaterial('#78350f', 0.55, 0.08)
        );
        handle.rotation.x = Math.PI / 2;
        handle.position.set(0, -0.53, 0.14);
        const mallet = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12),
          makeMaterial('#92400e', 0.45, 0.12)
        );
        mallet.rotation.z = Math.PI / 2;
        mallet.position.set(0, -0.53, 0.29);
        armPivot.add(handle, mallet);
      } else if (spec.hairStyle === 'crown' || spec.accessory === 'crown') {
        // Royal Golden Scepter
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.62, 10), goldMat);
        rod.position.set(0, -0.34, 0.12);
        rod.rotation.x = 0.2;
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.07, 12, 12),
          makeMaterial('#f43f5e', 0.18, 0.3, '#e11d48', 0.35)
        );
        orb.position.set(0, -0.02, 0.18);
        armPivot.add(rod, orb);
      } else if (spec.hairStyle === 'turban') {
        // Royal Scroll
        const scroll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.042, 0.042, 0.28, 12),
          makeMaterial('#fef3c7', 0.72, 0.02)
        );
        scroll.rotation.z = Math.PI / 2;
        scroll.position.set(0, -0.53, 0.1);
        const ribbon = new THREE.Mesh(
          new THREE.TorusGeometry(0.045, 0.012, 6, 14),
          makeMaterial('#dc2626', 0.5, 0.05)
        );
        ribbon.rotation.y = Math.PI / 2;
        ribbon.position.set(0, -0.53, 0.1);
        armPivot.add(scroll, ribbon);
      }
    }

    return armPivot;
  };
  torso.add(makeArm('leftArm', -0.39 * buildX, false));
  torso.add(makeArm('rightArm', 0.39 * buildX, true));

  // Sculpted Head + Ears + Cheek Blush + Nose + Layered Eyes + Jaw
  const headPivot = new THREE.Group();
  headPivot.name = 'head';
  headPivot.position.set(0, 0.81, 0);
  torso.add(headPivot);

  // Neck connector
  const neckMat = spec.species === 'monkey' || spec.species === 'deer' || spec.species === 'bird' ? shirtMat : skinMat;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 12), neckMat);
  neck.position.y = 0.04;
  headPivot.add(neck);

  const headRadius = spec.species === 'elephant' ? 0.39 : spec.species === 'lion' ? 0.37 : 0.35;
  const headBaseMat =
    spec.species === 'monkey' || spec.species === 'deer' || spec.species === 'bird'
      ? shirtMat
      : skinMat;
  const headMesh = new THREE.Mesh(
    spec.species === 'robot'
      ? new THREE.BoxGeometry(0.64, 0.58, 0.56)
      : new THREE.SphereGeometry(headRadius, 24, 20),
    headBaseMat
  );
  headMesh.position.y = 0.3;
  headMesh.scale.set(
    spec.species === 'deer' ? 0.94 : 1.02,
    0.96,
    spec.species === 'deer' ? 1.06 : 0.98
  );
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Side Ears + Nose + Cheek Blush + Bindi for warm animated appeal
  if (spec.species === 'human') {
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), skinMat);
      ear.scale.set(0.55, 1.1, 0.75);
      ear.position.set(side * (headRadius + 0.01), 0.29, -0.02);
      headPivot.add(ear);

      const blush = new THREE.Mesh(
        new THREE.SphereGeometry(0.064, 10, 10),
        makeMaterial('#fb7185', 0.75, 0)
      );
      blush.scale.set(1.15, 0.65, 0.28);
      blush.position.set(side * 0.18, 0.225, headRadius * 0.775);
      blush.rotation.y = side * 0.52;
      headPivot.add(blush);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), skinMat);
    nose.scale.set(0.95, 0.85, 1.25);
    nose.position.set(0, 0.26, headRadius * 0.95);
    headPivot.add(nose);

    if (spec.voiceGender === 'female' && spec.hairStyle !== 'cap') {
      const bindi = new THREE.Mesh(
        new THREE.SphereGeometry(0.021, 8, 8),
        makeMaterial('#dc2626', 0.35, 0.05)
      );
      bindi.scale.set(1.0, 1.0, 0.45);
      bindi.position.set(0, 0.39, headRadius * 0.94);
      headPivot.add(bindi);
    }
  }

  // Species cranial details
  let trunkPivot: THREE.Group | undefined;
  let earLeftPivot: THREE.Group | undefined;
  let earRightPivot: THREE.Group | undefined;
  let lowerBeakPivot: THREE.Group | undefined;

  if (spec.species === 'lion') {
    for (let m = 0; m < 12; m++) {
      const a = (m / 12) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), hairMat);
      tuft.position.set(Math.cos(a) * 0.36, 0.3 + Math.sin(a) * 0.36, -0.06);
      headPivot.add(tuft);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), makeMaterial('#fef3c7', 0.6));
    muzzle.scale.set(1.2, 0.85, 1.0);
    muzzle.position.set(0, 0.21, headRadius * 0.85);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), makeMaterial('#78350f', 0.35));
    nose.position.set(0, 0.26, headRadius * 1.02);
    headPivot.add(muzzle, nose);
  } else if (spec.species === 'elephant') {
    const earGeo = new THREE.SphereGeometry(0.28, 14, 12);
    earGeo.scale(0.28, 1.25, 0.95);
    [-1, 1].forEach((side) => {
      const ePivot = new THREE.Group();
      ePivot.position.set(side * 0.34, 0.3, -0.04);
      ePivot.rotation.y = -side * 0.35;
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(side * 0.08, 0, 0);
      const inner = new THREE.Mesh(earGeo, makeMaterial('#f9a8d4', 0.65));
      inner.scale.setScalar(0.72);
      inner.position.set(side * 0.07, 0, 0.03);
      ePivot.add(ear, inner);
      headPivot.add(ePivot);
      if (side === -1) earLeftPivot = ePivot;
      else earRightPivot = ePivot;
    });

    trunkPivot = new THREE.Group();
    trunkPivot.position.set(0, 0.22, 0.34);
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.14, 0.18),
      new THREE.Vector3(0, -0.22, 0.32),
      new THREE.Vector3(0, -0.12, 0.39),
    ]);
    const trunkTube = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 14, 0.065, 10, false), skinMat);
    trunkPivot.add(trunkTube);
    headPivot.add(trunkPivot);

    // Ivory tusks
    [-1, 1].forEach((side) => {
      const tusk = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.22, 10),
        makeMaterial('#fffbeb', 0.28, 0.08)
      );
      tusk.rotation.x = Math.PI * 0.42;
      tusk.position.set(side * 0.14, 0.14, 0.35);
      headPivot.add(tusk);
    });
  } else if (spec.species === 'monkey') {
    // Rounded Dual-Tone Monkey Ears + Tan Face Mask + Playful Snout + Top Curl
    const innerEarMat = makeMaterial('#fda4af', 0.68, 0.02);
    [-1, 1].forEach((side) => {
      const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), shirtMat);
      earOuter.scale.set(0.46, 1.0, 0.85);
      earOuter.position.set(side * (headRadius + 0.03), 0.32, -0.02);
      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), innerEarMat);
      earInner.scale.set(0.4, 0.9, 0.72);
      earInner.position.set(side * (headRadius + 0.035), 0.32, 0.005);
      headPivot.add(earOuter, earInner);
    });

    const faceMask = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 14), skinMat);
    faceMask.scale.set(1.06, 0.84, 0.48);
    faceMask.position.set(0, 0.3, 0.18);

    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), skinMat);
    muzzle.scale.set(1.25, 0.78, 0.92);
    muzzle.position.set(0, 0.2, 0.27);

    [-0.032, 0.032].forEach((nx) => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), hairMat);
      nostril.position.set(nx, 0.245, 0.39);
      headPivot.add(nostril);
    });

    const curlTuft = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 8), hairMat);
    curlTuft.position.set(0, 0.66, 0.02);
    curlTuft.rotation.z = -0.25;
    headPivot.add(faceMask, muzzle, curlTuft);
  } else if (spec.species === 'deer') {
    // Graceful Leaf Ears + Branched Antlers + Tapered Fawn Muzzle
    const innerEarMat = makeMaterial('#fda4af', 0.68, 0.02);
    const antlerMat = makeMaterial('#fef3c7', 0.36, 0.06);
    [-1, 1].forEach((side) => {
      const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.16, 6, 10), shirtMat);
      earOuter.scale.set(0.85, 1.0, 0.45);
      earOuter.position.set(side * 0.29, 0.48, -0.04);
      earOuter.rotation.z = -side * 0.72;
      const earInner = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.11, 4, 8), innerEarMat);
      earInner.scale.set(0.75, 1.0, 0.35);
      earInner.position.set(side * 0.29, 0.48, -0.015);
      earInner.rotation.z = -side * 0.72;

      // Branched 3D Antlers
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.38, 8), antlerMat);
      beam.position.set(side * 0.15, 0.74, 0.0);
      beam.rotation.z = -side * 0.28;
      const browTine = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.15, 8), antlerMat);
      browTine.position.set(side * 0.14, 0.68, 0.08);
      browTine.rotation.x = 0.75;
      const forkTine = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.17, 8), antlerMat);
      forkTine.position.set(side * 0.23, 0.85, -0.03);
      forkTine.rotation.z = -side * 0.72;
      headPivot.add(earOuter, earInner, beam, browTine, forkTine);
    });

    const muzzle = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 12),
      makeMaterial('#fef3c7', 0.6)
    );
    muzzle.scale.set(0.92, 0.74, 1.38);
    muzzle.position.set(0, 0.205, 0.31);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), makeMaterial('#0f172a', 0.16));
    nose.position.set(0, 0.245, 0.485);
    headPivot.add(muzzle, nose);
  } else if (spec.species === 'dog') {
    const earGeo = new THREE.CapsuleGeometry(0.085, 0.24, 6, 10);
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(earGeo, hairMat);
      ear.position.set(side * 0.33, 0.26, 0);
      ear.rotation.z = -side * 0.32;
      headPivot.add(ear);
    });
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), makeMaterial('#fef3c7', 0.58));
    snout.scale.set(1.1, 0.85, 1.22);
    snout.position.set(0, 0.21, 0.31);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), makeMaterial('#0f172a', 0.18));
    nose.position.set(0, 0.26, 0.45);
    headPivot.add(snout, nose);
  } else if (spec.species === 'bird') {
    const upperBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.24, 12),
      makeMaterial('#f59e0b', 0.32, 0.12)
    );
    upperBeak.rotation.x = Math.PI / 2 + 0.12;
    upperBeak.position.set(0, 0.26, 0.41);

    lowerBeakPivot = new THREE.Group();
    lowerBeakPivot.position.set(0, 0.22, 0.33);
    const lowerBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.062, 0.16, 10),
      makeMaterial('#d97706', 0.38, 0.1)
    );
    lowerBeak.rotation.x = Math.PI / 2 + 0.25;
    lowerBeak.position.set(0, -0.02, 0.06);
    lowerBeakPivot.add(lowerBeak);

    for (let f = -1; f <= 1; f++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 8), hairMat);
      feather.position.set(f * 0.07, 0.64, -0.02);
      feather.rotation.z = -f * 0.25;
      headPivot.add(feather);
    }
    headPivot.add(upperBeak, lowerBeakPivot);
  } else if (spec.species === 'robot') {
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.24, 0.08),
      makeMaterial('#0f172a', 0.14, 0.6)
    );
    visor.position.set(0, 0.33, 0.265);
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.24, 8),
      makeMaterial('#475569', 0.3, 0.8)
    );
    stick.position.set(0, 0.68, 0);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 12),
      makeMaterial(spec.accentColor, 0.18, 0.3, spec.accentColor, 1.0)
    );
    bulb.position.set(0, 0.81, 0);
    headPivot.add(visor, stick, bulb);
  }

  // Human Hair / Crown / Turban / Judge Wig
  if (spec.species === 'human') {
    if (spec.hairStyle === 'crown' || spec.accessory === 'crown') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.14, 20), goldMat);
      band.position.set(0, 0.6, 0);
      const velvetCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 16, 12),
        makeMaterial('#991b1b', 0.78, 0.02)
      );
      velvetCap.scale.y = 0.55;
      velvetCap.position.set(0, 0.62, 0);
      headPivot.add(band, velvetCap);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 8), goldMat);
        spike.position.set(Math.cos(a) * 0.24, 0.72, Math.sin(a) * 0.24);
        const jewel = new THREE.Mesh(
          new THREE.SphereGeometry(0.032, 8, 8),
          makeMaterial(i % 2 === 0 ? '#ef4444' : '#10b981', 0.15, 0.3, undefined, 0)
        );
        jewel.position.set(Math.cos(a) * 0.29, 0.6, Math.sin(a) * 0.29);
        headPivot.add(spike, jewel);
      }
    } else if (spec.hairStyle === 'turban') {
      const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.115, 12, 24), accentMat);
      wrap1.rotation.set(Math.PI / 2 - 0.12, 0.1, 0);
      wrap1.position.set(0, 0.54, 0);
      const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.105, 12, 24), goldMat);
      wrap2.rotation.set(Math.PI / 2 + 0.12, -0.1, 0);
      wrap2.position.set(0, 0.6, 0);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), accentMat);
      dome.scale.set(1, 0.62, 1);
      dome.position.set(0, 0.58, 0);
      const brooch = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.06, 0),
        makeMaterial('#f43f5e', 0.15, 0.3)
      );
      brooch.position.set(0.05, 0.64, 0.31);
      const kalgi = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 8), goldMat);
      kalgi.position.set(0.08, 0.8, 0.26);
      kalgi.rotation.z = -0.25;
      headPivot.add(wrap1, wrap2, dome, brooch, kalgi);
    } else if (spec.hairStyle === 'wig') {
      const wigMat = makeMaterial('#f1f5f9', 0.72, 0.02);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        wigMat
      );
      cap.position.set(0, 0.32, -0.02);
      headPivot.add(cap);
      [-1, 1].forEach((side) => {
        for (let r = 0; r < 3; r++) {
          const curl = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.045, 8, 14), wigMat);
          curl.position.set(side * 0.35, 0.34 - r * 0.1, -0.02);
          curl.rotation.y = Math.PI / 2;
          headPivot.add(curl);
        }
      });
    } else if (spec.hairStyle === 'cap') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.365, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
        accentMat
      );
      dome.position.set(0, 0.33, 0);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.04, 16, 1, false, -0.9, 1.8), accentMat);
      visor.position.set(0, 0.44, 0.16);
      const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), goldMat);
      emblem.position.set(0, 0.54, 0.34);
      headPivot.add(dome, visor, emblem);
    } else if (spec.hairStyle === 'spiky') {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        hairMat
      );
      cap.position.set(0, 0.32, -0.03);
      headPivot.add(cap);
      for (let i = -2; i <= 2; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 8), hairMat);
        spike.position.set(i * 0.11, 0.66 - Math.abs(i) * 0.03, 0.04);
        spike.rotation.z = -i * 0.22;
        headPivot.add(spike);
      }
    } else {
      // Short / Bob / Ponytail sculpted locks
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.365, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      cap.position.set(0, 0.32, -0.03);
      headPivot.add(cap);
      if (spec.hairStyle === 'ponytail') {
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 8, 14), accentMat);
        tie.position.set(0, 0.38, -0.35);
        const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.28, 8, 10), hairMat);
        pony.position.set(0, 0.31, -0.4);
        pony.rotation.x = 0.4;
        headPivot.add(tie, pony);
      }
    }
  }

  // Expressive Multi-Layer Eyes (Sclera + Colored Iris + Pupil + Specular Catchlight + Eyelid + Eyebrow)
  const eyeZ =
    spec.species === 'robot'
      ? 0.265
      : spec.species === 'deer'
      ? headRadius * 0.93
      : spec.species === 'monkey'
      ? headRadius * 0.87
      : headRadius * 0.79;
  const eyeY = 0.335;
  const eyeX = spec.species === 'bird' ? 0.145 : 0.126;

  const scleraMat = makeMaterial('#ffffff', 0.14, 0.04);
  const irisMat = makeMaterial(deriveIrisColor(spec), 0.18, 0.12);
  const pupilMat = makeMaterial('#0f172a', 0.08, 0.15);
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyelidMat =
    spec.species === 'robot'
      ? makeMaterial('#1e293b', 0.3, 0.5)
      : spec.species === 'deer' || spec.species === 'bird'
      ? shirtMat
      : skinMat;

  const makeEye = (side: -1 | 1) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 14), scleraMat);
    sclera.scale.set(1.0, 1.0, 0.72);
    sclera.position.set(side * eyeX, eyeY, eyeZ);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), irisMat);
    iris.scale.set(1.0, 1.0, 0.65);
    iris.position.set(side * eyeX, eyeY, eyeZ + 0.028);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 10), pupilMat);
    pupil.scale.set(1.0, 1.0, 0.65);
    pupil.position.set(side * eyeX, eyeY, eyeZ + 0.044);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), catchlightMat);
    catchlight.position.set(side * eyeX + 0.014, eyeY + 0.015, eyeZ + 0.056);

    const eyelid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.07), eyelidMat);
    eyelid.position.set(side * eyeX, eyeY + 0.05, eyeZ + 0.024);
    eyelid.scale.y = 0.05;

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.105, 4, 8), hairMat);
    brow.rotation.z = Math.PI / 2;
    brow.position.set(side * eyeX, eyeY + 0.105, eyeZ + 0.036);

    headPivot.add(sclera, iris, pupil, catchlight, eyelid, brow);
    return { eyelid, brow };
  };
  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Glasses / Mustache
  if (spec.accessory === 'glasses') {
    const frameMat = makeMaterial('#0f172a', 0.22, 0.72);
    const lRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 8, 20), frameMat);
    lRing.position.set(-eyeX, eyeY, eyeZ + 0.068);
    const rRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 8, 20), frameMat);
    rRing.position.set(eyeX, eyeY, eyeZ + 0.068);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.016, 0.018), frameMat);
    bridge.position.set(0, eyeY, eyeZ + 0.068);
    headPivot.add(lRing, rRing, bridge);
  }
  if (spec.accessory === 'mustache') {
    [-1, 1].forEach((side) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.085, 6, 8), hairMat);
      m.rotation.z = side * (Math.PI / 2 - 0.22);
      m.position.set(side * 0.07, 0.215, eyeZ + 0.052);
      headPivot.add(m);
    });
  }

  // Expressive Mouth + Teeth + Tongue for Lip-Sync (recessed flush into lower face)
  const jawGroup = new THREE.Group();
  const jawZ =
    spec.species === 'robot'
      ? 0.272
      : spec.species === 'monkey'
      ? 0.365
      : spec.species === 'deer'
      ? 0.375
      : spec.species === 'bird'
      ? 0.26
      : headRadius * 0.82;
  jawGroup.position.set(0, spec.species === 'deer' ? 0.15 : 0.162, jawZ);
  if (spec.species === 'bird') {
    jawGroup.visible = false;
  }
  const lipRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.01, 8, 18),
    makeMaterial('#be123c', 0.42, 0.02)
  );
  lipRim.scale.set(1.12, 0.54, 0.36);
  const mouthCavity = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 12, 10),
    makeMaterial('#7f1d1d', 0.45, 0)
  );
  mouthCavity.scale.set(1.08, 0.46, 0.34);
  const upperTeeth = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.018, 0.014),
    makeMaterial('#f8fafc', 0.2, 0.05)
  );
  upperTeeth.position.set(0, 0.016, 0.012);
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 10, 8),
    makeMaterial('#fb7185', 0.4, 0)
  );
  tongue.scale.set(1.0, 0.6, 0.45);
  tongue.position.set(0, -0.012, 0.008);
  jawGroup.add(lipRim, mouthCavity, upperTeeth, tongue);
  headPivot.add(jawGroup);

  // Bind AnimationMixer & clips
  const mixer = new THREE.AnimationMixer(rigBody);
  const actions = new Map<CartoonAction, THREE.AnimationAction>();
  (['idle', 'walk', 'run', 'sit', 'jump', 'dance', 'wave', 'talk'] as CartoonAction[]).forEach(
    (actName) => {
      const clip = getActionClip(actName);
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      actions.set(actName, act);
    }
  );
  actions.get('idle')!.play();

  return {
    spec,
    root,
    mixer,
    actions,
    activeAction: 'idle',
    headPivot,
    jawGroup,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    leftBrow: leftEye.brow,
    rightBrow: rightEye.brow,
    stoolProp,
    speakerHalo,
    trunkPivot,
    tailPivot,
    earLeftPivot,
    earRightPivot,
    wingLeftPivot,
    wingRightPivot,
    lowerBeakPivot,
    currentFacingYaw: 0,
    hasPosedOnce: false,
  };
}

// ============================================================================
// COLORFUL, DETAILED 3D ENVIRONMENTS + SKY DOME + DRIFTING CLOUDS
// ============================================================================

interface SceneEnvironmentHandle {
  group: THREE.Group;
  cloudsGroup?: THREE.Group;
  riverMesh?: THREE.Mesh;
  riverTexture?: THREE.CanvasTexture;
  riverBoat?: THREE.Group;
  riverShimmerGroup?: THREE.Group;
  fireflies?: THREE.Points;
  rainPoints?: THREE.Points;
  sunbeamsGroup?: THREE.Group;
  campfireLight?: THREE.PointLight;
}

function getLightingPalette(bg: CartoonBackgroundType, timeOfDay: CartoonTimeOfDay) {
  if (bg === 'space') {
    return {
      skyTop: '#020617',
      skyMid: '#0f172a',
      skyHorizon: '#1e1b4b',
      fog: '#0f172a',
      fogDensity: 0.015,
      sunColor: '#93c5fd',
      sunIntensity: 1.55,
      hemiSky: '#818cf8',
      hemiGround: '#1e293b',
      hemiIntensity: 0.85,
      sunPos: [8, 12, 8] as [number, number, number],
    };
  }
  if (bg === 'night' || timeOfDay === 'night') {
    return {
      skyTop: '#020617',
      skyMid: '#0f172a',
      skyHorizon: '#1e293b',
      fog: '#1e1b4b',
      fogDensity: 0.022,
      sunColor: '#bae6fd',
      sunIntensity: 1.05,
      hemiSky: '#3b82f6',
      hemiGround: '#0f172a',
      hemiIntensity: 0.72,
      sunPos: [-6, 10, 5] as [number, number, number],
    };
  }
  if (timeOfDay === 'dawn') {
    return {
      skyTop: '#7c3aed',
      skyMid: '#fb923c',
      skyHorizon: '#fde68a',
      fog: '#fdba74',
      fogDensity: 0.014,
      sunColor: '#fb923c',
      sunIntensity: 1.8,
      hemiSky: '#fde68a',
      hemiGround: '#7c2d12',
      hemiIntensity: 0.98,
      sunPos: [-10, 5.5, 7] as [number, number, number],
    };
  }
  if (timeOfDay === 'golden-hour') {
    return {
      skyTop: '#ea580c',
      skyMid: '#f59e0b',
      skyHorizon: '#fef08a',
      fog: '#f59e0b',
      fogDensity: 0.014,
      sunColor: '#fde047',
      sunIntensity: 2.0,
      hemiSky: '#fef08a',
      hemiGround: '#78350f',
      hemiIntensity: 1.0,
      sunPos: [10, 5.5, 6] as [number, number, number],
    };
  }
  if (bg === 'courtroom' || bg === 'darbar' || bg === 'school') {
    return {
      skyTop: bg === 'darbar' ? '#450a0a' : '#fef3c7',
      skyMid: bg === 'darbar' ? '#7f1d1d' : '#fde68a',
      skyHorizon: bg === 'darbar' ? '#b45309' : '#fffbeb',
      fog: bg === 'darbar' ? '#7f1d1d' : '#fef3c7',
      fogDensity: 0.01,
      sunColor: '#fffbeb',
      sunIntensity: 1.8,
      hemiSky: '#fef3c7',
      hemiGround: '#78350f',
      hemiIntensity: 1.1,
      sunPos: [4, 9, 8] as [number, number, number],
    };
  }
  return {
    skyTop: '#0284c7',
    skyMid: '#38bdf8',
    skyHorizon: '#e0f2fe',
    fog: '#bae6fd',
    fogDensity: 0.012,
    sunColor: '#fffbeb',
    sunIntensity: 1.95,
    hemiSky: '#bae6fd',
    hemiGround: '#166534',
    hemiIntensity: 1.0,
    sunPos: [7, 11, 8] as [number, number, number],
  };
}

function build3dTree(x: number, z: number, scale = 1, blossomColor?: string): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.3, 1.9, 12),
    makeMaterial('#78350f', 0.85, 0.02)
  );
  trunk.position.y = 0.95;
  trunk.castShadow = true;
  g.add(trunk);

  const foliageA = makeMaterial('#16a34a', 0.72, 0.04);
  const foliageB = makeMaterial('#22c55e', 0.72, 0.04);
  const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), foliageA);
  c1.position.y = 2.25;
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), foliageB);
  c2.position.set(0.48, 1.95, 0.18);
  c2.castShadow = true;
  const c3 = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), foliageA);
  c3.position.set(-0.48, 2.0, -0.15);
  c3.castShadow = true;
  g.add(c1, c2, c3);

  if (blossomColor) {
    const bMat = makeMaterial(blossomColor, 0.55, 0.02);
    [
      [0.35, 2.55, 0.52],
      [-0.4, 2.25, 0.55],
      [0.12, 1.9, 0.65],
    ].forEach(([bx, by, bz]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), bMat);
      b.position.set(bx, by, bz);
      g.add(b);
    });
  }
  return g;
}

function buildDriftingClouds(): THREE.Group {
  const clouds = new THREE.Group();
  const cloudMat = makeMaterial('#ffffff', 0.9, 0);
  const coords = [
    [-7.5, 6.4, -13],
    [-1.5, 7.2, -15],
    [5.8, 6.2, -12.5],
  ];
  coords.forEach(([cx, cy, cz], idx) => {
    const cluster = new THREE.Group();
    cluster.position.set(cx, cy, cz);
    const s = 0.85 + (idx % 2) * 0.25;
    cluster.scale.setScalar(s);
    const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), cloudMat);
    const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), cloudMat);
    p2.position.set(-0.75, -0.15, 0.1);
    const p3 = new THREE.Mesh(new THREE.SphereGeometry(0.64, 12, 10), cloudMat);
    p3.position.set(0.75, -0.18, -0.1);
    cluster.add(p1, p2, p3);
    clouds.add(cluster);
  });
  return clouds;
}

function buildOrnateColumn(x: number, z: number, height: number, goldMat: THREE.Material, marbleMat: THREE.Material): THREE.Group {
  const col = new THREE.Group();
  col.position.set(x, 0, z);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.36, 0.86), marbleMat);
  plinth.position.y = 0.18;
  const baseTorus = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 10, 20), goldMat);
  baseTorus.rotation.x = Math.PI / 2;
  baseTorus.position.y = 0.4;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, height - 0.8, 18), marbleMat);
  shaft.position.y = height / 2;
  shaft.castShadow = true;
  const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 10, 20), goldMat);
  neckRing.rotation.x = Math.PI / 2;
  neckRing.position.y = height - 0.45;
  const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.28, 0.4, 16), goldMat);
  capital.position.y = height - 0.22;
  col.add(plinth, baseTorus, shaft, neckRing, capital);
  return col;
}

function buildStreetLamp(x: number, z: number): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);
  const ironMat = makeMaterial('#1e293b', 0.35, 0.72);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 10), ironMat);
  base.position.y = 0.25;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.7, 10), ironMat);
  pole.position.y = 1.65;
  pole.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.05), ironMat);
  arm.position.set(x < 0 ? 0.2 : -0.2, 2.95, 0);
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 12),
    makeMaterial('#fef08a', 0.2, 0.1, '#facc15', 1.1)
  );
  lantern.position.set(x < 0 ? 0.38 : -0.38, 2.82, 0);
  lamp.add(base, pole, arm, lantern);
  return lamp;
}

function buildFlowerPlanter(x: number, z: number, flowerColor: string): THREE.Group {
  const pot = new THREE.Group();
  pot.position.set(x, 0, z);
  const clay = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.2, 0.32, 12),
    makeMaterial('#c2410c', 0.78, 0.04)
  );
  clay.position.y = 0.16;
  const bush = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 8),
    makeMaterial('#16a34a', 0.78, 0.02)
  );
  bush.position.y = 0.38;
  const fMat = makeMaterial(flowerColor, 0.5, 0.02);
  [
    [-0.1, 0.5, 0.12],
    [0.12, 0.48, 0.1],
    [0, 0.56, -0.06],
  ].forEach(([fx, fy, fz]) => {
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), fMat);
    fl.position.set(fx, fy, fz);
    pot.add(fl);
  });
  pot.add(clay, bush);
  return pot;
}

function buildPineTree(x: number, z: number, scale = 1, isNight = false): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.24, 1.3, 10),
    makeMaterial('#78350f', 0.86, 0.02)
  );
  trunk.position.y = 0.65;
  trunk.castShadow = true;
  g.add(trunk);

  const fMatA = makeMaterial(isNight ? '#064e3b' : '#15803d', 0.78, 0.03);
  const fMatB = makeMaterial(isNight ? '#065f46' : '#16a34a', 0.78, 0.03);
  [
    { r: 1.05, h: 1.45, y: 1.65, mat: fMatA },
    { r: 0.82, h: 1.3, y: 2.45, mat: fMatB },
    { r: 0.56, h: 1.1, y: 3.15, mat: fMatA },
  ].forEach((tier) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 10), tier.mat);
    cone.position.y = tier.y;
    cone.castShadow = true;
    g.add(cone);
  });
  return g;
}

function buildMountainRange(isNight: boolean, hasSnowCaps: boolean, zOffset = -12.5): THREE.Group {
  const range = new THREE.Group();
  const backPeakMat = makeMaterial(isNight ? '#1e293b' : '#475569', 0.86, 0.04);
  const midRidgeMat = makeMaterial(isNight ? '#064e3b' : '#15803d', 0.84, 0.03);
  const snowMat = makeMaterial(isNight ? '#cbd5e1' : '#f8fafc', 0.58, 0.05);

  const backPeaks = [
    [-14.5, 6.2, 4.4],
    [-9.2, 8.6, 5.2],
    [-3.6, 7.2, 4.6],
    [2.4, 9.4, 5.4],
    [8.4, 7.6, 4.8],
    [14.2, 6.8, 4.5],
  ];
  backPeaks.forEach(([px, h, r], i) => {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), backPeakMat);
    peak.position.set(px, h / 2 - 0.1, zOffset - (i % 2) * 1.6);
    peak.rotation.y = i * 0.4;
    range.add(peak);

    if (hasSnowCaps) {
      const capH = h * 0.36;
      const capR = r * 0.37;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(capR, capH, 7), snowMat);
      cap.position.set(px, h - capH * 0.48, zOffset - (i % 2) * 1.6);
      cap.rotation.y = i * 0.4;
      range.add(cap);
    }
  });

  const midHills = [
    [-11.5, 4.1, 4.6],
    [-6.2, 4.9, 4.8],
    [0.2, 3.3, 3.4],
    [6.4, 5.1, 5.0],
    [11.8, 4.0, 4.4],
  ];
  midHills.forEach(([hx, h, r], i) => {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), midRidgeMat);
    hill.position.set(hx, h / 2 - 0.15, zOffset + 3.4 + (i % 2) * 0.6);
    hill.rotation.y = i * 0.6;
    range.add(hill);
  });

  return range;
}

function buildIndianVillageHouse(
  x: number,
  z: number,
  rotY: number,
  wallHex: string,
  trimHex: string,
  maxAnisotropy: number
): THREE.Group {
  const house = new THREE.Group();
  house.position.set(x, 0, z);
  house.rotation.y = rotY;

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(3.35, 0.28, 2.75),
    makeMaterial('#9a3412', 0.84, 0.04)
  );
  plinth.position.y = 0.14;
  plinth.receiveShadow = true;
  house.add(plinth);

  const wallMat = makeMaterial('#ffffff', 0.78, 0.02, undefined, 0, {
    map: getMudWallTexture(wallHex, trimHex, maxAnisotropy),
  });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.0, 2.35), wallMat);
  walls.position.y = 1.28;
  walls.castShadow = true;
  walls.receiveShadow = true;
  house.add(walls);

  const roofMat = makeMaterial('#ffffff', 0.84, 0.02, undefined, 0, {
    map: getThatchRoofTexture(maxAnisotropy),
  });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.62, 1.55, 4), roofMat);
  roof.position.y = 3.0;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  house.add(roof);

  // Verandah wooden pillars + eaves awning
  const woodMat = makeMaterial('#78350f', 0.72, 0.05);
  [-1.18, 1.18].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 1.85, 8), woodMat);
    pillar.position.set(px, 1.2, 1.48);
    pillar.castShadow = true;
    house.add(pillar);
  });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.14, 0.72), roofMat);
  awning.position.set(0, 2.15, 1.45);
  awning.rotation.x = 0.22;
  house.add(awning);

  // Arched wooden door + marigold toran garland
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.1), woodMat);
  door.position.set(-0.35, 0.94, 1.19);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.42, 0.06), makeMaterial('#451a03', 0.72));
  frame.position.set(-0.35, 0.96, 1.17);
  house.add(frame, door);

  for (let t = -3; t <= 3; t++) {
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 8),
      makeMaterial(t % 2 === 0 ? '#f97316' : '#16a34a', 0.55)
    );
    bead.position.set(-0.35 + t * 0.11, 1.64 - Math.abs(t) * 0.025, 1.25);
    house.add(bead);
  }

  // Glowing cottage window with wooden shutters
  const winGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.54, 0.08),
    makeMaterial('#fde047', 0.25, 0.1, '#facc15', 0.42)
  );
  winGlow.position.set(0.72, 1.32, 1.19);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.14), woodMat);
  sill.position.set(0.72, 1.02, 1.21);
  house.add(winGlow, sill);

  // Traditional clay matka pots on verandah plinth
  const clayMat = makeMaterial('#c2410c', 0.68, 0.04);
  const pot1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), clayMat);
  pot1.position.set(1.08, 0.44, 1.35);
  const pot2 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), clayMat);
  pot2.position.set(1.08, 0.72, 1.35);
  house.add(pot1, pot2);

  return house;
}

function buildVillageWell(x: number, z: number): THREE.Group {
  const well = new THREE.Group();
  well.position.set(x, 0, z);
  const stoneMat = makeMaterial('#78716c', 0.85, 0.04);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.68, 16), stoneMat);
  rim.position.y = 0.34;
  rim.castShadow = true;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 16),
    makeMaterial('#0284c7', 0.15, 0.35)
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.69;

  const woodMat = makeMaterial('#78350f', 0.75, 0.04);
  [-0.64, 0.64].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.25, 8), woodMat);
    post.position.set(px, 1.15, 0);
    well.add(post);
  });
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.48, 8), woodMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.y = 1.72;
  const rope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.72, 6),
    makeMaterial('#eab308', 0.75)
  );
  rope.position.y = 1.36;
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.11, 0.22, 10),
    makeMaterial('#b45309', 0.6, 0.2)
  );
  bucket.position.y = 0.96;
  well.add(rim, water, crossbar, rope, bucket);
  return well;
}

function buildSceneEnvironment(
  bg: CartoonBackgroundType,
  weather: CartoonWeatherType,
  timeOfDay: CartoonTimeOfDay,
  sceneTitle: string,
  maxAnisotropy: number
): SceneEnvironmentHandle {
  const group = new THREE.Group();
  const handle: SceneEnvironmentHandle = { group };
  const pal = getLightingPalette(bg, timeOfDay);
  const isNight = bg === 'night' || timeOfDay === 'night';

  // Gradient Sky Dome
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(42, 24, 16),
    new THREE.MeshBasicMaterial({
      map: getSkyGradientTexture(pal.skyTop, pal.skyMid, pal.skyHorizon),
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  group.add(skyDome);

  // Textured Ground Plane
  let groundMat: THREE.Material;
  if (bg === 'courtroom' || bg === 'darbar') {
    groundMat = makeMaterial('#ffffff', 0.28, 0.14, undefined, 0, {
      map: getRoyalMarbleTexture(bg === 'darbar', maxAnisotropy),
    });
  } else if (bg === 'city') {
    groundMat = makeMaterial('#ffffff', 0.72, 0.06, undefined, 0, {
      map: getCobblestoneTexture(maxAnisotropy),
    });
  } else if (bg === 'school') {
    groundMat = makeMaterial('#b45309', 0.55, 0.06);
  } else if (bg === 'space') {
    groundMat = makeMaterial('#1e293b', 0.45, 0.35);
  } else {
    groundMat = makeMaterial('#ffffff', 0.86, 0.02, undefined, 0, {
      map: getMeadowGrassTexture(isNight, maxAnisotropy),
    });
  }

  const ground = new THREE.Mesh(new THREE.CircleGeometry(32, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Indoor architectural halls: Royal Darbar, Courtroom, School
  if (bg === 'courtroom' || bg === 'darbar' || bg === 'school') {
    const wallColor = bg === 'darbar' ? '#7f1d1d' : '#fef3c7';
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(18, 7.8, 0.4),
      makeMaterial(wallColor, 0.68, 0.04)
    );
    backWall.position.set(0, 3.8, -4.5);
    backWall.receiveShadow = true;
    group.add(backWall);

    // Side wing walls for complete hall enclosure
    [-8.8, 8.8].forEach((wx) => {
      const sideWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 7.8, 12),
        makeMaterial(bg === 'darbar' ? '#6b1414' : '#fde68a', 0.72, 0.04)
      );
      sideWall.position.set(wx, 3.8, 1.0);
      group.add(sideWall);
    });

    if (bg === 'courtroom' || bg === 'darbar') {
      const goldMat = makeMaterial('#fbbf24', 0.24, 0.78);
      const marbleColMat = makeMaterial(bg === 'darbar' ? '#fef3c7' : '#e2e8f0', 0.32, 0.14);

      // Ornate Marble & Gold Columns
      [-6.0, -3.1, 3.1, 6.0].forEach((cx) => {
        group.add(buildOrnateColumn(cx, -3.7, 6.4, goldMat, marbleColMat));
      });

      // Crimson Royal Carpet Runner with Gold Border
      const carpet = new THREE.Mesh(
        new THREE.BoxGeometry(3.1, 0.03, 8.4),
        makeMaterial('#ffffff', 0.82, 0.04, undefined, 0, {
          map: getRoyalCarpetTexture(maxAnisotropy),
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      carpet.position.set(0, 0.02, -0.3);
      carpet.receiveShadow = true;
      group.add(carpet);

      // Velvet Draped Curtains framing the back wall
      const curtainMat = makeMaterial(bg === 'darbar' ? '#991b1b' : '#7f1d1d', 0.82, 0.04);
      [-4.6, 4.6].forEach((vx) => {
        const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 5.8, 14), curtainMat);
        drape.position.set(vx, 3.1, -4.15);
        const sash = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 8, 16), goldMat);
        sash.rotation.x = Math.PI / 2;
        sash.position.set(vx, 2.1, -4.15);
        group.add(drape, sash);
      });
      const valance = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 9.6, 14), curtainMat);
      valance.rotation.z = Math.PI / 2;
      valance.position.set(0, 6.0, -4.1);
      group.add(valance);

      // Glowing Royal Chandelier overhead
      const chand = new THREE.Group();
      chand.position.set(0, 5.3, -1.6);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), goldMat);
      chain.position.y = 0.75;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 10, 28), goldMat);
      ring.rotation.x = Math.PI / 2;
      chand.add(chain, ring);
      for (let b = 0; b < 6; b++) {
        const a = (b / 6) * Math.PI * 2;
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 10, 10),
          makeMaterial('#fef08a', 0.2, 0, '#facc15', 1.2)
        );
        bulb.position.set(Math.cos(a) * 0.95, 0.14, Math.sin(a) * 0.95);
        chand.add(bulb);
      }
      group.add(chand);

      if (bg === 'courtroom') {
        const dais = new THREE.Mesh(
          new THREE.BoxGeometry(4.4, 0.28, 2.2),
          makeMaterial('#451a03', 0.6, 0.08)
        );
        dais.position.set(0, 0.14, -2.55);
        const bench = new THREE.Mesh(
          new THREE.BoxGeometry(3.6, 1.22, 1.15),
          makeMaterial('#78350f', 0.48, 0.12)
        );
        bench.position.set(0, 0.89, -2.35);
        bench.castShadow = true;
        const trimPanel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.84, 0.06), goldMat);
        trimPanel.position.set(0, 0.88, -1.76);
        const gavelBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.09, 14), goldMat);
        gavelBlock.position.set(0.9, 1.54, -2.0);
        const scalePost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 8), goldMat);
        scalePost.position.set(-1.1, 1.76, -2.0);
        const scaleBeam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.025), goldMat);
        scaleBeam.position.set(-1.1, 2.02, -2.0);
        group.add(dais, bench, trimPanel, gavelBlock, scalePost, scaleBeam);
      } else {
        const dais1 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 2.4), makeMaterial('#991b1b', 0.72));
        dais1.position.set(0, 0.11, -2.65);
        const dais2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.7), goldMat);
        dais2.position.set(0, 0.32, -2.7);
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.65, 1.1), goldMat);
        seat.position.set(0, 0.72, -2.7);
        const pad = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.2, 0.9), makeMaterial('#dc2626', 0.78));
        pad.position.set(0, 1.08, -2.7);
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.25, 0.24), goldMat);
        back.position.set(0, 1.85, -3.18);
        const sunCrest = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.09, 10, 24), goldMat);
        sunCrest.position.set(0, 3.05, -3.18);
        group.add(dais1, dais2, seat, pad, back, sunCrest);
      }
    } else {
      // School blackboard + clock + bookshelves + desks with books
      const boardTex = makeBlackboardTexture(sceneTitle);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 2.2, 0.14),
        makeMaterial('#ffffff', 0.62, 0.04, undefined, 0, { map: boardTex })
      );
      board.position.set(0, 2.45, -4.2);
      const wallClock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20),
        makeMaterial('#ffffff', 0.3, 0.1)
      );
      wallClock.rotation.x = Math.PI / 2;
      wallClock.position.set(-4.2, 3.6, -4.22);
      group.add(board, wallClock);

      [-2.2, 2.2].forEach((dx) => {
        const desk = new THREE.Mesh(
          new THREE.BoxGeometry(1.35, 0.72, 0.8),
          makeMaterial('#d97706', 0.62, 0.06)
        );
        desk.position.set(dx, 0.36, -1.65);
        desk.castShadow = true;
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.08, 0.26),
          makeMaterial(dx < 0 ? '#ef4444' : '#3b82f6', 0.5)
        );
        book.position.set(dx, 0.76, -1.65);
        group.add(desk, book);
      });
    }
  } else {
    // Drifting sky clouds for outdoor scenes
    if (bg !== 'space') {
      const clouds = buildDriftingClouds();
      group.add(clouds);
      handle.cloudsGroup = clouds;
    }

    // Layered 3D Mountain Range behind nature & village worlds
    if (bg === 'mountain' || bg === 'river' || bg === 'forest' || bg === 'village') {
      group.add(
        buildMountainRange(
          isNight,
          bg === 'mountain' || bg === 'river',
          bg === 'mountain' ? -14.2 : -13.0
        )
      );
    } else if (bg === 'night') {
      const hillMat = makeMaterial('#065f46', 0.85, 0.02);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI - Math.PI;
        const hill = new THREE.Mesh(new THREE.SphereGeometry(4.4 + (i % 2) * 1.4, 16, 12), hillMat);
        hill.scale.set(1.55, 0.68, 1.15);
        hill.position.set(Math.cos(angle) * 14, 0.35, Math.sin(angle) * 10 - 6.0);
        group.add(hill);
      }
    }

    if (bg === 'village') {
      // Earthen Village Dirt Path (પગદંડી)
      const pathMat = makeMaterial('#ffffff', 0.9, 0.02, undefined, 0, {
        map: getDirtPathTexture(isNight, maxAnisotropy),
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const villagePath = new THREE.Mesh(new THREE.PlaneGeometry(32, 2.35), pathMat);
      villagePath.rotation.x = -Math.PI / 2;
      villagePath.position.set(0, 0.02, 0.15);
      villagePath.receiveShadow = true;
      group.add(villagePath);

      // Two Traditional Indian Village Cottages framed cleanly in both 9:16 and 16:9
      group.add(
        buildIndianVillageHouse(-2.55, -4.45, 0.34, '#fef3c7', '#dc2626', maxAnisotropy),
        buildIndianVillageHouse(2.75, -4.75, -0.34, '#fed7aa', '#0d9488', maxAnisotropy),
        buildVillageWell(0.1, -3.55)
      );

      // Rustic Wooden Fence + Bullock Cart Wheel leaning by fence
      const fenceWood = makeMaterial('#78350f', 0.78, 0.04);
      [-1.3, -0.6, 0.7, 1.35].forEach((fx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.82, 8), fenceWood);
        post.position.set(fx, 0.41, -2.25);
        group.add(post);
      });
      const fenceRail = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 0.08), fenceWood);
      fenceRail.position.set(0.02, 0.64, -2.25);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 18), fenceWood);
      wheel.position.set(-1.15, 0.44, -2.12);
      group.add(fenceRail, wheel);

      group.add(
        buildFlowerPlanter(-1.75, -2.4, '#f43f5e'),
        buildStreetLamp(1.85, -2.55),
        build3dTree(4.9, -2.9, 1.15, '#fde047'),
        build3dTree(-4.8, -2.6, 1.05, '#f472b6')
      );
    } else if (bg === 'forest') {
      // Winding Woodland Trail + Fallen Hollow Log + Lush Trees & Pines
      const trailMat = makeMaterial('#ffffff', 0.92, 0.02, undefined, 0, {
        map: getDirtPathTexture(isNight, maxAnisotropy),
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const trail = new THREE.Mesh(new THREE.PlaneGeometry(26, 2.0), trailMat);
      trail.rotation.x = -Math.PI / 2;
      trail.position.set(0, 0.018, 0.2);
      trail.receiveShadow = true;
      group.add(trail);

      group.add(
        build3dTree(-5.2, -3.4, 1.32, '#fde047'),
        buildPineTree(-3.4, -5.2, 1.15, isNight),
        build3dTree(-2.1, -4.6, 1.12),
        build3dTree(2.4, -4.9, 1.18, '#fb7185'),
        buildPineTree(3.9, -5.1, 1.2, isNight),
        build3dTree(5.2, -3.2, 1.32),
        build3dTree(6.4, -1.7, 0.95),
        buildFlowerPlanter(-3.5, -2.1, '#f472b6'),
        buildFlowerPlanter(3.6, -2.2, '#facc15')
      );
      // Mossy rocks & fallen log
      [-3.1, 3.2, -0.4].forEach((rx, i) => {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.46 + (i % 2) * 0.14, 0),
          makeMaterial('#64748b', 0.82, 0.05)
        );
        rock.position.set(rx, 0.24, -2.6 - (i % 2) * 0.5);
        rock.castShadow = true;
        group.add(rock);
      });
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 2.1, 12),
        makeMaterial('#78350f', 0.88, 0.02)
      );
      log.rotation.z = Math.PI / 2;
      log.rotation.y = 0.22;
      log.position.set(-1.3, 0.24, -2.35);
      log.castShadow = true;
      group.add(log);
    } else if (bg === 'mountain') {
      // Sculpted Rocky Cliff Gorge behind Cascading Waterfall + Foam Mist + Pines + Boulders
      const cliffMat = makeMaterial('#475569', 0.86, 0.04);
      [
        [0, 2.9, -6.2, 2.8, 5.8],
        [-1.65, 2.4, -5.95, 2.05, 4.8],
        [1.65, 2.4, -5.95, 2.05, 4.8],
      ].forEach(([cx, cy, cz, r, h]) => {
        const cliff = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), cliffMat);
        cliff.position.set(cx, cy, cz);
        group.add(cliff);
      });

      const riverTex = getRiverWaterTexture(isNight, maxAnisotropy);
      handle.riverTexture = riverTex;
      const waterfallMat = makeMaterial('#ffffff', 0.18, 0.35, '#7dd3fc', 0.28, {
        map: riverTex,
        transparent: true,
        opacity: 0.94,
      });
      const waterfall = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 4.05), waterfallMat);
      waterfall.rotation.x = -0.38;
      waterfall.position.set(0, 1.85, -3.88);
      group.add(waterfall);

      // Misty foam puffs at top lip and splash pool base
      const foamMat = makeMaterial('#f0f9ff', 0.72, 0.02);
      [
        [-0.36, 3.66, -4.58, 0.22],
        [0.0, 3.7, -4.55, 0.26],
        [0.36, 3.66, -4.58, 0.22],
        [-0.48, 0.2, -3.12, 0.28],
        [0.0, 0.22, -3.05, 0.35],
        [0.48, 0.2, -3.12, 0.28],
      ].forEach(([fx, fy, fz, fr]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(fr, 10, 8), foamMat);
        puff.scale.set(1.2, 0.75, 0.9);
        puff.position.set(fx, fy, fz);
        group.add(puff);
      });

      const splashPool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), waterfallMat);
      splashPool.rotation.x = -Math.PI / 2;
      splashPool.scale.set(1.45, 0.72, 1.0);
      splashPool.position.set(0, 0.04, -2.82);
      group.add(splashPool);

      group.add(
        buildPineTree(-4.2, -3.5, 1.32, isNight),
        buildPineTree(-2.7, -4.6, 1.15, isNight),
        buildPineTree(2.8, -4.6, 1.2, isNight),
        buildPineTree(4.3, -3.3, 1.3, isNight),
        build3dTree(-5.6, -1.9, 0.95, '#facc15'),
        build3dTree(5.6, -1.9, 0.95, '#f472b6')
      );
      [-2.3, -1.4, 1.5, 2.4].forEach((rx, i) => {
        const boulder = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.45 + (i % 2) * 0.15, 1),
          makeMaterial('#64748b', 0.82, 0.05)
        );
        boulder.scale.set(1.2, 0.72, 1.0);
        boulder.position.set(rx, 0.24, -2.55 - (i % 2) * 0.45);
        boulder.castShadow = true;
        group.add(boulder);
      });
    } else if (bg === 'river') {
      // Sandy Riverbanks bordering the flowing channel
      const bankMat = makeMaterial('#eab308', 0.88, 0.02, undefined, 0, {
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      [-0.55, -5.3].forEach((bz) => {
        const bank = new THREE.Mesh(new THREE.PlaneGeometry(36, 0.95), bankMat);
        bank.rotation.x = -Math.PI / 2;
        bank.position.set(0, 0.022, bz);
        group.add(bank);
      });

      // Flowing Textured River + Specular Shimmer Reflection Strips
      const riverTex = getRiverWaterTexture(isNight, maxAnisotropy);
      handle.riverTexture = riverTex;
      const riverMat = makeMaterial('#ffffff', 0.12, 0.42, isNight ? '#0369a1' : '#0ea5e9', 0.12, {
        map: riverTex,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const river = new THREE.Mesh(new THREE.PlaneGeometry(36, 4.4, 24, 6), riverMat);
      river.rotation.x = -Math.PI / 2;
      river.position.set(0, 0.036, -2.95);
      river.receiveShadow = true;
      group.add(river);
      handle.riverMesh = river;

      const shimmerGroup = new THREE.Group();
      const shimmerMat = new THREE.MeshBasicMaterial({
        color: isNight ? '#bae6fd' : '#fef9c3',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      [-5.2, -2.6, 0.8, 3.6, 6.4].forEach((sx, i) => {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.11), shimmerMat);
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(sx, 0.048, -2.1 - (i % 3) * 0.85);
        shimmerGroup.add(strip);
      });
      group.add(shimmerGroup);
      handle.riverShimmerGroup = shimmerGroup;

      // Smooth River Stones & Swaying Reeds along both banks
      const stoneMat = makeMaterial('#64748b', 0.65, 0.1);
      [
        [-4.4, -1.1, 0.34],
        [-3.9, -1.25, 0.24],
        [-1.8, -1.05, 0.28],
        [1.9, -1.12, 0.32],
        [4.5, -1.18, 0.36],
        [-2.9, -4.6, 0.38],
        [2.7, -4.65, 0.34],
      ].forEach(([rx, rz, rSize]) => {
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(rSize, 1), stoneMat);
        stone.scale.set(1.3, 0.58, 1.0);
        stone.position.set(rx, rSize * 0.25, rz);
        stone.castShadow = true;
        group.add(stone);
      });
      const reedMat = makeMaterial('#15803d', 0.75);
      const reedHeadMat = makeMaterial('#78350f', 0.82);
      [-4.9, -4.75, 4.9, 5.05].forEach((rx, i) => {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.82, 6), reedMat);
        stalk.position.set(rx, 0.4, -1.05 - (i % 2) * 0.15);
        stalk.rotation.z = i % 2 === 0 ? 0.08 : -0.08;
        const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.11, 4, 6), reedHeadMat);
        head.position.set(rx + (i % 2 === 0 ? -0.03 : 0.03), 0.78, -1.05 - (i % 2) * 0.15);
        group.add(stalk, head);
      });

      // Arched Wooden Footbridge at left-center + Bobbing Wooden Rowboat on right
      const bridgeDeck = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.2, 4.85),
        makeMaterial('#92400e', 0.68, 0.06)
      );
      bridgeDeck.position.set(-0.9, 0.24, -2.9);
      bridgeDeck.castShadow = true;
      [-2.05, 0.25].forEach((rx) => {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.48, 4.85),
          makeMaterial('#78350f', 0.68, 0.05)
        );
        rail.position.set(rx, 0.52, -2.9);
        group.add(rail);
      });
      group.add(bridgeDeck);

      const boat = new THREE.Group();
      boat.position.set(3.2, 0.14, -2.75);
      const hull = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.3, 1.65, 10, 1, false, 0, Math.PI),
        makeMaterial('#b45309', 0.62, 0.08)
      );
      hull.rotation.z = Math.PI / 2;
      hull.rotation.x = Math.PI / 2;
      hull.scale.set(1.0, 1.0, 0.72);
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.06, 0.62),
        makeMaterial('#fde68a', 0.65)
      );
      bench.position.y = 0.08;
      boat.add(hull, bench);
      group.add(boat);
      handle.riverBoat = boat;

      group.add(
        build3dTree(-5.2, -5.2, 1.2, '#f472b6'),
        build3dTree(5.2, -5.2, 1.2, '#fde047'),
        buildPineTree(0.8, -5.8, 1.1, isNight)
      );
    } else if (bg === 'city') {
      // Vibrant Colorful Market Street with Sidewalks, Crosswalk, Awnings, Shop Signs, Streetlamps & Planters!
      const sidewalk = new THREE.Mesh(
        new THREE.BoxGeometry(32, 0.14, 4.2),
        makeMaterial('#e2e8f0', 0.72, 0.04)
      );
      sidewalk.position.set(0, 0.07, -3.7);
      sidewalk.receiveShadow = true;
      group.add(sidewalk);

      // Painted Crosswalk Stripes
      for (let s = -2; s <= 2; s++) {
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(0.45, 2.2),
          makeMaterial('#f8fafc', 0.6, 0.02, undefined, 0, {
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          })
        );
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(s * 0.9, 0.02, 0.2);
        group.add(stripe);
      }

      const shops = [
        { x: -5.8, w: 2.3, h: 3.9, wall: '#f97316', roof: '#9a3412', awning: ['#dc2626', '#ffffff'], sign: 'CAFE' },
        { x: -3.2, w: 2.2, h: 4.6, wall: '#0ea5e9', roof: '#075985', awning: ['#059669', '#fef08a'], sign: 'BOOKS' },
        { x: -0.6, w: 2.4, h: 4.1, wall: '#f59e0b', roof: '#b45309', awning: ['#7c3aed', '#ffffff'], sign: 'BAZAAR' },
        { x: 2.1, w: 2.2, h: 4.8, wall: '#ec4899', roof: '#9d174d', awning: ['#0284c7', '#ffffff'], sign: 'SWEETS' },
        { x: 4.8, w: 2.4, h: 3.8, wall: '#10b981', roof: '#065f46', awning: ['#ea580c', '#fef3c7'], sign: 'TOYS' },
      ];

      shops.forEach((sh) => {
        const bldg = new THREE.Mesh(
          new THREE.BoxGeometry(sh.w, sh.h, 2.2),
          makeMaterial(sh.wall, 0.62, 0.04)
        );
        bldg.position.set(sh.x, sh.h / 2 + 0.14, -4.8);
        bldg.castShadow = true;
        bldg.receiveShadow = true;
        group.add(bldg);

        // Pitched terracotta/colored roof cornice
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(sh.w + 0.22, 0.28, 2.4),
          makeMaterial(sh.roof, 0.55, 0.08)
        );
        cornice.position.set(sh.x, sh.h + 0.24, -4.8);
        group.add(cornice);

        // Upper shuttered glowing windows
        [-0.48, 0.48].forEach((wx) => {
          const frame = new THREE.Mesh(
            new THREE.BoxGeometry(0.58, 0.72, 0.1),
            makeMaterial('#ffffff', 0.45, 0.05)
          );
          frame.position.set(sh.x + wx, sh.h * 0.68, -3.68);
          const glass = new THREE.Mesh(
            new THREE.PlaneGeometry(0.42, 0.56),
            makeMaterial('#fef08a', 0.22, 0.1, '#fde047', 0.45)
          );
          glass.position.set(sh.x + wx, sh.h * 0.68, -3.62);
          group.add(frame, glass);
        });

        // Striped Market Awning
        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(sh.w * 0.92, 0.14, 0.95),
          makeMaterial('#ffffff', 0.65, 0.04, undefined, 0, {
            map: getAwningTexture(sh.awning[0], sh.awning[1]),
          })
        );
        awning.position.set(sh.x, 2.15, -3.35);
        awning.rotation.x = 0.28;
        awning.castShadow = true;
        group.add(awning);

        // Colorful Shop Signboard
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(1.35, 0.46, 0.08),
          makeMaterial('#ffffff', 0.4, 0.08, undefined, 0, {
            map: getShopSignTexture(sh.sign, '#0f172a', '#fde047'),
          })
        );
        sign.position.set(sh.x, 2.66, -3.64);
        group.add(sign);
      });

      group.add(
        buildStreetLamp(-4.5, -2.0),
        buildStreetLamp(0.8, -2.0),
        buildStreetLamp(5.8, -2.0),
        buildFlowerPlanter(-2.0, -2.1, '#f43f5e'),
        buildFlowerPlanter(3.5, -2.1, '#facc15')
      );
    } else if (bg === 'night') {
      group.add(build3dTree(-4.8, -3.4, 1.18), build3dTree(4.8, -3.2, 1.22));
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 18, 16),
        makeMaterial('#fef9c3', 0.35, 0, '#fef9c3', 0.95)
      );
      moon.position.set(4.5, 6.4, -10.5);
      group.add(moon);

      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8),
          makeMaterial('#451a03', 0.85)
        );
        log.position.set(0, 0.08, -2.2);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = (i / 4) * Math.PI;
        group.add(log);
      }
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.65, 10),
        makeMaterial('#f97316', 0.2, 0, '#f97316', 1.4)
      );
      flame.position.set(0, 0.36, -2.2);
      const fireLight = new THREE.PointLight('#fb923c', 3.8, 10, 1.8);
      fireLight.position.set(0, 0.85, -2.1);
      group.add(flame, fireLight);
      handle.campfireLight = fireLight;
    } else if (bg === 'space') {
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 22, 18),
        makeMaterial('#38bdf8', 0.45, 0.15, '#0284c7', 0.28)
      );
      planet.position.set(3.8, 5.2, -9.5);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.4, 0.14, 8, 36),
        makeMaterial('#fbbf24', 0.35, 0.5, '#f59e0b', 0.28)
      );
      ring.position.copy(planet.position);
      ring.rotation.set(1.2, 0.3, -0.2);
      group.add(planet, ring);

      [-4.2, 4.1].forEach((cx) => {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.6, 0),
          makeMaterial('#34d399', 0.15, 0.45, '#10b981', 0.65)
        );
        crystal.position.set(cx, 0.6, -2.6);
        group.add(crystal);
      });
    }
  }

  // Weather Particles (Stars / Fireflies / Rain / Sunbeams)
  if (weather === 'stars' || bg === 'night' || bg === 'space' || timeOfDay === 'night') {
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = ((i * 37) % 30) - 15;
      positions[i * 3 + 1] = 3.2 + ((i * 19) % 10);
      positions[i * 3 + 2] = -12 - (i % 8);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    group.add(
      new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: '#f8fafc', size: 0.14, transparent: true, opacity: 0.9 })
      )
    );
  }

  if (weather === 'fireflies') {
    const count = 48;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = ((i * 23) % 10) - 5;
      positions[i * 3 + 1] = 0.5 + ((i * 13) % 3.2);
      positions[i * 3 + 2] = ((i * 17) % 6) - 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const fireflies = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: '#a3e635', size: 0.14, transparent: true, opacity: 0.92 })
    );
    group.add(fireflies);
    handle.fireflies = fireflies;
  } else if (weather === 'rain') {
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = ((i * 29) % 12) - 6;
      positions[i * 3 + 1] = ((i * 11) % 7) + 0.5;
      positions[i * 3 + 2] = ((i * 19) % 7) - 3.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: '#bae6fd', size: 0.09, transparent: true, opacity: 0.72 })
    );
    group.add(rainPoints);
    handle.rainPoints = rainPoints;
  } else if (weather === 'sunbeams') {
    const sunbeamsGroup = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = -1; i <= 1; i++) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.3, 8.5, 10, 1, true), beamMat);
      beam.position.set(i * 2.4, 3.8, -1.4);
      beam.rotation.z = -0.22;
      sunbeamsGroup.add(beam);
    }
    group.add(sunbeamsGroup);
    handle.sunbeamsGroup = sunbeamsGroup;
  }

  return handle;
}

// ============================================================================
// MAIN THREE.JS STAGE RENDERER (COMPOSITES 3D + TRANSITIONS + SUBTITLES)
// ============================================================================

export class Cartoon3dStageRenderer {
  private glCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private rigs = new Map<string, CharacterRigInstance>();
  private envHandle: SceneEnvironmentHandle | null = null;
  private activeEnvKey = '';
  private diagnostics: Cartoon3dDiagnostics;
  private maxAnisotropy = 4;
  private currentW = 0;
  private currentH = 0;
  private prevSceneCanvas: HTMLCanvasElement;
  private prevSceneCtx: CanvasRenderingContext2D | null;
  private lastRenderedSceneIndex = -1;
  private transitionSnapSceneIndex = -1;

  constructor() {
    this.glCanvas = document.createElement('canvas');
    this.prevSceneCanvas = document.createElement('canvas');
    this.prevSceneCtx = this.prevSceneCanvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    this.camera.position.set(0, 2.35, 7.2);
    this.camera.lookAt(0, 1.15, 0);

    this.hemiLight = new THREE.HemisphereLight('#bae6fd', '#166534', 0.98);
    this.dirLight = new THREE.DirectionalLight('#fffbeb', 1.9);
    this.dirLight.position.set(7, 11, 8);
    this.rimLight = new THREE.DirectionalLight('#60a5fa', 0.65);
    this.rimLight.position.set(-6, 5, -5);
    this.scene.add(this.hemiLight, this.dirLight, this.rimLight);

    try {
      const probeGl =
        this.glCanvas.getContext('webgl2', { preserveDrawingBuffer: true }) ||
        this.glCanvas.getContext('webgl', { preserveDrawingBuffer: true });
      const sw = detectSoftwareWebGL(probeGl);

      const renderer = new THREE.WebGLRenderer({
        canvas: this.glCanvas,
        antialias: !sw.isSoftware,
        preserveDrawingBuffer: true,
        powerPreference: sw.isSoftware ? 'low-power' : 'high-performance',
        alpha: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = sw.isSoftware
        ? THREE.NoToneMapping
        : THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = sw.isSoftware ? 1.0 : 1.1;
      renderer.shadowMap.enabled = !sw.isSoftware;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setPixelRatio(1);
      this.maxAnisotropy = sw.isSoftware ? 1 : renderer.capabilities.getMaxAnisotropy();
      SOFTWARE_SHADING_MODE = sw.isSoftware;

      if (!sw.isSoftware) {
        // Initialize RoomEnvironment PMREM reflections + soft shadow maps on hardware GPUs
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        this.scene.environment = this.envTarget.texture;
        pmrem.dispose();

        this.dirLight.castShadow = true;
        this.dirLight.shadow.mapSize.set(1024, 1024);
        this.dirLight.shadow.camera.near = 1;
        this.dirLight.shadow.camera.far = 30;
        const d = 8.5;
        this.dirLight.shadow.camera.left = -d;
        this.dirLight.shadow.camera.right = d;
        this.dirLight.shadow.camera.top = d;
        this.dirLight.shadow.camera.bottom = -d;
        this.dirLight.shadow.bias = -0.0005;
        this.dirLight.shadow.normalBias = 0.02;
      } else {
        this.rimLight.intensity = 0.85;
      }

      this.glCanvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.diagnostics = {
          ...this.diagnostics,
          webglReady: false,
          fallbackTo2d: true,
          notice: 'WebGL context lost; gracefully using 2D fallback until restored.',
        };
      });
      this.glCanvas.addEventListener('webglcontextrestored', () => {
        this.diagnostics = {
          ...this.diagnostics,
          webglReady: true,
          fallbackTo2d: false,
          notice: undefined,
        };
      });

      this.renderer = renderer;
      this.diagnostics = {
        webglReady: true,
        isSoftwareWebGL: sw.isSoftware,
        rendererLabel: sw.rendererLabel,
        fallbackTo2d: false,
      };
    } catch (err) {
      this.renderer = null;
      this.diagnostics = {
        webglReady: false,
        isSoftwareWebGL: true,
        rendererLabel: 'unavailable',
        fallbackTo2d: true,
        notice:
          err instanceof Error
            ? `WebGL unavailable (${err.message}); using 2D Canvas fallback.`
            : 'WebGL unavailable; using 2D Canvas fallback.',
      };
    }
  }

  getDiagnostics(): Cartoon3dDiagnostics {
    return this.diagnostics;
  }

  private syncSize(width: number, height: number) {
    if (!this.renderer) return;
    const renderScale = this.diagnostics.isSoftwareWebGL ? 0.55 : 1;
    const rw = Math.max(240, Math.round(width * renderScale));
    const rh = Math.max(240, Math.round(height * renderScale));
    if (this.currentW !== rw || this.currentH !== rh) {
      this.currentW = rw;
      this.currentH = rh;
      this.renderer.setSize(rw, rh, false);
      this.camera.aspect = rw / Math.max(1, rh);
      this.camera.updateProjectionMatrix();
    }
  }

  private syncEnvironment(sceneSpec: CartoonSceneSpec) {
    SOFTWARE_SHADING_MODE = this.diagnostics.isSoftwareWebGL;
    const timeOfDay = sceneSpec.timeOfDay ?? 'day';
    const key = `${sceneSpec.background}|${sceneSpec.weather}|${timeOfDay}|${sceneSpec.title}`;
    if (this.activeEnvKey === key && this.envHandle) return;
    this.activeEnvKey = key;

    if (this.envHandle) {
      this.scene.remove(this.envHandle.group);
      disposeObject3D(this.envHandle.group);
      this.envHandle = null;
    }

    const pal = getLightingPalette(sceneSpec.background, timeOfDay);
    _colorA.set(pal.skyMid);
    _colorB.set(pal.fog);
    this.scene.background = _colorA.clone();
    this.scene.fog = new THREE.FogExp2(_colorB.getHex(), pal.fogDensity);
    this.hemiLight.color.set(pal.hemiSky);
    this.hemiLight.groundColor.set(pal.hemiGround);
    this.hemiLight.intensity = this.diagnostics.isSoftwareWebGL
      ? pal.hemiIntensity * 1.15
      : pal.hemiIntensity;
    this.dirLight.color.set(pal.sunColor);
    this.dirLight.intensity = pal.sunIntensity;
    this.dirLight.position.set(pal.sunPos[0], pal.sunPos[1], pal.sunPos[2]);

    this.envHandle = buildSceneEnvironment(
      sceneSpec.background,
      sceneSpec.weather,
      timeOfDay,
      sceneSpec.title,
      this.maxAnisotropy
    );
    this.scene.add(this.envHandle.group);
  }

  private syncCharacterRigs(project: CartoonStoryProject) {
    SOFTWARE_SHADING_MODE = this.diagnostics.isSoftwareWebGL;
    const desiredMap = new Map<string, { sig: string; spec: CartoonCharacterSpec }>();
    project.characters.forEach((char) => {
      const sig = JSON.stringify([
        char.species,
        char.bodyBuild,
        char.hairStyle,
        char.accessory,
        char.shirtColor,
        char.pantsColor,
        char.accentColor,
        char.skinTone,
        char.hairColor,
        char.scale,
      ]);
      desiredMap.set(char.id, { sig, spec: char });
    });

    for (const [id, rig] of this.rigs.entries()) {
      const wanted = desiredMap.get(id);
      if (
        !wanted ||
        JSON.stringify([
          rig.spec.species,
          rig.spec.bodyBuild,
          rig.spec.hairStyle,
          rig.spec.accessory,
          rig.spec.shirtColor,
          rig.spec.pantsColor,
          rig.spec.accentColor,
          rig.spec.skinTone,
          rig.spec.hairColor,
          rig.spec.scale,
        ]) !== wanted.sig
      ) {
        this.scene.remove(rig.root);
        disposeObject3D(rig.root);
        this.rigs.delete(id);
      }
    }

    for (const [id, { spec }] of desiredMap.entries()) {
      if (!this.rigs.has(id)) {
        const rig = buildCartoonCharacterRig(spec);
        this.rigs.set(id, rig);
        this.scene.add(rig.root);
      }
    }
  }

  private poseActorsAndCamera(
    project: CartoonStoryProject,
    sceneSpec: CartoonSceneSpec,
    sceneProgress: number,
    localTimeSec: number,
    globalTimeSec: number,
    liveAudioLevel: number
  ) {
    const isVertical = project.aspectRatio === '9:16';
    const stageHalfSpan = isVertical ? 2.35 : 3.85;
    const activeIds = new Set(sceneSpec.actors.map((a) => a.characterId));

    for (const [id, rig] of this.rigs.entries()) {
      rig.root.visible = activeIds.has(id);
    }

    let speakerWorldX = 0;

    sceneSpec.actors.forEach((actorState, idx) => {
      const rig = this.rigs.get(actorState.characterId);
      if (!rig) return;

      const normX = actorState.startX + (actorState.targetX - actorState.startX) * sceneProgress;
      const worldX = (normX - 0.5) * 2 * stageHalfSpan;
      const worldZ = idx % 2 === 0 ? 0.15 : -0.35;
      rig.root.position.set(worldX, Math.max(-0.5, -(actorState.yOffset || 0) * 0.01), worldZ);

      if (actorState.characterId === sceneSpec.speakerCharacterId) {
        speakerWorldX = worldX;
      }

      const targetYaw =
        normX > 0.43 && normX < 0.57
          ? actorState.facing === 1
            ? 0.2
            : -0.2
          : actorState.facing === 1
          ? 0.38
          : -0.45;
      if (!rig.hasPosedOnce) {
        rig.currentFacingYaw = targetYaw;
        rig.hasPosedOnce = true;
      } else {
        rig.currentFacingYaw = THREE.MathUtils.damp(rig.currentFacingYaw, targetYaw, 10, 0.033);
      }
      rig.root.rotation.y = rig.currentFacingYaw;

      if (rig.activeAction !== actorState.action) {
        const prevAct = rig.actions.get(rig.activeAction);
        const nextAct = rig.actions.get(actorState.action) || rig.actions.get('idle')!;
        if (prevAct && prevAct !== nextAct) prevAct.stop();
        nextAct.reset().play();
        rig.activeAction = actorState.action;
      }
      rig.mixer.setTime(localTimeSec + idx * 0.17);

      rig.stoolProp.visible = actorState.action === 'sit';
      const isSpeaker = actorState.characterId === sceneSpec.speakerCharacterId;
      rig.speakerHalo.visible = isSpeaker;

      if (rig.wingLeftPivot && rig.wingRightPivot) {
        const flap =
          actorState.action === 'jump' || actorState.action === 'dance'
            ? Math.sin(globalTimeSec * 12) * 0.72
            : Math.sin(globalTimeSec * 4.2 + idx) * 0.18;
        rig.wingLeftPivot.rotation.z = -0.18 - Math.abs(flap);
        rig.wingRightPivot.rotation.z = 0.18 + Math.abs(flap);
      }
      if (rig.tailPivot) {
        rig.tailPivot.rotation.y = Math.sin(globalTimeSec * 5.5 + idx) * 0.42;
      }
      if (rig.trunkPivot) {
        rig.trunkPivot.rotation.x = Math.sin(globalTimeSec * 3.8) * 0.18;
      }
      if (rig.earLeftPivot && rig.earRightPivot) {
        const earWave = Math.sin(globalTimeSec * 2.8 + idx) * 0.15;
        rig.earLeftPivot.rotation.y = 0.35 + earWave;
        rig.earRightPivot.rotation.y = -0.35 - earWave;
      }

      // Eyelid blink
      const isBlink = (globalTimeSec + (rig.spec.name.charCodeAt(0) % 5) * 0.4) % 3.6 > 3.44;
      const blinkScale = isBlink ? 1.0 : 0.05;
      rig.leftEyelid.scale.y = blinkScale;
      rig.rightEyelid.scale.y = blinkScale;

      // Expressive eyebrows + jaw/beak lip-sync
      const expr: CartoonExpression = isSpeaker ? 'talking' : actorState.expression;
      if (expr === 'angry') {
        rig.leftBrow.rotation.z = Math.PI / 2 - 0.32;
        rig.rightBrow.rotation.z = Math.PI / 2 + 0.32;
        rig.leftBrow.position.y = 0.42;
        rig.rightBrow.position.y = 0.42;
      } else if (expr === 'sad') {
        rig.leftBrow.rotation.z = Math.PI / 2 + 0.25;
        rig.rightBrow.rotation.z = Math.PI / 2 - 0.25;
        rig.leftBrow.position.y = 0.43;
        rig.rightBrow.position.y = 0.43;
      } else if (expr === 'surprised') {
        rig.leftBrow.rotation.z = Math.PI / 2;
        rig.rightBrow.rotation.z = Math.PI / 2;
        rig.leftBrow.position.y = 0.475;
        rig.rightBrow.position.y = 0.475;
      } else {
        rig.leftBrow.rotation.z = Math.PI / 2;
        rig.rightBrow.rotation.z = Math.PI / 2;
        rig.leftBrow.position.y = 0.44;
        rig.rightBrow.position.y = 0.44;
      }

      const mouthAperture = computeMouthAperture(
        globalTimeSec,
        sceneSpec.dialogue,
        sceneProgress,
        isSpeaker,
        liveAudioLevel
      );
      if (rig.lowerBeakPivot) {
        rig.lowerBeakPivot.rotation.x = mouthAperture > 0.08 ? mouthAperture * 0.55 : 0.06;
      }
      rig.jawGroup.scale.y =
        mouthAperture > 0.12
          ? 0.55 + mouthAperture * 1.45
          : expr === 'surprised'
          ? 1.25
          : expr === 'happy'
          ? 0.72
          : 0.38;
    });

    // Dynamic Environment Motion
    if (this.envHandle?.cloudsGroup) {
      this.envHandle.cloudsGroup.position.x = Math.sin(globalTimeSec * 0.18) * 1.1;
    }
    if (this.envHandle?.riverTexture) {
      this.envHandle.riverTexture.offset.x = -((globalTimeSec * 0.22) % 1);
    }
    if (this.envHandle?.riverShimmerGroup) {
      this.envHandle.riverShimmerGroup.position.x = Math.sin(globalTimeSec * 1.35) * 0.45;
    }
    if (this.envHandle?.riverBoat) {
      this.envHandle.riverBoat.position.y = 0.14 + Math.sin(globalTimeSec * 2.2) * 0.045;
      this.envHandle.riverBoat.rotation.z = Math.sin(globalTimeSec * 1.6) * 0.05;
    }
    if (this.envHandle?.campfireLight) {
      this.envHandle.campfireLight.intensity = 3.4 + Math.sin(globalTimeSec * 14) * 0.7;
    }
    if (this.envHandle?.sunbeamsGroup) {
      this.envHandle.sunbeamsGroup.rotation.y = Math.sin(globalTimeSec * 0.45) * 0.12;
    }
    if (this.envHandle?.fireflies) {
      this.envHandle.fireflies.position.y = Math.sin(globalTimeSec * 1.6) * 0.22;
    }
    if (this.envHandle?.rainPoints) {
      this.envHandle.rainPoints.position.y = -((globalTimeSec * 4.5) % 1.4);
    }

    // Camera choreography
    const baseZ = isVertical ? 8.65 : 6.7;
    const baseY = isVertical ? 2.2 : 2.05;
    _vecA.set(0, baseY, baseZ);
    _vecB.set(0, 1.15, 0);

    if (sceneSpec.camera === 'zoom-in') {
      _vecA.z = baseZ - sceneProgress * 1.45;
      _vecA.y = baseY - sceneProgress * 0.2;
    } else if (sceneSpec.camera === 'zoom-out') {
      _vecA.z = baseZ - 1.3 + sceneProgress * 1.45;
    } else if (sceneSpec.camera === 'pan-left') {
      _vecA.x = 1.4 - sceneProgress * 2.8;
      _vecB.x = _vecA.x * 0.35;
    } else if (sceneSpec.camera === 'pan-right') {
      _vecA.x = -1.4 + sceneProgress * 2.8;
      _vecB.x = _vecA.x * 0.35;
    } else if (sceneSpec.camera === 'follow-speaker') {
      _vecA.x = speakerWorldX * 0.65;
      _vecA.z = baseZ - 1.1;
      _vecB.x = speakerWorldX * 0.85;
    }

    _vecA.x += Math.sin(globalTimeSec * 0.7) * 0.08;
    _vecA.y += Math.cos(globalTimeSec * 0.9) * 0.04;

    this.camera.position.copy(_vecA);
    this.camera.lookAt(_vecB);
  }

  private renderSceneToWebGL(
    project: CartoonStoryProject,
    sceneSpec: CartoonSceneSpec,
    sceneProgress: number,
    localTimeSec: number,
    globalTimeSec: number,
    liveAudioLevel: number,
    width: number,
    height: number
  ) {
    if (!this.renderer) return;
    this.syncSize(width, height);
    this.syncCharacterRigs(project);
    this.syncEnvironment(sceneSpec);
    this.poseActorsAndCamera(
      project,
      sceneSpec,
      sceneProgress,
      localTimeSec,
      globalTimeSec,
      liveAudioLevel
    );
    this.renderer.render(this.scene, this.camera);
  }

  renderFrame(
    ctx: CanvasRenderingContext2D,
    project: CartoonStoryProject,
    globalTimeSec: number,
    liveAudioLevel = 0
  ): { currentSceneIndex: number; totalDurationSec: number; sceneProgress: number } {
    if (!this.renderer || this.diagnostics.fallbackTo2d) {
      return renderCartoonFrameAtTime(ctx, project, globalTimeSec, liveAudioLevel);
    }

    const { width, height, logicalWidth, logicalHeight, scale } = getCartoonCanvasDimensions(
      project.aspectRatio,
      project.resolution
    );
    const { spans, totalDurationSec } = buildProjectTimeline(project.scenes);
    if (spans.length === 0) {
      ctx.fillStyle = '#030606';
      ctx.fillRect(0, 0, width, height);
      return { currentSceneIndex: 0, totalDurationSec: 2, sceneProgress: 0 };
    }

    const { span, localTimeSec, sceneProgress } = findSceneAtTime(spans, globalTimeSec);

    if (
      this.lastRenderedSceneIndex !== -1 &&
      this.lastRenderedSceneIndex !== span.index &&
      this.prevSceneCtx &&
      this.glCanvas.width > 0 &&
      this.glCanvas.height > 0
    ) {
      if (this.prevSceneCanvas.width !== width || this.prevSceneCanvas.height !== height) {
        this.prevSceneCanvas.width = width;
        this.prevSceneCanvas.height = height;
      }
      this.prevSceneCtx.clearRect(0, 0, width, height);
      this.prevSceneCtx.drawImage(this.glCanvas, 0, 0, width, height);
      this.transitionSnapSceneIndex = span.index;
    }
    this.lastRenderedSceneIndex = span.index;

    this.renderSceneToWebGL(
      project,
      span.scene,
      sceneProgress,
      localTimeSec,
      globalTimeSec,
      liveAudioLevel,
      width,
      height
    );

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const transWindow = 0.45;
    const hasPrevSnap =
      this.transitionSnapSceneIndex === span.index &&
      span.index > 0 &&
      localTimeSec < transWindow &&
      this.prevSceneCanvas.width === width;

    if (hasPrevSnap) {
      const p = Math.min(1, Math.max(0, localTimeSec / transWindow));
      if (span.scene.transition === 'slide-left') {
        ctx.drawImage(this.prevSceneCanvas, -width * p, 0, width, height);
        ctx.drawImage(this.glCanvas, width * (1 - p), 0, width, height);
      } else if (span.scene.transition === 'wipe-right') {
        ctx.drawImage(this.prevSceneCanvas, 0, 0, width, height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width * p, height);
        ctx.clip();
        ctx.drawImage(this.glCanvas, 0, 0, width, height);
        ctx.restore();
      } else {
        ctx.drawImage(this.prevSceneCanvas, 0, 0, width, height);
        ctx.save();
        ctx.globalAlpha = p;
        ctx.drawImage(this.glCanvas, 0, 0, width, height);
        ctx.restore();
      }
    } else {
      ctx.drawImage(this.glCanvas, 0, 0, width, height);
    }

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.drawHudAndSubtitles(ctx, project, span.scene, span.index, spans.length, logicalWidth, logicalHeight);
    ctx.restore();

    return { currentSceneIndex: span.index, totalDurationSec, sceneProgress };
  }

  captureSceneKeyframePng(
    project: CartoonStoryProject,
    sceneIndex: number,
    width = 640,
    height = 360
  ): string | null {
    if (!this.renderer || this.diagnostics.fallbackTo2d) return null;
    const sceneSpec = project.scenes[sceneIndex] || project.scenes[0];
    if (!sceneSpec) return null;
    this.renderSceneToWebGL(project, sceneSpec, 0.25, 1.0, 1.0, 0, width, height);
    return this.glCanvas.toDataURL('image/png');
  }

  private drawHudAndSubtitles(
    ctx: CanvasRenderingContext2D,
    project: CartoonStoryProject,
    scene: CartoonSceneSpec,
    sceneIndex: number,
    totalScenes: number,
    logicalWidth: number,
    logicalHeight: number
  ) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 7, 6, 0.72)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(16, 16, 178, 28, 8);
    } else {
      ctx.rect(16, 16, 178, 28);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(`3D PBR · SCENE ${sceneIndex + 1} / ${totalScenes}`, 26, 34);
    ctx.restore();

    const subtitleText = (scene.caption || scene.dialogue || scene.title).trim();
    const speaker = project.characters.find((c) => c.id === scene.speakerCharacterId);
    const isVertical = project.aspectRatio === '9:16';
    const cardMargin = isVertical ? 20 : 38;
    const cardW = logicalWidth - cardMargin * 2;
    const cardH = isVertical ? 124 : 98;
    const cardY = logicalHeight - cardH - (isVertical ? 20 : 16);

    ctx.save();
    const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    cardGrad.addColorStop(0, 'rgba(3, 8, 7, 0.86)');
    cardGrad.addColorStop(1, 'rgba(2, 6, 6, 0.95)');
    ctx.fillStyle = cardGrad;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(cardMargin, cardY, cardW, cardH, 14);
    } else {
      ctx.rect(cardMargin, cardY, cardW, cardH);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (speaker) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(cardMargin + 14, cardY + 12, 146, 22, 6);
      } else {
        ctx.rect(cardMargin + 14, cardY + 12, 146, 22);
      }
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 12px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
      ctx.fillText(speaker.name.slice(0, 18), cardMargin + 22, cardY + 27);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${isVertical ? 17 : 18}px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif`;
    const words = subtitleText.split(/\s+/);
    const maxLines = isVertical ? 3 : 2;
    const lines: string[] = [];
    let current = words[0] || '';
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= cardW - 32) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    lines.forEach((line, idx) => {
      ctx.fillText(line, cardMargin + 16, cardY + 54 + idx * 23);
    });
    ctx.restore();
  }

  dispose() {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      disposeObject3D(rig.root);
    }
    this.rigs.clear();
    if (this.envHandle) {
      this.scene.remove(this.envHandle.group);
      disposeObject3D(this.envHandle.group);
      this.envHandle = null;
    }
    if (this.envTarget) {
      this.envTarget.dispose();
      this.envTarget = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
