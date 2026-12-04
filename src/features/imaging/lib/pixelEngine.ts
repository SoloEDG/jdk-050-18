import { seeded } from '../../../shared/geometry';
import type {
  ChargeLedger, DetectorConfig, Hit, PixelCell, PixelFrameData, Point, Trajectory,
} from '../../../shared/types';

export const FRAME_RATE = 16;
const EPS = 1e-9;

export interface GridBasis {
  /** 长轴节距 a（沿 e_u） */
  a: number;
  /** 短轴节距 b（沿 e_v） */
  b: number;
  /** 长轴方向单位向量 (cos, sin) */
  cos: number;
  sin: number;
  /** 长轴转角（弧度） */
  angle: number;
}

export function gridBasis(detector: DetectorConfig): GridBasis {
  const angle = (detector.angle ?? 0) * Math.PI / 180;
  const legacy = detector.resolution ?? 8;
  return {
    a: Math.max(1, detector.axisLong ?? legacy),
    b: Math.max(1, detector.axisShort ?? detector.axisLong ?? legacy),
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    angle,
  };
}

/** 世界坐标 → 旋转格局部坐标与唯一格索引。floor 映射保证每个点只属于一个核心格。 */
export function latticeCoords(x: number, y: number, basis: GridBasis) {
  const u = x * basis.cos + y * basis.sin;
  const v = -x * basis.sin + y * basis.cos;
  const iu = Math.floor(u / basis.a);
  const jv = Math.floor(v / basis.b);
  return { u, v, i: iu, j: jv, fu: u / basis.a - iu, fv: v / basis.b - jv };
}

/** 格 (i,j) 的像元中心（矩形中心，不是角点）。 */
export function cellCenter(i: number, j: number, basis: GridBasis): Point {
  const cu = (i + 0.5) * basis.a;
  const cv = (j + 0.5) * basis.b;
  return {
    x: cu * basis.cos + cv * -basis.sin,
    y: cu * basis.sin + cv * basis.cos,
  };
}

/** 旋转矩形的四个角（世界坐标），用于原始像元绘制。 */
export function cellCorners(cell: Pick<PixelCell, 'x' | 'y' | 'angle' | 'long' | 'short'>): Point[] {
  const c = Math.cos(cell.angle);
  const s = Math.sin(cell.angle);
  const hx = cell.long / 2;
  const hy = cell.short / 2;
  const local: Point[] = [
    { x: -hx, y: -hy }, { x: hx, y: -hy }, { x: hx, y: hy }, { x: -hx, y: hy },
  ];
  return local.map(p => ({
    x: cell.x + p.x * c - p.y * s,
    y: cell.y + p.x * s + p.y * c,
  }));
}

/**
 * 遍历与画布相交的旋转格线（仅用于绘制格网）。通过把画布四角变换到格坐标
 * 求索引范围，配合 canvas clip，旋转到边缘也不会产生重复或越界绘制。
 */
