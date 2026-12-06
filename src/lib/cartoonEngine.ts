import type {
  CartoonAction,
  CartoonBackgroundType,
  CartoonCharacterSpec,
  CartoonExpression,
  CartoonSceneActorState,
  CartoonSceneSpec,
  CartoonStoryProject,
  CartoonTimeOfDay,
  CartoonWeatherType,
  VideoAspectRatio,
  VideoResolution,
} from '../shared/types.ts';

export function getCartoonCanvasDimensions(
  aspectRatio: VideoAspectRatio,
  resolution: VideoResolution
): { width: number; height: number; logicalWidth: number; logicalHeight: number; scale: number } {
  const is1080 = resolution === '1080p';
  if (aspectRatio === '9:16') {
    const width = is1080 ? 1080 : 720;
    const height = is1080 ? 1920 : 1280;
    const logicalWidth = 540;
    const logicalHeight = 960;
    return { width, height, logicalWidth, logicalHeight, scale: width / logicalWidth };
  }
  if (aspectRatio === '1:1') {
    const size = is1080 ? 1080 : 720;
    const logical = 720;
    return { width: size, height: size, logicalWidth: logical, logicalHeight: logical, scale: size / logical };
  }
  const width = is1080 ? 1920 : 1280;
  const height = is1080 ? 1080 : 720;
  const logicalWidth = 960;
  const logicalHeight = 540;
  return { width, height, logicalWidth, logicalHeight, scale: width / logicalWidth };
}

