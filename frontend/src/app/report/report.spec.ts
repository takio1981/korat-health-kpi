import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { ReportComponent, filterReportRows, REPORT_SEARCH_FIELDS, REPORT_SEARCH_PLACEHOLDER, filterDeptKpiGroups, deptKpiExcelRows, REPORT_TAB_LABELS, flattenDeptKpi, hospitalRecordingRows, recordingCounts, deptIndicatorExcelRows, deptHospitalExcelRows } from './report';

describe('รายงานสรุปผล — ค้นหาในแต่ละแถบ (ฟังก์ชันล้วน)', () => {
  const inds = [
    { kpi_indicators_name: 'ร้อยละผู้ป่วยเบาหวาน', main_indicator_name: 'NCD', dept_name: 'กลุ่มงานควบคุมโรค' },
    { kpi_indicators_name: 'อัตราการจมน้ำ', main_indicator_name: 'อุบัติเหตุ', dept_name: 'EMS' },
  ];
  it('ไม่มีคำค้น = คืนรายการเดิม', () => {
    expect(filterReportRows(inds, 'by-indicator', '')).toBe(inds);
    expect(filterReportRows(inds, 'by-indicator', '   ')).toBe(inds);
    expect(filterReportRows(null as any, 'by-indicator', 'x')).toEqual([]);
  });
  it('รายตัวชี้วัด: ค้นชื่อ/หมวดหมู่หลัก/กลุ่มงาน ไม่สนตัวพิมพ์ ทุกคำต้องพบ', () => {
    expect(filterReportRows(inds, 'by-indicator', 'เบาหวาน')).toEqual([inds[0]]);
    expect(filterReportRows(inds, 'by-indicator', 'ems')).toEqual([inds[1]]);
    expect(filterReportRows(inds, 'by-indicator', 'ncd ควบคุมโรค')).toEqual([inds[0]]);
    expect(filterReportRows(inds, 'by-indicator', 'ncd จมน้ำ')).toEqual([]);
  });
  it('รายหน่วยบริการ: ชื่อ/รหัส/อำเภอ — รายอำเภอ/รายปี/กลุ่มงาน', () => {
    const hos = [{ hosname: 'รพ.มหาราช', hospcode: '10669', distname: 'เมือง' }, { hosname: 'รพ.สต.บ้านโพธิ์', hospcode: '03001', distname: 'โนนสูง' }];
    expect(filterReportRows(hos, 'by-hospital', '10669')).toEqual([hos[0]]);
    expect(filterReportRows(hos, 'by-dept-kpi:hospital', 'โนนสูง')).toEqual([hos[1]]);
    expect(filterReportRows([{ distname: 'ปักธงชัย', distid: '3021' }], 'by-district', 'ปัก').length).toBe(1);
    expect(filterReportRows([{ year_bh: '2569' }, { year_bh: '2570' }], 'by-year', '2570')).toEqual([{ year_bh: '2570' }]);
  });
  it('ทุกแถบมีช่องค้นหาและข้อความแนะนำ', () => {
    for (const k of ['by-indicator', 'by-hospital', 'by-district', 'by-year', 'by-dept-kpi', 'by-dept-kpi:indicator', 'by-dept-kpi:hospital']) {
      expect(REPORT_SEARCH_FIELDS[k]?.length).toBeGreaterThan(0);
      expect(REPORT_SEARCH_PLACEHOLDER[k]).toBeTruthy();
    }
  });
});

