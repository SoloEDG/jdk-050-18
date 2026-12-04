import type { Experiment } from './types';

export function experimentKey({ source, field, detector }: Experiment): string {
  return [
    source.mode, source.count, source.energy, source.spread, source.seed, source.scenario ?? '',
    field.layout, field.strength, field.split,
    detector.threshold, detector.exposure,
    detector.axisLong ?? detector.resolution, detector.axisShort ?? detector.resolution,
    detector.angle ?? 0, detector.sharing ?? 0, detector.saturation ?? 1.4,
  ].join('/');
}
