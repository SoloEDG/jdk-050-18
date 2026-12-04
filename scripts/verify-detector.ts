/* 独立核算/判定验证脚本：esbuild 打包后用 node 运行，不进入 src 类型检查。 */
import { buildDualArcs } from '../src/features/overlap/lib/dualArcs';
import { analyzeOverlap, trackDiagnostics } from '../src/features/overlap/lib/analyzeOverlap';
import { sampleDetector, latticeCoords, gridBasis, cellCenter } from '../src/features/imaging/lib/pixelEngine';
import { SCENARIO_PRESETS } from '../src/features/overlap/model/scenarios';
import { WIDTH, HEIGHT } from '../src/shared/geometry';
import type { DetectorConfig } from '../src/shared/types';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ::  ' + detail : ''}`);
  if (!cond) failures++;
}

function runCase(id: 'separable' | 'saturated', detectorOverride?: Partial<DetectorConfig>) {
  const preset = SCENARIO_PRESETS[id];
  const detector: DetectorConfig = { ...preset.detector, ...detectorOverride };
  const { pair, trajectories } = buildDualArcs(id);
  const { frame } = sampleDetector(trajectories, detector, { deterministic: true });
  const verdict = analyzeOverlap(frame, pair, detector);
  return { pair, detector, frame, verdict };
}

for (const id of ['separable', 'saturated'] as const) {
  const { pair, detector, frame, verdict } = runCase(id);
  const L = frame.ledger;
  console.log(`\n===== ${id} | ${pair.title} =====`);
  console.log('detector', JSON.stringify(detector));
  console.log('pair totals', pair.totalChargePerArc, 'samples', pair.samplesPerArc,
    'arc headings deg', pair.arcs.map(a => (a.heading * 180 / Math.PI).toFixed(1)));
  console.log('ledger', JSON.stringify(L, null, 0));
  check(`[${id}] 守恒 deposited≈rawTotal`, Math.abs(L.deposited - L.rawTotal) < 1e-8,
    `dep=${L.deposited.toFixed(6)} raw=${L.rawTotal.toFixed(6)} err=${L.conservationError.toExponential(2)}`);
  check(`[${id}] core+neighbor=raw`, Math.abs(L.allocatedCore + L.allocatedNeighbor - L.rawTotal) < 1e-8,
    `${L.allocatedCore.toFixed(3)}+${L.allocatedNeighbor.toFixed(3)}=${(L.allocatedCore + L.allocatedNeighbor).toFixed(3)}`);
  check(`[${id}] output+clipped=raw`, Math.abs(L.outputTotal + L.clipped - L.rawTotal) < 1e-8);
  const trackSumOk = frame.cells.every(c => {
    const s = Object.values(c.tracks).reduce((a, b) => a + b, 0);
    return Math.abs(s - c.raw) < 1e-9;
  });
  check(`[${id}] 每格 tracks 之和=raw`, trackSumOk);
  check(`[${id}] 两轨沉积总量相等`, Math.abs(L.byTrack.A - L.byTrack.B) < 1e-9,
    `A=${L.byTrack.A?.toFixed(3)} B=${L.byTrack.B?.toFixed(3)}`);
  check(`[${id}] 判定符合预期 ${pair.expected}`, verdict.kind === pair.expected,
    `got=${verdict.kind} expected=${pair.expected}`);
  for (const t of verdict.tracks) {
    console.log(`  track ${t.id}: resolved=${t.resolved} chain=${t.chainCells} unsatReadouts=${t.unsaturatedCells} satReadouts=${t.saturatedCells} reported=${t.reportedCharge} raw=${t.rawCharge} keys=${t.cellKeys.length}`);
  }
  console.log('  metrics', JSON.stringify(verdict.metrics));
  verdict.reasons.forEach(r => console.log('  reason:', r));

  // 确定性：重跑 + JSON 往返
  const again = runCase(id);
  check(`[${id}] 重演判定一致`, JSON.stringify(again.verdict.kind) === JSON.stringify(verdict.kind) &&
    JSON.stringify(again.frame.cells.map(c => [c.key, c.raw, c.charge])) ===
    JSON.stringify(frame.cells.map(c => [c.key, c.raw, c.charge])));
  const restored = JSON.parse(JSON.stringify(frame)) as typeof frame;
  const v2 = analyzeOverlap(restored, pair, detector);
  check(`[${id}] 存档证据重放判定一致`, v2.kind === verdict.kind);
}

