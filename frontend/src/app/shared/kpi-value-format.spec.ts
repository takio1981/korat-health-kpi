import { normalizeValueFormat, isValidFieldValue, evaluateChoiceResult, choiceScore } from './kpi-value-format';
import cases from './kpi-value-format.cases.json';

// fixture เดียวกับ backend (api/tests/fixtures/value-format-cases.json) — ผลต้องตรงกันทุกเคส
describe('kpi-value-format (frontend) — normalizeValueFormat', () => {
  for (const c of (cases as any).normalize) {
    it(c.name, () => {
      const r = normalizeValueFormat(c.in);
      expect(r.value).toEqual(c.value);
      expect(r.error).toBe(c.error);
    });
  }
});

describe('kpi-value-format (frontend) — isValidFieldValue', () => {
  for (const c of (cases as any).valid) {
    it(c.name, () => expect(isValidFieldValue(c.vf, c.field, c.v)).toBe(c.expected));
  }
});

describe('kpi-value-format (frontend) — evaluateChoiceResult', () => {
  for (const c of (cases as any).evaluate) {
    it(c.name, () => expect(evaluateChoiceResult(c.vf, c.months)).toEqual(c.expected));
  }
});

describe('kpi-value-format (frontend) — choiceScore', () => {
  for (const c of (cases as any).score) {
    it(c.name, () => expect(choiceScore(c.pass, c.v)).toBe(c.expected));
  }
});
