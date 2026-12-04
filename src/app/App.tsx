import { useMemo, useState } from 'react';
import { Atom, CircleDot, PanelLeft } from 'lucide-react';
import type { Experiment, Mark, Trial, TrialEvidence, ViewMode } from '../shared/types';
import { DURATION } from '../shared/geometry';
import { experimentKey } from '../shared/configKey';
import { emitParticles, initialSource, SourcePanel } from '../features/source';
import { FieldPanel, initialField, simulate } from '../features/field';
import {
  Chamber, DetectorPanel, initialDetector, normalizeDetector, sampleDetector,
  visibleHits, visiblePixelCells,
} from '../features/imaging';
import { EventsPanel, filterEvents, initialFilter, nearestEvent, reconstruct } from '../features/events';
import {
  SCENARIO_PRESETS, analyzeOverlap, buildDualArcs, OverlapPanel,
} from '../features/overlap';
import type { DualArcScenario } from '../shared/types';
import { importTrial, makeTrial, RecordsPanel, readTrials, writeTrials } from '../features/records';
import { useClock } from './useClock';
import { Transport } from './Transport';

const initial: Experiment = { source: initialSource, field: initialField, detector: initialDetector };

export function App() {
  const [experiment, setExperiment] = useState(initial);
  const [filter, setFilter] = useState(initialFilter);
  const [selected, setSelected] = useState('');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [grid, setGrid] = useState(true);
  const [view, setView] = useState<ViewMode>('reconstruct');
  const [library, setLibrary] = useState(readTrials);
  const clock = useClock();

  const scenarioId = experiment.source.scenario ?? null;
  const particles = useMemo(
    () => (experiment.source.scenario ? [] : emitParticles(experiment.source)),
    [experiment.source],
  );
  const dual = useMemo(
    () => (experiment.source.scenario ? buildDualArcs(experiment.source.scenario) : null),
    [experiment.source.scenario],
  );
  const trajectories = useMemo(
    () => (dual ? dual.trajectories : simulate(particles, experiment.field)),
    [dual, particles, experiment.field],
  );
  const sampling = useMemo(
    () => sampleDetector(trajectories, experiment.detector, {
      seed: experiment.source.seed,
      deterministic: scenarioId !== null,
    }),
    [trajectories, experiment.detector, experiment.source.seed, scenarioId],
  );
  const plate = sampling.hits;
  const hits = useMemo(() => visibleHits(plate, clock.time, experiment.detector), [plate, clock.time, experiment.detector]);
  const pixels = useMemo(
    () => visiblePixelCells(sampling.frame.cells, clock.time, experiment.detector),
    [sampling.frame, clock.time, experiment.detector],
  );
  const overlap = useMemo(
    () => (dual ? analyzeOverlap(sampling.frame, dual.pair, experiment.detector) : null),
    [dual, sampling.frame, experiment.detector],
  );
  const events = useMemo(() => reconstruct(hits, experiment.field), [hits, experiment.field]);
  const active = filterEvents(events, filter);
  const chosen = active.find(event => event.id === selected);
  const key = experimentKey(experiment);
  const currentMarks = marks.filter(mark => mark.configKey === key);
  const hitKeys = new Set(hits.map(hit => hit.key));
  const visibleMarks = currentMarks.filter(mark => hitKeys.has(mark.hitKey));

  function changeExperiment<K extends keyof Experiment>(part: K, value: Experiment[K]) {
    setExperiment(previous => ({ ...previous, [part]: value }));
    setSelected('');
  }
  function loadScenario(id: DualArcScenario) {
    const preset = SCENARIO_PRESETS[id];
    clock.pause();
    clock.seek(preset.seek);
    setExperiment({ source: { ...preset.source }, field: { ...preset.field }, detector: normalizeDetector(preset.detector) });
    setSelected('');
    setFilter(initialFilter);
    setView('evidence');
  }
  function updateLibrary(trial: Trial, message: string) {
    const trials = [trial, ...library.trials.filter(item => item.id !== trial.id)].slice(0, 15);
    try { writeTrials(trials); }
    catch { message = '本地存储空间不足，本次记录可下载'; }
    setLibrary({ trials, message });
  }
  function openTrial(trial: Trial) {
    clock.pause();
    clock.seek(trial.time);
    const restored: Experiment = {
      ...trial.experiment,
      detector: normalizeDetector(trial.experiment.detector),
    };
    setExperiment(restored);
    setMarks(trial.marks);
    setSelected('');
    setFilter(initialFilter);
    setView(trial.evidence?.kind === 'dual-arc' ? 'evidence' : 'reconstruct');
    let message = `已恢复 ${trial.title}`;
    if (trial.evidence?.kind === 'dual-arc') {
      // 用存档的格方向/场景参数重新采样同一对粒子，核对分辨结论是否重演一致
      const built = buildDualArcs(trial.evidence.scenario);
      const replayed = sampleDetector(built.trajectories, restored.detector, { deterministic: true });
      const replayedVerdict = analyzeOverlap(replayed.frame, built.pair, restored.detector);
      const consistent = replayedVerdict.kind === trial.evidence.verdict.kind;
      message += `；重演结论「${replayedVerdict.title}」与存档证据${consistent ? '一致' : '不一致'}`;
    }
    setLibrary(current => ({ ...current, message }));
  }
  function markEvent(text: string) {
    if (!chosen || clock.running) return;
    const hit = chosen.points[Math.floor(chosen.points.length / 2)];
    setMarks(current => [...current.slice(-99), { id: crypto.randomUUID(), hitKey: hit.key,
      at: { x: hit.x, y: hit.y }, time: clock.time, text, configKey: key }]);
  }
  function saveTrial(title: string) {
    let evidence: TrialEvidence | undefined;
    if (overlap && scenarioId) {
      evidence = { kind: 'dual-arc', scenario: scenarioId, verdict: overlap, frame: sampling.frame };
    }
    const trial = makeTrial(
      title || `实验 ${new Date().toLocaleTimeString('zh-CN')}`,
      experiment, clock.time, currentMarks, events.length, evidence,
    );
    updateLibrary(trial, evidence ? '实验已保存：含格方向与原始像元证据' : '实验已保存');
  }

  return <main className="lab">
    <header className="topbar">
      <div className="brand"><div className="brand-icon"><Atom size={25}/></div><div><span className="edition mono">CLOUD CHAMBER / 020</span><h1>云室粒子轨迹实验台</h1></div></div>
      <div className="stage-state mono"><CircleDot size={12}/> {clock.running ? '采集中' : '已暂停'}</div>
    </header>
    <div className="workbench">
      <aside className="controls" aria-label="实验设置">
        <div className="column-heading"><PanelLeft size={14}/> 实验设置</div>
        <SourcePanel value={experiment.source} change={value => changeExperiment('source', value)}/>
        <FieldPanel value={experiment.field} change={value => changeExperiment('field', value)}/>
        <DetectorPanel value={experiment.detector} change={value => changeExperiment('detector', value)}/>
        <OverlapPanel scenario={scenarioId} frame={sampling.frame} verdict={overlap} onLoad={loadScenario}/>
      </aside>
      <div className="stage">
        <Chamber
          hits={hits} detections={active} selected={chosen?.id ?? ''} time={clock.time}
          field={experiment.field} marks={visibleMarks} grid={grid}
          view={view} detector={experiment.detector} pixels={pixels}
          overlap={overlap} arcs={dual?.pair.arcs ?? null}
          switchGrid={() => setGrid(!grid)} setView={setView}
          pick={point => setSelected(nearestEvent(active, point))}/>
        <Transport time={clock.time} running={clock.running} toggle={clock.toggle} reset={() => { clock.pause(); clock.seek(0); setSelected(''); }} seek={time => { clock.pause(); clock.seek(time); }} step={() => clock.seek(Math.min(DURATION, clock.time + 1 / 16))}/>
      </div>
      <aside className="analysis" aria-label="分析与记录">
        <EventsPanel events={active} total={events.length} chosen={chosen} filter={filter} paused={!clock.running} marks={currentMarks}
          verdict={overlap} change={setFilter} select={setSelected} mark={markEvent} removeMark={id => setMarks(current => current.filter(mark => mark.id !== id))}/>
        <RecordsPanel trials={library.trials} status={library.message} open={openTrial}
          save={saveTrial}
          read={file => { void importTrial(file).then(trial => updateLibrary(trial, '记录已导入')).catch(error => setLibrary(current => ({ ...current, message: error.message }))); }}/>
      </aside>
    </div>
    <footer className="footer mono"><span>JDK-050 / 可旋转长形像元 · 电荷共享 · 饱和核算</span><span>磁感应强度 T · 长度 mm · 时间 s · 电荷 CU</span></footer>
  </main>;
}
