// รูปแบบการกรอก เกณฑ์ / เป้าหมาย / ผลงาน ของตัวชี้วัด (17 ธ.ค. 2569 — ผู้ใช้เลือก):
//   - ตั้งแยกแต่ละช่องได้: ตัวเลข (เดิม) | มี/ไม่มี | ผ่าน/ไม่ผ่าน | ใช่/ไม่ใช่ | ตัวเลือกที่ผู้ดูแลกำหนดเอง
//   - ผลงานแบบตัวเลือก: ผู้ดูแลกำหนดค่าที่นับว่า "ผ่าน" (ไม่ขึ้นกับเป้าหมาย) และเลือกวิธีตัดสินต่อตัวชี้วัด
//       'latest' = ผลงานเดือนล่าสุดที่กรอก | 'any' = มีเดือนใดผ่าน = ผ่าน
//   - ร้อยละ = 100 (ผ่าน) / 0 (ไม่ผ่าน) แบบเดิม | ข้อย่อย/กิจกรรมแบบตัวเลือก → ผ่าน = 100, ไม่ผ่าน = 0 เมื่อคำนวณขึ้นไป
//   - ค่าที่เก็บ/ส่งออก = ข้อความตามที่เลือก
// ⚠️ มี 2 สำเนาที่ต้องตรงกันทุกบรรทัด: api/kpi-value-format.js (CommonJS) + frontend/src/app/shared/kpi-value-format.ts
//    เคสทดสอบร่วม api/tests/fixtures/value-format-cases.json = frontend/src/app/shared/kpi-value-format.cases.json (jest บังคับให้ตรงกัน)

export type ValueFormatType = 'number' | 'yes_no' | 'pass_fail' | 'true_false' | 'choice';
export type ValueFormatField = 'criterion' | 'target' | 'result';
export type DecideMode = 'latest' | 'any';
export interface FieldFormat { type: ValueFormatType; options: string[]; pass?: string[]; }
export interface ValueFormat { criterion?: FieldFormat; target?: FieldFormat; result?: FieldFormat; decide?: DecideMode; }

export const VALUE_FORMAT_TYPES: ValueFormatType[] = ['number', 'yes_no', 'pass_fail', 'true_false', 'choice'];
export const VALUE_FORMAT_LABEL: Record<ValueFormatType, string> = {
  number: 'ตัวเลข/ข้อความ (แบบเดิม)', yes_no: 'มี / ไม่มี', pass_fail: 'ผ่าน / ไม่ผ่าน', true_false: 'ใช่ / ไม่ใช่', choice: 'ตัวเลือกที่กำหนดเอง',
};
export const PRESET_OPTIONS: Record<string, string[]> = { yes_no: ['มี', 'ไม่มี'], pass_fail: ['ผ่าน', 'ไม่ผ่าน'], true_false: ['ใช่', 'ไม่ใช่'] };
export const VALUE_FORMAT_FIELDS: ValueFormatField[] = ['criterion', 'target', 'result'];
export const DECIDE_MODES: DecideMode[] = ['latest', 'any'];
const MAX_OPTIONS = 20;
const MAX_OPTION_LEN = 100;

