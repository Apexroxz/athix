import { useMemo, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { saveNewProgramVersion, setSetting } from '../lib/db.js';
import { convertWeightToKg } from '../lib/modalities.js';
import { triggerHaptic } from '../lib/gymUtilities.js';
import { STARTER_TEMPLATES } from '../lib/starterTemplates.js';
import { parseWorkoutPlan } from '../lib/workoutParser.js';

const FOCUS_OPTIONS = ['Strength', 'Hybrid', 'Boxing / Combat', 'Running', 'CrossFit'];

export default function AthleteOnboarding({ weightUnit = 'kg', onComplete }) {
  const [step, setStep] = useState(1); // 1 = Profile, 2 = Starter setup
  const [name, setName] = useState('');
  const [bodyweight, setBodyweight] = useState('');
  const [age, setAge] = useState('');
  const [focuses, setFocuses] = useState(['Strength']);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const bwNum = Number(bodyweight);
  const ageNum = Number(age);
  const isFormValid =
    name.trim().length > 0 &&
    Number.isFinite(bwNum) &&
    bwNum >= 25 &&
    bwNum <= 350 &&
    Number.isFinite(ageNum) &&
    ageNum >= 12 &&
    ageNum <= 99 &&
    focuses.length > 0;

  const recommendedTemplate = useMemo(() => {
    const wantsHybrid = focuses.some((f) => ['Hybrid', 'Boxing / Combat', 'Running', 'CrossFit'].includes(f));
    if (wantsHybrid) {
      return STARTER_TEMPLATES.find((t) => t.id === 'hybrid') || STARTER_TEMPLATES[0];
    }
    return STARTER_TEMPLATES.find((t) => t.id === 'ppl-3') || STARTER_TEMPLATES[0];
  }, [focuses]);

  function toggleFocus(opt) {
    setFocuses((prev) => (prev.includes(opt) ? prev.filter((f) => f !== opt) : [...prev, opt]));
  }

  function validateStep1() {
    if (!isFormValid) {
      if (!name.trim()) setErrorMsg('Please enter your name.');
      else if (!Number.isFinite(bwNum) || bwNum < 25 || bwNum > 350) {
        setErrorMsg(`Please enter a valid bodyweight (25–350 ${weightUnit}).`);
      } else if (!Number.isFinite(ageNum) || ageNum < 12 || ageNum > 99) {
        setErrorMsg('Please enter a valid age (12–99).');
      } else {
        setErrorMsg('Select at least one training focus.');
      }
      return false;
    }
    setErrorMsg('');
    return true;
  }

  async function persistProfile() {
    const bwKg = convertWeightToKg(bwNum, weightUnit);
    const profile = {
      name: name.trim(),
      bodyweightKg: bwKg,
      age: Math.round(ageNum),
      focus: focuses[0],
      focuses,
      onboarded: true,
    };
    await setSetting('athleteProfile', profile);
    return profile;
  }

  async function finishWithStarter(tpl) {
    if (!validateStep1()) return;
    setSaving(true);
    try {
      const profile = await persistProfile();
      const parsed = parseWorkoutPlan(tpl.rawText, { defaultUnit: weightUnit });
      if (parsed.days?.length) {
        await saveNewProgramVersion({
          name: tpl.name,
          rawText: tpl.rawText,
          days: parsed.days,
          optimizerNotes: [],
        });
      }
      triggerHaptic('success');
      await onComplete(profile, 'plan-ready');
    } finally {
      setSaving(false);
    }
  }

  async function finishWithAction(action) {
    if (!validateStep1()) return;
    setSaving(true);
    try {
      const profile = await persistProfile();
      triggerHaptic('success');
      await onComplete(profile, action);
    } finally {
      setSaving(false);
    }
  }

  if (step === 2) {
    return (
      <section aria-labelledby="onboarding-heading">
        <div className="bento-card hero-card">
          <div className="telemetry-index" style={{ marginBlockEnd: '0.35rem' }}>
            STEP 2 OF 2 · READY TO TRAIN
          </div>
          <h2 id="onboarding-heading" className="sheet-title" style={{ marginBlockEnd: '0.3rem' }}>
            Pick your starting plan, {name.trim()}
          </h2>
          <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
            Matched to your {focuses[0]} focus. You can edit or swap anything later.
          </p>

          <div style={{ display: 'grid', gap: '0.65rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => finishWithStarter(recommendedTemplate)}
            >
              <span>{saving ? 'Setting up...' : `Use ${recommendedTemplate.label} & Start`}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => finishWithAction('paste')}
            >
              Paste my own plan
            </button>

            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => finishWithAction('quick')}
            >
              Start a Quick Workout
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={saving}
              onClick={() => setStep(1)}
            >
              ← Back to profile
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="onboarding-heading">
      <div className="bento-card">
        <div className="telemetry-index" style={{ marginBlockEnd: '0.35rem' }}>
          STEP 1 OF 2 · ATHLETE PROFILE
        </div>
        <h2 id="onboarding-heading" className="sheet-title" style={{ marginBlockEnd: '0.3rem' }}>
          Make Athix Yours
        </h2>
        <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
          Used for ×BW ratios, HR zones, and share cards. Stored 100% offline.
        </p>

        <div style={{ display: 'grid', gap: '0.8rem' }}>
          <div>
            <label htmlFor="onboard-name" className="field-label">
              Your Name
            </label>
            <input
              id="onboard-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex"
            />
          </div>

          <div className="grid-2" style={{ gap: '0.75rem' }}>
            <div>
              <label htmlFor="onboard-bw" className="field-label">
                Bodyweight ({weightUnit})
              </label>
              <input
                id="onboard-bw"
                type="number"
                required
                min="25"
                max="350"
                step="0.5"
                value={bodyweight}
                onChange={(e) => setBodyweight(e.target.value)}
                placeholder={weightUnit === 'lbs' ? '165' : '75'}
              />
            </div>

            <div>
              <label htmlFor="onboard-age" className="field-label">
                Age
              </label>
              <input
                id="onboard-age"
                type="number"
                required
                min="12"
                max="99"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="25"
              />
            </div>
          </div>

          <div>
            <span className="field-label">Training Focus (Select 1 or more)</span>
            <div className="day-strip" style={{ flexWrap: 'wrap', marginBlockEnd: 0 }}>
              {FOCUS_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`seg-btn ${focuses.includes(opt) ? 'active' : ''}`}
                  onClick={() => toggleFocus(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <p className="small" style={{ color: 'var(--bad)', fontWeight: 600 }} role="alert">
              {errorMsg}
            </p>
          )}

          <div className="toolbar" style={{ marginBlockStart: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || !isFormValid}
              onClick={() => {
                if (validateStep1()) setStep(2);
              }}
            >
              <span>Continue</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
          {!isFormValid && (
            <p className="small muted" style={{ marginBlockStart: '0.2rem' }}>
              {!name.trim()
                ? 'Enter your name to continue.'
                : !Number.isFinite(bwNum) || bwNum < 25 || bwNum > 350
                ? `Enter a valid bodyweight (25–350 ${weightUnit}).`
                : !Number.isFinite(ageNum) || ageNum < 12 || ageNum > 99
                ? 'Enter your age (12–99).'
                : 'Select at least 1 training focus.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
