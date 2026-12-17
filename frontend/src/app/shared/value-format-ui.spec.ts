// รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569) — ตัวตั้งค่า (kpi-manage), นำเข้า/วาง Excel, หน้าบันทึกผลงาน
import { TestBed } from '@angular/core/testing';
import { draftFromFormat, draftOptions, draftToFormat, ValueFormatEditorComponent } from './value-format-editor';
import { planImport, planPaste } from './kpi-excel';
import { planSubImport } from './kpi-sub-excel';
import { DashboardComponent } from '../dashboard/dashboard';

const VF_RESULT = { result: { type: 'yes_no' }, target: { type: 'pass_fail' } };

describe('value-format-editor — ร่าง ↔ ค่าที่เก็บ', () => {
  it('ค่าว่าง = ตัวเลขทุกช่อง, decide ตั้งต้น latest', () => {
    const d = draftFromFormat(null);
    expect(d.result.type).toBe('number');
    expect(d.decide).toBe('latest');
    expect(draftToFormat(d, ['criterion', 'target', 'result'])).toEqual({ value: null, error: null });
  });

  it('ตัวเลือกกำหนดเอง: บรรทัดละ 1 ตัวเลือก + ค่าที่ผ่าน + มีเดือนใดผ่าน', () => {
    const d = draftFromFormat(null);
    d.result = { type: 'choice', optionsText: 'ดี\n\nพอใช้\nปรับปรุง\n', pass: ['ดี', 'ไม่มีในรายการ'] };
    d.decide = 'any';
    expect(draftOptions(d.result)).toEqual(['ดี', 'พอใช้', 'ปรับปรุง']);
    const r = draftToFormat(d, ['result']);
    expect(r.error).toBeNull();
    expect(r.value?.result?.options).toEqual(['ดี', 'พอใช้', 'ปรับปรุง']);
    expect(r.value?.result?.pass).toEqual(['ดี']);          // ตัดค่าที่ไม่อยู่ในตัวเลือก
    expect(r.value?.decide).toBe('any');
    // กลับเป็นร่างได้ค่าเดิม
    const back = draftFromFormat(r.value);
    expect(back.result.optionsText).toBe('ดี\nพอใช้\nปรับปรุง');
    expect(back.decide).toBe('any');
  });

  it('ตัวเลือกกำหนดเองที่ไม่ได้ติ๊กค่าผ่าน = ผิด (ข้อความเดียวกับ backend)', () => {
    const d = draftFromFormat(null);
    d.result = { type: 'choice', optionsText: 'A\nB', pass: [] };
    const r = draftToFormat(d, ['result']);
    expect(r.value).toBeNull();
    expect(r.error).toBeTruthy();
  });

  it('ช่องที่ไม่อยู่ใน fields ไม่ถูกส่ง (ข้อย่อยไม่มีเกณฑ์)', () => {
    const d = draftFromFormat({ criterion: { type: 'yes_no' }, result: { type: 'pass_fail' } });
    const r = draftToFormat(d, ['target', 'result']);
    expect(r.value?.criterion).toBeUndefined();
    expect(r.value?.result?.type).toBe('pass_fail');
  });

  it('คอมโพเนนต์แสดงตัวเลือก/ค่าผ่าน และส่งค่าเมื่อเปลี่ยน', async () => {
    TestBed.configureTestingModule({ imports: [ValueFormatEditorComponent] });
    const fx = TestBed.createComponent(ValueFormatEditorComponent);
    const c = fx.componentInstance;
    const seen: any[] = [];
    c.formatChange.subscribe(v => seen.push(v));
    fx.componentRef.setInput('value', JSON.stringify({ result: { type: 'pass_fail' } }));
    fx.detectChanges();
    await fx.whenStable();
    const el: HTMLElement = fx.nativeElement;
    const pass = Array.from(el.querySelectorAll<HTMLInputElement>('input.vf-pass'));
    expect(pass.map(p => p.parentElement?.textContent?.trim())).toEqual(['ผ่าน', 'ไม่ผ่าน']);
    expect(pass[0].checked).toBe(true);
    const errs: any[] = [];
    c.errorChange.subscribe(e => errs.push(e));
    pass[1].click();                                   // ติ๊กทุกตัวเลือก = ผิด (ต้องมีค่าที่ไม่ผ่าน)
    expect(seen.at(-1)).toBeNull();
    expect(errs.at(-1)).toBeTruthy();
    pass[0].click();                                   // เหลือ "ไม่ผ่าน" = ผ่าน
    expect(seen.at(-1)?.result?.pass).toEqual(['ไม่ผ่าน']);
    expect(errs.at(-1)).toBeNull();
  });
});

