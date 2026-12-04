import { DURATION, HEIGHT, WIDTH } from '../../../shared/geometry';
import type { Trial } from '../../../shared/types';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function between(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function short(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function validDetector(detector: unknown): boolean {
  if (!object(detector) ||
      !between(detector.threshold, .05, .94) ||
      !between(detector.exposure, .4, 7)) return false;
  // 旧版方格记录：只有整数 resolution
  const legacySquare = between(detector.resolution, 4, 36) && Number.isInteger(detector.resolution) &&
    detector.axisLong === undefined && detector.axisShort === undefined;
  // 新版可旋转长形像元
  const rotatedPixel = between(detector.axisLong, 8, 44) && between(detector.axisShort, 3, 24) &&
    between(detector.angle, 0, 180) && between(detector.sharing, 0, .7) &&
    between(detector.saturation, .2, 4);
  return legacySquare || rotatedPixel;
}

function validEvidence(evidence: unknown): boolean {
  if (evidence === undefined) return true;
  if (!object(evidence) || evidence.kind !== 'dual-arc' ||
      evidence.scenario !== 'separable' && evidence.scenario !== 'saturated') return false;
  if (!object(evidence.frame) || !Array.isArray(evidence.frame.cells) ||
      evidence.frame.cells.length > 20000 || !object(evidence.frame.ledger)) return false;
  if (!object(evidence.verdict) || typeof evidence.verdict.kind !== 'string' ||
      !Array.isArray(evidence.verdict.reasons) || !Array.isArray(evidence.verdict.tracks)) return false;
  return true;
}

export function validateTrial(raw: unknown): raw is Trial {
  if (!object(raw) || raw.version !== 1 || !short(raw.id, 100) || !short(raw.title, 80) ||
      !short(raw.created, 80) || !Number.isFinite(Date.parse(raw.created)) || !between(raw.time, 0, DURATION) ||
      !between(raw.count, 0, 10000) || !Number.isInteger(raw.count) || !object(raw.experiment)) return false;
  const { source, field, detector } = raw.experiment;
  if (!object(source) || !['mixed', 'alpha', 'electron', 'positron'].includes(String(source.mode)) ||
      !between(source.count, 1, 24) || !Number.isInteger(source.count) || !between(source.energy, .45, 2.1) ||
      !between(source.spread, 0, 75) || !between(source.seed, 0, 999999) || !Number.isInteger(source.seed) ||
      (source.scenario !== undefined && source.scenario !== 'separable' && source.scenario !== 'saturated')) return false;
  if (!object(field) || !['uniform', 'split', 'off'].includes(String(field.layout)) ||
      !between(field.strength, -1.5, 1.5) || !between(field.split, .2, .8)) return false;
  if (!validDetector(detector) || !validEvidence(raw.evidence)) return false;
  return Array.isArray(raw.marks) && raw.marks.length <= 100 && raw.marks.every(mark => object(mark) &&
    short(mark.id, 100) && short(mark.hitKey, 60) && short(mark.configKey, 200) && short(mark.text, 100) &&
    between(mark.time, 0, DURATION) && object(mark.at) && between(mark.at.x, 0, WIDTH) && between(mark.at.y, 0, HEIGHT));
}