function _list(v: any): any[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return v.split(/\r?\n/);
  return [];
}
function _clean(list: any): string[] {
  const out: string[] = [];
  for (const x of _list(list)) {
    const s = String(x == null ? '' : x).trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

// ตรวจและจัดรูปแบบของ 1 ช่อง → { spec, error }  (spec = { type, options[, pass] } | null = ตัวเลข)
function _field(raw: any, isResult: boolean): { spec: FieldFormat | null; error: string | null } {
  const src = raw && typeof raw === 'object' ? raw : { type: raw };
  const type = (VALUE_FORMAT_TYPES as string[]).includes(String(src.type || '').trim()) ? String(src.type).trim() as ValueFormatType : 'number';
  if (type === 'number') return { spec: null, error: null };
  let options: string[];
  if (type === 'choice') {
    options = _clean(src.options);
    if (options.length < 2) return { spec: null, error: 'ตัวเลือกที่กำหนดเองต้องมีอย่างน้อย 2 ค่า' };
    if (options.length > MAX_OPTIONS) return { spec: null, error: `ตัวเลือกได้ไม่เกิน ${MAX_OPTIONS} ค่า` };
    if (options.some(o => o.length > MAX_OPTION_LEN)) return { spec: null, error: `ตัวเลือกยาวได้ไม่เกิน ${MAX_OPTION_LEN} ตัวอักษร` };
  } else {
    options = PRESET_OPTIONS[type].slice();
  }
  const spec: FieldFormat = { type, options };
  if (isResult) {
    const given = src.pass === undefined || src.pass === null ? null : _clean(src.pass);
    const pass = given === null ? (type === 'choice' ? [] : [options[0]]) : given.filter(p => options.includes(p));
    if (!pass.length) return { spec: null, error: 'ต้องเลือกค่าผลงานที่นับว่า "ผ่าน" อย่างน้อย 1 ค่า' };
    if (pass.length >= options.length) return { spec: null, error: 'ค่าที่นับว่าผ่านต้องไม่ใช่ทุกตัวเลือก' };
    spec.pass = pass;
  }
  return { spec, error: null };
}

// รับค่าจากผู้ใช้ (object หรือ JSON) → { value, error } — value = null เมื่อทุกช่องเป็นตัวเลข (แบบเดิม)
export function normalizeValueFormat(input: any): { value: ValueFormat | null; error: string | null } {
  let src = input;
  if (src === null || src === undefined || src === '') return { value: null, error: null };
  if (typeof src === 'string') {
    try { src = JSON.parse(src); } catch (e) { return { value: null, error: 'รูปแบบการกรอกไม่ถูกต้อง' }; }
  }
  if (!src || typeof src !== 'object' || Array.isArray(src)) return { value: null, error: 'รูปแบบการกรอกไม่ถูกต้อง' };
  const value: ValueFormat = {};
  let any = false;
  for (const f of VALUE_FORMAT_FIELDS) {
    const own = Object.prototype.hasOwnProperty.call(src, f) ? src[f] : null;
    const r = _field(own, f === 'result');
    if (r.error) return { value: null, error: r.error };
    if (r.spec) { value[f] = r.spec; any = true; }
  }
  if (!any) return { value: null, error: null };
  if (value.result) value.decide = (DECIDE_MODES as string[]).includes(src.decide) ? src.decide : 'latest';
  return { value, error: null };
}

// อ่านค่าที่เก็บในฐานข้อมูล (ผิดรูปแบบ = ถือว่าเป็นตัวเลข ไม่ล้ม)
export function parseValueFormat(raw: any): ValueFormat | null {
  return normalizeValueFormat(raw).value;
}

export function fieldFormat(vf: any, field: ValueFormatField): FieldFormat | null {
  const v = parseValueFormat(vf);
  return (v && v[field]) || null;
}
export function isChoiceField(vf: any, field: ValueFormatField): boolean { return !!fieldFormat(vf, field); }
export function fieldOptions(vf: any, field: ValueFormatField): string[] | null {
  const f = fieldFormat(vf, field);
  return f ? f.options.slice() : null;
}
export function passValuesOf(vf: any): string[] | null {
  const f = fieldFormat(vf, 'result');
  return f ? (f.pass || []).slice() : null;
}

// ค่าที่กรอกอยู่ในตัวเลือกหรือไม่ (ช่องตัวเลข/ค่าว่าง = ผ่านเสมอ)
export function isValidFieldValue(vf: any, field: ValueFormatField, v: any): boolean {
  const opts = fieldOptions(vf, field);
  if (!opts) return true;
  const s = String(v == null ? '' : v).trim();
  return !s || opts.includes(s);
}

// ค่าของผลงานแบบตัวเลือก 1 ช่องเมื่อคำนวณขึ้นไประดับบน: ผ่าน = 100, ไม่ผ่าน = 0, ว่าง = null
export function choiceScore(passValues: string[] | null | undefined, v: any): number | null {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  return (passValues || []).includes(s) ? 100 : 0;
}

// ผลงานของตัวชี้วัดแบบตัวเลือกจากค่ารายเดือน 12 ช่อง (ต.ค. … ก.ย.) → { value, pass, pct }
//   value = ค่าเดือนล่าสุดที่กรอก | ยังไม่กรอกเลย = { null, null, null }
export function evaluateChoiceResult(vf: any, months: any[]): { value: string | null; pass: boolean | null; pct: number | null } {
  const v = parseValueFormat(vf);
  const f = v && v.result;
  if (!f) return { value: null, pass: null, pct: null };
  const vals = (Array.isArray(months) ? months : []).map(x => String(x == null ? '' : x).trim()).filter(Boolean);
  if (!vals.length) return { value: null, pass: null, pct: null };
  const value = vals[vals.length - 1];
  const pass = v!.decide === 'any' ? vals.some(x => (f.pass || []).includes(x)) : (f.pass || []).includes(value);
  return { value, pass, pct: pass ? 100 : 0 };
}