describe('นำเข้า/วาง Excel — ค่าที่ไม่อยู่ในตัวเลือกถูกข้าม', () => {
  const dash = Object.create(DashboardComponent.prototype) as DashboardComponent;
  const perms = { canEditActual: true, canEditTarget: true, valueInvalid: (i: any, f: string, v: string) => dash.isChoiceValueInvalid(i, f, v) };
  const row = () => ({ indicator_id: 9, hospcode: '10001', year_bh: '2570', value_format: JSON.stringify(VF_RESULT), target_value: '', oct: '', nov: '' });

  it('planImport: ค่าในตัวเลือกเข้า / นอกตัวเลือกนับ invalid', () => {
    const it1 = row();
    const plan = planImport([{ rowNo: 1, indicator_id: 9, hospcode: '10001', year_bh: '2570', values: { target_value: 'ผ่าน', oct: 'มี', nov: '5' } }], [it1], perms);
    expect(plan.changes.map(c => `${c.field}=${c.newVal}`)).toEqual(['target_value=ผ่าน', 'oct=มี']);
    expect(plan.invalid).toBe(1);
  });

  it('planPaste: เป้าหมาย "มี" ไม่ใช่ตัวเลือกของเป้าหมาย (ผ่าน/ไม่ผ่าน)', () => {
    const plan = planPaste([['มี', 'ไม่มี']], [row()], 0, ['target_value', 'oct'], perms);
    expect(plan.changes.map(c => c.field)).toEqual(['oct']);
    expect(plan.invalid).toBe(1);
  });

  it('ตัวชี้วัดแบบตัวเลขเดิมไม่ถูกกระทบ', () => {
    const it1 = { ...row(), value_format: null };
    const plan = planImport([{ rowNo: 1, indicator_id: 9, hospcode: '10001', year_bh: '2570', values: { oct: 'ข้อความใดก็ได้' } }], [it1], perms);
    expect(plan.changes.length).toBe(1);
    expect(plan.invalid).toBe(0);
  });

  it('ข้อย่อย: planSubImport ตรวจตัวเลือกของข้อนั้น', () => {
    const s = { id: 1, sub_indicator_name: 'ข้อ 1', value_format: VF_RESULT, _target: '', _actuals: {} };
    const plan = planSubImport([{ rowNo: 4, sub_id: 1, hospcode: '00123', year_bh: '2570', values: { target: 'ไม่ผ่าน', '10': 'มี', '11': 'บางส่วน' } } as any],
      [s], { indicator_name: 'x', hospcode: '00123', hosname: 'y', year_bh: '2570' } as any);
    expect(plan.changes.map(c => `${c.field}=${c.newVal}`).sort()).toEqual(['10=มี', 'target=ไม่ผ่าน']);
    expect(plan.invalid).toBe(1);
  });
});

describe('หน้าบันทึกผลงาน — ผลงานแบบตัวเลือก', () => {
  const dash = Object.create(DashboardComponent.prototype) as DashboardComponent;
  const item = (months: any, decide = 'latest') => ({ value_format: JSON.stringify({ ...VF_RESULT, decide }), ...months });

  it('เดือนล่าสุดตัดสิน: ร้อยละ 100/0 และผ่านเกณฑ์', () => {
    const a = item({ oct: 'มี', nov: 'ไม่มี' });
    expect(dash.calcPercent(a)).toBe(0);
    expect(dash.isTargetMet(a)).toBe(false);
    const b = item({ oct: 'ไม่มี', nov: 'มี' });
    expect(dash.calcPercent(b)).toBe(100);
    expect(dash.isTargetMet(b)).toBe(true);
    expect(dash.choiceResultOf(b)?.value).toBe('มี');
  });

  it('มีเดือนใดผ่าน = ผ่าน', () => {
    const a = item({ oct: 'มี', nov: 'ไม่มี' }, 'any');
    expect(dash.calcPercent(a)).toBe(100);
  });

  it('ตัวเลือกของแถวแคชไว้ (array เดิมทุกครั้ง) และเปลี่ยนตามค่า value_format', () => {
    const a: any = item({});
    const o1 = dash.choiceOpts(a, 'result');
    expect(o1).toEqual(['มี', 'ไม่มี']);
    expect(dash.choiceOpts(a, 'result')).toBe(o1);
    a.value_format = null;
    expect(dash.choiceOpts(a, 'result')).toBeNull();
  });
});
