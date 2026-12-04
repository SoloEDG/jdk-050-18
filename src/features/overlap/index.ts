export { SCENARIO_PRESETS, SCENARIO_ORDER, DUAL_ARC_PAIRS, OVERLAP_CENTER } from './model/scenarios';
export type { DualArcPair, ArcSpec, ScenarioPreset } from './model/scenarios';
export { buildDualArcs, arcPolyline, distanceToPolyline } from './lib/dualArcs';
export { analyzeOverlap, trackDiagnostics } from './lib/analyzeOverlap';
export type { TrackDiagnostics } from './lib/analyzeOverlap';
export { OverlapPanel } from './ui/OverlapPanel';
export { OverlapVerdictCard } from './ui/OverlapVerdictCard';
