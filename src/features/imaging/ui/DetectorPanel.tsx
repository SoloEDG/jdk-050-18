import { ScanLine, RotateCw, MoveHorizontal, MoveVertical, Share2, Gauge } from 'lucide-react';
import type { DetectorConfig } from '../../../shared/types';
import { normalizeDetector } from '../model/detector';

interface Props { value: DetectorConfig; change: (value: DetectorConfig) => void }

export function DetectorPanel({ value, change }: Props) {
  const patch = (part: Partial<DetectorConfig>) => change(normalizeDetector({ ...value, ...part }));
  return <section className="section" aria-label="探测条件">
    <h2><ScanLine size={17}/> 探测条件</h2>
    <label className="range-label"><span>触发阈值 <output>{value.threshold.toFixed(2)}</output></span><input aria-label="触发阈值" type="range" min=".05" max=".94" step=".01" value={value.threshold} onChange={e => patch({ threshold: +e.target.value })}/></label>
    <label className="range-label"><span>曝光窗口 <output>{value.exposure.toFixed(1)} s</output></span><input aria-label="曝光窗口" type="range" min=".4" max="7" step=".1" value={value.exposure} onChange={e => patch({ exposure: +e.target.value })}/></label>

    <div className="detector-sub"><span>可旋转长形像元</span></div>
    <label className="range-label"><span><MoveHorizontal size={12}/> 长轴尺寸 <output>{value.axisLong} px</output></span><input aria-label="长轴尺寸" type="range" min={8} max={44} step={1} value={value.axisLong} onChange={e => patch({ axisLong: +e.target.value })}/></label>
    <label className="range-label"><span><MoveVertical size={12}/> 短轴尺寸 <output>{value.axisShort} px</output></span><input aria-label="短轴尺寸" type="range" min={3} max={value.axisLong} step={1} value={value.axisShort} onChange={e => patch({ axisShort: +e.target.value })}/></label>
    <label className="range-label"><span><RotateCw size={12}/> 格方向旋转角 <output>{value.angle}°</output></span><input aria-label="像元旋转角" type="range" min={0} max={180} step={1} value={value.angle} onChange={e => patch({ angle: +e.target.value })}/></label>
    <label className="range-label"><span><Share2 size={12}/> 相邻像元电荷共享 <output>{Math.round(value.sharing * 100)}%</output></span><input aria-label="相邻像元电荷共享" type="range" min={0} max={0.7} step={0.01} value={value.sharing} onChange={e => patch({ sharing: +e.target.value })}/></label>
    <label className="range-label"><span><Gauge size={12}/> 单像元饱和限值 <output>{value.saturation.toFixed(2)} CU</output></span><input aria-label="饱和限值" type="range" min={0.2} max={4} step={0.05} value={value.saturation} onChange={e => patch({ saturation: +e.target.value })}/></label>
    <p className="field-hint">每个沉积的电荷按 <span className="mono">1−s</span> 入核心格、<span className="mono">s</span> 按边界邻近度分给四个邻格；超过饱和限值的像元只输出限值（下界），饱和前总量仍在核算表中保留。</p>
  </section>;
}
