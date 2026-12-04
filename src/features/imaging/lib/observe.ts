import type { DetectorConfig, Hit, Trajectory } from '../../../shared/types';
import { sampleDetector } from './pixelEngine';

/** 旧接口：仅返回像元观测点（方格采样已升级为可旋转长形像元引擎）。 */
export function observe(trajectories: Trajectory[], detector: DetectorConfig, seed: number): Hit[] {
  return sampleDetector(trajectories, detector, { seed, stride: 3 }).hits;
}
