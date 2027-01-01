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
  Quads: ['quads-left', 'quads-right'],
  Calves: ['calves-gastroc-medial-left', 'calves-gastroc-medial-right'],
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

const MUSCLE_ID_TO_GROUP = Object.entries(GROUP_TO_MUSCLE_IDS).reduce((acc, [group, ids]) => {
  if (['Push', 'Pull', 'Legs'].includes(group)) return acc;
  for (const id of ids) {
    if (!acc[id]) acc[id] = group;
  }
  return acc;
}, {});

/**
 * 70-region interactive anatomical Front/Back SVG heat map powered by body-muscles.
 */
export default function MuscleHeatMap({ muscleBalance = [], muscleSetLandmarks = [] }) {
  const frontRef = useRef(null);
  const backRef = useRef(null);
  const [selectedMuscle, setSelectedMuscle] = useState(null);

  const landmarkByGroup = useMemo(() => {
    const map = new Map();
    for (const m of muscleSetLandmarks || []) {
      map.set(m.label, m);
    }
    return map;
  }, [muscleSetLandmarks]);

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
        state[id] = { intensity, selected: selectedMuscle?.id === id };
      }
    }
    if (selectedMuscle?.id && !state[selectedMuscle.id]) {
      state[selectedMuscle.id] = { intensity: 0, selected: true };
    }
    return state;
  }, [muscleBalance, muscleSetLandmarks, selectedMuscle]);

  useEffect(() => {
    if (!frontRef.current || !backRef.current) return undefined;
    const handleTap = (id, name) => {
      const group = MUSCLE_ID_TO_GROUP[id] || name;
      setSelectedMuscle({ id, name, group });
    };
    const frontChart = new BodyChart(frontRef.current, {
      view: ViewSide.FRONT,
      bodyState,
      showViewLabel: false,
      enableTransitions: true,
      ariaLabel: 'Anterior muscle activity heat map',
      onMuscleClick: handleTap,
    });
    const backChart = new BodyChart(backRef.current, {
      view: ViewSide.BACK,
      bodyState,
      showViewLabel: false,
      enableTransitions: true,
      ariaLabel: 'Posterior muscle activity heat map',
      onMuscleClick: handleTap,
    });
    return () => {
      frontChart.destroy();
      backChart.destroy();
    };
  }, [bodyState]);

  const selectedGroupData = selectedMuscle ? landmarkByGroup.get(selectedMuscle.group) : null;

  return (
    <div className="muscle-map-wrap" aria-label="Anatomical muscle activity heat map">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', width: '100%', maxWidth: '280px' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="small muted" style={{ fontWeight: 700, letterSpacing: '0.08em', marginBlockEnd: '0.2rem' }}>FRONT</div>
          <div ref={frontRef} style={{ width: '100%', minHeight: '140px' }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <div className="small muted" style={{ fontWeight: 700, letterSpacing: '0.08em', marginBlockEnd: '0.2rem' }}>BACK</div>
          <div ref={backRef} style={{ width: '100%', minHeight: '140px' }} />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.9rem',
          marginBlockStart: '0.5rem',
        }}
        aria-label="Muscle heat map legend"
      >
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
          <span style={{ width: '12px', height: '12px', borderRadius: '4px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', flexShrink: 0 }} aria-hidden="true" />
          None
        </span>
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
          <span style={{ width: '12px', height: '12px', borderRadius: '4px', background: '#facc15', flexShrink: 0 }} aria-hidden="true" />
          Less
        </span>
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
          <span style={{ width: '12px', height: '12px', borderRadius: '4px', background: '#f97316', flexShrink: 0 }} aria-hidden="true" />
          More
        </span>
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
          <span style={{ width: '12px', height: '12px', borderRadius: '4px', background: '#dc2626', flexShrink: 0 }} aria-hidden="true" />
          Most
        </span>
      </div>

      {selectedMuscle ? (
        <div
          style={{
            marginBlockStart: '0.6rem',
            padding: '0.65rem 0.85rem',
            borderRadius: '14px',
            background: 'var(--surface-subtle)',
            width: '100%',
            textAlign: 'left',
          }}
        >
          <div style={{ fontWeight: 700, marginBlockEnd: '0.2rem' }}>
            {selectedMuscle.group}
            {selectedMuscle.name && selectedMuscle.name !== selectedMuscle.group ? ` (${selectedMuscle.name})` : ''}
            {' · '}
            {selectedGroupData ? `${selectedGroupData.sets} ${selectedGroupData.sets === 1 ? 'set' : 'sets'}` : '0 sets'}
          </div>
          {selectedGroupData?.exercises?.length > 0 ? (
            <div className="small muted">
              {selectedGroupData.exercises
                .map((ex) => `${ex.name} (${ex.sets}${ex.role === 'helper' ? ' helper' : ''})`)
                .join(' · ')}
            </div>
          ) : (
            <div className="small muted">No sets logged yet.</div>
          )}
        </div>
      ) : (
        <div className="small muted" style={{ marginBlockStart: '0.45rem', textAlign: 'center' }}>
          Colours compare your muscles with each other. Tap one to see its sets.
        </div>
      )}
    </div>
  );
}
