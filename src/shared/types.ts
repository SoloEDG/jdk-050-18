export type Species = 'electron' | 'positron' | 'alpha';
export type SourceMode = Species | 'mixed';
export type FieldLayout = 'uniform' | 'split' | 'off';
export type Charge = 'negative' | 'positive' | 'unclear';
export type DualArcScenario = 'separable' | 'saturated';
export type ViewMode = 'reconstruct' | 'pixels' | 'evidence';

export interface Point { x: number; y: number }
export interface SourceConfig {
  mode: SourceMode; count: number; energy: number; spread: number; seed: number;
  /** 内置双弧对照对：设置后粒子由确定性双弧几何生成，而非随机发射 */
  scenario?: DualArcScenario;
}
export interface FieldConfig { layout: FieldLayout; strength: number; split: number }
export interface DetectorConfig {
  threshold: number;
  exposure: number;
  /** 长轴尺寸（画布 px） */
  axisLong: number;
  /** 短轴尺寸（画布 px） */
  axisShort: number;
  /** 格方向旋转角（度，0–180），长轴方向 */
  angle: number;
  /** 相邻像元电荷共享比例 0–0.7 */
  sharing: number;
  /** 单像元饱和限值（电荷单位 CU） */
  saturation: number;
  /** 旧版方格节距，仅用于迁移历史记录 */
  resolution?: number;
}
export interface Experiment { source: SourceConfig; field: FieldConfig; detector: DetectorConfig }
export interface Particle {
  id: number; species: Species; position: Point; angle: number; momentum: number; emitted: number
}
export interface TrackPoint extends Point { time: number; signal: number }
export interface Trajectory { particle: Particle; points: TrackPoint[]; /** 证据轨标签（双弧对照为 'A'/'B'） */ label?: string }
export interface Hit extends TrackPoint { key: string; merged: number }
export interface Detection {
  id: string; points: Hit[]; charge: Charge; confidence: number; radius: number | null; merged: number
}
export interface Mark { id: string; hitKey: string; at: Point; time: number; text: string; configKey: string }

/** 单个原始像元读出口（某一帧、某一旋转格坐标） */
export interface PixelCell {
  key: string;
  frame: number;
  time: number;
  i: number;
  j: number;
  /** 像元中心（画布坐标） */
  x: number;
  y: number;
  /** 格方向角（弧度，长轴方向）与两轴尺寸 */
  angle: number;
  long: number;
  short: number;
  /** 饱和前累积电荷（核算用，守恒量） */
  raw: number;
  /** 实际输出电荷 = min(raw, saturation) */
  charge: number;
  saturated: boolean;
  /** 饱和后输出仅为下界 */
  lowerBound: boolean;
  /** 电荷分配次数 */
  deposits: number;
  /** 各轨注入该像元的饱和前电荷（按轨核算） */
  tracks: Record<string, number>;
}

export interface ChargeLedger {
  /** 被阈值接受的沉积电荷总量 */
  deposited: number;
  byTrack: Record<string, number>;
  /** 落入沉积所在核心像元的电荷 */
  allocatedCore: number;
  /** 经电荷共享分到相邻像元的电荷 */
  allocatedNeighbor: number;
  /** 全部像元饱和前总量（应等于 deposited） */
  rawTotal: number;
  /** 像元实际输出总量（削顶后） */
  outputTotal: number;
  /** 饱和削去的电荷 */
  clipped: number;
  cells: number;
  saturatedCells: number;
  conservationError: number;
}

export interface PixelFrameData {
  angle: number;
  long: number;
  short: number;
  sharing: number;
  saturation: number;
  cells: PixelCell[];
  ledger: ChargeLedger;
}

export type OverlapVerdictKind = 'separable' | 'ambiguous';

export interface EvidenceTrack {
  id: string;
  label: string;
  color: string;
  tangentDeg: number;
  /** 证据链上的读出口 key（用于画布高亮） */
  cellKeys: string[];
  /** 去重后的格坐标 i:j */
  latticeKeys: string[];
  /** 诊断邻信号的实际输出电荷合计 */
  reportedCharge: number;
  /** 诊断邻信号饱和前电荷合计 */
  rawCharge: number;
  unsaturatedCells: number;
  saturatedCells: number;
  /** 出现过饱和读出口的去重格数 */
  censoredLattice: number;
  /** 可作为定量证据的未饱和连续格数 */
  chainCells: number;
  resolved: boolean;
}

export interface OverlapVerdict {
  kind: OverlapVerdictKind;
  title: string;
  summary: string;
  site: Point & { radius: number };
  reasons: string[];
  tracks: EvidenceTrack[];
  metrics: {
    angleSeparationDeg: number;
    dualResidualPx: number;
    mergeResidualPx: number;
    censoredReadouts: number;
    conservationError: number;
  };
}

/** 随记录保存的原始证据：格方向 + 原始像元帧 + 当时判定 */
export interface TrialEvidence {
  kind: 'dual-arc';
  scenario: DualArcScenario;
  verdict: OverlapVerdict;
  frame: PixelFrameData;
}

export interface Trial { version: 1; id: string; title: string; created: string; experiment: Experiment; time: number; marks: Mark[]; count: number; evidence?: TrialEvidence }
