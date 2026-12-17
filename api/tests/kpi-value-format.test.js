/**
 * รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569) — ฟังก์ชันล้วน
 * fixture ร่วมกับ frontend (kpi-value-format.cases.json) เพื่อการันตีว่าผล frontend/backend ตรงกัน
 */
const fs = require('fs');
const path = require('path');
const vfm = require('../kpi-value-format');

const fixturePath = path.join(__dirname, 'fixtures', 'value-format-cases.json');
const cases = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

describe('normalizeValueFormat', () => {
    test.each(cases.normalize.map(c => [c.name, c]))('%s', (_n, c) => {
        const r = vfm.normalizeValueFormat(c.in);
        expect(r.value).toEqual(c.value);
        expect(r.error).toBe(c.error);
    });
});

describe('isValidFieldValue', () => {
    test.each(cases.valid.map(c => [c.name, c]))('%s', (_n, c) => {
        expect(vfm.isValidFieldValue(c.vf, c.field, c.v)).toBe(c.expected);
    });
});

describe('evaluateChoiceResult', () => {
    test.each(cases.evaluate.map(c => [c.name, c]))('%s', (_n, c) => {
        expect(vfm.evaluateChoiceResult(c.vf, c.months)).toEqual(c.expected);
    });
});

describe('choiceScore', () => {
    test.each(cases.score.map(c => [c.name, c]))('%s', (_n, c) => {
        expect(vfm.choiceScore(c.pass, c.v)).toBe(c.expected);
    });
});

test('fixture ของ frontend ต้องเหมือนกับ backend ทุกตัวอักษร', () => {
    const fe = path.join(__dirname, '..', '..', 'frontend', 'src', 'app', 'shared', 'kpi-value-format.cases.json');
    expect(fs.readFileSync(fe, 'utf8').replace(/\r\n/g, '\n')).toBe(fs.readFileSync(fixturePath, 'utf8').replace(/\r\n/g, '\n'));
});

test('ตรรกะ 2 สำเนา (JS/TS) ตรงกันทุกบรรทัดของฟังก์ชันหลัก (ตรวจชื่อฟังก์ชันที่ส่งออก)', () => {
    const ts = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'app', 'shared', 'kpi-value-format.ts'), 'utf8');
    for (const name of ['normalizeValueFormat', 'parseValueFormat', 'fieldFormat', 'isChoiceField', 'fieldOptions', 'passValuesOf',
        'isValidFieldValue', 'choiceScore', 'evaluateChoiceResult']) {
        expect(ts).toContain(`export function ${name}(`);
    }
});
