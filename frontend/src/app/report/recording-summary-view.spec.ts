import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { RecordingSummaryViewComponent, periodParams, periodError, defaultPeriodState, thaiToday, thaiDateTime, filterRecRows, recExcelRows } from './recording-summary-view';
import { ReportComponent, REPORT_TAB_LABELS } from './report';

describe('สรุปการบันทึกผลงาน — ฟังก์ชันล้วน', () => {
  it('วันที่ตามเวลาไทย + ค่าตั้งต้นของช่วง', () => {
    // 2026-12-31T18:00Z = 1 ม.ค. 2027 01:00 น. เวลาไทย
    expect(thaiToday(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01');
    const s = defaultPeriodState(new Date('2026-12-31T18:00:00Z'));
    expect(s).toMatchObject({ period: 'year', monthBh: 12, recMonth: '2027-01', dateFrom: '2027-01-01', dateTo: '2027-01-01' });
    expect(defaultPeriodState(new Date('2026-12-22T03:00:00Z')).monthBh).toBe(11);
  });

  it('พารามิเตอร์ช่วงที่ส่ง server + ตรวจช่วงก่อนส่ง', () => {
    const s = defaultPeriodState(new Date('2026-12-22T03:00:00Z'));
    expect(periodParams(s)).toEqual({ period: 'year' });
    expect(periodParams({ ...s, period: 'perf_month', monthBh: 3 })).toEqual({ period: 'perf_month', month_bh: '3' });
    expect(periodParams({ ...s, period: 'rec_month' })).toEqual({ period: 'rec_month', rec_month: '2026-12' });
    expect(periodParams({ ...s, period: 'rec_date', dateFrom: '2026-12-01', dateTo: '2026-12-22' })).toEqual({ period: 'rec_date', date_from: '2026-12-01', date_to: '2026-12-22' });
    expect(periodError({ ...s, period: 'rec_date', dateFrom: '2026-12-22', dateTo: '2026-12-01' })).toContain('ไม่หลัง');
    expect(periodError({ ...s, period: 'rec_date', dateFrom: '', dateTo: '2026-12-01' })).toBeTruthy();
    expect(periodError({ ...s, period: 'rec_month', recMonth: '' })).toBeTruthy();
    expect(periodError(s)).toBe('');
  });

  it('รูปแบบวันที่ไทย + ค้นหา + แถว Excel', () => {
    expect(thaiDateTime('2026-12-22 10:40:18')).toBe('22 ธ.ค. 2569 10:40');
    expect(thaiDateTime(null)).toBe('-');
    const rows = [{ gname: 'ร้อยละเบาหวาน', dept_name: 'NCD', main_indicator_name: 'โรคไม่ติดต่อ' }, { gname: 'อัตราจมน้ำ', dept_name: 'EMS' }];
    expect(filterRecRows(rows, 'ncd เบาหวาน')).toEqual([rows[0]]);
    expect(filterRecRows(rows, '')).toBe(rows);
    const r = { gname: 'กลุ่มงาน ก', indicator_count: 3, hospital_count: 10, recorded_hospitals: 7, not_recorded_hospitals: 3, pairs: 20, recorded_pairs: 12,
      recording_pct: 60, recorded_cells: 30, pending_cells: 20, approved_cells: 9, returned_cells: 1, approved_events: 2, rejected_events: 1, unlocked_events: 0,
      recorder_count: 2, recorders: [{ name: 'สมชาย ใจดี', cells: 20 }, { name: 'สมหญิง', cells: 10 }], last_recorded_at: '2026-12-22 10:40:00' };
    const dept = recExcelRows([r], 'dept', false)[0];
    expect(dept).toMatchObject({ 'กลุ่มงาน': 'กลุ่มงาน ก', 'คู่ที่บันทึกแล้ว': 12, 'ผู้บันทึก (รายการ)': 'สมชาย ใจดี (20), สมหญิง (10)', 'บันทึกล่าสุด': '22 ธ.ค. 2569 10:40' });
    expect(dept['อนุมัติในช่วง']).toBeUndefined();
    expect(recExcelRows([r], 'indicator', true)[0]).toMatchObject({ 'ตัวชี้วัด': 'กลุ่มงาน ก', 'อนุมัติในช่วง': 2, 'ส่งกลับในช่วง': 1 });
  });
});

describe('RecordingSummaryViewComponent', () => {
  const summary = {
    success: true, year_bh: '2570', date_mode: false, period: { period: 'year', label: 'ทั้งปีงบประมาณ' },
    overall: { pairs: 4, recorded_pairs: 3, not_recorded_pairs: 1, recording_pct: 75, recorded_cells: 9, pending_cells: 9, approved_cells: 0, returned_cells: 0,
      not_recorded_hospitals: 1, recorder_count: 1, recorders: [{ user_id: 1, name: 'สมชาย', cells: 9 }], last_recorded_at: '2026-12-01 08:00:00' },
    by_dept: [
      { gkey: '5', gname: 'NCD', pairs: 4, recorded_pairs: 3, recorded_hospitals: 2, not_recorded_hospitals: 1, recording_pct: 75, recorded_cells: 9, indicator_count: 2, recorders: [], no_pairs: false },
      { gkey: '6', gname: 'EMS', pairs: 0, no_pairs: true, ind_active: 0, ind_inactive: 0, recorders: [] },
    ],
    by_indicator: [
      { gkey: '11', indicator_id: 11, gname: 'ตัวชี้วัด A', dept_id: 5, dept_name: 'NCD', pairs: 2, recorded_pairs: 2, recorded_hospitals: 2, not_recorded_hospitals: 0, recorders: [] },
      { gkey: '12', indicator_id: 12, gname: 'ตัวชี้วัด B', dept_id: 5, dept_name: 'NCD', pairs: 2, recorded_pairs: 1, recorded_hospitals: 1, not_recorded_hospitals: 1, recorders: [] },
    ],
  };
  const setup = async () => {
    await TestBed.configureTestingModule({ imports: [RecordingSummaryViewComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(RecordingSummaryViewComponent);
    return { f, c: f.componentInstance, http: TestBed.inject(HttpTestingController) };
  };
  const reqs = (http: HttpTestingController, path: string) => http.match(r => r.url.includes(path));

  it('โหลดตามตัวกรองของหน้ารายงาน + ช่วง / แสดงการ์ด + กลุ่มงานครบ (รวมกลุ่มงานที่ไม่มีคู่)', async () => {
    const { f, http } = await setup();
    f.componentRef.setInput('params', { year_bh: '2570', dept_id: '5' });
    f.detectChanges();
    const r1 = reqs(http, '/report/recording-summary');
    expect(r1.length).toBe(1);
    expect(r1[0].request.url).toContain('year_bh=2570');
    expect(r1[0].request.url).toContain('dept_id=5');
    expect(r1[0].request.url).toContain('period=year');
    r1[0].flush(summary);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-card="recorded"]')?.textContent).toContain('75');
    expect(el.querySelectorAll('tr[data-dept]').length).toBe(2);
    expect(el.textContent).toContain('ยังไม่มีตัวชี้วัด');   // กลุ่มงานที่ไม่มีคู่ = หมายเหตุ

    // ขยายกลุ่มงาน → ตัวชี้วัดของกลุ่มงาน
    (el.querySelector('[data-act="toggle-dept"]') as HTMLElement).click();
    f.detectChanges();
    expect(el.querySelectorAll('tr[data-dept-ind]').length).toBe(2);

    // เปลี่ยนช่วงเป็นเดือนผลงาน → โหลดใหม่พร้อม month_bh
    (el.querySelector('#rec-period-perf_month') as HTMLElement).click();
    f.detectChanges();
    const r2 = reqs(http, '/report/recording-summary');
    expect(r2.length).toBe(1);
    expect(r2[0].request.url).toContain('period=perf_month');
    expect(r2[0].request.url).toContain('month_bh=');
    r2[0].flush({ ...summary, period: { period: 'perf_month', label: 'ผลงานเดือน พ.ย.' } });
  });

  it('ช่วงวันที่ผิด = แจ้งเตือนโดยไม่เรียก server / ไม่มีปีงบ = แจ้งให้เลือก', async () => {
    const { f, c, http } = await setup();
    f.componentRef.setInput('params', {});
    f.detectChanges();
    expect(reqs(http, '/report/recording-summary').length).toBe(0);
    expect((f.nativeElement as HTMLElement).querySelector('#rec-error')?.textContent).toContain('ปีงบประมาณ');

    f.componentRef.setInput('params', { year_bh: '2570' });
    f.detectChanges();
    reqs(http, '/report/recording-summary').forEach(r => r.flush(summary));
    c.state = { ...c.state, period: 'rec_date', dateFrom: '2026-12-22', dateTo: '2026-12-01' };
    c.load();
    expect(reqs(http, '/report/recording-summary').length).toBe(0);
    expect(c.error).toContain('ไม่หลัง');
  });

  it('รายตัวชี้วัด: ค้นหา + เปิดรายหน่วยบริการ (ส่ง indicator_id + ช่วงเดียวกัน)', async () => {
    const { f, c, http } = await setup();
    f.componentRef.setInput('params', { year_bh: '2570' });
    f.detectChanges();
    reqs(http, '/report/recording-summary').forEach(r => r.flush(summary));
    c.setView('indicator');
    (c as any).cdr.markForCheck();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tr[data-ind]').length).toBe(2);
    c.search = 'B';
    c.applySearch();
    (c as any).cdr.markForCheck();
    f.detectChanges();
    expect(el.querySelectorAll('tr[data-ind]').length).toBe(1);

    (el.querySelector('[data-act="hospitals"]') as HTMLElement).click();
    f.detectChanges();
    const h = reqs(http, '/report/recording-summary/hospitals');
    expect(h.length).toBe(1);
    expect(h[0].request.url).toContain('indicator_id=12');
    expect(h[0].request.url).toContain('period=year');
    h[0].flush({ success: true, rows: [
      { hospcode: '00001', hosname: 'รพ.สต. ก', recorded: false, months: [], recorders: [] },
      { hospcode: '00002', hosname: 'รพ.สต. ข', recorded: true, months: ['ต.ค.'], recorders: [{ name: 'สมชาย', cells: 1 }], last_recorded_at: '2026-12-01 08:00:00' },
    ] });
    f.detectChanges();
    expect(el.querySelectorAll('tr[data-hos]').length).toBe(2);
    expect(el.querySelector('[data-badge="not-recorded"]')).toBeTruthy();
  });
});

describe('ReportComponent — แถบสรุปการบันทึกผลงาน', () => {
  afterEach(() => localStorage.removeItem('kpi_user'));
  it('สลับแถบ → ส่งตัวกรองของหน้ารายงานให้แถบใหม่ ไม่เรียกรายงานแถบอื่น และซ่อนแผง AI', async () => {
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'super_admin' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = f.componentInstance;
    f.detectChanges();
    // คำขอตอนเปิดหน้า (ปีงบ → รายงานแถบแรก) — ล้างให้หมดก่อนสลับแถบ
    for (let i = 0; i < 3; i++) http.match(() => true).forEach(r => r.flush({ success: true, data: [] }));
    c.selectedYear = '2570';
    c.selectedZone = '2';
    c.switchTab('recording-summary');
    f.detectChanges();
    expect(REPORT_TAB_LABELS['recording-summary']).toBe('สรุปการบันทึกผลงาน');
    expect(c.recParams).toMatchObject({ year_bh: '2570', zone: '2' });
    const all = http.match(() => true);
    expect(all.some(r => r.request.url.includes('/report/recording-summary'))).toBe(true);
    expect(all.some(r => /\/report\/by-(indicator|hospital|district|year|dept-kpi)/.test(r.request.url))).toBe(false);
    all.forEach(r => r.flush({ success: true, data: [] }));
    expect((f.nativeElement as HTMLElement).querySelector('#report-ai-tab-panel')).toBeNull();
  });
});
