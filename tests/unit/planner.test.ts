import { expect, test } from 'vitest';
import { basicAnalysis, equalPower, planTransition } from '../../src/audio/planner';
test('equal power sums squared gains to unity including endpoints', () => { const [a,b]=equalPower(); for(let i=0;i<a.length;i++) expect(a[i]*a[i]+b[i]*b[i]).toBeCloseTo(1,6); expect(a[0]).toBe(1); expect(b[0]).toBe(0); });
test('crossfade clamps to short tracks and Off has zero overlap', () => { expect(planTransition(basicAnalysis(4),basicAnalysis(2),'crossfade',6,8).duration).toBe(1); expect(planTransition(basicAnalysis(4),basicAnalysis(2),'off',6,8).duration).toBe(0); });
