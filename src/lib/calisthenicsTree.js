/**
 * Offline Calisthenics Skill Trees derived strictly from logged sessions.
 * Zero invented progress or fake unlocks.
 */
import { getProgressionTierRank } from './sportsScience.js';

export const SKILL_TREES = [
  {
    id: 'front-lever',
    label: 'Front Lever',
    nodes: [
      { id: 'fl-tuck', label: 'Tuck', matchRe: /front\s*lever/i, minRank: 1 },
      { id: 'fl-adv', label: 'Adv Tuck', matchRe: /front\s*lever/i, minRank: 2 },
      { id: 'fl-one', label: 'Single Leg', matchRe: /front\s*lever/i, minRank: 3 },
      { id: 'fl-straddle', label: 'Straddle', matchRe: /front\s*lever/i, minRank: 4 },
      { id: 'fl-full', label: 'Full', matchRe: /front\s*lever/i, minRank: 5 },
    ],
  },
  {
    id: 'planche',
    label: 'Planche',
    nodes: [
      { id: 'pl-lean', label: 'Planche Lean', matchRe: /planche\s*lean/i, minRank: 0 },
      { id: 'pl-tuck', label: 'Tuck', matchRe: /planche\s*hold|^planche$/i, minRank: 1 },
      { id: 'pl-adv', label: 'Adv Tuck', matchRe: /planche\s*hold|^planche$/i, minRank: 2 },
      { id: 'pl-straddle', label: 'Straddle', matchRe: /planche\s*hold|^planche$/i, minRank: 4 },
      { id: 'pl-full', label: 'Full', matchRe: /planche\s*hold|^planche$/i, minRank: 5 },
    ],
  },
  {
    id: 'pull',
    label: 'Pulling',
    nodes: [
      { id: 'pull-row', label: 'Ring Row', matchRe: /ring\s*row|inverted\s*row/i, minRank: 0 },
      { id: 'pull-up', label: 'Pull-Up', matchRe: /\bpull[\s-]*ups?\b/i, minRank: 0 },
      { id: 'pull-lsit', label: 'L-Sit Pull-Up', matchRe: /l[\s-]*sit\s*pull/i, minRank: 0 },
      { id: 'pull-bmu', label: 'Bar MU', matchRe: /bar\s*muscle[\s-]*up|\bmuscle[\s-]*up\b/i, minRank: 0 },
      { id: 'pull-rmu', label: 'Ring MU', matchRe: /ring\s*muscle[\s-]*up/i, minRank: 0 },
    ],
  },
  {
    id: 'push',
    label: 'Pushing',
    nodes: [
      { id: 'push-up', label: 'Push-Up', matchRe: /^push[\s-]*ups?$/i, minRank: 0 },
      { id: 'push-archer', label: 'Archer', matchRe: /archer\s*push/i, minRank: 0 },
      { id: 'push-pike', label: 'Pike Push-Up', matchRe: /pike\s*push/i, minRank: 0 },
      { id: 'push-hspu', label: 'HSPU', matchRe: /handstand\s*push|\bhspu\b/i, minRank: 0 },
    ],
  },
];

export function computeSkillTreeProgress(allSessions = []) {
  const completed = (allSessions || []).filter((s) => s && s.status === 'completed');

  return SKILL_TREES.map((tree) => {
    const nodes = tree.nodes.map((node) => {
      let bestHoldSec = 0;
      let bestReps = 0;
      let logged = false;

      for (const s of completed) {
        for (const it of s.items || []) {
          if (!it || it.skipped || it.isWarmup) continue;
          const nm = String(it.name || '').trim();
          if (!node.matchRe.test(nm)) continue;

          if (node.minRank > 0) {
            const setRanks = (it.sets || [])
              .filter((st) => st?.done && !st?.isWarmup && st?.progressionTier)
              .map((st) => getProgressionTierRank(st.progressionTier));
            const itemRank = getProgressionTierRank(it.progressionTier);
            const maxRank = Math.max(itemRank, ...setRanks, 0);
            if (maxRank < node.minRank) continue;
          }

          logged = true;
          for (const st of it.sets || []) {
            if (!st?.done || st?.isWarmup) continue;
            if (Number(st.holdSec) > bestHoldSec) bestHoldSec = Number(st.holdSec);
            if (Number(st.reps) > bestReps) bestReps = Number(st.reps);
          }
          if (!Array.isArray(it.sets) || it.sets.length === 0) {
            if (Number(it.totalReps) > bestReps) bestReps = Number(it.totalReps);
          }
        }
      }

      const bestText =
        bestHoldSec > 0
          ? `${bestHoldSec}s`
          : bestReps > 0
          ? `${bestReps} reps`
          : logged
          ? 'Logged'
          : null;

      return { id: node.id, label: node.label, logged, bestHoldSec, bestReps, bestText };
    });

    const unlockedCount = nodes.filter((n) => n.logged).length;
    return { id: tree.id, label: tree.label, unlockedCount, totalCount: nodes.length, nodes };
  });
}