export function forEachLatticeLine(
  width: number, height: number, basis: GridBasis,
  visit: (a: Point, b: Point) => void,
): void {
  const corners: Point[] = [
    { x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height },
  ];
  let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity;
  for (const p of corners) {
    const { u, v } = latticeCoords(p.x, p.y, basis);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const i0 = Math.floor(minU / basis.a) - 1;
  const i1 = Math.ceil(maxU / basis.a) + 1;
  const j0 = Math.floor(minV / basis.b) - 1;
  const j1 = Math.ceil(maxV / basis.b) + 1;
  // u = k*a 的格线：沿 e_v 方向延伸
  for (let k = i0; k <= i1; k++) {
    const u = k * basis.a;
    const p1 = { x: u * basis.cos + (minV - basis.b) * -basis.sin, y: u * basis.sin + (minV - basis.b) * basis.cos };
    const p2 = { x: u * basis.cos + (maxV + basis.b) * -basis.sin, y: u * basis.sin + (maxV + basis.b) * basis.cos };
    visit(p1, p2);
  }
  // v = k*b 的格线：沿 e_u 方向延伸
  for (let k = j0; k <= j1; k++) {
    const v = k * basis.b;
    const p1 = { x: (minU - basis.a) * basis.cos + v * -basis.sin, y: (minU - basis.a) * basis.sin + v * basis.cos };
    const p2 = { x: (maxU + basis.a) * basis.cos + v * -basis.sin, y: (maxU + basis.a) * basis.sin + v * basis.cos };
    visit(p1, p2);
  }
}

export interface SampleOptions {
  seed?: number;
  /** 确定性双弧对：关闭随机涨落与位置抖动，保证重演逐位一致 */
  deterministic?: boolean;
  /** 轨迹点采样步长（旧版为 3） */
  stride?: number;
}

interface CentroidAcc { sx: number; sy: number; weight: number }

export interface SamplingResult {
  hits: Hit[];
  frame: PixelFrameData;
}

/**
 * 把轨迹沉积采样到可旋转长形像元阵列。
 *
 * 电荷共享核算（每个被接受的沉积 q）：
 *   核心格权重 1-s；四个相邻格按沉积在格内的边界邻近度分配 s，
 *   四个邻格权重之和恰为 s —— 五次分配权重和恒为 1，
 *   因此 Σ 像元饱和前电荷 == Σ 沉积电荷（守恒，误差仅浮点量级）。
 * 饱和只裁剪输出 charge = min(raw, sat)，raw 始终保留用于核算与下界解释。
 */
export function sampleDetector(
  trajectories: Trajectory[],
  detector: DetectorConfig,
  options: SampleOptions = {},
): SamplingResult {
  const basis = gridBasis(detector);
  const random = seeded((options.seed ?? 1) ^ 0x62c004);
  const deterministic = options.deterministic === true;
  const stride = options.stride ?? 3;
  const share = Math.min(0.7, Math.max(0, detector.sharing ?? 0));
  const saturation = Math.max(0.01, detector.saturation ?? 1.4);
  const threshold = detector.threshold ?? 0.34;

  const cells = new Map<string, PixelCell>();
  const centroids = new Map<string, CentroidAcc>();
  const byTrack: Record<string, number> = {};
  let deposited = 0;
  let allocatedCore = 0;
  let allocatedNeighbor = 0;

  const allocate = (
    frame: number, i: number, j: number, px: number, py: number,
    charge: number, track: string, core: boolean,
  ) => {
    if (charge <= 0) return;
    const key = `${frame}/${i}/${j}`;
    let cell = cells.get(key);
    if (!cell) {
      const center = cellCenter(i, j, basis);
      cell = {
        key, frame, time: frame / FRAME_RATE, i, j,
        x: center.x, y: center.y,
        angle: basis.angle, long: basis.a, short: basis.b,
        raw: 0, charge: 0, saturated: false, lowerBound: false,
        deposits: 0, tracks: {},
      };
      cells.set(key, cell);
      centroids.set(key, { sx: 0, sy: 0, weight: 0 });
    }
    cell.raw += charge;
    cell.deposits += 1;
    cell.tracks[track] = (cell.tracks[track] ?? 0) + charge;
    const centroid = centroids.get(key)!;
    centroid.sx += px * charge;
    centroid.sy += py * charge;
    centroid.weight += charge;
    if (core) allocatedCore += charge;
    else allocatedNeighbor += charge;
  };

  for (const trail of trajectories) {
    const track = trail.label ?? String(trail.particle.id);
    for (let k = 0; k < trail.points.length; k += stride) {
      const point = trail.points[k];
      let q = point.signal;
      let x = point.x;
      let y = point.y;
      if (!deterministic) {
        q *= 0.77 + 0.27 * random();
        x += (random() - 0.5) * basis.b * 0.45;
        y += (random() - 0.5) * basis.b * 0.45;
      }
      if (!Number.isFinite(q) || q < threshold) continue;

      const frame = Math.round(point.time * FRAME_RATE);
      const { i, j, fu, fv } = latticeCoords(x, y, basis);

      // 核心像元保留 (1-s)，共享份额 s 按边界邻近度分给四个边邻格
      allocate(frame, i, j, x, y, q * (1 - share), track, true);
      allocate(frame, i + 1, j, x, y, q * share * fu / 2, track, false);   // +u 邻格
      allocate(frame, i - 1, j, x, y, q * share * (1 - fu) / 2, track, false); // -u
      allocate(frame, i, j + 1, x, y, q * share * fv / 2, track, false);   // +v 邻格
      allocate(frame, i, j - 1, x, y, q * share * (1 - fv) / 2, track, false); // -v

      deposited += q;
      byTrack[track] = (byTrack[track] ?? 0) + q;
    }
  }

  const list: PixelCell[] = [];
  let rawTotal = 0;
  let outputTotal = 0;
  let saturatedCells = 0;
  for (const cell of cells.values()) {
    cell.saturated = cell.raw > saturation + EPS;
    cell.charge = Math.min(cell.raw, saturation);
    cell.lowerBound = cell.saturated;
    if (cell.saturated) saturatedCells += 1;
    rawTotal += cell.raw;
    outputTotal += cell.charge;
    list.push(cell);
  }
  list.sort((a, b) => a.frame - b.frame || a.key.localeCompare(b.key));

  const ledger: ChargeLedger = {
    deposited,
    byTrack,
    allocatedCore,
    allocatedNeighbor,
    rawTotal,
    outputTotal,
    clipped: rawTotal - outputTotal,
    cells: list.length,
    saturatedCells,
    conservationError: Math.abs(deposited - rawTotal),
  };

  const hits: Hit[] = list.map(cell => {
    const centroid = centroids.get(cell.key)!;
    return {
      key: cell.key,
      x: centroid.weight > 0 ? centroid.sx / centroid.weight : cell.x,
      y: centroid.weight > 0 ? centroid.sy / centroid.weight : cell.y,
      time: cell.time,
      signal: Math.min(1, cell.charge),
      merged: cell.deposits,
    };
  }).sort((a, b) => a.time - b.time || a.key.localeCompare(b.key));

  const frameData: PixelFrameData = {
    angle: basis.angle, long: basis.a, short: basis.b,
    sharing: share, saturation, cells: list, ledger,
  };
  return { hits, frame: frameData };
}

/** 按曝光窗口过滤原始像元读出口（与 visibleHits 同一时间窗）。 */
export function visiblePixelCells(cells: PixelCell[], time: number, detector: DetectorConfig): PixelCell[] {
  const first = Math.max(0, time - detector.exposure);
  return cells.filter(cell => cell.time >= first - 0.001 && cell.time <= time + 0.001);
}
