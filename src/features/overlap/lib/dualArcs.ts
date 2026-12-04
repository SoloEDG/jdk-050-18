import type { Particle, Trajectory, TrackPoint } from '../../../shared/types';
import { DUAL_ARC_PAIRS, type ArcSpec, type DualArcPair } from '../model/scenarios';
import type { DualArcScenario } from '../../../shared/types';

/** 由圆弧假设生成确定性轨迹点：s=0 恰好经过共同中心 C，每点独占一个 1/16 s 帧。 */
export function arcTrackPoints(arc: ArcSpec): TrackPoint[] {
  const rho = 1 / arc.curvature; // 带符号半径
  const phi = arc.heading;
  const center = {
    x: arc.center.x + rho * -Math.sin(phi),
    y: arc.center.y + rho * Math.cos(phi),
  };
  const points: TrackPoint[] = [];
  const count = Math.round((arc.sMax - arc.sMin) / arc.step);
  for (let k = 0; k <= count; k++) {
    const s = arc.sMin + k * arc.step;
    const theta = phi - Math.PI / 2 + arc.curvature * s;
    points.push({
      x: center.x + rho * Math.cos(theta),
      y: center.y + rho * Math.sin(theta),
      time: k / 16,
      signal: arc.chargePerSample,
    });
  }
  return points;
}

export interface BuiltDualArcs {
  pair: DualArcPair;
  trajectories: Trajectory[];
}

/** 重演同一对粒子：纯常量几何 + 固定参数，无随机量。 */
export function buildDualArcs(id: DualArcScenario): BuiltDualArcs {
  const pair = DUAL_ARC_PAIRS[id];
  const trajectories = pair.arcs.map((arc, index): Trajectory => {
    const particle: Particle = {
      id: index === 0 ? 101 : 102,
      species: index === 0 ? 'electron' : 'positron',
      position: { ...arc.center },
      angle: arc.heading,
      momentum: 1,
      emitted: 0,
    };
    return { particle, points: arcTrackPoints(arc), label: arc.id };
  });
  return { pair, trajectories };
}

/** 圆弧在指定弧长区间的折线采样（供距离/绘制使用）。 */
export function arcPolyline(arc: ArcSpec, sFrom: number, sTo: number, step = 4): { x: number; y: number }[] {
  const rho = 1 / arc.curvature;
  const phi = arc.heading;
  const center = {
    x: arc.center.x + rho * -Math.sin(phi),
    y: arc.center.y + rho * Math.cos(phi),
  };
  const out: { x: number; y: number }[] = [];
  const n = Math.max(2, Math.ceil(Math.abs(sTo - sFrom) / step));
  for (let k = 0; k <= n; k++) {
    const s = sFrom + (sTo - sFrom) * (k / n);
    const theta = phi - Math.PI / 2 + arc.curvature * s;
    out.push({ x: center.x + rho * Math.cos(theta), y: center.y + rho * Math.sin(theta) });
  }
  return out;
}

/** 点到折线的最短距离。 */
export function distanceToPolyline(p: { x: number; y: number }, line: { x: number; y: number }[]): number {
  let best = Infinity;
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k];
    const b = line[k + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = a.x + t * dx;
    const qy = a.y + t * dy;
    best = Math.min(best, Math.hypot(p.x - qx, p.y - qy));
  }
  return best;
}
