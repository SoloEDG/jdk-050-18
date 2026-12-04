import type {
  DetectorConfig, EvidenceTrack, OverlapVerdict, PixelCell, PixelFrameData,
} from '../../../shared/types';
import { arcPolyline, distanceToPolyline } from './dualArcs';
import type { DualArcPair } from '../model/scenarios';

/**
 * 诊断带：紧贴共同中心、两弧开始分叉的跨格邻区。
 * 跳过 s∈[0, NEAR) 的共享核心（那里两轨电荷重合，不具方向区分力）。
 */
const WING_NEAR = 8;
const WING_FAR = 58;
/** 像元输出中可作为定量邻证的最小电荷（CU） */
const CELL_FLOOR = 0.08;
/** 每条轨至少需要多少个去重的未饱和邻格才能构成方向链 */
const CHAIN_MIN = 4;
const ANGLE_MIN = 20;

export interface TrackDiagnostics {
  cells: PixelCell[];
  unsaturated: PixelCell[];
  saturated: PixelCell[];
  latticeKeys: string[];
  /** 存在未饱和定量读出口、且从未被饱和削顶的格 */
  quantitativeKeys: string[];
  /** 出现过饱和读出口的格 */
  censoredKeys: string[];
  reportedCharge: number;
  rawCharge: number;
}

export function trackDiagnostics(cells: PixelCell[]): TrackDiagnostics {
  const unsaturated = cells.filter(cell => !cell.saturated && cell.charge >= CELL_FLOOR);
  const saturated = cells.filter(cell => cell.saturated);
  const latticeKeys = [...new Set(cells.map(cell => `${cell.i}:${cell.j}`))];
  const censoredKeys = [...new Set(saturated.map(cell => `${cell.i}:${cell.j}`))];
  const censoredSet = new Set(censoredKeys);
  const quantitativeKeys = [...new Set(unsaturated.map(cell => `${cell.i}:${cell.j}`))]
    .filter(key => !censoredSet.has(key));
  return {
    cells,
    unsaturated,
    saturated,
    latticeKeys,
    quantitativeKeys,
    censoredKeys,
    reportedCharge: cells.reduce((sum, cell) => sum + cell.charge, 0),
    rawCharge: cells.reduce((sum, cell) => sum + cell.raw, 0),
  };
}

function angleBetweenLines(a: number, b: number): number {
  let diff = Math.abs(((a - b) * 180) / Math.PI) % 180;
  if (diff > 90) diff = 180 - diff;
  return diff;
}

function wingLinesFor(arc: DualArcPair['arcs'][number]) {
  return [
    arcPolyline(arc, -WING_FAR, -WING_NEAR),
    arcPolyline(arc, WING_NEAR, WING_FAR),
  ];
}