describe('ReportComponent — กล่องค้นหา', () => {
  const setup = async () => {
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'super_admin' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    return { f, http: TestBed.inject(HttpTestingController) };
  };
  afterEach(() => localStorage.removeItem('kpi_user'));

  it('คำค้นกรองตาราง แยกตามแถบ และสลับแถบแล้วคำค้นเดิมยังอยู่', async () => {
    const { f, http } = await setup();
    const c = f.componentInstance;
    c.reportData = [{ kpi_indicators_name: 'ร้อยละ ก' }, { kpi_indicators_name: 'อัตรา ข' }];
    c.applySearch();
    expect(c.viewData.length).toBe(2);
    c.onSearchChange('อัตรา');
    expect(c.viewData).toEqual([{ kpi_indicators_name: 'อัตรา ข' }]);
    f.detectChanges();
    http.match(() => true).forEach(r => r.flush({ success: true, data: [] }));
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#report-search-count')?.textContent).toContain('จาก 2');

    c.activeTab = 'by-hospital';
    expect(c.searchQuery).toBe('');
    c.activeTab = 'by-indicator';
    expect(c.searchQuery).toBe('อัตรา');
    c.onSearchChange('');
    expect(c.viewData.length).toBe(2);
  });

  it('แถบกลุ่มงานและสถานะการบันทึก: คำค้นแยกตามมุมมอง (รายตัวชี้วัด / รายหน่วยบริการ)', async () => {
    const { f } = await setup();
    const c = f.componentInstance;
    c.activeTab = 'by-dept-kpi';
    c.deptView = 'hospital';
    c.deptHosRows = [{ hosname: 'รพ.ก', hospcode: '10669' }, { hosname: 'รพ.ข', hospcode: '10670' }];
    c.onSearchChange('10670');
    expect(c.deptHosViewData.map((r: any) => r.hospcode)).toEqual(['10670']);
    c.deptView = 'indicator';
    expect(c.searchQuery).toBe('');
    c.deptIndRows = [{ kpi_indicators_name: 'เบาหวาน', dept_name: 'NCD' }, { kpi_indicators_name: 'จมน้ำ', dept_name: 'EMS' }];
    c.onSearchChange('ems');
    expect(c.deptIndViewData.map((r: any) => r.kpi_indicators_name)).toEqual(['จมน้ำ']);
    c.deptView = 'dept';
    expect(c.searchQuery).toBe('');
});
});

