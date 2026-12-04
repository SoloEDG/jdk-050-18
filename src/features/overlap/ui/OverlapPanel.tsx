import { CheckCircle2, GitFork, Table2 } from 'lucide-react';
import type { DualArcScenario, PixelFrameData, OverlapVerdict } from '../../../shared/types';
import { SCENARIO_ORDER, SCENARIO_PRESETS, DUAL_ARC_PAIRS } from '../model/scenarios';

interface Props {
  scenario: DualArcScenario | null;
  frame: PixelFrameData;
  verdict: OverlapVerdict | null;
  onLoad: (id: DualArcScenario) => void;
}

export function OverlapPanel({ scenario, frame, verdict, onLoad }: Props) {
  const ledger = frame.ledger;
  const topCells = [...frame.cells].sort((a, b) => b.raw - a.raw).slice(0, 8);
  return <section className="section overlap-panel" aria-label="双弧重叠对照与电荷核算">
    <h2><GitFork size={17}/> 双弧重叠对照</h2>
    <div className="scenario-list">
      {SCENARIO_ORDER.map(id => {
        const preset = SCENARIO_PRESETS[id];
        const pair = DUAL_ARC_PAIRS[id];
        const active = scenario === id;
        return <button type="button" key={id} className={`scenario-btn ${active ? 'active' : ''} ${id}`}
          aria-pressed={active} onClick={() => onLoad(id)} title={pair.brief}>
          <span className="scenario-btn-head"><strong>{preset.title}</strong>
            <em className={`verdict-pill ${id}`}>{id === 'separable' ? '可分' : '多解'}</em>
          </span>
          <small>{pair.subtitle}</small>
        </button>;
      })}
    </div>
    {scenario && <p className="scenario-brief">{DUAL_ARC_PAIRS[scenario].brief}</p>}

    <div className="ledger" aria-label="电荷核算">
      <h3><Table2 size={13}/> 电荷核算 <span className={`conservation ${ledger.conservationError < 1e-8 ? 'ok' : 'bad'}`}>
        <CheckCircle2 size={12}/> 守恒误差 {ledger.conservationError < 1e-12 ? '0' : ledger.conservationError.toExponential(1)}
      </span></h3>
      <dl className="ledger-rows">
        <div><dt>沉积总量（阈值后）</dt><dd className="mono">{ledger.deposited.toFixed(2)} CU</dd></div>
        <div><dt>核心像元分到</dt><dd className="mono">{ledger.allocatedCore.toFixed(2)} CU</dd></div>
        <div><dt>相邻像元分到</dt><dd className="mono">{ledger.allocatedNeighbor.toFixed(2)} CU</dd></div>
        <div><dt>像元饱和前总量</dt><dd className="mono">{ledger.rawTotal.toFixed(2)} CU</dd></div>
        <div><dt>实际输出总量</dt><dd className="mono">{ledger.outputTotal.toFixed(2)} CU</dd></div>
        <div><dt>饱和削顶</dt><dd className="mono warn">{ledger.clipped.toFixed(2)} CU</dd></div>
        <div><dt>像元读出口 / 饱和</dt><dd className="mono">{ledger.cells} / {ledger.saturatedCells}</dd></div>
        {ledger.byTrack.A !== undefined && ledger.byTrack.B !== undefined &&
          <div><dt>两轨沉积 A / B</dt><dd className="mono">{ledger.byTrack.A.toFixed(2)} / {ledger.byTrack.B.toFixed(2)}</dd></div>}
      </dl>
      <details className="audit-details">
        <summary>逐像元核算（饱和前电荷最高的 8 个读出口）</summary>
        <table className="audit-table">
          <thead><tr><th>格 frame/i/j</th><th>饱和前</th><th>输出</th><th>状态</th></tr></thead>
          <tbody>{topCells.map(cell => <tr key={cell.key}>
            <td className="mono">{cell.key}</td>
            <td className="mono">{cell.raw.toFixed(3)}</td>
            <td className="mono">{cell.charge.toFixed(3)}</td>
            <td>{cell.saturated ? <span className="tag-sat">饱和·下界</span> : <span className="tag-ok">定量</span>}</td>
          </tr>)}</tbody>
        </table>
      </details>
      {verdict && <p className="ledger-verdict mono">本次判定：<b className={verdict.kind}>{verdict.title}</b></p>}
    </div>
  </section>;
}