export function analyzeOverlap(
  frame: PixelFrameData,
  pair: DualArcPair,
  detector: DetectorConfig,
): OverlapVerdict {
  const band = Math.max(detector.axisShort * 0.95, 6);
  const wingLines = pair.arcs.map(wingLinesFor);
  const distanceToWings = (cell: PixelCell, trackIndex: number): number =>
    Math.min(...wingLines[trackIndex].map(line => distanceToPolyline(cell, line)));

  // 把近重叠带内的像元读出口分配到最近的弧翼；两带在该区间已几何分离。
  const buckets: [PixelCell[], PixelCell[]] = [[], []];
  for (const cell of frame.cells) {
    const dA = distanceToWings(cell, 0);
    const dB = distanceToWings(cell, 1);
    if (dA <= band && dA <= dB) buckets[0].push(cell);
    else if (dB <= band) buckets[1].push(cell);
  }

  const diagnostics = buckets.map(bucket => trackDiagnostics(bucket));
  const angleSeparationDeg = angleBetweenLines(pair.arcs[0].heading, pair.arcs[1].heading);

  // 分辨判据（只使用探测器实际输出与饱和标志，不使用真值归因）：
  //  1) 两方向几何夹角足够；
  //  2) 每轨都有 ≥ CHAIN_MIN 个未饱和、未削顶的跨格邻格构成定量方向链；
  //  3) 诊断邻链中没有任何饱和削顶格——一旦关键邻格饱和，其电荷只剩下界，
  //     弱邻信号的定量分配不可恢复，合并与双轨均相容。
  const tracks: EvidenceTrack[] = pair.arcs.map((arc, index) => {
    const diag = diagnostics[index];
    const resolved = diag.quantitativeKeys.length >= CHAIN_MIN && diag.censoredKeys.length === 0;
    return {
      id: arc.id,
      label: arc.label,
      color: arc.color,
      tangentDeg: Math.round((arc.heading * 180 / Math.PI) * 10) / 10,
      cellKeys: diag.cells.map(cell => cell.key),
      latticeKeys: diag.latticeKeys,
      reportedCharge: round2(diag.reportedCharge),
      rawCharge: round2(diag.rawCharge),
      unsaturatedCells: diag.unsaturated.length,
      saturatedCells: diag.saturated.length,
      censoredLattice: diag.censoredKeys.length,
      chainCells: diag.quantitativeKeys.length,
      resolved,
    };
  });

  // 拟合残差：双轨各走自己的翼线；单轨合并只能选一个方向（含中线候选）。
  const dualResidualPx = mean(buckets[0].map(cell => distanceToWings(cell, 0))
    .concat(buckets[1].map(cell => distanceToWings(cell, 1))));
  const midHeading = (pair.arcs[0].heading + pair.arcs[1].heading) / 2;
  const midCurvature = (pair.arcs[0].curvature + pair.arcs[1].curvature) / 2;
  const mergeCandidates = [
    pair.arcs[0],
    pair.arcs[1],
    { ...pair.arcs[0], heading: midHeading, curvature: midCurvature },
  ];
  const allCells = buckets[0].concat(buckets[1]);
  const mergeResidualPx = Math.min(...mergeCandidates.map(candidate => {
    const lines = wingLinesFor(candidate);
    return mean(allCells.map(cell => Math.min(...lines.map(line => distanceToPolyline(cell, line)))));
  }));

  const censoredReadouts = tracks.reduce((sum, track) => sum + track.saturatedCells, 0);
  const bothResolved = tracks.every(track => track.resolved);
  const separable = angleSeparationDeg >= ANGLE_MIN && bothResolved;

  const reasons: string[] = [];
  reasons.push(
    `重叠中心 (${pair.center.x}, ${pair.center.y})：两弧中心坐标相同，单轨总亮度均为 ${pair.totalChargePerArc.toFixed(2)} CU，亮度对称本身不能合并或拆分。`,
  );

  const [tA, tB] = tracks;
  if (separable) {
    reasons.push(
      `弧 A 方向（切线 ${tA.tangentDeg}°）在重叠旁的跨格邻带内有 ${tA.chainCells} 个未饱和邻格连成方向链，诊断输出合计 ${tA.reportedCharge.toFixed(2)} CU（饱和前 ${tA.rawCharge.toFixed(2)} CU）。`,
    );
    reasons.push(
      `弧 B 方向（切线 ${tB.tangentDeg}°）同样有 ${tB.chainCells} 个未饱和邻格、${tB.reportedCharge.toFixed(2)} CU 的微弱邻信号；两轨切线夹角 ${angleSeparationDeg.toFixed(0)}°。`,
    );
    reasons.push(
      `双轨拟合平均残差 ${dualResidualPx.toFixed(1)} px，而任一单弧合并模型残差 ${mergeResidualPx.toFixed(1)} px；诊断邻格均低于 ${detector.saturation.toFixed(2)} CU 饱和限值，电荷为可核算的定量值。`,
    );
    reasons.push('判定：跨格弱邻信号足以排除“两条弧实为一条合并响应”的假设，该重叠处可分。');
  } else {
    for (const track of tracks) {
      if (track.censoredLattice > 0) {
        reasons.push(
          `${track.label} 的跨格诊断链中有 ${track.censoredLattice} 个格（${track.saturatedCells} 个读出口）触及 ${detector.saturation.toFixed(2)} CU 饱和限值，输出被削顶为 ${detector.saturation.toFixed(2)} CU，仅保留“饱和前 ≥ ${detector.saturation.toFixed(2)} CU”的下界；该方向可定量的未饱和邻格只剩 ${track.chainCells} 个。`,
        );
      } else if (track.chainCells < CHAIN_MIN) {
        reasons.push(
          `${track.label} 的跨格邻信号低于检出下限：定量方向链仅 ${track.chainCells} 格（至少需要 ${CHAIN_MIN} 格），弱邻证不足。`,
        );
      }
    }
    reasons.push(
      `几何上两切线夹角仍有 ${angleSeparationDeg.toFixed(0)}°（双轨残差 ${dualResidualPx.toFixed(1)} px、单合并残差 ${mergeResidualPx.toFixed(1)} px），但饱和下界无法恢复邻格之间的电荷分配，弱邻证不再能排除合并。`,
    );
    reasons.push('判定：双轨解释与单轨合并解释都与现存（削顶）像元输出相容，该重叠处仍有多解。');
  }

  return {
    kind: separable ? 'separable' : 'ambiguous',
    title: separable ? '该重叠处可分' : '该重叠处仍有多解',
    summary: separable
      ? '未饱和的跨格弱邻信号构成两条独立方向链，合并假设被排除。'
      : '决定性邻格饱和，输出只剩下界，无法在合并与双轨之间唯一裁决。',
    site: { x: pair.center.x, y: pair.center.y, radius: band + 30 },
    reasons,
    tracks,
    metrics: {
      angleSeparationDeg: round1(angleSeparationDeg),
      dualResidualPx: round2(dualResidualPx),
      mergeResidualPx: round2(mergeResidualPx),
      censoredReadouts,
      conservationError: frame.ledger.conservationError,
    },
  };
}

function mean(values: number[]): number {
  if (values.length === 0) return Infinity;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
