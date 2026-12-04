import { HEIGHT, WIDTH, clamp } from '../../../shared/geometry';
import type {
  Detection, DetectorConfig, FieldConfig, Hit, Mark, OverlapVerdict, PixelCell, Point, ViewMode,
} from '../../../shared/types';
import { forEachLatticeLine, gridBasis } from '../lib/pixelEngine';

const colors = { negative: '#79e8cc', positive: '#f7c783', unclear: '#e6a2c3' };
const random = seeded(43);
const grain = Array.from({ length: 2450 }, () => [random() * WIDTH, random() * HEIGHT, random() * 0.33]);

interface ArcLine {
  id: string;
  color: string;
  center: Point;
  heading: number;
  curvature: number;
}

interface Plate {
  hits: Hit[];
  detections: Detection[];
  selected: string;
  time: number;
  field: FieldConfig;
  marks: Mark[];
  grid: boolean;
  view: ViewMode;
  detector: DetectorConfig;
  pixels: PixelCell[];
  overlap: OverlapVerdict | null;
  arcs: ArcLine[] | null;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function traceCellPath(ctx: CanvasRenderingContext2D, cell: PixelCell, inflate = 0) {
  ctx.save();
  ctx.translate(cell.x, cell.y);
  ctx.rotate(cell.angle);
  ctx.beginPath();
  ctx.rect(-cell.long / 2 - inflate, -cell.short / 2 - inflate, cell.long + inflate * 2, cell.short + inflate * 2);
  return ctx;
}

function paintPixelCell(ctx: CanvasRenderingContext2D, cell: PixelCell, saturation: number, dim: boolean) {
  const level = clamp(cell.charge / saturation, 0.04, 1);
  const ctx2 = traceCellPath(ctx, cell);
  if (cell.saturated) {
    ctx2.fillStyle = dim ? 'rgba(247,199,131,0.30)' : 'rgba(247,199,131,0.62)';
    ctx2.fill();
    ctx2.clip();
    ctx2.strokeStyle = 'rgba(96,62,18,0.5)';
    ctx2.lineWidth = 1;
    for (let x = -cell.long; x < cell.long * 1.5; x += 4) {
      ctx2.beginPath();
      ctx2.moveTo(x, -cell.short);
      ctx2.lineTo(x + cell.short * 1.6, cell.short);
      ctx2.stroke();
    }
  } else {
    ctx2.fillStyle = `rgba(150,235,208,${(dim ? 0.08 : 0.15) + 0.4 * level})`;
    ctx2.fill();
    ctx2.strokeStyle = `rgba(190,246,224,${dim ? 0.14 : 0.32})`;
    ctx2.lineWidth = 0.6;
    ctx2.stroke();
  }
  ctx2.restore();
  // 像元边框（饱和格用亮色实线）
  const ctx3 = traceCellPath(ctx, cell);
  ctx3.strokeStyle = cell.saturated ? 'rgba(255,222,170,0.92)' : 'rgba(180,240,220,0.22)';
  ctx3.lineWidth = cell.saturated ? 1 : 0.5;
  ctx3.stroke();
  ctx3.restore();
}

function highlightEvidenceCell(ctx: CanvasRenderingContext2D, cell: PixelCell, color: string, saturated: boolean) {
  const ctx2 = traceCellPath(ctx, cell, 1.1);
  ctx2.strokeStyle = color;
  ctx2.lineWidth = 1.6;
  ctx2.shadowColor = color;
  ctx2.shadowBlur = 5;
  if (saturated) ctx2.setLineDash([3, 2]);
  ctx2.stroke();
  ctx2.setLineDash([]);
  ctx2.restore();
}

function traceArc(ctx: CanvasRenderingContext2D, arc: ArcLine, sFrom: number, sTo: number) {
  const rho = 1 / arc.curvature;
  const phi = arc.heading;
  const ox = arc.center.x + rho * -Math.sin(phi);
  const oy = arc.center.y + rho * Math.cos(phi);
  const steps = Math.max(10, Math.ceil(Math.abs(sTo - sFrom) / 4));
  ctx.beginPath();
  for (let k = 0; k <= steps; k++) {
    const s = sFrom + (sTo - sFrom) * (k / steps);
    const theta = phi - Math.PI / 2 + arc.curvature * s;
    const x = ox + rho * Math.cos(theta);
    const y = oy + rho * Math.sin(theta);
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
}

function arcPointAt(arc: ArcLine, s: number): Point {
  const rho = 1 / arc.curvature;
  const phi = arc.heading;
  const ox = arc.center.x + rho * -Math.sin(phi);
  const oy = arc.center.y + rho * Math.cos(phi);
  const theta = phi - Math.PI / 2 + arc.curvature * s;
  return { x: ox + rho * Math.cos(theta), y: oy + rho * Math.sin(theta) };
}

function drawLattice(ctx: CanvasRenderingContext2D, detector: DetectorConfig, alpha: number) {
  const basis = gridBasis(detector);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDTH, HEIGHT);
  ctx.clip();
  ctx.strokeStyle = `rgba(121,232,204,${alpha})`;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  forEachLatticeLine(WIDTH, HEIGHT, basis, (a, b) => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); });
  ctx.stroke();
  ctx.restore();
}