describe('สรุปข้อมูลตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569)', () => {
  const groups = [
    { dept_id: 1, dept_name: 'กลุ่มงานควบคุมโรค', recording_pct: 75, indicators: [
      { indicator_id: 11, kpi_indicators_name: 'ร้อยละผู้ป่วยเบาหวาน', main_indicator_name: 'NCD', target_value: 2, total_actual: 2, hospital_count: 2, recorded_hospitals: 2, achievement_pct: 100, target_mode: 'units' },
      { indicator_id: 12, kpi_indicators_name: 'อัตราวัณโรค', main_indicator_name: 'โรคติดต่อ', target_value: 10, total_actual: 1, hospital_count: 2, recorded_hospitals: 1, achievement_pct: 10 },
    ] },
    { dept_id: 2, dept_name: 'กลุ่มงานประกัน', recording_pct: 50, indicators: [
      { indicator_id: 21, kpi_indicators_name: 'ร้อยละการเบิกจ่าย', main_indicator_name: 'การเงิน', hospital_count: 2, recorded_hospitals: 1, achievement_pct: 50 },
    ] },
  ];
  it('ค้นหา: ชื่อกลุ่มงานตรง = คงทุกตัวชี้วัด | ชื่อตัวชี้วัด/หมวดหมู่ = เฉพาะตัวที่ตรง | ไม่มีคำค้น = array เดิม', () => {
    expect(filterDeptKpiGroups(groups, '')).toBe(groups);
    expect(filterDeptKpiGroups(groups, 'ควบคุมโรค')[0].indicators.length).toBe(2);
    const r = filterDeptKpiGroups(groups, 'เบาหวาน');
    expect(r.map(g => g.dept_id)).toEqual([1]);
    expect(r[0].indicators.map((x: any) => x.indicator_id)).toEqual([11]);
    expect(r[0]._filtered).toBe(true);
    expect(filterDeptKpiGroups(groups, 'การเงิน').map(g => g.dept_id)).toEqual([2]);
    expect(filterDeptKpiGroups(groups, 'ควบคุมโรค วัณโรค')[0].indicators.map((x: any) => x.indicator_id)).toEqual([12]);
    expect(filterDeptKpiGroups(groups, 'ไม่มีคำนี้')).toEqual([]);
    expect(groups[0].indicators.length).toBe(2);   // ไม่แก้ข้อมูลต้นฉบับ
  });
  it('Excel: 1 แถว = 1 ตัวชี้วัด + ชื่อกลุ่มงาน + kpi_indicators_name (ให้ withTableProcess ใส่ table_process ได้)', () => {
    const rows = deptKpiExcelRows(groups);
    expect(rows.length).toBe(3);
    expect(rows[0]['กลุ่มงาน']).toBe('กลุ่มงานควบคุมโรค');
    expect(rows[2]).toEqual(expect.objectContaining({ kpi_indicators_name: 'ร้อยละการเบิกจ่าย', 'ร้อยละ (ผลงาน ÷ เป้าหมาย)': 50, 'หน่วยบริการที่ต้องกรอก': 2, 'หน่วยบริการที่บันทึกแล้ว': 1 }));
    expect(REPORT_TAB_LABELS['by-dept-kpi']).toBe('กลุ่มงานและสถานะการบันทึก');
    // ตัวชี้วัดร้อยละ = นับหน่วยบริการ (9 ธ.ค. 2569)
    expect(rows[0]['วิธีนับเป้าหมาย/ผลงาน']).toBe('จำนวนหน่วยบริการ (ตัวชี้วัดร้อยละ)');
    expect(rows[1]['วิธีนับเป้าหมาย/ผลงาน']).toBe('ผลรวม');
  });
  it('โหลดแถบ: เรียก /report/by-dept-kpi + แสดงกลุ่มงาน + คลิกแถวขยายรายตัวชี้วัด', async () => {
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'user_ssj' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = f.componentInstance;
    f.detectChanges();
    for (let k = 0; k < 4; k++) http.match(r => !r.url.includes('/report/by-dept-kpi')).forEach(r => r.flush({ success: true, data: [] }));
    c.selectedYear = '2570';
    c.switchTab('by-dept-kpi');
    const req = http.expectOne(r => r.url.includes('/report/by-dept-kpi'));
    expect(req.request.url).toContain('year_bh=2570');
    req.flush({ success: true, summary: { total_depts: 2, total_indicators: 3, total_pairs: 6, recorded_pairs: 4, recording_pct: 66.67, depts_ge_80: 0, depts_lt_50: 0 }, data: groups });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#tab-by-dept-kpi')).toBeTruthy();           // ทุกสิทธิ์เห็นแถบนี้
    expect(el.querySelector('#dept-kpi-cards')?.textContent).toContain('66.67%');
    const rows = el.querySelectorAll('#dept-kpi-table tr[data-dept]');
    expect(rows.length).toBe(2);
    expect(el.textContent).not.toContain('ร้อยละผู้ป่วยเบาหวาน');
    (rows[0] as HTMLElement).click();
    f.detectChanges();
    expect(el.textContent).toContain('ร้อยละผู้ป่วยเบาหวาน');
    expect(el.querySelectorAll('#dept-kpi-table [data-unit="units"]').length).toBe(2);   // เป้าหมาย + ผลงาน ของตัวชี้วัดร้อยละ = "แห่ง"
    c.onSearchChange('การเงิน');
    (c as any).cdr.markForCheck();
    f.detectChanges();
    expect(el.querySelectorAll('#dept-kpi-table tr[data-dept]').length).toBe(1);
    expect(el.textContent).toContain('ร้อยละการเบิกจ่าย');                 // ค้นชื่อตัวชี้วัด = ขยายให้เอง
    localStorage.removeItem('kpi_user');
  });

  // 29 พ.ย. 2569 — แสดงทุกกลุ่มงาน + จำนวนตัวชี้วัดเปิด/ปิดการบันทึก
  it('ทุกกลุ่มงาน: แถวกลุ่มงานที่ไม่มีข้อมูล + หมายเหตุเปิด/ปิด + Excel มีแถวของกลุ่มงานว่าง', async () => {
    const all = [
      { ...groups[0], ind_active: 2, ind_inactive: 1, no_pairs: false },
      { dept_id: 9, dept_name: 'กลุ่มงานว่าง', total_indicators: 0, total_pairs: 0, recorded_pairs: 0, recording_pct: 0, indicators: [], ind_active: 0, ind_inactive: 3, no_pairs: true },
    ];
    const rows = deptKpiExcelRows(all);
    expect(rows.find(r => r['กลุ่มงาน'] === 'กลุ่มงานว่าง')).toEqual(expect.objectContaining({ 'ตัวชี้วัดปิดการบันทึก': 3, หมายเหตุ: 'ตัวชี้วัดทั้งหมดปิดการบันทึก' }));
    expect(rows[0]).toEqual(expect.objectContaining({ 'ตัวชี้วัดเปิดการบันทึก': 2, 'ตัวชี้วัดปิดการบันทึก': 1 }));
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'user_ssj' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = f.componentInstance;
    f.detectChanges();
    for (let k = 0; k < 4; k++) http.match(r => !r.url.includes('/report/by-dept-kpi')).forEach(r => r.flush({ success: true, data: [] }));
    c.selectedYear = '2570';
    c.switchTab('by-dept-kpi');
    http.expectOne(r => r.url.includes('/report/by-dept-kpi')).flush({ success: true, summary: { total_depts: 2, depts_with_pairs: 1, depts_no_pairs: 1, ind_active: 2, ind_inactive: 4 }, data: all });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const trs = el.querySelectorAll('#dept-kpi-table tr[data-dept]');
    expect(trs.length).toBe(2);
    expect(trs[0].querySelector('[data-dept-note]')?.textContent).toContain('ตัวชี้วัดเปิดการบันทึก 2 · ปิดการบันทึก 1');
    expect(trs[1].getAttribute('data-empty')).toBe('1');
    expect(trs[1].textContent).toContain('ตัวชี้วัดทั้งหมดปิดการบันทึก');
    expect(trs[1].textContent).toContain('–');
    expect(el.querySelector('#dept-kpi-roster-note')?.textContent).toContain('ปิดการบันทึก 4');
    localStorage.removeItem('kpi_user');
  });
});

