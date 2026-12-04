import { AlertTriangle, CheckCircle2, Crosshair, Scale } from 'lucide-react';
import type { OverlapVerdict } from '../../../shared/types';

interface Props { verdict: OverlapVerdict | null }

/** 筛选栏中的重叠分辨说明：明确给出该次重叠“可分”还是“仍有多解”及证据。 */
export function OverlapVerdictCard({ verdict }: Props) {
  if (!verdict) return null;
  const separable = verdict.kind === 'separable';
  return <section className={`verdict-card ${verdict.kind}`} aria-label="重叠分辨结论" data-testid="overlap-verdict">
    <header className="verdict-head">
      <span className="verdict-icon">{separable ? <CheckCircle2 size={17}/> : <AlertTriangle size={17}/>}</span>
      <div className="verdict-titles">
        <strong>{verdict.title}</strong>
        <small>{verdict.summary}</small>
      </div>
      <span className={`verdict-badge ${verdict.kind}`}>{separable ? '可分离' : '仍有多解'}</span>
    </header>

    <p className="verdict-site mono"><Crosshair size={12}/> 重叠处 ({verdict.site.x}, {verdict.site.y}) · 两轨切线夹角 {verdict.metrics.angleSeparationDeg.toFixed(0)}°</p>

    <ul className="verdict-tracks">
      {verdict.tracks.map(track => <li key={track.id}>
        <i className="dot" style={{ background: track.color }}/>
        <span className="vt-name">{track.label}<small>切线 {track.tangentDeg}°</small></span>
        <span className="vt-nums mono">
          <b>{track.chainCells}</b> 定量邻格 · {track.reportedCharge.toFixed(2)} CU
          {track.censoredLattice > 0 && <em className="vt-censor"> · {track.censoredLattice} 格饱和仅下界</em>}
        </span>
      </li>)}
    </ul>

    <ul className="verdict-reasons">{verdict.reasons.map((reason, index) =>
      <li key={index}>{reason}</li>)}</ul>

    <footer className="verdict-metrics mono">
      <span><Scale size={11}/> 双轨残差 {verdict.metrics.dualResidualPx.toFixed(1)} px</span>
      <span>单合并残差 {verdict.metrics.mergeResidualPx.toFixed(1)} px</span>
      <span>核算误差 {verdict.metrics.conservationError < 1e-12 ? '0' : verdict.metrics.conservationError.toExponential(1)}</span>
    </footer>
    <p className="verdict-replay">结论仅由原始像元输出与饱和标志确定性计算；保存记录保留格方向与原始证据，重演同一对粒子得到相同结论。</p>
  </section>;
}