// 饱和限值扫描：观察判定翻转
console.log('\n===== saturation sweep =====');
for (const id of ['separable', 'saturated'] as const) {
  for (const sat of [0.3, 0.42, 0.6, 0.9, 1.4, 2.6, 4]) {
    const { verdict, frame } = runCase(id, { saturation: sat });
    const diag = verdict.tracks.map(t => `${t.id}:chain${t.chainCells}/sat${t.saturatedCells}/rep${t.reportedCharge}`).join(' ');
    console.log(`${id.padEnd(10)} sat=${sat.toFixed(2)} -> ${verdict.kind.padEnd(9)} cells=${frame.ledger.cells} satCells=${frame.ledger.saturatedCells} | ${diag}`);
  }
}

// 旋转映射唯一性 + 边缘不重复
console.log('\n===== rotation mapping uniqueness =====');
let mapFail = 0;
for (let angle = 0; angle <= 180; angle += 7) {
  const detector: DetectorConfig = { ...SCENARIO_PRESETS.separable.detector, angle };
  const basis = gridBasis(detector);
  const keys = new Set<string>();
  let duplicate = 0;
  const points: { x: number; y: number }[] = [];
  for (let k = 0; k < 5000; k++) {
    points.push({ x: Math.random() * WIDTH, y: Math.random() * HEIGHT });
  }
  // 边缘与边界点
  for (const x of [0, 0.001, WIDTH - 0.001, WIDTH, 500]) {
    for (const y of [0, 0.001, HEIGHT - 0.001, HEIGHT, 330]) points.push({ x, y });
  }
  for (const p of points) {
    const { i, j } = latticeCoords(p.x, p.y, basis);
    const key = `${i}:${j}`;
    if (keys.has(key) && false) { /* 不同点本就可同格 */ }
    keys.add(key);
    // 反算中心一致性：格中心映射回索引必须是自身
    const c = cellCenter(i, j, basis);
    const back = latticeCoords(c.x, c.y, basis);
    if (back.i !== i || back.j !== j) { duplicate++; mapFail++; }
    if (!Number.isFinite(i) || !Number.isFinite(j)) { mapFail++; duplicate++; }
  }
  // 同一批点经采样后 key 唯一累加（Map 语义），且每个沉积恰有一个核心格
  const { trajectories } = buildDualArcs('separable');
  const { frame } = sampleDetector(trajectories, detector, { deterministic: true });
  const readoutKeys = new Set(frame.cells.map(c => c.key));
  if (readoutKeys.size !== frame.cells.length) { mapFail++; console.log('duplicate readout keys at angle', angle); }
  if (duplicate > 0) console.log(`angle ${angle}: center roundtrip failures ${duplicate}`);
}
check('旋转 0–180° 映射/反算/key 唯一性', mapFail === 0, `failures=${mapFail}`);

// 旧记录迁移
const { normalizeDetector } = await import('../src/features/imaging/model/detector');
const legacy = normalizeDetector({ threshold: 0.5, resolution: 12, exposure: 2 });
check('旧方形 resolution 迁移为等轴、轴对齐转角0',
  legacy.axisLong === 12 && legacy.axisShort === 12 && legacy.angle === 0 &&
  legacy.sharing === 0.18 && legacy.saturation === 1.4,
  JSON.stringify(legacy));
const legacyRotated = normalizeDetector({ threshold: 0.5, resolution: 12, exposure: 2, angle: 37 });
check('旧记录若带转角则保留', legacyRotated.angle === 37);
const modern = normalizeDetector({ threshold: 0.5, exposure: 2, axisLong: 20, axisShort: 8, angle: 45, sharing: 0.4, saturation: 2 });
check('新格式配置原样归一化', modern.axisLong === 20 && modern.axisShort === 8 && modern.angle === 45 && modern.sharing === 0.4 && modern.saturation === 2);

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECKS FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