// 29 พ.ย. 2569 — รวมแถบสรุปตัวชี้วัดของกลุ่มงาน + สรุปรายกลุ่มงาน + สถานะการบันทึก เป็นแถบเดียว 3 มุมมอง
describe('กลุ่มงานและสถานะการบันทึก (รวม 3 แถบ)', () => {
  const groups = [
    { dept_id: 1, dept_name: 'ควบคุมโรค', indicators: [
      { indicator_id: 11, kpi_indicators_name: 'ข', main_indicator_name: 'NCD', hospital_count: 4, recorded_hospitals: 1, target_value: 10, total_actual: 5, achievement_pct: 50 },
      { indicator_id: 12, kpi_indicators_name: 'ก', main_indicator_name: 'NCD', hospital_count: 2, recorded_hospitals: 2 },
    ] },
    { dept_id: 2, dept_name: 'ประกัน', indicators: [{ indicator_id: 21, kpi_indicators_name: 'ค', hospital_count: 3, recorded_hospitals: 0 }] },
    { dept_id: 3, dept_name: 'ว่าง', indicators: [], no_pairs: true },
  ];
  it('flattenDeptKpi: ตัวชี้วัดทุกกลุ่มงาน + ยังไม่บันทึก + %บันทึก เรียงมาก → น้อย', () => {
    const r = flattenDeptKpi(groups);
    expect(r.map(x => x.indicator_id)).toEqual([12, 11, 21]);
    expect(r[1]).toEqual(expect.objectContaining({ dept_name: 'ควบคุมโรค', missing_hospitals: 3, recording_pct: 25 }));
    expect(r[2].recording_pct).toBe(0);
  });
  it('recordingCounts: ครบ/บางส่วน/ยังไม่บันทึก + ร้อยละรวม = บันทึกรวม ÷ ต้องกรอกรวม (ไม่ใช่ค่าเฉลี่ย)', () => {
    const s = recordingCounts(flattenDeptKpi(groups), 'hospital_count', 'recorded_hospitals');
    expect(s).toEqual({ count: 3, full: 1, partial: 1, none: 1, total: 9, recorded: 3, pct: 33.33 });
  });
  it('hospitalRecordingRows: จาก /report/by-hospital — ค้าง = ต้องกรอก − บันทึกแล้ว เรียงค้างมากสุดก่อน', () => {
    const r = hospitalRecordingRows([
      { hospcode: '1', indicator_count: 4, recorded_indicators: 4 },
      { hospcode: '2', indicator_count: 4, recorded_indicators: 1 },
    ]);
    expect(r.map(x => x.hospcode)).toEqual(['2', '1']);
    expect(r[0]).toEqual(expect.objectContaining({ total_indicators: 4, missing_indicators: 3, recording_pct: 25 }));
  });
  it('Excel รายตัวชี้วัด/รายหน่วยบริการ มีคอลัมน์การบันทึกครบ', () => {
    expect(deptIndicatorExcelRows(flattenDeptKpi(groups))[1]).toEqual(expect.objectContaining({ kpi_indicators_name: 'ข', 'หน่วยบริการที่ยังไม่บันทึก': 3, 'ร้อยละการบันทึก': 25 }));
    expect(deptHospitalExcelRows(hospitalRecordingRows([{ hospcode: '9', hosname: 'รพ.', indicator_count: 2, recorded_indicators: 1 }]))[0]).toEqual(expect.objectContaining({ 'ค้างบันทึก': 1, 'ร้อยละการบันทึก': 50 }));
  });
  it('หน้าจอ: แถบเดียว 3 มุมมอง ทุกสิทธิ์ — ไม่มีแถบสถานะการบันทึก/สรุปรายกลุ่มงานแยก, รายหน่วยบริการโหลด /report/by-hospital เมื่อเปิด, คลิกจำนวน = รายชื่อหน่วยบริการ', async () => {
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'admin_cup' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = f.componentInstance;
    f.detectChanges();
    for (let k = 0; k < 4; k++) http.match(r => !r.url.includes('/report/by-dept-kpi')).forEach(r => r.flush({ success: true, data: [] }));
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('สรุปรายกลุ่มงาน');
    expect([...el.querySelectorAll('button')].some(b => b.textContent?.trim() === 'สถานะการบันทึก')).toBe(false);
    c.selectedYear = '2570';
    c.switchTab('by-dept-kpi');
    http.expectOne(r => r.url.includes('/report/by-dept-kpi')).flush({ success: true, summary: { total_depts: 3 }, data: groups });
    (c as any).cdr.markForCheck(); f.detectChanges();
    expect(el.querySelector('#dept-ind-status')?.textContent).toContain('บันทึกครบทุกแห่ง 1 · บางแห่ง 1 · ยังไม่มีผู้บันทึก 1');
    expect(el.querySelectorAll('#dept-view-switch button').length).toBe(3);

    (el.querySelector('#dept-view-switch [data-view="indicator"]') as HTMLElement).click();
    (c as any).cdr.markForCheck(); f.detectChanges();
    expect(el.querySelectorAll('#dept-ind-table tr[data-ind]').length).toBe(3);
    const miss = el.querySelector('#dept-ind-table tr[data-ind="11"] [data-hos-filter="missing"]') as HTMLButtonElement;
    expect(miss.textContent?.trim()).toBe('3');
    miss.click();
    const hreq = http.expectOne(r => r.url.includes('/report/by-dept-summary/hospitals'));
    expect(hreq.request.urlWithParams).toContain('filter=missing');
    expect(hreq.request.urlWithParams).toContain('indicator_id=11');
    hreq.flush({ success: true, data: [{ hospcode: '10669', hosname: 'รพ.ก' }] });
    (c as any).cdr.markForCheck(); f.detectChanges();
    expect(el.querySelector('#dept-hosp-chips')?.textContent).toContain('รพ.ก');

    (el.querySelector('#dept-view-switch [data-view="hospital"]') as HTMLElement).click();
    const hos = http.expectOne(r => r.url.includes('/report/by-hospital'));
    expect(hos.request.urlWithParams).toContain('year_bh=2570');
    hos.flush({ success: true, data: [{ hospcode: '1', hosname: 'รพ.ครบ', indicator_count: 2, recorded_indicators: 2 }, { hospcode: '2', hosname: 'รพ.ค้าง', indicator_count: 2, recorded_indicators: 0 }] });
    (c as any).cdr.markForCheck(); f.detectChanges();
    const hrows = el.querySelectorAll('#dept-hos-table tr[data-hos]');
    expect([...hrows].map(r => r.getAttribute('data-hos'))).toEqual(['2', '1']);
    expect(el.querySelector('#dept-hos-stats')?.textContent).toContain('ร้อยละการบันทึก 50%');
    // สลับกลับมาโดยตัวกรองไม่เปลี่ยน = ไม่โหลดซ้ำ
    c.switchDeptView('dept'); c.switchDeptView('hospital');
    http.expectNone(r => r.url.includes('/report/by-hospital'));
    localStorage.removeItem('kpi_user');
  });
});

