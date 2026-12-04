import { useEffect, useRef } from 'react';
import { Crosshair, Grid2X2 } from 'lucide-react';
import { HEIGHT, WIDTH } from '../../../shared/geometry';
import type {
  Detection, DetectorConfig, FieldConfig, Hit, Mark, OverlapVerdict, PixelCell, Point, ViewMode,
} from '../../../shared/types';
import { fixed } from '../../../shared/numbers';
import { drawPlate } from '../lib/render';

const VIEW_MODES: { mode: ViewMode; label: string }[] = [
  { mode: 'reconstruct', label: '重建轨迹' },
  { mode: 'pixels', label: '原始像元' },
  { mode: 'evidence', label: '证据区域' },
];

interface ArcLineProps { id: string; color: string; center: Point; heading: number; curvature: number }

interface Props {
  hits: Hit[];
  detections: Detection[];
  selected: string;
  time: number;
  field: FieldConfig;
  marks: Mark[];
  grid: boolean;
  view: ViewMode;
  detector: DetectorConfig;
  pixels: PixelCell[];
  overlap: OverlapVerdict | null;
  arcs: ArcLineProps[] | null;
  switchGrid: () => void;
  setView: (view: ViewMode) => void;
  pick: (point: Point) => void;
}

export function Chamber(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawPlate(ctx, props);
  }, [props]);
  const saturatedCount = props.pixels.filter(cell => cell.saturated).length;
  return <section aria-label="轨迹成像" className="chamber">
    <div className="plate-toolbar">
      <h2><Crosshair size={17}/> 轨迹成像</h2>
      <div className="plate-tools">
        <div className="view-segment" role="group" aria-label="成像视图">
          {VIEW_MODES.map(item => <button type="button" key={item.mode}
            aria-pressed={props.view === item.mode}
            className={props.view === item.mode ? 'active' : ''}
            onClick={() => props.setView(item.mode)}>{item.label}</button>)}
        </div>
        <button className="icon" aria-label="坐标网格" title="切换坐标网格" aria-pressed={props.grid} onClick={props.switchGrid}><Grid2X2 size={15}/></button>
      </div>
    </div>
    <div className="plate">
      <canvas width={WIDTH} height={HEIGHT} ref={canvas} aria-label="云室粒子轨迹图" onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        props.pick({ x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height });
      }}/>
      <div className="plate-corner"><i/>{props.field.layout === 'off' ? 'B 关闭' : `B ${fixed(props.field.strength)} T`}</div>
      {props.view === 'evidence' && props.overlap && <div className={`plate-verdict ${props.overlap.kind}`} data-testid="plate-verdict">
        <i/>{props.overlap.title}
      </div>}
    </div>
    <div className="plate-meta">
      {props.view === 'reconstruct' && <>
        <span><i className="dot negative"/>负电荷</span><span><i className="dot positive"/>正电荷</span><span><i className="dot unclear"/>待确认</span>
        <span className="mono stats">{props.hits.length} 观测点 · {props.hits.filter(hit => hit.merged > 1).length} 重叠</span>
      </>}
      {props.view === 'pixels' && <>
        <span><i className="dot px-ok"/>定量像元</span><span><i className="dot px-sat"/>饱和·下界</span>
        <span className="mono stats">{props.pixels.length} 像元读出 · {saturatedCount} 饱和下界 · {props.detector.axisLong}×{props.detector.axisShort} px @ {props.detector.angle}°</span>
      </>}
      {props.view === 'evidence' && <>
        <span><i className="dot ev-a"/>轨 A 证据</span><span><i className="dot ev-b"/>轨 B 证据</span><span><i className="dot px-sat"/>饱和下界</span>
        <span className="mono stats">{props.pixels.length} 像元读出 · {saturatedCount} 饱和 · 夹角 {props.overlap?.metrics.angleSeparationDeg.toFixed(0) ?? '—'}°</span>
      </>}
    </div>
  </section>;
}