export interface TimelineSceneSpan {
  scene: CartoonSceneSpec;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export function buildProjectTimeline(scenes: CartoonSceneSpec[]): {
  spans: TimelineSceneSpan[];
  totalDurationSec: number;
} {
  let cursor = 0;
  const spans: TimelineSceneSpan[] = scenes.map((scene, index) => {
    const durationSec = Math.max(2, Number(scene.durationSec) || 5);
    const startSec = cursor;
    const endSec = cursor + durationSec;
    cursor = endSec;
    return { scene, index, startSec, endSec, durationSec };
  });
  return { spans, totalDurationSec: Math.max(2, cursor) };
}

export function findSceneAtTime(
  spans: TimelineSceneSpan[],
  timeSec: number
): { span: TimelineSceneSpan; localTimeSec: number; sceneProgress: number } {
  if (spans.length === 0) {
    throw new Error('Timeline has no scenes');
  }
  const safeTime = Math.max(0, timeSec);
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    if (safeTime < span.endSec || i === spans.length - 1) {
      const localTimeSec = Math.max(0, Math.min(span.durationSec, safeTime - span.startSec));
      const sceneProgress = Math.min(1, Math.max(0, localTimeSec / span.durationSec));
      return { span, localTimeSec, sceneProgress };
    }
  }
  const last = spans[spans.length - 1];
  return { span: last, localTimeSec: last.durationSec, sceneProgress: 1 };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function wrapMultilingualText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  if (!text) return [];
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = words[0] || '';
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const candidate = `${current} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    lines[maxLines - 1] = `${lines[maxLines - 1]}...`;
  }
  return lines;
}

export function computeMouthAperture(
  timeSec: number,
  dialogue: string,
  sceneProgress: number,
  isTalking: boolean,
  liveAudioLevel = 0
): number {
  if (!isTalking) return 0;
  if (liveAudioLevel > 0.04) {
    return Math.min(1, 0.2 + liveAudioLevel * 0.9);
  }
  const clean = dialogue.trim();
  if (!clean) return 0.25 + 0.45 * Math.abs(Math.sin(timeSec * 11));
  const charIdx = Math.min(clean.length - 1, Math.floor(sceneProgress * clean.length));
  const code = clean.charCodeAt(charIdx) || 65;
  if (code === 32 || code === 44 || code === 46 || code === 2404) {
    return 0.14;
  }
  return 0.28 + 0.72 * Math.abs(Math.sin(timeSec * 12.5 + (code % 7) * 0.7));
}

function drawWeatherParticles(
  ctx: CanvasRenderingContext2D,
  weather: CartoonWeatherType,
  w: number,
  h: number,
  t: number
) {
  if (weather === 'clear') return;
  ctx.save();
  if (weather === 'sunbeams') {
    for (let i = 0; i < 4; i++) {
      const x = w * (0.14 + i * 0.24) + Math.sin(t * 0.6 + i) * 18;
      const grad = ctx.createLinearGradient(x, 0, x + 70, h * 0.75);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x - 16, 0);
      ctx.lineTo(x + 34, 0);
      ctx.lineTo(x + 125, h * 0.75);
      ctx.lineTo(x + 35, h * 0.75);
      ctx.closePath();
      ctx.fill();
    }
  } else if (weather === 'rain') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 38; i++) {
      const rx = ((i * 83 + t * 180) % (w + 60)) - 30;
      const ry = ((i * 117 + t * 540) % (h * 0.85));
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 8, ry + 18);
      ctx.stroke();
    }
  } else if (weather === 'fireflies') {
    for (let i = 0; i < 20; i++) {
      const fx = ((i * 97 + Math.sin(t * 1.1 + i) * 34) % (w - 40)) + 20;
      const fy = h * 0.22 + ((i * 53 + Math.cos(t * 0.9 + i) * 26) % (h * 0.5));
      const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.8 + i));
      ctx.fillStyle = `rgba(163, 230, 53, ${pulse})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (weather === 'stars') {
    for (let i = 0; i < 32; i++) {
      const sx = ((i * 71) % (w - 24)) + 12;
      const sy = ((i * 43) % (h * 0.52)) + 16;
      const twinkle = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.4 + i * 0.9));
      ctx.fillStyle = `rgba(248, 250, 252, ${twinkle})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 2) + 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, alpha = 0.88) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.arc(22, -6, 24, 0, Math.PI * 2);
  ctx.arc(46, 0, 18, 0, Math.PI * 2);
  ctx.arc(24, 6, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCartoonSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  bg: CartoonBackgroundType,
  w: number,
  h: number,
  groundY: number,
  t: number,
  parallaxOffset: number,
  sceneTitle: string,
  timeOfDay: CartoonTimeOfDay = 'day'
) {
  const ink = '#1e1b2e';

  // Sky / Wall Base
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
  if (bg === 'night' || bg === 'space') {
    skyGrad.addColorStop(0, bg === 'space' ? '#050816' : '#0f172a');
    skyGrad.addColorStop(0.6, bg === 'space' ? '#1e1b4b' : '#1e293b');
    skyGrad.addColorStop(1, '#312e81');
  } else if (bg === 'courtroom') {
    skyGrad.addColorStop(0, '#fffbeb');
    skyGrad.addColorStop(0.55, '#fde68a');
    skyGrad.addColorStop(1, '#d97706');
  } else if (bg === 'darbar') {
    skyGrad.addColorStop(0, '#4c1d95');
    skyGrad.addColorStop(0.55, '#9d174d');
    skyGrad.addColorStop(1, '#f59e0b');
  } else if (bg === 'school') {
    skyGrad.addColorStop(0, '#fef9c3');
    skyGrad.addColorStop(1, '#fde047');
  } else if (bg === 'city') {
    skyGrad.addColorStop(0, '#0284c7');
    skyGrad.addColorStop(0.6, '#7dd3fc');
    skyGrad.addColorStop(1, '#bae6fd');
  } else if (bg === 'river') {
    skyGrad.addColorStop(0, '#0ea5e9');
    skyGrad.addColorStop(0.65, '#bae6fd');
    skyGrad.addColorStop(1, '#fef08a');
  } else if (bg === 'forest') {
    skyGrad.addColorStop(0, '#38bdf8');
    skyGrad.addColorStop(0.6, '#bbf7d0');
    skyGrad.addColorStop(1, '#86efac');
  } else {
    // village
    skyGrad.addColorStop(0, '#38bdf8');
    skyGrad.addColorStop(0.6, '#bae6fd');
    skyGrad.addColorStop(1, '#fef08a');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, groundY);

  if (timeOfDay === 'dawn' && bg !== 'night' && bg !== 'space') {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.24)';
    ctx.fillRect(0, 0, w, groundY);
  } else if (timeOfDay === 'golden-hour' && bg !== 'night' && bg !== 'space') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.fillRect(0, 0, w, groundY);
  } else if (timeOfDay === 'night' && bg !== 'night' && bg !== 'space') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(0, 0, w, groundY);
  }

  // Indoor architectural scenes
  if (bg === 'courtroom' || bg === 'darbar' || bg === 'school') {
    if (bg === 'courtroom' || bg === 'darbar') {
      const colCount = w > h ? 4 : 3;
      for (let i = 0; i < colCount; i++) {
        const cx = ((i + 0.5) / colCount) * w + parallaxOffset * 0.25;
        ctx.fillStyle = bg === 'darbar' ? '#fbbf24' : '#f59e0b';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.fillRect(cx - 16, 16, 32, groundY - 16);
        ctx.strokeRect(cx - 16, 16, 32, groundY - 16);
      }
      // Curtains on edges
      ctx.fillStyle = bg === 'darbar' ? '#991b1b' : '#b91c1c';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w * 0.14, 0);
      ctx.quadraticCurveTo(w * 0.08, groundY * 0.45, w * 0.12, groundY);
      ctx.lineTo(0, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w, 0);
      ctx.lineTo(w * 0.86, 0);
      ctx.quadraticCurveTo(w * 0.92, groundY * 0.45, w * 0.88, groundY);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center Plaque / Banner
      const plaqueW = Math.min(260, w * 0.56);
      const plaqueX = (w - plaqueW) / 2 + parallaxOffset * 0.15;
      ctx.fillStyle = '#451a03';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, plaqueX, 34, plaqueW, 44, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 14px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        bg === 'darbar' ? '★ રાજ દરબાર ★' : '⚖ ન્યાયાલય / COURT ⚖',
        w / 2 + parallaxOffset * 0.15,
        61
      );
      ctx.textAlign = 'left';

      // Judge bench in middle
      const benchW = Math.min(220, w * 0.46);
      const benchX = (w - benchW) / 2;
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      drawRoundedRect(ctx, benchX, groundY - 76, benchW, 76, 8);
      ctx.fill();
      ctx.stroke();
    } else {
      // School blackboard + sunlit window
      const boardW = Math.min(320, w * 0.62);
      const boardX = (w - boardW) / 2 + parallaxOffset * 0.2;
      ctx.fillStyle = '#14532d';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, boardX, 46, boardW, 128, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#dcfce7';
      ctx.font = 'bold 15px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sceneTitle.slice(0, 28), boardX + boardW / 2, 106);
      ctx.fillText('A · B · C · ૧ · ૨ · ૩', boardX + boardW / 2, 136);
      ctx.textAlign = 'left';
    }

    // Polished wooden floor
    const floorGrad = ctx.createLinearGradient(0, groundY, 0, h);
    floorGrad.addColorStop(0, '#b45309');
    floorGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();
    return;
  }

  // Sun / Moon / Planet
  if (bg === 'night' || bg === 'space') {
    const mx = w * 0.78 + parallaxOffset * 0.2;
    const my = h * 0.16;
    ctx.fillStyle = bg === 'space' ? '#38bdf8' : '#fef9c3';
    ctx.beginPath();
    ctx.arc(mx, my, 32, 0, Math.PI * 2);
    ctx.fill();
    if (bg === 'space') {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(mx, my, 58, 16, -0.28, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    const sx = w * 0.76 + parallaxOffset * 0.15;
    const sy = h * 0.16;
    const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 68);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.5, 'rgba(251, 191, 36, 0.35)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(sx, sy, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting Clouds (outdoor skies)
  if (bg !== 'space') {
    for (let c = 0; c < 4; c++) {
      const cx = ((c * (w * 0.34) + t * (16 + c * 4)) % (w + 140)) - 70;
      const cy = h * (0.1 + (c % 2) * 0.08);
      drawCloud(ctx, cx, cy, 0.8 + (c % 2) * 0.25, bg === 'night' ? 0.18 : 0.85);
    }
  }

  // Distant Mountains / Skyline
  if (bg === 'city') {
    const bCount = Math.max(7, Math.floor(w / 68));
    for (let i = 0; i < bCount; i++) {
      const bx = i * (w / bCount) + parallaxOffset * 0.35;
      const bw = w / bCount - 6;
      const bh = 90 + ((i * 53) % 120);
      ctx.fillStyle = i % 2 === 0 ? '#1e293b' : '#334155';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, groundY - bh, bw, bh);
      ctx.strokeRect(bx, groundY - bh, bw, bh);
      // Glowing windows
      ctx.fillStyle = '#fde047';
      for (let wy = groundY - bh + 14; wy < groundY - 22; wy += 22) {
        for (let wx = bx + 10; wx < bx + bw - 14; wx += 18) {
          if ((wx + wy + i) % 3 !== 0) {
            ctx.fillRect(wx, wy, 8, 11);
          }
        }
      }
    }
  } else {
    ctx.fillStyle = bg === 'night' || bg === 'space' ? '#1e293b' : bg === 'mountain' ? '#334155' : '#4ade80';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = 0; x <= w + 40; x += 40) {
      const peakAmp = bg === 'mountain' ? 88 : 34;
      const y = groundY - (bg === 'mountain' ? 92 : 58) - Math.abs(Math.sin((x - parallaxOffset * 0.4) * 0.011)) * peakAmp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, groundY);
    ctx.closePath();
    ctx.fill();
  }

  // Village Cottages or Forest Trees
  if (bg === 'village') {
    const houseX = w * 0.18 + parallaxOffset * 0.6;
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.fillRect(houseX, groundY - 82, 88, 82);
    ctx.strokeRect(houseX, groundY - 82, 88, 82);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(houseX - 10, groundY - 82);
    ctx.lineTo(houseX + 44, groundY - 126);
    ctx.lineTo(houseX + 98, groundY - 82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(houseX + 32, groundY - 46, 24, 46);
    ctx.strokeRect(houseX + 32, groundY - 46, 24, 46);
  }

  if (bg === 'forest' || bg === 'village' || bg === 'river' || bg === 'mountain') {
    const treePositions = [0.08, 0.88];
    treePositions.forEach((ratio, idx) => {
      const tx = w * ratio + parallaxOffset * 0.7;
      const sway = Math.sin(t * 2.1 + idx) * 4;
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.fillRect(tx - 10, groundY - 90, 20, 90);
      ctx.strokeRect(tx - 10, groundY - 90, 20, 90);

      ctx.fillStyle = idx === 0 ? '#16a34a' : '#15803d';
      ctx.beginPath();
      ctx.arc(tx + sway, groundY - 115, 42, 0, Math.PI * 2);
      ctx.arc(tx - 24 + sway * 0.7, groundY - 92, 30, 0, Math.PI * 2);
      ctx.arc(tx + 24 + sway * 0.7, groundY - 92, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  // Ground Plane (River water or Lush grass/earth)
  const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
  if (bg === 'space') {
    groundGrad.addColorStop(0, '#475569');
    groundGrad.addColorStop(1, '#1e293b');
  } else if (bg === 'city') {
    groundGrad.addColorStop(0, '#475569');
    groundGrad.addColorStop(1, '#0f172a');
  } else if (bg === 'river') {
    groundGrad.addColorStop(0, '#22c55e');
    groundGrad.addColorStop(0.28, '#0284c7');
    groundGrad.addColorStop(1, '#0369a1');
  } else if (bg === 'night') {
    groundGrad.addColorStop(0, '#065f46');
    groundGrad.addColorStop(1, '#022c22');
  } else {
    groundGrad.addColorStop(0, '#22c55e');
    groundGrad.addColorStop(0.35, '#16a34a');
    groundGrad.addColorStop(1, '#14532d');
  }
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, groundY, w, h - groundY);

  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  if (bg === 'river') {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const rx = ((i * 140 + t * 55) % (w + 80)) - 40;
      const ry = groundY + 46 + (i % 3) * 18;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + 26, ry - 5, rx + 52, ry);
      ctx.stroke();
    }
  } else if (bg === 'forest' || bg === 'village') {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.2;
    for (let gx = 16; gx < w; gx += 32) {
      const sway = Math.sin(t * 2.8 + gx * 0.05) * 4;
      ctx.beginPath();
      ctx.moveTo(gx, groundY + 4);
      ctx.lineTo(gx + sway, groundY - 11);
      ctx.stroke();
    }
  }
}

function drawFacialExpression(
  ctx: CanvasRenderingContext2D,
  expression: CartoonExpression,
  mouthAperture: number,
  isBlink: boolean,
  headRadius: number,
  t: number
) {
  const ink = '#1e1b2e';
  const eyeY = -headRadius * 0.14;
  const eyeSpan = headRadius * 0.34;

  // Eyebrows
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  [-1, 1].forEach((side) => {
    const bx = side * eyeSpan;
    const by = eyeY - 12;
    ctx.beginPath();
    if (expression === 'angry') {
      ctx.moveTo(bx - 7 * side, by - 3);
      ctx.lineTo(bx + 7 * side, by + 4);
    } else if (expression === 'sad') {
      ctx.moveTo(bx - 7 * side, by + 3);
      ctx.lineTo(bx + 7 * side, by - 3);
    } else if (expression === 'surprised') {
      ctx.moveTo(bx - 7, by - 5);
      ctx.quadraticCurveTo(bx, by - 9, bx + 7, by - 5);
    } else {
      ctx.moveTo(bx - 7, by);
      ctx.quadraticCurveTo(bx, by - 3, bx + 7, by);
    }
    ctx.stroke();
  });

  // Eyes
  const eyeSize = expression === 'surprised' ? 7.2 : 5.8;
  [-1, 1].forEach((side) => {
    const ex = side * eyeSpan;
    if (isBlink) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 6, eyeY);
      ctx.lineTo(ex + 6, eyeY);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeSize, eyeSize * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const lookOffset = expression === 'thinking' ? Math.sin(t * 2) * 1.8 : 1.2;
      ctx.fillStyle = '#14111f';
      ctx.beginPath();
      ctx.arc(ex + lookOffset, eyeY + 0.5, expression === 'surprised' ? 2.4 : 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + lookOffset - 1, eyeY - 1.2, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Mouth
  const mouthY = headRadius * 0.36;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  if (mouthAperture > 0.16) {
    const openH = 4 + mouthAperture * 10;
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.ellipse(0, mouthY, 9, openH * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Tongue accent
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + openH * 0.25, 5, Math.max(2, openH * 0.28), 0, 0, Math.PI);
    ctx.fill();
  } else if (expression === 'happy') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, mouthY - 2, 10, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'sad') {
    ctx.beginPath();
    ctx.arc(0, mouthY + 6, 8, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
  } else if (expression === 'angry') {
    ctx.beginPath();
    ctx.moveTo(-9, mouthY + 2);
    ctx.lineTo(0, mouthY - 3);
    ctx.lineTo(9, mouthY + 2);
    ctx.stroke();
  } else if (expression === 'surprised') {
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 1, 5.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-6, mouthY);
    ctx.quadraticCurveTo(0, mouthY + 2, 7, mouthY - 1);
    ctx.stroke();
  }
}

function drawArticulatedCartoonCharacter(
  ctx: CanvasRenderingContext2D,
  char: CartoonCharacterSpec,
  actorState: CartoonSceneActorState,
  x: number,
  groundY: number,
  sceneProgress: number,
  t: number,
  isSpeaker: boolean,
  dialogue: string,
  liveAudioLevel: number
) {
  const action: CartoonAction = actorState.action;
  const expression: CartoonExpression = isSpeaker ? 'talking' : actorState.expression;
  const buildMul =
    char.bodyBuild === 'broad' ? 1.18 : char.bodyBuild === 'slim' ? 0.86 : char.bodyBuild === 'compact' ? 0.95 : 1.0;

  // Articulation kinematics
  const speedFreq = action === 'run' ? 13 : action === 'walk' ? 6.8 : action === 'dance' ? 7.5 : 3.2;
  const stridePhase = t * speedFreq;
  const isMoving = action === 'walk' || action === 'run';

  let legSwing = 0;
  let armSwingLeft = 0;
  let armSwingRight = 0;
  let jumpArcY = 0;
  let squashX = 1;
  let squashY = 1;
  let torsoLean = 0;
  let bobY = Math.sin(t * 2.8) * 2;
  let sitDropY = 0;

  if (action === 'walk') {
    legSwing = Math.sin(stridePhase) * 0.55;
    armSwingLeft = -Math.sin(stridePhase) * 0.45;
    armSwingRight = Math.sin(stridePhase) * 0.45;
    bobY = -Math.abs(Math.sin(stridePhase)) * 5;
    torsoLean = 0.04;
  } else if (action === 'run') {
    legSwing = Math.sin(stridePhase) * 0.92;
    armSwingLeft = -Math.sin(stridePhase) * 0.85;
    armSwingRight = Math.sin(stridePhase) * 0.85;
    bobY = -Math.abs(Math.sin(stridePhase)) * 9;
    torsoLean = 0.16;
  } else if (action === 'sit') {
    sitDropY = 20;
    bobY = Math.sin(t * 2.2) * 1.4;
    legSwing = -1.25;
    armSwingLeft = 0.25 + Math.sin(t * 2.4) * 0.08;
    armSwingRight = -0.25 - Math.sin(t * 2.4) * 0.08;
  } else if (action === 'jump') {
    const jWave = Math.sin(t * 3.8);
    const height = Math.max(0, jWave);
    jumpArcY = -height * 54;
    if (height < 0.08) {
      squashX = 1.12;
      squashY = 0.88;
    } else if (height > 0.65) {
      squashX = 0.92;
      squashY = 1.08;
    }
    legSwing = height * 0.4;
    armSwingLeft = -height * 1.4 - 0.3;
    armSwingRight = height * 1.4 + 0.3;
  } else if (action === 'dance') {
    bobY = -Math.abs(Math.sin(stridePhase)) * 10;
    torsoLean = Math.sin(stridePhase * 0.5) * 0.12;
    legSwing = Math.sin(stridePhase) * 0.35;
    armSwingLeft = -1.1 + Math.sin(stridePhase) * 0.6;
    armSwingRight = 1.1 + Math.cos(stridePhase) * 0.6;
  } else if (action === 'wave') {
    armSwingRight = -2.2 + Math.sin(t * 9.5) * 0.38;
    armSwingLeft = 0.2;
  } else if (action === 'talk') {
    armSwingLeft = -0.35 + Math.sin(t * 6.5) * 0.35;
    armSwingRight = 0.45 + Math.cos(t * 7.2) * 0.42;
    bobY = Math.sin(t * 5) * 3;
  }

  const charScale = Math.max(0.75, Math.min(1.3, char.scale || 1));
  const ink = '#1e1b2e';

  ctx.save();
  ctx.translate(x, groundY + (actorState.yOffset || 0));

  // Ground shadow shrinks nicely during jumps
  const shadowScale = Math.max(0.45, 1 + jumpArcY / 110);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 34 * charScale * shadowScale, 8 * charScale * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Motion trail lines when running
  if (action === 'run') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2.2;
    for (let m = 0; m < 3; m++) {
      const mx = -actorState.facing * (34 + m * 12);
      const my = -35 - m * 24 + jumpArcY;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx - actorState.facing * 20, my);
      ctx.stroke();
    }
  }

  // Apply facing, scale, squash/stretch, jump, sit drop, and torso lean
  ctx.translate(0, jumpArcY + bobY + sitDropY);
  ctx.scale(actorState.facing * charScale * squashX, charScale * squashY);
  ctx.rotate(torsoLean);

  // Speaker glow halo on stage floor/backdrop
  if (isSpeaker) {
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -68, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const hipY = -44;
  const shoulderY = -88;
  const torsoW = 24 * buildMul;
  const headR = char.species === 'elephant' ? 30 : char.species === 'lion' ? 29 : 26;
  const headY = -124;

  // Seated stool/cushion prop when sitting
  if (action === 'sit') {
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    drawRoundedRect(ctx, -torsoW * 0.95, hipY - 4, torsoW * 1.9, 26, 6);
    ctx.fill();
    ctx.stroke();
  }

  // LEGS (articulated at hips)
  [-1, 1].forEach((legSide, idx) => {
    const angle = action === 'sit' ? legSwing : idx === 0 ? legSwing : -legSwing;
    ctx.save();
    ctx.translate(legSide * (torsoW * 0.42), hipY);
    ctx.rotate(angle);
    ctx.fillStyle = char.species === 'human' ? char.pantsColor : char.shirtColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, -7, 0, 14, 34, 6);
    ctx.fill();
    ctx.stroke();
    // Shoe / Foot
    ctx.fillStyle = char.species === 'human' ? '#0f172a' : char.accentColor;
    drawRoundedRect(ctx, -7, 30, 18, 9, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // Back Arm (left in facing space)
  ctx.save();
  ctx.translate(-torsoW * 0.88, shoulderY);
  ctx.rotate(armSwingLeft);
  ctx.fillStyle = char.species === 'human' ? char.shirtColor : char.skinTone;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -6, 0, 12, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(0, 36, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // TORSO
  ctx.fillStyle = char.shirtColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.8;
  drawRoundedRect(ctx, -torsoW, shoulderY - 4, torsoW * 2, 50, 14);
  ctx.fill();
  ctx.stroke();

  // Outfit collar / scarf / robot core
  if (char.species === 'robot') {
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, -12, shoulderY + 8, 24, 20, 5);
    ctx.fill();
    ctx.fillStyle = char.accentColor;
    ctx.beginPath();
    ctx.arc(0, shoulderY + 18, 6 + Math.sin(t * 6) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (char.accessory === 'scarf' || char.accessory === 'badge') {
    ctx.fillStyle = char.accentColor;
    drawRoundedRect(ctx, -torsoW * 0.72, shoulderY - 2, torsoW * 1.44, 10, 5);
    ctx.fill();
    ctx.stroke();
  }

  // Front Arm (right in facing space)
  ctx.save();
  ctx.translate(torsoW * 0.88, shoulderY);
  ctx.rotate(armSwingRight);
  ctx.fillStyle = char.species === 'human' ? char.shirtColor : char.skinTone;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -6, 0, 12, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(0, 36, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // HEAD GROUP
  ctx.save();
  ctx.translate(0, headY);
  const headTilt = isMoving ? Math.sin(stridePhase) * 0.04 : Math.sin(t * 2.2) * 0.03;
  ctx.rotate(headTilt);

  // Lion mane / Elephant ears behind head
  if (char.species === 'lion') {
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    for (let m = 0; m < 10; m++) {
      const a = (m / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (headR * 0.92), Math.sin(a) * (headR * 0.92), 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (char.species === 'elephant') {
    const earFlap = Math.sin(t * 5) * 4;
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(-headR - 6, 2, 16, 24 + earFlap * 0.3, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(headR + 6, 2, 16, 24 + earFlap * 0.3, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (char.species === 'dog') {
    const earFlop = Math.sin(t * 6) * 0.12;
    ctx.fillStyle = char.hairColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-headR + 2, 6, 9, 17, -0.25 + earFlop, 0, Math.PI * 2);
    ctx.ellipse(headR - 2, 6, 9, 17, 0.25 - earFlop, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (char.species === 'bird') {
    const crestBob = Math.sin(t * 5) * 3;
    ctx.fillStyle = char.hairColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-6, -headR + 2);
    ctx.lineTo(0, -headR - 14 + crestBob);
    ctx.lineTo(8, -headR + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.species === 'monkey') {
    ctx.fillStyle = char.shirtColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    [-headR - 4, headR + 4].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  } else if (char.species === 'deer') {
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    [-1, 1].forEach((s) => {
      ctx.beginPath();
      ctx.moveTo(s * 10, -headR + 4);
      ctx.lineTo(s * 20, -headR - 18);
      ctx.moveTo(s * 15, -headR - 8);
      ctx.lineTo(s * 24, -headR - 10);
      ctx.stroke();
    });
  }

  // Head Shape
  ctx.fillStyle = char.skinTone;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.8;
  if (char.species === 'robot') {
    drawRoundedRect(ctx, -headR, -headR, headR * 2, headR * 1.9, 12);
    ctx.fill();
    ctx.stroke();
    // Antenna
    ctx.beginPath();
    ctx.moveTo(0, -headR);
    ctx.lineTo(0, -headR - 14);
    ctx.stroke();
    ctx.fillStyle = char.accentColor;
    ctx.beginPath();
    ctx.arc(0, -headR - 17, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Hair / Hat / Turban / Crown
  if (char.species === 'human') {
    ctx.fillStyle = char.hairColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    if (char.hairStyle === 'spiky') {
      ctx.beginPath();
      ctx.moveTo(-headR + 2, -6);
      ctx.lineTo(-18, -headR - 10);
      ctx.lineTo(-4, -headR - 4);
      ctx.lineTo(8, -headR - 13);
      ctx.lineTo(22, -headR - 3);
      ctx.lineTo(headR - 2, -6);
      ctx.quadraticCurveTo(0, -18, -headR + 2, -6);
      ctx.fill();
      ctx.stroke();
    } else if (char.hairStyle === 'turban') {
      ctx.fillStyle = char.accentColor;
      ctx.beginPath();
      ctx.ellipse(0, -headR * 0.68, headR + 4, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(5, -headR * 0.8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (char.hairStyle === 'crown' || char.accessory === 'crown') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-20, -headR + 5);
      ctx.lineTo(-18, -headR - 16);
      ctx.lineTo(-6, -headR - 6);
      ctx.lineTo(0, -headR - 20);
      ctx.lineTo(6, -headR - 6);
      ctx.lineTo(18, -headR - 16);
      ctx.lineTo(20, -headR + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (char.hairStyle === 'cap') {
      ctx.fillStyle = char.accentColor;
      ctx.beginPath();
      ctx.arc(0, -headR * 0.35, headR * 0.96, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-headR * 0.2, -headR * 0.42, headR * 1.3, 6);
      ctx.strokeRect(-headR * 0.2, -headR * 0.42, headR * 1.3, 6);
    } else if (char.hairStyle === 'wig') {
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.arc(0, -headR * 0.25, headR * 1.06, Math.PI * 0.92, Math.PI * 0.08);
      ctx.fill();
      ctx.stroke();
    } else if (char.hairStyle === 'ponytail' || char.hairStyle === 'bob') {
      ctx.beginPath();
      ctx.arc(0, -6, headR * 1.03, Math.PI * 0.9, Math.PI * 0.1);
      ctx.fill();
      ctx.stroke();
      if (char.hairStyle === 'ponytail') {
        ctx.beginPath();
        ctx.ellipse(-headR - 4, 2, 8, 16, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // Facial Expressions + Blink + Lip-Sync
  const isBlink = (t + (char.name.charCodeAt(0) % 5) * 0.4) % 3.6 > 3.44;
  const mouthAperture = computeMouthAperture(t, dialogue, sceneProgress, isSpeaker, liveAudioLevel);
  drawFacialExpression(ctx, expression, mouthAperture, isBlink, headR, t);

  // Elephant Trunk / Bird Beak / Dog Nose
  if (char.species === 'elephant') {
    const trunkCurl = Math.sin(t * 4) * 5;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 4);
    ctx.quadraticCurveTo(22, 12, 16 + trunkCurl, 28);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.stroke();
  } else if (char.species === 'bird') {
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, 2);
    ctx.lineTo(headR + 10, 7);
    ctx.lineTo(6, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.species === 'dog') {
    ctx.fillStyle = '#14111f';
    ctx.beginPath();
    ctx.ellipse(8, 3, 5.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Accessories: Glasses / Mustache
  if (char.accessory === 'glasses') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-16, -headR * 0.34, 13, 10);
    ctx.strokeRect(3, -headR * 0.34, 13, 10);
    ctx.beginPath();
    ctx.moveTo(-3, -headR * 0.24);
    ctx.lineTo(3, -headR * 0.24);
    ctx.stroke();
  } else if (char.accessory === 'mustache') {
    ctx.fillStyle = char.hairColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(-6, headR * 0.2, 7, 3.4, -0.15, 0, Math.PI * 2);
    ctx.ellipse(6, headR * 0.2, 7, 3.4, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore(); // end head

  // Dance music notes
  if (action === 'dance') {
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('♪', -44, -135 - Math.abs(Math.sin(t * 4)) * 12);
    ctx.fillText('♫', 34, -148 - Math.abs(Math.cos(t * 4)) * 12);
  }

  ctx.restore(); // end character root

  // Character name tag & speech pointer above head (never flipped by character facing!)
  const bubbleY = groundY + (actorState.yOffset || 0) + jumpArcY - 178 * charScale;
  ctx.save();
  ctx.font = 'bold 11px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
  const label = isSpeaker ? `💬 ${char.name}` : char.name;
  const pillW = Math.min(130, ctx.measureText(label).width + 18);
  ctx.fillStyle = isSpeaker ? 'rgba(16, 185, 129, 0.92)' : 'rgba(15, 23, 42, 0.78)';
  ctx.strokeStyle = isSpeaker ? '#6ee7b7' : 'rgba(148, 163, 184, 0.4)';
  ctx.lineWidth = 1.4;
  drawRoundedRect(ctx, x - pillW / 2, bubbleY, pillW, 22, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isSpeaker ? '#022c22' : '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, bubbleY + 15);
  ctx.textAlign = 'left';
  ctx.restore();
}

function renderSingleCartoonScene(
  ctx: CanvasRenderingContext2D,
  project: CartoonStoryProject,
  scene: CartoonSceneSpec,
  sceneIndex: number,
  totalScenes: number,
  w: number,
  h: number,
  sceneProgress: number,
  t: number,
  liveAudioLevel: number
) {
  const isVertical = project.aspectRatio === '9:16';
  const groundY = isVertical ? h * 0.67 : h * 0.71;

  // Compute camera transform
  let camZoom = 1;
  let camX = 0;
  if (scene.camera === 'zoom-in') {
    camZoom = 1 + sceneProgress * 0.1;
  } else if (scene.camera === 'zoom-out') {
    camZoom = 1.1 - sceneProgress * 0.1;
  } else if (scene.camera === 'pan-left') {
    camX = 28 * (0.5 - sceneProgress);
  } else if (scene.camera === 'pan-right') {
    camX = -28 * (0.5 - sceneProgress);
  } else if (scene.camera === 'follow-speaker') {
    const speakerActor = scene.actors.find((a) => a.characterId === scene.speakerCharacterId);
    if (speakerActor) {
      const sx = speakerActor.startX + (speakerActor.targetX - speakerActor.startX) * sceneProgress;
      camZoom = 1.06;
      camX = (0.5 - sx) * 65;
    }
  }

  ctx.save();
  ctx.translate(w / 2 + camX, h / 2);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-w / 2, -h / 2);

  drawCartoonSceneBackdrop(
    ctx,
    scene.background,
    w,
    h,
    groundY,
    t,
    camX * 0.5,
    scene.title,
    scene.timeOfDay ?? 'day'
  );

  drawWeatherParticles(ctx, scene.weather, w, h, t);

  // Draw all actors in scene sorted slightly by yOffset
  const charMap = new Map(project.characters.map((c) => [c.id, c]));
  scene.actors.forEach((actorState) => {
    const char = charMap.get(actorState.characterId);
    if (!char) return;
    const normX =
      actorState.startX + (actorState.targetX - actorState.startX) * sceneProgress;
    const pixelX = Math.max(56, Math.min(w - 56, normX * w));
    const isSpeaker = actorState.characterId === scene.speakerCharacterId;
    drawArticulatedCartoonCharacter(
      ctx,
      char,
      actorState,
      pixelX,
      groundY,
      sceneProgress,
      t,
      isSpeaker,
      scene.dialogue,
      liveAudioLevel
    );
  });

  ctx.restore();

  // Top-left minimal scene indicator
  ctx.save();
  ctx.fillStyle = 'rgba(3, 7, 6, 0.72)';
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 1.4;
  drawRoundedRect(ctx, 16, 16, 148, 28, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`SCENE ${sceneIndex + 1} / ${totalScenes}`, 28, 34);
  ctx.restore();
}

export function renderCartoonFrameAtTime(
  ctx: CanvasRenderingContext2D,
  project: CartoonStoryProject,
  globalTimeSec: number,
  liveAudioLevel = 0
): { currentSceneIndex: number; totalDurationSec: number; sceneProgress: number } {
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
  const nextSpan = spans[span.index + 1];

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, logicalWidth, logicalHeight);

  // Scene Transition blending over final 0.55s of a scene when a next scene exists
  const transWindow = 0.55;
  const timeLeft = span.durationSec - localTimeSec;
  if (nextSpan && timeLeft < transWindow && timeLeft >= 0) {
    const transProgress = 1 - timeLeft / transWindow; // 0 -> 1
    const transitionType = span.scene.transition;

    renderSingleCartoonScene(
      ctx,
      project,
      span.scene,
      span.index,
      spans.length,
      logicalWidth,
      logicalHeight,
      sceneProgress,
      globalTimeSec,
      liveAudioLevel
    );

    ctx.save();
    if (transitionType === 'slide-left') {
      ctx.translate(logicalWidth * (1 - transProgress), 0);
    } else if (transitionType === 'wipe-right') {
      ctx.beginPath();
      ctx.rect(0, 0, logicalWidth * transProgress, logicalHeight);
      ctx.clip();
    } else if (transitionType === 'zoom-crossfade') {
      ctx.globalAlpha = transProgress;
      const z = 1.08 - transProgress * 0.08;
      ctx.translate(logicalWidth / 2, logicalHeight / 2);
      ctx.scale(z, z);
      ctx.translate(-logicalWidth / 2, -logicalHeight / 2);
    } else {
      ctx.globalAlpha = transProgress;
    }

    renderSingleCartoonScene(
      ctx,
      project,
      nextSpan.scene,
      nextSpan.index,
      spans.length,
      logicalWidth,
      logicalHeight,
      0.02,
      globalTimeSec,
      0
    );
    ctx.restore();
  } else {
    renderSingleCartoonScene(
      ctx,
      project,
      span.scene,
      span.index,
      spans.length,
      logicalWidth,
      logicalHeight,
      sceneProgress,
      globalTimeSec,
      liveAudioLevel
    );
  }

  // Bottom Safe-Zone Subtitle Card (Gujarati / Hindi / English)
  const subtitleText = (span.scene.caption || span.scene.dialogue || span.scene.title).trim();
  const speaker = project.characters.find((c) => c.id === span.scene.speakerCharacterId);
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
  drawRoundedRect(ctx, cardMargin, cardY, cardW, cardH, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (speaker) {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    drawRoundedRect(ctx, cardMargin + 14, cardY + 12, 136, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 12px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(speaker.name.slice(0, 18), cardMargin + 22, cardY + 27);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = `bold ${isVertical ? 17 : 18}px system-ui, "Noto Sans Gujarati", "Noto Sans Devanagari", sans-serif`;
  const lines = wrapMultilingualText(ctx, subtitleText, cardW - 32, isVertical ? 3 : 2);
  lines.forEach((line, idx) => {
    ctx.fillText(line, cardMargin + 16, cardY + 54 + idx * 23);
  });
  ctx.restore();

  ctx.restore();
  return { currentSceneIndex: span.index, totalDurationSec, sceneProgress };
}
