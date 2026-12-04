import { clamp } from '../../../shared/geometry';
import type { DetectorConfig, Hit } from '../../../shared/types';

export const initialDetector: DetectorConfig = {
  threshold: 0.34,
  exposure: 4.3,
  axisLong: 16,
  axisShort: 7,
  angle: 20,
  sharing: 0.18,
  saturation: 1.4,
};

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 把任意来源（当前状态 / 旧版记录 / 导入文件）的探测器配置归一化为
 * 可旋转长形像元模型；旧版方形 resolution 会迁移为两轴等长、转角 0。
 */
export function normalizeDetector(input: unknown): DetectorConfig {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<DetectorConfig>;
  // 历史记录只有方形 resolution 字段：按轴对齐方格迁移，转角保持 0
  const legacyMode = raw.axisLong === undefined && raw.axisShort === undefined
    && finiteNumber(raw.resolution);
  const legacyPitch = finiteNumber(raw.resolution) ? clamp(raw.resolution, 4, 36) : 8;
  const pick = (value: unknown, fallback: number, min: number, max: number): number =>
    finiteNumber(value) ? clamp(value, min, max) : fallback;

  const axisLong = pick(raw.axisLong, legacyPitch, 8, 44);
  const axisShort = Math.max(3, pick(raw.axisShort, legacyPitch, 3, 24));
  return {
    threshold: pick(raw.threshold, initialDetector.threshold, 0.05, 0.94),
    exposure: pick(raw.exposure, initialDetector.exposure, 0.4, 7),
    axisLong,
    axisShort: Math.min(axisShort, axisLong),
    angle: pick(raw.angle, legacyMode ? 0 : initialDetector.angle, 0, 180),
    sharing: pick(raw.sharing, initialDetector.sharing, 0, 0.7),
    saturation: pick(raw.saturation, initialDetector.saturation, 0.2, 4),
    resolution: finiteNumber(raw.resolution) ? raw.resolution : undefined,
  };
}

export function visibleHits(hits: Hit[], time: number, detector: DetectorConfig): Hit[] {
  const first = Math.max(0, time - detector.exposure);
  return hits.filter(hit => hit.time >= first - 0.001 && hit.time <= time + 0.001);
}
