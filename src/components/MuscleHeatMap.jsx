import { useEffect, useMemo, useRef, useState } from 'react';
import { BodyChart, ViewSide } from 'body-muscles';

const GROUP_TO_MUSCLE_IDS = {
  Chest: ['chest-upper-left', 'chest-upper-right', 'chest-lower-left', 'chest-lower-right'],
  Back: [
    'lats-upper-left',
    'lats-mid-left',
    'lats-lower-left',
    'lats-upper-right',
    'lats-mid-right',
    'lats-lower-right',
    'traps-mid-left',
    'traps-mid-right',
    'lower-back-erectors-left',
    'lower-back-erectors-right',
  ],
  Quads: ['quads-left', 'quads-right', 'calves-gastroc-medial-left', 'calves-gastroc-medial-right'],
  'Hamstrings & Glutes': [
    'hamstrings-medial-left',
    'hamstrings-lateral-left',
    'hamstrings-medial-right',
    'hamstrings-lateral-right',
    'gluteus-maximus-left',
    'gluteus-maximus-right',
    'gluteus-medius-left',
    'gluteus-medius-right',
  ],
  Shoulders: [
    'shoulder-front-left',
    'shoulder-front-right',
    'shoulder-side-left',
    'shoulder-side-right',
    'deltoid-rear-left',
    'deltoid-rear-right',
  ],
  Arms: [
    'biceps-left',
    'biceps-right',
    'triceps-long-left',
    'triceps-lateral-left',
    'triceps-long-right',
    'triceps-lateral-right',
    'forearm-left',
    'forearm-right',
  ],
  Core: [
    'abs-upper-left',
    'abs-upper-right',
    'abs-lower-left',
    'abs-lower-right',
    'obliques-left',
    'obliques-right',
  ],
  // Fallback broad groups if only muscleBalance is passed
  Push: ['chest-upper-left', 'chest-upper-right', 'shoulder-front-left', 'shoulder-front-right', 'triceps-long-left', 'triceps-long-right'],
  Pull: ['lats-upper-left', 'lats-upper-right', 'biceps-left', 'biceps-right'],
  Legs: ['quads-left', 'quads-right', 'hamstrings-medial-left', 'hamstrings-medial-right'],
};

/**
 * 70-region interactive anatomical Front/Back SVG heat map powered by body-muscles.
 */
export default function MuscleHeatMap({ muscleBalance = [], muscleSetLandmarks = [] }) {
  const frontRef = useRef(null);
  const backRef = useRef(null);
  const [selectedMuscle, setSelectedMuscle] = useState(null);

  const bodyState = useMemo(() => {
    const source = muscleSetLandmarks.length > 0
      ? muscleSetLandmarks.map((m) => ({ label: m.label, val: m.sets }))
      : muscleBalance.map((m) => ({ label: m.label, val: m.count }));
    const maxVal = Math.max(1, ...source.map((s) => s.val));
    const state = {};
    for (const item of source) {
      const ids = GROUP_TO_MUSCLE_IDS[item.label];
      if (!ids) continue;
      const intensity = Math.max(2, Math.min(10, Math.round((item.val / maxVal) * 10)));
      for (const id of ids) {
        state[id] = { intensity, selected: false };
      }
    }
    return state;
  }, [muscleBalance, muscleSetLandmarks]);

  useEffect(() => {
    if (!frontRef.current || !backRef.current) return undefined;
    const frontChart = new BodyChart(frontRef.current, {
      view: ViewSide.FRONT,
      bodyState,
      showViewLabel: false,
      enableTransitions: true,
      ariaLabel: 'Anterior muscle activity heat map',
      onMuscleClick: (_id, name) => setSelectedMuscle(name),
    });
    const backChart = new BodyChart(backRef.current, {
      view: ViewSide.BACK,
      bodyState,
      showViewLabel: false,
      enableTransitions: true,
      ariaLabel: 'Posterior muscle activity heat map',
      onMuscleClick: (_id, name) => setSelectedMuscle(name),
    });
    return () => {
      frontChart.destroy();
      backChart.destroy();
    };
  }, [bodyState]);

  return (
    <div className="muscle-map-wrap" aria-label="Anatomical muscle activity heat map">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', width: '100%', maxWidth: '280px' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="small muted" style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', marginBlockEnd: '0.2rem' }}>FRONT</div>
          <div ref={frontRef} style={{ width: '100%', minHeight: '140px' }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <div className="small muted" style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', marginBlockEnd: '0.2rem' }}>BACK</div>
          <div ref={backRef} style={{ width: '100%', minHeight: '140px' }} />
        </div>
      </div>
      {selectedMuscle && (
        <div className="small muted" style={{ marginBlockStart: '0.25rem', textAlign: 'center' }}>
          Muscle: <strong>{selectedMuscle}</strong>
        </div>
      )}
    </div>
  );
}