describe('ตัวกรองรายงานสรุปผล ทุกแถบ (28 พ.ย. 2569)', () => {
  const TABS: [string, string][] = [
    ['by-indicator', '/report/by-indicator'], ['by-hospital', '/report/by-hospital'], ['by-district', '/report/by-district'],
    ['by-year', '/report/by-year'], ['by-dept-kpi', '/report/by-dept-kpi'],
  ];
  const FILTERS: [string, string, string][] = [   // [id ช่อง, ค่า, พารามิเตอร์]
    ['#report-dept', '5', 'dept_id'], ['#report-zone', '2', 'zone'], ['#report-district', '3002', 'distid'],
    ['#report-itype', 'r9', 'itype'], ['#report-hostype', '07', 'hostype'],
  ];
  afterEach(() => localStorage.removeItem('kpi_user'));

  it('ทุกแถบแสดงตัวกรองครบ เลือกแล้วส่งพารามิเตอร์ไปที่ server (รายปีงบซ่อนปีงบ)', async () => {
    localStorage.setItem('kpi_user', JSON.stringify({ role: 'super_admin' }));
    await TestBed.configureTestingModule({ imports: [ReportComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(ReportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = f.componentInstance;
    f.detectChanges();
    const flushOthers = () => { for (let k = 0; k < 4; k++) http.match(() => true).forEach(r => r.flush({ success: true, data: [] })); };
    flushOthers();
    c.departments = [{ id: 5, dept_name: 'ก' }];
    c.districts = [{ distid: '3002', distname: 'อ.ข', zone: '2' }];
    c.hosTypes = [{ hostypecode: '07', hostypename: 'รพช.' }];
    c.filterYears = ['2570'];
    c.selectedYear = '2570';
    const el = f.nativeElement as HTMLElement;
    for (const [tab, url] of TABS) {
      c.clearFilters(); c.selectedYear = '2570';
      c.switchTab(tab);
      flushOthers();
      (c as any).cdr.markForCheck(); f.detectChanges();
      expect([tab, !!el.querySelector('#report-year')]).toEqual([tab, tab !== 'by-year']);
      expect([tab, !!el.querySelector('#report-year-note')]).toEqual([tab, tab === 'by-year']);
      for (const [id, value, param] of FILTERS) {
        const s = el.querySelector(id) as HTMLSelectElement;
        expect([tab, id, !!s]).toEqual([tab, id, true]);
        s.value = [...s.options].find(o => o.value.endsWith(value) || o.value === value)!.value;
        s.dispatchEvent(new Event('change'));
        const reqs = http.match(r => r.url.includes(url));
        expect([tab, param, reqs.length > 0 && reqs[reqs.length - 1].request.urlWithParams.includes(param + '=' + value)]).toEqual([tab, param, true]);
        reqs.forEach(r => r.flush({ success: true, data: [], summary: {} }));
        flushOthers();
        (c as any).cdr.markForCheck(); f.detectChanges();
      }
    }
  });
});