function drawEvidenceOverlay(ctx: CanvasRenderingContext2D, plate: Plate) {
  const verdict = plate.overlap;
  const arcs = plate.arcs ?? [];
  if (verdict && arcs.length) {
    // 两条轨的证据带（近重叠分叉段）
    ctx.save();
    ctx.lineCap = 'round';
    for (const arc of arcs) {
      const track = verdict.tracks.find(t => t.id === arc.id);
      if (!track) continue;
      ctx.strokeStyle = arc.color;
      ctx.globalAlpha = 0.13;
      ctx.lineWidth = plate.detector.axisShort * 2.1;
      traceArc(ctx, arc, -58, -8); ctx.stroke();
      traceArc(ctx, arc, 8, 58); ctx.stroke();
    }
    ctx.restore();

    // 高亮属于两轨证据链的实际像元读出口
    const owner = new Map<string, { color: string; saturated: boolean }>();
    for (const track of verdict.tracks) {
      for (const key of track.cellKeys) {
        const cell = plate.pixels.find(pixel => pixel.key === key);
        if (cell) owner.set(key, { color: track.color, saturated: cell.saturated });
      }
    }
    for (const cell of plate.pixels) {
      const mark = owner.get(cell.key);
      if (mark) highlightEvidenceCell(ctx, cell, mark.color, mark.saturated);
    }

    // 圆弧假设中心线与轨标签
    ctx.save();
    ctx.font = '600 12px "Source Sans 3","PingFang SC",sans-serif';
    ctx.textBaseline = 'middle';
    for (const arc of arcs) {
      ctx.strokeStyle = arc.color;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 6;
      ctx.setLineDash([7, 5]);
      traceArc(ctx, arc, -180, 180);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      const labelAt = arcPointAt(arc, 78);
      ctx.fillStyle = arc.color;
      ctx.shadowColor = '#04110c';
      ctx.shadowBlur = 5;
      ctx.fillText(`轨 ${arc.id} 证据`, Math.min(WIDTH - 96, labelAt.x + 12), Math.max(16, labelAt.y - 12));
    }
    ctx.restore();

    // 共同重叠中心标记
    const site = verdict.site;
    ctx.save();
    ctx.strokeStyle = '#fff0af';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(site.x, site.y, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(site.x - 16, site.y); ctx.lineTo(site.x - 6, site.y);
    ctx.moveTo(site.x + 6, site.y); ctx.lineTo(site.x + 16, site.y);
    ctx.moveTo(site.x, site.y - 16); ctx.lineTo(site.x, site.y - 6);
    ctx.moveTo(site.x, site.y + 6); ctx.lineTo(site.x, site.y + 16);
    ctx.stroke();
    ctx.font = '11px monospace';
    ctx.fillStyle = '#fff0af';
    ctx.shadowColor = '#04110c';
    ctx.shadowBlur = 4;
    ctx.fillText('重叠 C', site.x + 15, site.y - 14);
    ctx.restore();
  }
}

export function drawPlate(ctx: CanvasRenderingContext2D, plate: Plate) {
  const background = ctx.createRadialGradient(610, 302, 42, 510, 340, 660);
  background.addColorStop(0, '#17382f');
  background.addColorStop(.65, '#0e221d');
  background.addColorStop(1, '#091612');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [x, y, opacity] of grain) {
    ctx.fillStyle = `rgba(180,230,198,${opacity * .26})`;
    ctx.fillRect(x, y, 1.1, 1.1);
  }
  if (plate.grid) {
    ctx.strokeStyle = '#699a8b29';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 50; x < WIDTH; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, HEIGHT); }
    for (let y = 55; y < HEIGHT; y += 55) { ctx.moveTo(0, y); ctx.lineTo(WIDTH, y); }
    ctx.stroke();
  }
  if (plate.field.layout === 'split') {
    const split = plate.field.split * WIDTH;
    ctx.fillStyle = '#da928619';
    ctx.fillRect(split, 0, WIDTH - split, HEIGHT);
    ctx.strokeStyle = '#f2aa7c9c';
    ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.moveTo(split, 0); ctx.lineTo(split, HEIGHT); ctx.stroke();
    ctx.setLineDash([]);
  }

  if (plate.view === 'reconstruct') {
    for (const hit of plate.hits) {
      const alpha = Math.max(.23, 0.83 - (plate.time - hit.time) * .10) * hit.signal;
      ctx.fillStyle = `rgba(184,243,219,${alpha * .25})`;
      ctx.beginPath(); ctx.arc(hit.x, hit.y, hit.merged > 1 ? 7 : 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(225,255,238,${alpha})`;
      ctx.beginPath(); ctx.arc(hit.x, hit.y, hit.merged > 1 ? 2.8 : 1.9, 0, Math.PI * 2); ctx.fill();
    }
    for (const track of plate.detections) {
      const selected = plate.selected === track.id;
      ctx.globalAlpha = selected ? .97 : .66;
      ctx.strokeStyle = colors[track.charge];
      ctx.lineWidth = selected ? 3.1 : 1.4;
      ctx.shadowColor = colors[track.charge];
      ctx.shadowBlur = selected ? 13 : 7;
      ctx.beginPath();
      track.points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  } else {
    drawLattice(ctx, plate.detector, plate.view === 'evidence' ? 0.10 : 0.16);
    for (const cell of plate.pixels) {
      paintPixelCell(ctx, cell, plate.detector.saturation, plate.view === 'evidence');
    }
    if (plate.view === 'evidence') drawEvidenceOverlay(ctx, plate);
  }

  ctx.font = '13px monospace';
  ctx.fillStyle = '#add5c8';
  for (const mark of plate.marks) {
    ctx.beginPath(); ctx.arc(mark.at.x, mark.at.y, 8, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff0af'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff0af';
    ctx.fillText(mark.text, Math.min(WIDTH - 150, mark.at.x + 12), Math.max(14, mark.at.y - 10), 140);
  }
  ctx.fillStyle = '#83ac9e';
  ctx.fillText('0', 23, HEIGHT - 18);
  ctx.fillText('100 mm', WIDTH - 88, HEIGHT - 18);
}
