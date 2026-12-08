// Vector shapes for enemies and towers. Everything is drawn around (0, 0) in
// "cell units", so the same code draws on the main canvas and on the small icon
// canvases in the menus.

const TAU = Math.PI * 2;

export function polygonPath(ctx, sides, r, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let k = 0; k < sides; k++) {
    const a = rotation + (k / sides) * TAU;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function enemyPath(ctx, shape, r) {
  switch (shape) {
    case 'square':
      ctx.beginPath();
      ctx.roundRect(-r, -r, r * 2, r * 2, r * 0.25);
      break;
    case 'triangle':
      polygonPath(ctx, 3, r * 1.15, 0);
      break;
    case 'hexagon':
      polygonPath(ctx, 6, r, 0);
      break;
    case 'pentagon':
      polygonPath(ctx, 5, r);
      break;
    case 'circle':
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      break;
    case 'chevron':
      ctx.beginPath();
      ctx.moveTo(r * 1.2, 0);
      ctx.lineTo(-r * 0.9, -r);
      ctx.lineTo(-r * 0.4, 0);
      ctx.lineTo(-r * 0.9, r);
      ctx.closePath();
      break;
    case 'cross': {
      const a = r * 0.38;
      ctx.beginPath();
      ctx.moveTo(-a, -r);
      ctx.lineTo(a, -r);
      ctx.lineTo(a, -a);
      ctx.lineTo(r, -a);
      ctx.lineTo(r, a);
      ctx.lineTo(a, a);
      ctx.lineTo(a, r);
      ctx.lineTo(-a, r);
      ctx.lineTo(-a, a);
      ctx.lineTo(-r, a);
      ctx.lineTo(-r, -a);
      ctx.lineTo(-a, -a);
      ctx.closePath();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = -Math.PI / 2 + (k / 16) * TAU;
        const rr = k % 2 ? r * 0.62 : r;
        ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      break;
    }
    default:
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
  }
}

/** Draw an enemy body. `angle` is its direction of travel (only matters for some shapes). */
export function drawEnemyBody(ctx, def, { angle = 0, flash = false, spin = 0 } = {}) {
  const r = def.size;
  ctx.save();
  const rotates = def.shape === 'chevron' || def.shape === 'triangle';
  ctx.rotate(rotates ? angle : def.shape === 'star' || def.shape === 'hexagon' ? spin : 0);
  enemyPath(ctx, def.shape, r);
  ctx.fillStyle = flash ? '#ffffff' : withAlpha(def.color, 0.22);
  ctx.fill();
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = flash ? '#ffffff' : def.color;
  ctx.stroke();
  // inner detail
  if (def.shape === 'star' || def.shape === 'hexagon') {
    enemyPath(ctx, def.shape === 'star' ? 'circle' : 'hexagon', r * 0.45);
    ctx.lineWidth = 0.04;
    ctx.stroke();
  }
  ctx.restore();
}

/** Tower base plate plus turret. */
export function drawTower(ctx, type, def, { angle = -Math.PI / 2, level = 1, recoil = 0, time = 0, active = false, ghost = false } = {}) {
  const c = def.color;
  ctx.save();
  ctx.globalAlpha *= ghost ? 0.55 : 1;

  if (type === 'wall') {
    ctx.beginPath();
    ctx.roundRect(-0.44, -0.44, 0.88, 0.88, 0.1);
    ctx.fillStyle = '#1b2333';
    ctx.fill();
    ctx.lineWidth = 0.04;
    ctx.strokeStyle = '#475569';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.44, 0);
    ctx.lineTo(0.44, 0);
    ctx.moveTo(-0.1, -0.44);
    ctx.lineTo(-0.1, 0);
    ctx.moveTo(0.15, 0);
    ctx.lineTo(0.15, 0.44);
    ctx.strokeStyle = '#334155';
    ctx.stroke();
    ctx.restore();
    return;
  }

  // base plate
  ctx.beginPath();
  ctx.roundRect(-0.42, -0.42, 0.84, 0.84, 0.16);
  ctx.fillStyle = '#0b1220';
  ctx.fill();
  ctx.lineWidth = 0.045;
  ctx.strokeStyle = withAlpha(c, 0.75);
  ctx.stroke();

  // level pips
  for (let k = 0; k < level; k++) {
    ctx.beginPath();
    ctx.arc(-0.18 + k * 0.18, 0.32, 0.045, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  }

  const kick = recoil > 0 ? recoil * 0.6 : 0;
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = c;
  ctx.fillStyle = withAlpha(c, 0.25);

  if (type === 'pulse') {
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(-kick, 0);
    ctx.beginPath();
    ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.15, 0);
    ctx.lineTo(0.4, 0);
    if (level >= 2) {
      ctx.moveTo(0.15, -0.08);
      ctx.lineTo(0.36, -0.08);
      ctx.moveTo(0.15, 0.08);
      ctx.lineTo(0.36, 0.08);
    }
    ctx.stroke();
    ctx.restore();
  } else if (type === 'frost') {
    ctx.save();
    ctx.rotate(time * (active ? 1.6 : 0.4));
    for (let k = 0; k < 6; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -0.3);
      ctx.moveTo(0, -0.18);
      ctx.lineTo(-0.07, -0.25);
      ctx.moveTo(0, -0.18);
      ctx.lineTo(0.07, -0.25);
      ctx.stroke();
    }
    ctx.restore();
    polygonPath(ctx, 6, 0.1);
    ctx.fill();
    ctx.stroke();
  } else if (type === 'arc') {
    ctx.beginPath();
    ctx.arc(0, 0, 0.26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let k = 0; k < level + 1; k++) {
      const a = time * 3 + (k / (level + 1)) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0.04, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    }
  } else if (type === 'mortar') {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.roundRect(-0.22, -0.22, 0.44, 0.44, 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(0.05 - kick, -0.11, 0.3, 0.22, 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (type === 'lance') {
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(-kick, 0);
    polygonPath(ctx, 4, 0.22, 0);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.18, 0);
    ctx.lineTo(0.48, 0);
    ctx.lineWidth = 0.05;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Small icon canvas for menus and the HUD. */
export function iconCanvas(draw, size = 40) {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = size * dpr;
  canvas.style.width = canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(size * dpr, 0, 0, size * dpr, (size * dpr) / 2, (size * dpr) / 2);
  draw(ctx);
  return canvas;
}
