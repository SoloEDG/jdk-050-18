import type { DetectorConfig, DualArcScenario, FieldConfig, Point, SourceConfig } from '../../../shared/types';

/** 一条人工构造的圆弧假设（两轨之一），C 为共同中心/交点。 */
export interface ArcSpec {
  id: 'A' | 'B';
  label: string;
  color: string;
  /** 两弧共同经过的重叠中心 */
  center: Point;
  /** 在 C 点的切线方向角（弧度，画布坐标） */
  heading: number;
  /** 带符号曲率 1/R（正=向左转） */
  curvature: number;
  radius: number;
  /** 弧长参数范围（相对 C，s=0 即 C） */
  sMin: number;
  sMax: number;
  step: number;
  /** 每个采样点的沉积电荷（两轨相同，保证总亮度相等） */
  chargePerSample: number;
}

export interface DualArcPair {
  id: DualArcScenario;
  title: string;
  subtitle: string;
  center: Point;
  arcs: [ArcSpec, ArcSpec];
  samplesPerArc: number;
  totalChargePerArc: number;
  /** 该案例想演示的结论（由分析器在预设探测器下复算确认） */
  expected: 'separable' | 'ambiguous';
  brief: string;
}

export interface ScenarioPreset {
  id: DualArcScenario;
  title: string;
  source: SourceConfig;
  field: FieldConfig;
  detector: DetectorConfig;
  seek: number;
}

export const OVERLAP_CENTER: Point = { x: 502, y: 330 };

/**
 * 两条方向不同、中心相同、单轨总亮度相等的弧。
 * 两弧在 C 点切线夹角约 84°，曲率方向相反，形成明显的 X 形重叠响应。
 */
function makePair(id: DualArcScenario): DualArcPair {
  const saturated = id === 'saturated';
  const chargePerSample = saturated ? 0.82 : 0.56;
  const common = {
    center: OVERLAP_CENTER,
    sMin: -180,
    sMax: 180,
    step: 5,
    chargePerSample,
  };
  const arcA: ArcSpec = {
    ...common,
    id: 'A',
    label: '弧 A · 缓弯方向',
    color: '#79e8cc',
    heading: 0.36, // ≈20.6°
    curvature: 1 / 260,
    radius: 260,
  };
  const arcB: ArcSpec = {
    ...common,
    id: 'B',
    label: '弧 B · 陡弯方向',
    color: '#f7c783',
    heading: -1.12, // ≈ -64.2°
    curvature: -1 / 225,
    radius: 225,
  };
  const samplesPerArc = Math.round((common.sMax - common.sMin) / common.step) + 1;
  return {
    id,
    title: saturated ? '案例二 · 饱和后的下界邻证' : '案例一 · 微弱跨格邻证',
    subtitle: saturated ? '中心相同 · 两轨总亮度相等 · 邻格饱和' : '中心相同 · 两轨总亮度相等 · 弱邻信号未饱和',
    center: OVERLAP_CENTER,
    arcs: [arcA, arcB],
    samplesPerArc,
    totalChargePerArc: Number((samplesPerArc * chargePerSample).toFixed(3)),
    expected: saturated ? 'ambiguous' : 'separable',
    brief: saturated
      ? '提高单沉积电荷并压低饱和限值后，区分两轨的跨格邻像元被削顶，输出只剩“≥ 饱和限值”的下界，合并与双轨仍都能解释响应。'
      : '两条弧中心与总亮度完全相同，但沿各自方向跨过旋转像元边界的微弱邻格信号保持未饱和，足以排除单轨合并。',
  };
}

export const DUAL_ARC_PAIRS: Record<DualArcScenario, DualArcPair> = {
  separable: makePair('separable'),
  saturated: makePair('saturated'),
};

const baseSource = (scenario: DualArcScenario): SourceConfig => ({
  mode: 'mixed', count: 2, energy: 1, spread: 0, seed: 202612, scenario,
});
const offField: FieldConfig = { layout: 'off', strength: 0, split: 0.56 };

/** 案例一：高饱和限值 + 中等共享，诊断邻格保持定量。 */
const separableDetector: DetectorConfig = {
  threshold: 0.3,
  exposure: 7,
  axisLong: 15,
  axisShort: 6,
  angle: 14,
  sharing: 0.3,
  saturation: 2.6,
};

/** 案例二：同样的格方向与共享，压低饱和限值，邻格证据削顶为下界。 */
const saturatedDetector: DetectorConfig = {
  ...separableDetector,
  saturation: 0.42,
};

export const SCENARIO_PRESETS: Record<DualArcScenario, ScenarioPreset> = {
  separable: {
    id: 'separable',
    title: '双弧 · 弱邻信号可分',
    source: baseSource('separable'),
    field: offField,
    detector: separableDetector,
    seek: 4.7,
  },
  saturated: {
    id: 'saturated',
    title: '双弧 · 饱和多解',
    source: baseSource('saturated'),
    field: offField,
    detector: saturatedDetector,
    seek: 4.7,
  },
};

export const SCENARIO_ORDER: DualArcScenario[] = ['separable', 'saturated'];
