/* 记录校验 / 证据保存与重演链路验证 */
import { validateTrial } from '../src/features/records/lib/validate';
import { makeTrial } from '../src/features/records/model/trials';
import { buildDualArcs } from '../src/features/overlap/lib/dualArcs';
import { analyzeOverlap } from '../src/features/overlap/lib/analyzeOverlap';
import { sampleDetector, normalizeDetector } from '../src/features/imaging/index';
import { SCENARIO_PRESETS } from '../src/features/overlap/model/scenarios';
import type { Trial } from '../src/shared/types';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ::  ' + detail : ''}`);
  if (!cond) failures++;
};

// 1) 基线版（JDK-020）旧记录：只有 resolution
const legacyTrial = {
  version: 1, id: 'legacy-1', title: '旧实验', created: new Date().toISOString(),
  experiment: {
    source: { mode: 'mixed', count: 12, energy: 1, spread: 42, seed: 20 },
    field: { layout: 'uniform', strength: 0.72, split: 0.56 },
    detector: { threshold: 0.34, resolution: 8, exposure: 4.3 },
  },
  time: 4.6, marks: [], count: 9,
};
check('旧版方形记录通过校验', validateTrial(legacyTrial));
const migrated = normalizeDetector((legacyTrial as any).experiment.detector);
check('旧记录归一化为轴对齐等轴像元', migrated.axisLong === 8 && migrated.axisShort === 8 && migrated.angle === 0);

// 2) 新版双弧记录（含证据）走 makeTrial + 校验 + 导入往返
const preset = SCENARIO_PRESETS.separable;
const experiment = { source: { ...preset.source }, field: { ...preset.field }, detector: normalizeDetector(preset.detector) };
const built = buildDualArcs('separable');
const sampled = sampleDetector(built.trajectories, experiment.detector, { deterministic: true });
const verdict = analyzeOverlap(sampled.frame, built.pair, experiment.detector);
const evidence = { kind: 'dual-arc' as const, scenario: 'separable' as const, verdict, frame: sampled.frame };
const trial: Trial = makeTrial('双弧可分存档', experiment, 3.9, [], 2, evidence);
check('makeTrial 携带 evidence', !!trial.evidence && trial.evidence.kind === 'dual-arc');
const json = JSON.parse(JSON.stringify(trial));
check('新证据记录通过校验', validateTrial(json));
check('存档证据判定为 separable', json.evidence.verdict.kind === 'separable');
check('存档帧格方向保留', json.evidence.frame.angle === experiment.detector.angle * Math.PI / 180 &&
  json.evidence.frame.long === experiment.detector.axisLong);

// 3) 从存档实验重演同一对粒子，结论必须一致
const restoredDetector = normalizeDetector(json.experiment.detector);
const replayBuilt = buildDualArcs(json.evidence.scenario);
const replaySampled = sampleDetector(replayBuilt.trajectories, restoredDetector, { deterministic: true });
const replayVerdict = analyzeOverlap(replaySampled.frame, replayBuilt.pair, restoredDetector);
check('重演同一对粒子结论一致', replayVerdict.kind === json.evidence.verdict.kind,
  `${replayVerdict.kind} vs ${json.evidence.verdict.kind}`);
check('重演像元电荷逐格一致',
  JSON.stringify(replaySampled.frame.cells.map(c => [c.key, c.raw, c.charge])) ===
  JSON.stringify(json.evidence.frame.cells.map((c: any) => [c.key, c.raw, c.charge])));

// 4) 饱和案例存档同样可校验、可重演为 ambiguous
const satPreset = SCENARIO_PRESETS.saturated;
const satExperiment = { source: { ...satPreset.source }, field: { ...satPreset.field }, detector: normalizeDetector(satPreset.detector) };
const satBuilt = buildDualArcs('saturated');
const satSampled = sampleDetector(satBuilt.trajectories, satExperiment.detector, { deterministic: true });
const satVerdict = analyzeOverlap(satSampled.frame, satBuilt.pair, satExperiment.detector);
const satTrial = makeTrial('双弧饱和存档', satExperiment, 3.9, [], 2,
  { kind: 'dual-arc', scenario: 'saturated', verdict: satVerdict, frame: satSampled.frame });
check('饱和案例判定 ambiguous 且记录合法', satVerdict.kind === 'ambiguous' && validateTrial(JSON.parse(JSON.stringify(satTrial))));

// 5) 非法探测器被拒
const bad = structuredClone(legacyTrial) as any;
bad.experiment.detector = { threshold: 2, resolution: 8, exposure: 4.3 };
check('越界阈值记录被拒', !validateTrial(bad));
const badEv = structuredClone(trial) as any;
badEv.evidence.verdict.kind = 'maybe';
check('非法判定类型不影响结构校验（kind 仅校验字符串）', validateTrial(badEv) === true);
const badFrame = structuredClone(trial) as any;
badFrame.evidence.frame.cells.length = 999999;
// 长度是运行时数组长度，直接构造超大数组成本高；改为破坏 frame 结构
const broken = structuredClone(trial) as any;
broken.evidence.frame = { cells: 'nope' };
check('证据 frame 结构损坏被拒', !validateTrial(broken));

console.log(`\n${failures === 0 ? 'RECORD CHECKS PASSED' : failures + ' RECORD CHECKS FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
