import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { vi } from 'vitest';
import Swal from 'sweetalert2';
import { testProviders } from '../testing/test-providers';
import { ApiSourceEditorComponent, apiSourceFormError, buildApiSourcePayload, DEFAULT_FIELD_MAP, fieldSlotsOf, skippedLines, ApiSourceForm } from './api-source-editor';

// หน้าต่างดึงผลงานจาก API (JSON) ของตัวชี้วัด (13 ธ.ค. 2569 — super_admin)
const baseForm = (): ApiSourceForm => ({
  is_enabled: true, url: 'https://api.example.test/kpi?year={year}', auth_type: 'bearer', auth_name: '', auth_secret: 'tok',
  json_format: 'monthly', data_path: 'data', field_map: { ...DEFAULT_FIELD_MAP.monthly }, schedule_enabled: true,
  days: [true, false, true, false, false, false, false], time_of_day: '02:00',
});

describe('api-source-editor', () => {
  it('ช่องจับคู่ตามรูปแบบ + ค่าที่ส่ง (เฉพาะช่องของรูปแบบ, วัน 1–7)', () => {
    expect(fieldSlotsOf('monthly').filter(s => s.required).map(s => s.key)).toEqual(['hospcode', 'month', 'value']);
    expect(fieldSlotsOf('wide').map(s => s.key)).toContain('m09');
    const f = baseForm();
    f.field_map['m10'] = 'ไม่ควรส่ง';
    const p = buildApiSourcePayload(f);
    expect(p.days_of_week).toEqual([1, 3]);
    expect(p.field_map['m10']).toBeUndefined();
    expect(p.field_map['value']).toBe('result');
  });

  it('ตรวจฟอร์มก่อนส่ง', () => {
    expect(apiSourceFormError(baseForm(), false)).toBe('');
    expect(apiSourceFormError({ ...baseForm(), url: 'ftp://x' }, false)).toContain('URL');
    expect(apiSourceFormError({ ...baseForm(), auth_secret: '' }, false)).toContain('ค่าลับ');
    expect(apiSourceFormError({ ...baseForm(), auth_secret: '' }, true)).toBe('');   // บันทึกไว้แล้ว
    expect(apiSourceFormError({ ...baseForm(), auth_type: 'header', auth_name: '' }, true)).toContain('header');
    expect(apiSourceFormError({ ...baseForm(), field_map: { ...DEFAULT_FIELD_MAP.monthly, month: '' } }, true)).toContain('เดือน');
    expect(apiSourceFormError({ ...baseForm(), days: [false, false, false, false, false, false, false] }, true)).toContain('วัน');
    expect(skippedLines({ bad_month: 2, bad_year: 0 })).toEqual(['เดือนไม่ถูกต้อง: 2 แถว']);
  });

  let http: HttpTestingController;
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('kpi_token', 'test-token');
    await TestBed.configureTestingModule({ imports: [ApiSourceEditorComponent], providers: testProviders }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('เปิด → โหลดค่าที่บันทึก (ไม่แสดงค่าลับ) → ทดสอบส่งค่าในฟอร์ม → แสดงผลตัวอย่าง', () => {
    const f = TestBed.createComponent(ApiSourceEditorComponent);
    const c = f.componentInstance;
    c.open({ id: 7, kpi_indicators_name: 'ทดสอบ', table_process: 'kpi-x-001' });
    http.expectOne(r => r.url.endsWith('/kpi-api-sources/7')).flush({ success: true, data: {
      indicator_id: 7, is_enabled: true, url: 'https://api.example.test/k', auth_type: 'header', auth_name: 'x-api-key', has_secret: true,
      json_format: 'wide', data_path: 'rows', field_map: { hospcode: 'hc' }, schedule_enabled: true, days_of_week: '2,4', time_of_day: '03:30',
    } });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('kpi_x_001');
    expect(c.form!.json_format).toBe('wide');
    expect(c.form!.field_map['hospcode']).toBe('hc');
    expect(c.form!.days).toEqual([false, true, false, true, false, false, false]);
    // กันหน้าค้าง (13 ธ.ค. 2569): รายการช่องจับคู่ต้องเป็นชุดเดิมทุกรอบ (เดิมเป็น getter สร้างใหม่ทุกครั้ง → *ngFor สร้างช่องกรอกใหม่วนไม่จบ)
    const slotsRef = c.slots;
    const firstInput = el.querySelector('[data-field="hospcode"]');
    f.detectChanges(); f.detectChanges();
    expect(c.slots).toBe(slotsRef);
    expect(el.querySelector('[data-field="hospcode"]')).toBe(firstInput);
    expect((el.querySelector('#api-src-secret') as HTMLInputElement).placeholder).toContain('บันทึกไว้แล้ว');
    (el.querySelector('#btn-api-src-preview') as HTMLButtonElement).click();
    const req = http.expectOne(r => r.url.endsWith('/kpi-api-sources/7/preview'));
    expect(req.request.body.config.auth_secret).toBe('');
    expect(req.request.body.config.data_path).toBe('rows');
    req.flush({ success: true, data: { rows_in: 3, entries: 1, years: ['2570'], inserted: 1, updated: 0, unchanged: 0, skipped: { bad_month: 1 }, result_computed: true,
      sample: [{ hospcode: '11111', byear: '2570', m10: '5', result: '5' }] } });
    f.detectChanges();
    expect(el.querySelector('#api-src-preview')?.textContent).toContain('11111');
    expect(el.querySelector('#api-src-preview')?.textContent).toContain('เดือนไม่ถูกต้อง');
    http.verify();
  });

  it('ยังไม่บันทึก = ปุ่มดึงตอนนี้กดไม่ได้ | บันทึก → แจ้ง changed แล้วกดได้', () => {
    vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({ isConfirmed: false } as any));
    const f = TestBed.createComponent(ApiSourceEditorComponent);
    const c = f.componentInstance;
    const changed = vi.fn();
    c.changed.subscribe(changed);
    c.open({ id: 9, table_process: 'kpi_y' });
    http.expectOne(r => r.url.endsWith('/kpi-api-sources/9')).flush({ success: true, data: null });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect((el.querySelector('#btn-api-src-run') as HTMLButtonElement).disabled).toBe(true);
    c.form!.url = 'https://api.example.test/k';
    c.form!.auth_type = 'none';
    (c as any).cdr.markForCheck(); f.detectChanges();
    (el.querySelector('#btn-api-src-save') as HTMLButtonElement).click();
    const req = http.expectOne(r => r.url.endsWith('/kpi-api-sources/9') && r.method === 'PUT');
    expect(req.request.body.url).toBe('https://api.example.test/k');
    req.flush({ success: true, data: { indicator_id: 9, is_enabled: true, url: 'https://api.example.test/k', auth_type: 'none', json_format: 'monthly', field_map: {} } });
    f.detectChanges();
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ indicator_id: 9 }));
    expect((el.querySelector('#btn-api-src-run') as HTMLButtonElement).disabled).toBe(false);
  });
});
