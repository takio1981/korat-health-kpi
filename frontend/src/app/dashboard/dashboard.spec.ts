import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { DashboardComponent } from './dashboard';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { testProviders } from '../testing/test-providers';
import { parseImportAoa, planImport, buildTemplateAoa, itemKey } from '../shared/kpi-excel';
import { parseSubImportAoa, planSubImport } from '../shared/kpi-sub-excel';
import { buildHierRows, recomputeHierRows, addedMapOf, bulkRejectReasonError, bulkRejectPayload, approvableMonths, escapeHtml, matchesSearchTerm } from './dashboard';

// อนุมัติรายเดือน (22 พ.ย. 2569)
describe('อนุมัติรายเดือน — ตัวเลือกเดือน', () => {
  it('เดือนที่ยังเปิด ตั้งแต่ต้นปีงบถึงเดือนล่าสุดที่มีผลงาน (ข้ามเดือนที่อนุมัติแล้ว)', () => {
    expect(approvableMonths({ oct: '1', nov: '2', dece: '', jan: '4', locked_months: '10' }).map(o => o.value)).toEqual(['nov', 'dece', 'jan']);
    expect(approvableMonths({ oct: '1', locked_months: '10' })).toEqual([]);   // ไม่มีผลงานในเดือนที่ยังเปิด
    expect(approvableMonths({ oct: '0' }).map(o => o.label)).toEqual(['ต.ค.']); // 0 = มีผลงาน
  });
  it('escapeHtml กันชื่อตัวชี้วัดฝังแท็ก', () => {
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  });
});

// ตีกลับหลายรายการ (22 พ.ย. 2569): เดิมหน้าจอบอก "เหตุผลไม่บังคับ" แต่ server ตอบ 400 → ตีกลับทั้งชุดไม่สำเร็จ
describe('ตีกลับหลายรายการ — เหตุผลบังคับ', () => {
  it('เหตุผลว่าง/ช่องว่าง = ไม่ผ่าน, มีข้อความ = ผ่าน', () => {
    expect(bulkRejectReasonError('')).toBeTruthy();
    expect(bulkRejectReasonError('   ')).toBeTruthy();
    expect(bulkRejectReasonError(undefined)).toBeTruthy();
    expect(bulkRejectReasonError('ตัวเลขไม่ตรงทะเบียน')).toBeNull();
  });
  it('ส่งเหตุผลเดียวกัน (ตัดช่องว่าง) ให้ทุกรายการ', () => {
    const p = bulkRejectPayload([{ indicator_id: 1, year_bh: '2570', hospcode: '10001', x: 1 }, { indicator_id: 2, year_bh: '2570', hospcode: '10002' }], '  แก้ไข  ');
    expect(p).toEqual([
      { indicator_id: 1, year_bh: '2570', hospcode: '10001', comment: 'แก้ไข' },
      { indicator_id: 2, year_bh: '2570', hospcode: '10002', comment: 'แก้ไข' },
    ]);
  });
});

function row(year: string, extra: any = {}) {
  return {
    indicator_id: 1, year_bh: year, hospcode: '10871', hosname: 'รพ.ทดสอบ', distname: 'เมือง',
    dept_name: 'กลุ่มงานทดสอบ', main_indicator_name: 'หมวดทดสอบ', kpi_indicators_name: 'ตัวชี้วัดทดสอบ',
    target_value: '80', last_actual: '', pending_count: 0,
    oct: '', nov: '', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '',
    ...extra,
  };
}

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: testProviders,
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  // การตั้งค่าคอลัมน์หน่วงการบันทึกด้วย timer — ล้างทิ้งหลังแต่ละ test กันยิง API หลัง TestBed ถูกทำลาย
  afterEach(() => clearTimeout((component as any)._saveColumnsTimer));

  it('ลิงก์จากศูนย์งานผู้ดูแล: ?q=&year= ตั้งคำค้น/ปีงบ (คำค้นสั้นเกิน = ไม่ค้นอัตโนมัติ)', () => {
    const router = TestBed.inject(Router);
    Object.defineProperty(router, 'url', { get: () => '/dashboard?q=10669%20KPI&year=2569', configurable: true });
    expect(component.applyDeepLinkParams()).toBe(true);
    expect(component.searchTerm).toBe('10669 KPI');
    expect(component.selectedYear).toBe('2569');
    Object.defineProperty(router, 'url', { get: () => '/dashboard?q=a&year=25x9', configurable: true });
    component.selectedYear = '2570';
    expect(component.applyDeepLinkParams()).toBe(false);
    expect(component.selectedYear).toBe('2570');
  });

  it('คำค้นจากศูนย์งานผู้ดูแล (รหัสหน่วยบริการ + ชื่อตัวชี้วัด): แถวที่ server พบต้องแสดงในตาราง (เดิม 0 แถว)', () => {
    const row = { kpi_indicators_name: 'ร้อยละ ผู้ป่วยเบาหวาน', hosname: 'รพ.สต.ทดสอบ', hospcode: '10669', year_bh: '2570', main_indicator_name: 'หมวด', dept_name: 'NCD' };
    const other = { ...row, hospcode: '10670', hosname: 'รพ.สต.อื่น' };
    component.kpiData = [row, other];
    component.selectedYear = '2570';
    component.searchTerm = '10669 ร้อยละ ผู้ป่วย';
    component.applyFilters();
    expect(component.filteredData).toEqual([row]);
    component.searchTerm = '10669';          // ยังไม่ส่ง (รายหน่วยบริการ) = รหัสอย่างเดียว
    component.applyFilters();
    expect(component.filteredData).toEqual([row]);
    component.searchTerm = 'เบาหวาน';        // คำเดียวแบบเดิมยังใช้ได้
    component.applyFilters();
    expect(component.filteredData.length).toBe(2);
    expect(matchesSearchTerm(['a b'], '  ')).toBe(true);
    expect(matchesSearchTerm(['abc', 'xyz'], 'ab zz')).toBe(false);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Regression (2 ต.ค. 2569): ค้นหาปีงบย้อนหลังแล้วปีงบเด้งกลับเป็นปีปัจจุบัน → แสดง 0 รายการทั้งที่มีข้อมูล
  it('ค้นหาปีงบย้อนหลังแล้วคงปีที่เลือก และแสดงข้อมูลที่โหลดมา', () => {
    component.selectedYear = '2560';
    component.loadKpiData(true);
    const req = http.expectOne(r => r.url.includes('/kpi-results'));
    expect(req.request.url).toContain('year=2560');
    req.flush({ success: true, data: [row('2560'), row('2560', { indicator_id: 2 })] });

    expect(component.selectedYear).toBe('2560');
    expect(component.filteredData.length).toBe(2);
  });

  // พิมพ์คำค้นแล้วกด Enter ค้นได้โดยไม่ต้องเลือกตัวกรอง — ส่งคำค้นให้ server (กรองภายในขอบเขตสิทธิ์) 13 พ.ย. 2569
  it('คำค้น ≥ 2 ตัวอักษร = ค้นได้โดยไม่เลือกตัวกรอง และส่ง q ไปที่ /kpi-results | สั้นกว่า = แจ้งให้เลือกตัวกรอง', () => {
    const swal = vi.spyOn(Swal, 'fire').mockResolvedValue({} as any);
    component.selectedYear = '2569';
    component.searchTerm = 'ก';
    component.doSearch();
    expect(swal).toHaveBeenCalledWith(expect.objectContaining({ title: 'กรุณาเลือกตัวกรอง' }));
    http.expectNone(r => r.url.includes('/kpi-results'));
    swal.mockClear();
    component.searchTerm = '  วัณโรค ปอด ';
    component.doSearch();
    const req = http.expectOne(r => r.url.includes('/kpi-results?'));
    expect(new URL(req.request.urlWithParams).searchParams.get('q')).toBe('วัณโรค ปอด');
    expect(swal).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'กรุณาเลือกตัวกรอง' }));
    swal.mockRestore();
  });

  // ตัวเลือก "กำลังดำเนินการ" รายเดือน (5 ต.ค. 2569 — เปลี่ยนคำจาก "รอดำเนินการ" 19 ต.ค. 2569)
  it('togglePending ตั้งค่า/ล้างค่า "กำลังดำเนินการ" และคำนวณผลงานล่าสุดใหม่', () => {
    const item = row('2569', { oct: '50' });
    component.togglePending(item, 'nov');
    expect(item.nov).toBe('กำลังดำเนินการ');
    expect(component.isPendingValue(item.nov)).toBe(true);
    expect(item.last_actual).toBe('กำลังดำเนินการ');

    component.togglePending(item, 'nov');
    expect(item.nov).toBe('');
    expect(item.last_actual).toBe('50');
  });

  it('isPendingValue ไม่นับค่าอื่น — ค่าเดิม "รอดำเนินการ" ยังนับเป็นสถานะเดียวกัน และกด ⏳ ล้างได้', () => {
    expect(component.isPendingValue('50')).toBe(false);
    expect(component.isPendingValue('')).toBe(false);
    expect(component.isPendingValue(null)).toBe(false);
    expect(component.isPendingValue(' กำลังดำเนินการ ')).toBe(true);
    expect(component.isPendingValue('รอดำเนินการ')).toBe(true);
    const item = row('2569', { oct: '50', nov: 'รอดำเนินการ' });
    component.togglePending(item, 'nov');
    expect(item.nov).toBe('');
  });

  it('ตารางแสดงคำว่า "กำลังดำเนินการ" ทั้งค่าใหม่และค่าเดิม', () => {
    fixture.detectChanges();
    component.isAdmin = false;
    component.kpiData = component.filteredData = [row('2569', { nov: 'รอดำเนินการ', dece: 'กำลังดำเนินการ', indicator_id: 1, hospcode: '10871', kpi_indicators_name: 'x' })] as any;
    (component as any).cdr.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('กำลังดำเนินการ');
    expect(text).not.toContain('รอดำเนินการ');
  });

  // สูตรคำนวณผลงานเฉพาะตัวชี้วัด (7 ต.ค. 2569)
  it('ตัวชี้วัดที่มีสูตร: แก้ค่ารายเดือนแล้วผลงานคำนวณตามสูตร (ไม่ใช่ค่าเดือนล่าสุด)', () => {
    const item = row('2569', { result_formula: 'AVG(ALL)', oct: '10', nov: '20' });
    item.dece = '30';
    component.onValueChange(item, 'dece');
    expect(item.last_actual).toBe('20');
  });

  it('สูตรมีลำดับเหนือ is_cumulative และแสดง badge "สูตร"', () => {
    const item = row('2569', { result_formula: 'MAX(ALL)', is_cumulative: 1, oct: '10', nov: '50', dece: '20' });
    component.onValueChange(item, 'dece');
    expect(item.last_actual).toBe('50');
    expect(component.getCumulativeBadge(item)?.label).toBe('สูตร');
  });

  it('ไม่มีสูตร: ผลงาน = ค่าเดือนล่าสุดเหมือนเดิม', () => {
    const item = row('2569', { oct: '10', nov: '20', dece: '30' });
    component.onValueChange(item, 'dece');
    expect(item.last_actual).toBe('30');
    expect(component.getCumulativeBadge(item)).toBeNull();
  });

  // เลือกคอลัมน์ที่แสดง (5 ต.ค. 2569)
  it('ค่าเริ่มต้นแสดงทุกคอลัมน์และครบ 12 เดือน', () => {
    expect(component.hiddenColumnCount).toBe(0);
    expect(component.visibleMonthKeys.length).toBe(12);
  });

  it('ซ่อนเดือนแล้ว visibleMonthKeys ตัดเดือนนั้นออกตามลำดับปีงบ', () => {
    component.toggleColumn('oct');
    component.toggleColumn('main');
    expect(component.visibleMonthKeys[0]).toBe('nov');
    expect(component.visibleMonthKeys.length).toBe(11);
    expect(component.hiddenColumnCount).toBe(2);

    component.resetColumns();
    expect(component.hiddenColumnCount).toBe(0);
  });

  it('setAllMonths(false) ซ่อนทุกเดือน แต่ไม่กระทบคอลัมน์หลัก', () => {
    component.setAllMonths(false);
    expect(component.visibleMonthKeys.length).toBe(0);
    expect(component.colVisible['target']).toBe(true);
  });

  // Regression (11 ต.ค. 2569): ผลงานจากตัวชี้วัดย่อยต้องหารด้วยจำนวนข้อย่อยทั้งหมด (ข้อที่ไม่ได้บันทึก = 0)
  // เดิมหารเฉพาะข้อที่มีการบันทึก → บันทึก 2 จาก 3 ข้อ (90, 60) ได้ 75 แทน 50
  it('สรุปในหน้าต่างบันทึกผลงานย่อย หารด้วยจำนวนข้อย่อยทั้งหมด', () => {
    component.subResultList = [
      { _target: '100', _actuals: { 10: '90', 11: '' } },
      { _target: '80', _actuals: { 10: '60', 11: '' } },
      { _target: '60', _actuals: { 10: '', 11: '' } },
    ];
    const sum = component.getSubModalAverage();
    expect(sum.avgActual).toBe('50');
    expect(sum.avgTarget).toBe('80');
    expect(sum.avgPct).toBe('62.50');

    // เดือนล่าสุดที่มีข้อใดข้อหนึ่งบันทึก = เดือนที่ใช้ และยังหารด้วย 3
    component.subResultList[2]._actuals[11] = '30';
    // (12 ต.ค. 2569) ข้อที่ไม่ได้กรอกในเดือนนั้นใช้ผลงานล่าสุดของข้อนั้น: (90 + 60 + 30) / 3 = 60 — เดิมได้ 10
    expect(component.getSubModalAverage().avgActual).toBe('60');
  });

  // Regression (12 ต.ค. 2569): ไม่ต้องกรอกครบทุกข้อทุกเดือน — ข้อที่ผ่านแล้วใช้ผลงานล่าสุดของข้อนั้นไปคำนวณ
  it('ผลงานรวมรายเดือนยกยอดผลงานล่าสุดของแต่ละข้อย่อย', () => {
    component.subResultList = [
      { _target: '100', _actuals: { 10: '100' } },            // ผ่านตั้งแต่ ต.ค. ไม่กรอกอีก
      { _target: '100', _actuals: { 10: '40', 12: '70' } },    // กรอกเฉพาะเดือนที่ค่าเปลี่ยน
      { _target: '100', _actuals: { 12: '0', 1: 'รอดำเนินการ' } },
    ];
    const m = component.getSubMonthlyAggregates();
    expect(m[10]).toBeCloseTo(140 / 3, 6);
    expect(m[11]).toBeNull();                 // ไม่มีข้อใดกรอกเลย = ว่าง (ไม่ใช่ยกยอดทั้งเดือน)
    expect(m[12]).toBeCloseTo(170 / 3, 6);    // 100 (ยกยอด) + 70 + 0
    expect(m[1]).toBeNull();                  // ข้อความไม่นับเป็นการบันทึกผลงาน
    expect(component.getSubMonthAggregate(12)).toBe('56.67');
    expect(component.getSubModalAverage().avgActual).toBe('56.67');
    // กรอก 0 = ผลงานของข้อนั้นเป็น 0 จริง (ทับค่าที่ยกยอดมา)
    component.subResultList[0]._actuals[1] = '0';
    expect(component.getSubMonthlyAggregates()[1]).toBeCloseTo(70 / 3, 6);
  });

  it('ยังไม่มีข้อย่อยใดบันทึกเลย → ผลงานแสดง "-" (ไม่ใช่ 0)', () => {
    component.subResultList = [{ _target: '100', _actuals: {} }, { _target: '100', _actuals: {} }];
    expect(component.getSubModalAverage().avgActual).toBe('-');
  });

  // ---- นำเข้าผลงานตัวชี้วัดย่อยจาก Excel (12 ต.ค. 2569) ----
  describe('นำเข้า Excel ในหน้าต่างบันทึกผลงานตัวชี้วัดย่อย', () => {
    const HEAD = ['sub_indicator_id', 'hospcode', 'ปีงบประมาณ', 'รหัส', 'ตัวชี้วัดย่อย', 'เป้าหมาย', 'ต.ค.', 'พ.ย.'];
    beforeEach(() => {
      component.subResultContext = { indicator_id: 9, indicator_name: 'หลัก', hospcode: '00123', hosname: 'รพ.ก', year_bh: '2570' };
      component.subResultList = [
        { id: 1, sub_indicator_name: 'ข้อ <1>', _target: '100', _actuals: { 10: '90' } },
        { id: 2, sub_indicator_name: 'ข้อ 2', _target: '100', _actuals: {} },
        { id: 3, sub_indicator_name: 'ข้อ 3', _target: '100', _actuals: {} },
      ];
    });

    it('ไม่อยู่ในโหมดแก้ไข → ไม่นำเข้า', () => {
      component.subEditMode = false;
      component.importSubAoa([HEAD, [2, '00123', '2570', '', '', '', '', 60]]);
      expect(component.subResultList[1]._actuals[11]).toBeUndefined();
    });

    it('เติมเฉพาะช่องที่กรอก แล้วผลงานรวมรายเดือนใช้ผลงานล่าสุดของแต่ละข้อ', () => {
      const parsed = parseSubImportAoa([HEAD, [1, '00123', '2570', '', '', '', '', ''], [2, '00123', '2570', '', '', '', '', 60], [99, '00123', '2570', '', '', '', 5, 5]]);
      const p = planSubImport(parsed.rows, component.subResultList, component.subResultContext);
      const html = component.buildSubImportPreviewHtml(p, parsed.rows.length, 'a.xlsx');
      expect(html).toContain('ข้อ 2');
      expect(html).toContain('พ.ย.');
      expect(html).toContain('ข้าม — แถวที่ไม่ใช่ข้อย่อยของตัวชี้วัดนี้');
      component.applySubImportPlan(p);
      expect(component.subResultList[1]._actuals[11]).toBe('60');
      expect(component.subResultList[0]._actuals[10]).toBe('90');           // ช่องว่างในไฟล์ไม่ทับค่าเดิม
      expect(component.getSubMonthAggregate(11)).toBe('50');                 // (90 ยกมา + 60 + 0) / 3
    });

    it('ชื่อข้อย่อยในหน้าสรุปถูก escape (กัน HTML แทรก)', () => {
      const p = planSubImport(parseSubImportAoa([HEAD, [1, '00123', '2570', '', '', '', 95, '']]).rows, component.subResultList, component.subResultContext);
      const html = component.buildSubImportPreviewHtml(p, 1);
      expect(html).toContain('ข้อ &lt;1&gt;');
      expect(html).not.toContain('ข้อ <1>');
    });
  });

  // ---- เพิ่มตัวชี้วัดให้หน่วยบริการ (11 ต.ค. 2569 / 19 ต.ค. 2569: หาหน่วยบริการปลายทางอัตโนมัติจากประเภทที่ตั้งไว้) ----
  describe('หน้าต่างเพิ่มตัวชี้วัดให้หน่วยบริการ', () => {
    const tpl = (id: number, extra: any = {}) => ({
      indicator_id: id, kpi_indicators_name: 'ตัวชี้วัด ' + id, main_indicator_name: 'หมวด ก', dept_id: 1, dept_name: 'กลุ่มงาน ก',
      target_percentage: '80', table_process: 'kpi_t_' + id, ...extra,
    });
    const item = (id: number) => component.newKpiList.find((i: any) => Number(i.indicator_id) === id);
    const modalEl = () => {
      const title = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('h3')).find(h => (h.textContent || '').includes('เพิ่มตัวชี้วัดให้หน่วยบริการ'))!;
      return title.closest('.fixed') as HTMLElement;   // เฉพาะหน้าต่างเพิ่มตัวชี้วัด (ตารางหลักมีหัวเดือนอยู่แล้ว)
    };

    beforeEach(() => {
      fixture.detectChanges();
      component.isAdmin = true;
      component.isLocalAdmin = false;
      component.isAdminCup = false;
      component.kpiData = [];
      component.hosTypeList = component._allHosTypes = [
        { hostypecode: '07', hostypename: 'โรงพยาบาลชุมชน' }, { hostypecode: '18', hostypename: 'รพ.สต.' },
      ];
      component.addKpiHospitalList = [
        { hoscode: 'A', hosname: 'รพ.ก', hostype: '07', distid: '3001' },
        { hoscode: 'B', hosname: 'รพ.สต.ข', hostype: '18', distid: '3001' },
        { hoscode: 'C', hosname: 'รพ.สต.ค', hostype: '18', distid: '3002' },
        { hoscode: 'D', hosname: 'สสอ.ง', hostype: '02', distid: '3001' },
      ];
      component.addKpiSelDistricts = [];
      component.addKpiSelDepts = [];
      component.addKpiSelectedYear = '2570';
      component.addKpiSelectedIds = new Set<number>();
      component.newKpiList = [];
      (component as any)._addKpiDefaultAll = false;
      (component as any)._addKpiAdded = new Map();      // GET /kpi-template/added โหลดแล้ว (ยังไม่มีหน่วยบริการใดเพิ่ม)
      (component as any)._addKpiAddedYear = '2570';
      (component as any)._addKpiTemplate = [
        tpl(1, { evaluation_mode: 'any_one', required_off_types: '["18"]', result_formula: 'SUM(ALL)' }),
        tpl(2, { evaluation_mode: 'all_required' }),
        tpl(3, { evaluation_mode: 'any_one', required_off_types: '["07"]', kpi_indicators_name: 'อัตราการคัดกรอง' }),
        tpl(4, { evaluation_mode: null, required_off_types: null, kpi_indicators_name: 'ยังไม่ตั้งประเภท' }),
      ];
      component.showAddModal = true;
      component.loadAddKpiList();
    });

    // ---- ตัวกรองเพิ่มเติม + นำตัวกรองจากหน้าบันทึกผลงานมาใช้ (11 พ.ย. 2569) ----
    it('เปิดหน้าต่าง: นำตัวกรองกลุ่มงาน/ชื่อตัวชี้วัด/หมวดหมู่/ประเภทหน่วยบริการ/ตัวชี้วัดของ/ประเภทตัวชี้วัด จากหน้าบันทึกผลงานมาใช้', () => {
      component.selectedIndicator = 'อัตราการคัดกรอง';
      component.selectedMain = 'หมวด ก';
      component.selectedHosTypes = ['18'];
      component.selectedIndicatorOffTypes = ['07'];
      component.selectedTypes = ['r9'];
      component.selectedDepts = ['กลุ่มงาน ข'];
      component.applyDashboardFiltersToAddKpi();
      expect(component.addKpiIndicatorName).toBe('อัตราการคัดกรอง');
      expect(component.addKpiSelMains).toEqual(['หมวด ก']);
      expect(component.addKpiSelHosTypes).toEqual(['18']);
      expect(component.addKpiSelOffTypes).toEqual(['07']);
      expect(component.addKpiSelKpiTypes).toEqual(['r9']);
      expect(component.addKpiStatus).toBe('active');
      component.addKpiDeptList = [{ id: 1, dept_name: 'กลุ่มงาน ก' }, { id: 7, dept_name: 'กลุ่มงาน ข' }];
      component.syncAddKpiDeptsFromDashboard();
      expect(component.addKpiSelDepts).toEqual(['7']);
      // ไม่ได้กรองกลุ่มงานไว้ = ไม่เปลี่ยน
      component.selectedDepts = [];
      component.addKpiSelDepts = ['1'];
      component.syncAddKpiDeptsFromDashboard();
      expect(component.addKpiSelDepts).toEqual(['1']);
    });

    it('ตัวกรองในหน้าต่าง: สถานะเปิด/ปิด, ชื่อตัวชี้วัด, ตัวชี้วัดของ, ประเภทตัวชี้วัด และประเภทหน่วยบริการจำกัดปลายทาง', () => {
      (component as any)._addKpiTemplate = [
        tpl(1, { evaluation_mode: 'any_one', required_off_types: '["18"]', r9: 1 }),
        tpl(2, { evaluation_mode: 'all_required', moph: 1 }),
        tpl(3, { evaluation_mode: 'any_one', required_off_types: '["07"]', kpi_indicators_name: 'อัตราการคัดกรอง', is_active: 0, r9: 1 }),
      ];
      component.loadAddKpiList();
      const ids = () => component.filteredNewKpiList.map((i: any) => Number(i.indicator_id));
      expect(ids()).toEqual([1, 2]);                       // ค่าเริ่มต้น = เปิดใช้งาน
      component.addKpiStatus = 'inactive';
      expect(ids()).toEqual([3]);
      component.addKpiStatus = '';
      expect(ids()).toEqual([1, 2, 3]);
      expect(component.addKpiNameList).toEqual(['ตัวชี้วัด 1', 'ตัวชี้วัด 2', 'อัตราการคัดกรอง'].sort((a, b) => a.localeCompare(b, 'th')));
      component.addKpiIndicatorName = 'อัตราการคัดกรอง';
      expect(ids()).toEqual([3]);
      component.addKpiIndicatorName = '';
      component.addKpiSelOffTypes = ['18'];
      expect(ids()).toEqual([1, 2]);                       // all_required นับเป็นของทุกประเภท (เหมือนตารางหลัก)
      component.addKpiSelOffTypes = [];
      component.addKpiSelKpiTypes = ['r9'];
      expect(ids()).toEqual([1, 3]);
      component.addKpiSelKpiTypes = ['r9', 'moph'];
      expect(ids()).toEqual([1, 2, 3]);
      expect(component.addKpiHasFilters).toBe(true);
      // ประเภทหน่วยบริการ → จำกัดหน่วยบริการปลายทาง
      component.addKpiSelHosTypes = ['18'];
      component.onAddKpiHosTypeChange();
      expect(item(2)._targets).toEqual(['B', 'C']);
      expect(item(3)._targets).toEqual([]);
      component.clearAddKpiFilters();
      expect(item(2)._targets).toEqual(['A', 'B', 'C']);
      expect(component.addKpiHasFilters).toBe(false);
      expect(ids()).toEqual([1, 2]);
    });

    it('แสดงตัวกรองเพิ่มเติมในหน้าต่าง (สถานะ / ประเภทหน่วยบริการ / ชื่อตัวชี้วัด / ตัวชี้วัดของ / ประเภทตัวชี้วัด)', () => {
      fixture.detectChanges();
      const box = modalEl().querySelector('#add-kpi-extra-filters') as HTMLElement;
      expect(box).toBeTruthy();
      expect(box.querySelector('#add-kpi-status')).toBeTruthy();
      expect(box.querySelector('#add-kpi-name')).toBeTruthy();
      const text = box.textContent || '';
      for (const t of ['ประเภทหน่วยบริการ', 'ตัวชี้วัดของ', 'ประเภทตัวชี้วัด']) expect(text).toContain(t);
    });

    // เดิม: ผู้ดูแลต้องเลือกหน่วยบริการปลายทางเอง และตัวชี้วัดที่ไม่ได้ตั้งประเภทเพิ่มให้ได้ทุกแห่ง
    it('ผู้ดูแล: ไม่ต้องเลือกหน่วยบริการ — ระบบหาปลายทางจากประเภทที่ตั้งไว้ (all_required = 4 ประเภทหลัก ไม่รวม สสอ.)', () => {
      expect(component.newKpiList.length).toBe(4);
      expect(component.addKpiSelectedIds.size).toBe(0);
      expect(item(1)._targets).toEqual(['B', 'C']);
      expect(item(2)._targets).toEqual(['A', 'B', 'C']);
      expect(item(3)._targets).toEqual(['A']);
      expect(item(4)._targets).toEqual([]);
      expect(component.addKpiUnsetCount).toBe(1);
    });

    it('ตัวชี้วัดที่ยังไม่ได้ตั้งประเภท: ติ๊กไม่ได้ ("เลือกทั้งหมด" ข้าม) และมีปุ่มไปตั้งค่าที่เปิดหน้าจัดการตัวชี้วัด', () => {
      component.toggleAddKpi(item(4));
      expect(component.isAddKpiSelected(item(4))).toBe(false);
      component.toggleAllAddKpi();
      expect([...component.addKpiSelectedIds].sort()).toEqual([1, 2, 3]);
      expect(component.isAllAddKpiSelected()).toBe(true);

      fixture.detectChanges();
      const btn = Array.from(modalEl().querySelectorAll('button')).find(b => (b.textContent || '').includes('ไปตั้งค่า')) as HTMLButtonElement;
      expect(btn).toBeTruthy();
      const nav = vi.spyOn((component as any).router, 'navigate').mockResolvedValue(true);
      btn.click();
      expect(nav).toHaveBeenCalledWith(['/kpi-manage'], { queryParams: { editIndicator: 4 } });
      expect(component.showAddModal).toBe(false);
    });

    it('จำกัดอำเภอ → ปลายทางเหลือเฉพาะอำเภอนั้น และสรุปจำนวนหน่วยบริการ/คู่ตามตัวที่เลือก', () => {
      component.toggleAddKpi(item(1));
      component.toggleAddKpi(item(2));
      expect(component.addKpiUnitCount).toBe(3);
      expect(component.addKpiPairCount).toBe(5);
      component.addKpiSelDistricts = ['3001'];
      component.onAddKpiDistrictChange();
      expect(item(1)._targets).toEqual(['B']);
      expect(item(2)._targets).toEqual(['A', 'B']);
      expect(component.addKpiPairCount).toBe(3);
      // ชื่อประเภทแสดงเฉพาะประเภทที่มีหน่วยบริการปลายทางจริง (เดิมแสดงรหัส "05, 06" ที่ไม่มีในขอบเขตของ admin_cup)
      expect(component.addKpiTargetTypeNames(item(2))).toBe('โรงพยาบาลชุมชน, รพ.สต.');
      expect(component.addKpiTypeNames(['05'])).toBe('โรงพยาบาลศูนย์');
      // ไม่มีหน่วยบริการปลายทางในอำเภอที่เลือก → ติ๊กไม่ได้ และหลุดจากรายการที่เลือก
      component.addKpiSelDistricts = ['9999'];
      component.onAddKpiDistrictChange();
      expect(component.addKpiSelectedIds.size).toBe(0);
      expect(component.addKpiNoTargetCount).toBe(3);
    });

    it('แบ่งคำขอบันทึกครั้งละไม่เกิน 30 หน่วยบริการ แถวระบุ hospcode ของแต่ละคู่', () => {
      component.toggleAddKpi(item(1));
      component.toggleAddKpi(item(2));
      item(2).target_value = '70';
      const one = component.buildAddKpiBatches(component.addKpiSelectedItems);
      expect(one.length).toBe(1);
      expect(one[0].hospcodes.sort()).toEqual(['A', 'B', 'C']);
      expect(one[0].rows.length).toBe(5);
      expect(one[0].rows.find((r: any) => r.indicator_id === 2 && r.hospcode === 'A')).toEqual(expect.objectContaining({ year_bh: '2570', target_value: '70', oct: '' }));

      component.addKpiHospitalList = Array.from({ length: 65 }, (_, i) => ({ hoscode: 'S' + i, hostype: '18', distid: '3001' }));
      component.onAddKpiDistrictChange();
      const many = component.buildAddKpiBatches([item(1)]);
      expect(many.map(b => b.hospcodes.length)).toEqual([30, 30, 5]);
    });

    it('ผู้ใช้หน่วยบริการเดียว: ปลายทาง = หน่วยตัวเอง เลือกตัวที่เพิ่มได้ให้ตอนเปิด ตัวที่ยังไม่ตั้งประเภทเลือกไม่ได้', () => {
      component.isAdmin = false;
      component.newKpiList = [];
      component.addKpiHospitalList = [{ hoscode: 'D', hosname: 'สสอ.ง', hostype: '' }];
      (component as any)._addKpiDefaultAll = true;
      component.loadAddKpiList();
      expect(component.addKpiSingleUnit).toBe(true);
      expect(item(2)._targets).toEqual(['D']);
      expect(item(4)._targets).toEqual([]);
      expect([...component.addKpiSelectedIds].sort()).toEqual([1, 2, 3]);
    });

    it('เปลี่ยนตัวกรองแล้วคงค่าที่กรอกและรายการที่ติ๊กไว้ + ค้นหาตัวชี้วัดได้', () => {
      // เป้าหมายเริ่มต้นจากตัวชี้วัดไม่นับว่า "ถูกแก้" (เดิมทุกแถวขึ้นไฮไลต์สีเหลืองตั้งแต่เปิด) — แก้แล้วจึงไฮไลต์ และคืนค่าได้
      expect(item(2).target_value).toBe('80');
      expect(component.isAddKpiModified(item(2), 'target_value')).toBe(false);
      item(2).target_value = '70';
      expect(component.isAddKpiRowModified(item(2))).toBe(true);
      component.undoAddKpiRow(item(2));
      expect(item(2).target_value).toBe('80');

      component.toggleAddKpi(item(2));
      item(2).target_value = '55';
      component.addKpiSelDistricts = ['3002'];
      component.onAddKpiDistrictChange();
      expect(item(2).target_value).toBe('55');          // เดิม: โหลดใหม่แล้วค่ากลับเป็น 80
      expect(component.isAddKpiSelected(item(2))).toBe(true);

      component.addKpiSearch = 'คัดกรอง';
      expect(component.filteredNewKpiList.map((i: any) => i.indicator_id)).toEqual([3]);
      component.addKpiSearch = 'KPI_T_1';
      expect(component.filteredNewKpiList.map((i: any) => i.indicator_id)).toEqual([1]);
    });

    // ---- ป้าย "เพิ่มแล้ว N แห่ง" + ป้ายสรุปจำนวนกดกรองได้ (15 พ.ย. 2569) ----
    it('หน่วยบริการที่เพิ่มแล้ว: ป้ายจำนวน + tooltip แยกประเภท, ปลายทางเหลือเฉพาะที่ยังไม่มี, ครบแล้ว = มีอยู่แล้ว', () => {
      (component as any)._addKpiAdded = addedMapOf({ 1: ['B', 'C'], 2: ['A', 'B', 'X'], 3: [] });
      component.loadAddKpiList();
      expect(item(1)._added).toBe(2);
      expect(item(1)._targets).toEqual([]);
      expect(item(1)._state).toBe('existing');
      expect(item(2)._added).toBe(2);                  // X ไม่อยู่ในขอบเขต (ไม่นับ)
      expect(item(2)._targets).toEqual(['C']);
      expect(item(2)._state).toBe('new');
      expect(item(2)._addedTitle).toContain('เพิ่มในหน้าบันทึกผลงานแล้ว 2 แห่ง');
      expect(item(2)._addedTitle).toContain('โรงพยาบาลชุมชน: 1 แห่ง');
      expect(item(2)._addedTitle).toContain('รพ.สต.: 1 แห่ง');
      expect(component.addKpiExistingCount).toBe(1);
      expect(component.addKpiMissingCount).toBe(3);
      expect(component.isAddKpiSelectable(item(1))).toBe(false);
      // อำเภอที่เลือกจำกัดการนับด้วย
      component.addKpiSelDistricts = ['3002'];
      component.onAddKpiDistrictChange();
      expect(item(2)._added).toBe(0);
      expect(item(1)._added).toBe(1);

      component.addKpiSelDistricts = [];
      component.onAddKpiDistrictChange();
      fixture.detectChanges();
      const el = modalEl();
      const badge = el.querySelector('.add-kpi-added-badge') as HTMLElement;
      expect(badge.textContent).toContain('เพิ่มแล้ว 2 แห่ง');
      expect(badge.getAttribute('title')).toContain('แห่ง');
    });

    it('ป้ายสรุปจำนวนกดแล้วกรองรายการ: ทั้งหมด / มีอยู่แล้ว / ยังไม่มี (ค่าตั้งต้น) / ยังไม่ได้ตั้งประเภท', () => {
      (component as any)._addKpiAdded = addedMapOf({ 1: ['B', 'C'] });
      component.loadAddKpiList();
      const ids = () => component.filteredNewKpiList.map((i: any) => Number(i.indicator_id));
      expect(component.addKpiListFilter).toBe('missing');
      expect(ids()).toEqual([2, 3, 4]);
      fixture.detectChanges();
      const click = (id: string) => { (modalEl().querySelector('#' + id) as HTMLButtonElement).click(); fixture.detectChanges(); };
      click('add-kpi-chip-existing');
      expect(ids()).toEqual([1]);
      click('add-kpi-chip-all');
      expect(ids()).toEqual([1, 2, 3, 4]);
      click('add-kpi-chip-unset');
      expect(ids()).toEqual([4]);
      expect(modalEl().querySelector('#add-kpi-chip-unset')!.className).toContain('ring-red-500');
      click('add-kpi-chip-missing');
      expect(ids()).toEqual([2, 3, 4]);
      // จำนวนบนป้ายนับตามตัวกรองอื่นของหน้าต่าง (เดิมนับรวมตัวชี้วัดที่ปิดใช้งานที่ซ่อนอยู่ — ป้าย 40 แต่เห็น 12 แถว)
      expect(component.addKpiChipCounts).toEqual({ all: 4, existing: 1, missing: 3, unset: 1, notarget: 0 });
      component.addKpiStatus = 'inactive';
      expect(component.addKpiChipCounts.all).toBe(0);
      component.addKpiStatus = 'active';
      component.addKpiSearch = 'ตัวชี้วัด';
      expect(component.addKpiChipCounts).toEqual({ all: 2, existing: 1, missing: 1, unset: 0, notarget: 0 });
    });

    it('ผู้ใช้หน่วยบริการเดียว: ตัวที่หน่วยตัวเองมีแล้ว = มีอยู่แล้ว (ดูได้จากป้าย) ไม่ถูกเลือกให้', () => {
      component.isAdmin = false;
      component.newKpiList = [];
      component.addKpiHospitalList = [{ hoscode: 'D', hosname: 'สสอ.ง', hostype: '' }];
      (component as any)._addKpiAdded = addedMapOf({ 2: ['D'], 3: ['Z'] });
      (component as any)._addKpiDefaultAll = true;
      component.loadAddKpiList();
      expect(item(2)._state).toBe('existing');
      expect(item(3)._state).toBe('new');
      expect(component.addKpiExistingCount).toBe(1);
      expect([...component.addKpiSelectedIds].sort()).toEqual([1, 3]);
      expect(component.filteredNewKpiList.map((i: any) => Number(i.indicator_id))).not.toContain(2);
    });

    it('เปลี่ยนปีงบ → โหลดหน่วยบริการที่เพิ่มแล้วของปีนั้นใหม่', () => {
      vi.spyOn(Swal, 'fire').mockResolvedValue({} as any);
      vi.spyOn(Swal, 'close').mockImplementation(() => {});
      component.addKpiSelectedYear = '2571';
      component.loadAddKpiList();
      const req = http.expectOne(r => r.url.endsWith('/kpi-template/added'));
      expect(req.request.params.get('year_bh')).toBe('2571');
      req.flush({ success: true, data: { 2: ['A'] } });
      expect(item(2)._added).toBe(1);
      expect(item(2)._targets).toEqual(['B', 'C']);
    });

    it('แสดงป้ายสูตร + จำนวนหน่วยบริการปลายทาง และซ่อนช่องผลงานรายเดือนเป็นค่าเริ่มต้น', () => {
      fixture.detectChanges();
      const el = modalEl();
      expect(el.querySelector('app-formula-badge i.fa-calculator')).toBeTruthy();
      expect(el.textContent).toContain('SUM(ALL)');
      expect(el.textContent).toContain('2 แห่ง');
      expect(el.textContent).toContain('ยังไม่ได้ตั้งประเภทหน่วยบริการ');
      expect(el.textContent).not.toContain('หน่วยบริการปลายทาง (เลือกได้หลายแห่ง)');   // ไม่มีช่องเลือกหน่วยบริการแล้ว
      expect(el.textContent).not.toContain('ต.ค.');
      component.addKpiShowMonths = true;
      (component as any).cdr.detectChanges();
      expect(el.textContent).toContain('ต.ค.');
    });
  });

  // ---- กล่อง "ไม่พบข้อมูล" หลังค้นหาตัวชี้วัด (15 พ.ย. 2569): ปุ่ม "ปิด" + "เพิ่มข้อมูลตัวชี้วัดนี้ให้หน่วยบริการ…" ----
  describe('กล่องไม่พบข้อมูลของการค้นหา', () => {
    beforeEach(() => fixture.detectChanges());

    it('ค้นหาตัวชี้วัดแล้วไม่พบ: มีปุ่มเพิ่ม → เปิดหน้าต่างเพิ่มตัวชี้วัดพร้อมตัวชี้วัดนั้นและเลือกให้', async () => {
      component.selectedIndicator = 'อัตราการคัดกรอง';
      const fire = vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: true } as any);
      const open = vi.spyOn(component, 'openAddModal').mockImplementation(() => {});
      expect(component.canAddFromNoData).toBe(true);
      component.showNoDataAlert();
      const opts: any = fire.mock.calls[fire.mock.calls.length - 1][0];
      expect(opts.showConfirmButton).toBe(true);
      expect(opts.confirmButtonText).toContain('เพิ่มข้อมูลตัวชี้วัดนี้ให้หน่วยบริการตามประเภทหน่วยบริการที่ตั้งค่าไว้แล้ว');
      expect(opts.showCancelButton).toBe(true);
      expect(opts.cancelButtonText).toBe('ปิด');
      expect(opts.html).toContain('อัตราการคัดกรอง');
      await Promise.resolve(); await Promise.resolve();
      expect(open).toHaveBeenCalledWith({ search: '', selectFiltered: true });
    });

    it('คำค้นแทนตัวกรองชื่อ → ส่งคำค้นเข้าหน้าต่าง | ไม่ได้ค้นหาตัวชี้วัด / ปิดการคีย์ = มีแค่ปุ่มปิด', async () => {
      component.searchTerm = 'คัดกรอง';
      const fire = vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: true } as any);
      const open = vi.spyOn(component, 'openAddModal').mockImplementation(() => {});
      component.showNoDataAlert();
      await Promise.resolve(); await Promise.resolve();
      expect(open).toHaveBeenCalledWith({ search: 'คัดกรอง', selectFiltered: true });

      component.searchTerm = '';
      fire.mockClear(); open.mockClear();
      component.showNoDataAlert();
      expect((fire.mock.calls[0][0] as any).showConfirmButton).toBe(false);
      await Promise.resolve(); await Promise.resolve();
      expect(open).not.toHaveBeenCalled();

      component.searchTerm = 'คัดกรอง';
      component.isAdmin = false;
      component.isLocalAdmin = false;
      component.dataEntryLock = { is_locked: true } as any;
      expect(component.canAddFromNoData).toBe(false);
    });

    it('เปิดจากกล่องไม่พบข้อมูล: เลือกเฉพาะตัวชี้วัดที่ค้นหาที่เพิ่มได้ให้ตอนโหลด', () => {
      component.isAdmin = true;
      component.isLocalAdmin = false;
      component.kpiData = [];
      component.addKpiHospitalList = [{ hoscode: 'A', hosname: 'รพ.ก', hostype: '07', distid: '3001' }];
      (component as any)._addKpiSelectFiltered = true;
      (component as any)._addKpiAdded = new Map();
      (component as any)._addKpiAddedYear = '2570';
      component.addKpiSelectedYear = '2570';
      component.addKpiSearch = 'คัดกรอง';
      (component as any)._addKpiTemplate = [
        { indicator_id: 1, kpi_indicators_name: 'ตัวชี้วัดอื่น', evaluation_mode: 'all_required' },
        { indicator_id: 3, kpi_indicators_name: 'อัตราการคัดกรอง', evaluation_mode: 'all_required' },
      ];
      component.showAddModal = true;
      component.loadAddKpiList();
      expect([...component.addKpiSelectedIds]).toEqual([3]);
    });
  });

  it('ป้าย "สูตร" ในตารางหลักแนบตัวสูตรไว้แสดงต่อท้าย', () => {
    const badge = component.getCumulativeBadge({ result_formula: 'SUM(ALL)' });
    expect(badge?.formula).toBe('SUM(ALL)');
    expect(component.getCumulativeBadge({ is_cumulative: 1 })?.formula).toBeUndefined();
  });

  // ---- นำเข้า/วางจาก Excel และเตือนค่าผิดปกติ (โหมดแก้ไข) — 11 ต.ค. 2569 ----
  describe('นำเข้า/วางจาก Excel และเตือนค่าผิดปกติ', () => {
    const paste = (text: string) => {
      let prevented = false;
      const ev: any = { clipboardData: { getData: () => text }, preventDefault: () => { prevented = true; } };
      return { ev, wasPrevented: () => prevented };
    };
    const editRow = (id: number, extra: any = {}) => {
      const it: any = row('2570', { indicator_id: id, hospcode: '10871', is_locked: 0, kpi_indicators_name: 'ตัวชี้วัด ' + id, ...extra });
      it._original = { ...it };
      return it;
    };

    beforeEach(() => {
      fixture.detectChanges();
      component.isSuperAdmin = true;             // มีสิทธิ์แก้ทั้งเป้าหมายและผลงาน
      component.isEditing = true;
      component.selectedYear = '2570';
      component.filteredData = [editRow(1, { oct: '85', nov: '88' }), editRow(2, { is_locked: 1 }), editRow(3)];
      component.prevYearMonths = new Map<string, any>();
    });

    it('วางหลายช่องจาก Excel: เติมไล่ลง/ไปทางขวาจากช่องที่วาง ข้ามแถวล็อค และคำนวณผลงานล่าสุดใหม่', () => {
      const [a, b, c] = component.filteredData;
      const p = paste('90\t91\r\n20\t21\r\n30\t31\r\n');
      component.onCellPaste(p.ev, a, 'dece');
      expect(p.wasPrevented()).toBe(true);
      expect([a.dece, a.jan]).toEqual(['90', '91']);
      expect([b.dece, b.jan]).toEqual(['', '']);          // แถวล็อค — ไม่ถูกแก้
      expect([c.dece, c.jan]).toEqual(['30', '31']);
      expect(a.last_actual).toBe('91');                   // ผลงานล่าสุด = เดือนล่าสุดที่มีค่า
      expect(component.isModified(c, 'jan')).toBe(true);
    });

    it('วางที่ช่องเป้าหมาย: คอลัมน์ถัดไปคือเดือนแรกที่แสดงอยู่ (ข้ามคอลัมน์ผลงานล่าสุด/ร้อยละ และเดือนที่ซ่อน)', () => {
      const c = component.filteredData[2];
      component.colVisible = { ...component.colVisible, oct: false };
      component.onCellPaste(paste('70\t11\t12').ev, c, 'target_value');
      expect(c.target_value).toBe('70');
      expect([c.oct, c.nov, c.dece]).toEqual(['', '11', '12']);
    });

    it('วางช่องเดียว หรือไม่ได้อยู่โหมดแก้ไข → ปล่อยให้เบราว์เซอร์วางตามปกติ', () => {
      const a = component.filteredData[0];
      const one = paste('99');
      component.onCellPaste(one.ev, a, 'dece');
      expect(one.wasPrevented()).toBe(false);
      expect(a.dece).toBe('');
      component.isEditing = false;
      const multi = paste('1\t2');
      component.onCellPaste(multi.ev, a, 'dece');
      expect(multi.wasPrevented()).toBe(false);
      expect(a.dece).toBe('');
    });

    it('นำเข้าไฟล์: เติมเฉพาะแถวที่ตรงกับตารางและไม่ล็อค — สรุปก่อนนำเข้าบอกจำนวนที่เปลี่ยน/ข้าม', () => {
      const aoa = buildTemplateAoa(component.filteredData) as any[][];
      aoa[2][10] = 95;                 // แถวตัวชี้วัด 1: ธ.ค. = 95
      aoa[3][8] = 50;                  // แถวตัวชี้วัด 2 (ล็อค): ต.ค. = 50
      aoa[4][7] = 60;                  // แถวตัวชี้วัด 3: เป้าหมาย 80 → 60
      aoa.push([999, '10871', '2570', '', 'ไม่มีในตาราง', '', '', '', 5]);
      const parsed = parseImportAoa(aoa);
      const plan = planImport(parsed.rows, component.filteredData, component.editPerms);
      const html = component.buildImportPreviewHtml(plan, parsed.rows.length, 'ทดสอบ.xlsx');
      expect(html).toContain('ช่องที่จะเปลี่ยนค่า <b>2</b>');
      expect(html).toContain('แถวถูกล็อค <b>1</b>');
      expect(html).toContain('ไม่ตรงกับรายการในตารางที่แสดงอยู่ <b>1</b>');
      expect(html).toContain('ยังไม่บันทึก');

      component.applyChangePlan(plan, 'นำเข้า');
      const [a, b, c] = component.filteredData;
      expect(a.dece).toBe('95');
      expect(b.oct).toBe('');
      expect(c.target_value).toBe('60');
      expect(a.oct).toBe('85');        // ค่าเดิมในไฟล์เท่าเดิม — ไม่ถูกนับว่าเปลี่ยน
      expect(component.isModified(a, 'oct')).toBe(false);
    });

    it('ไม่ได้อยู่โหมดแก้ไข → การนำเข้าไม่เปลี่ยนข้อมูลในตาราง', () => {
      component.isEditing = false;
      component.importAoa(buildTemplateAoa([{ ...component.filteredData[0], dece: '77' }]) as any[][]);
      expect(component.filteredData[0].dece).toBe('');
    });

    it('พิมพ์ค่าเกินหลัก (850 ขณะเดือนอื่น 85, 88) → เตือนในช่องนั้น และหายเมื่อแก้กลับ/คืนค่า', () => {
      const a = component.filteredData[0];
      a.dece = '850';
      component.onValueChange(a, 'dece');
      expect(a._anomaly?.dece?.kind).toBe('high');
      expect(component.anomalyCount).toBe(1);
      expect(component.anomalyList[0]).toMatchObject({ month: 'dece', monthName: 'ธ.ค.', value: '850' });

      a.dece = '90';
      component.onValueChange(a, 'dece');
      expect(a._anomaly).toBeNull();
      expect(component.anomalyCount).toBe(0);

      a.dece = '850';
      component.onValueChange(a, 'dece');
      component.resetData(false);
      expect(a.dece).toBe('');
      expect(component.anomalyCount).toBe(0);
    });

    it('ค่าเดิมที่มีอยู่ก่อนแก้ไขไม่ถูกเตือนย้อนหลัง (เตือนเฉพาะช่องที่แก้ในรอบนี้)', () => {
      const odd = editRow(9, { oct: '85', nov: '900', dece: '88' });
      component.filteredData = [odd];
      odd.jan = '90';
      component.onValueChange(odd, 'jan');
      expect(odd._anomaly).toBeNull();                  // พ.ย. = 900 เป็นค่าเดิม ไม่ได้แก้ในรอบนี้ จึงไม่ถูกเตือน
    });

    it('เข้าโหมดแก้ไข: ขอผลงานปีงบที่แล้วของหน่วยบริการที่แสดงอยู่ — ระหว่างรอใช้เป้าหมายเป็นค่าอ้างอิง', () => {
      const c = component.filteredData[2];
      component.loadPrevYearMonths();
      const req = http.expectOne(r => r.url.includes('/kpi-summary/prev-year-months'));
      expect(req.request.url).toContain('year_bh=2570');
      expect(req.request.url).toContain('hospcodes=10871');
      c.oct = '500';
      component.onValueChange(c, 'oct');
      expect(c._anomaly).toBeNull();                    // เป้าหมาย 80: 500 ยังไม่ถึง 10 เท่า
      c.oct = '800';
      component.onValueChange(c, 'oct');
      expect(c._anomaly?.oct?.basis).toBe('target');    // 10 เท่าของเป้าหมาย
    });

    it('ข้อมูลปีงบที่แล้วมาถึงหลังพิมพ์ → ตรวจซ้ำและเตือน', () => {
      const c = component.filteredData[2];
      c.target_value = '';
      c._original = { ...c };
      component.loadPrevYearMonths();
      const req = http.expectOne(r => r.url.includes('/kpi-summary/prev-year-months'));
      c.oct = '750';
      component.onValueChange(c, 'oct');
      expect(c._anomaly).toBeNull();                    // ไม่มีเดือนอื่น ไม่มีเป้าหมาย ยังไม่มีข้อมูลปีที่แล้ว
      req.flush({ success: true, year_bh: '2569', data: [{ indicator_id: 3, hospcode: '10871', oct: '75', nov: '80' }] });
      expect(c._anomaly?.oct?.basis).toBe('prev-month');
      expect(c._anomaly?.oct?.message).toContain('เดือนเดียวกันของปีงบที่แล้ว');
    });

    it('แสดงปุ่ม Excel และไอคอนเตือนในตารางโหมดแก้ไข', () => {
      const a = component.filteredData[0];
      component.kpiData = component.filteredData;
      a.dece = '850';
      component.onValueChange(a, 'dece');
      (component as any).cdr.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('แบบฟอร์ม Excel');
      expect(el.textContent).toContain('นำเข้า Excel');
      expect(el.textContent).toContain('ค่าอาจผิดปกติ 1 ช่อง');
      expect(el.querySelector('input[type=file][accept*=".xlsx"]')).toBeTruthy();
      expect(el.querySelector('#btn-ai-anomaly')).toBeNull();   // ผู้ช่วย AI ปิด = ไม่มีปุ่ม AI อธิบาย
    });

    // ผู้ช่วย AI ระยะที่ 5 (8 พ.ย. 2569): ปุ่ม "AI อธิบาย" ส่งค่าทุกเดือนของแถว (รวมค่าที่ยังไม่บันทึก) + เป้าหมาย + ปีงบที่แล้ว
    it('AI อธิบาย: แสดงปุ่มเมื่อเปิดผู้ช่วย AI และสร้างข้อมูลที่ส่งจากช่องที่ถูกเตือน', () => {
      const a = component.filteredData[0];
      component.kpiData = component.filteredData;
      component.prevYearMonths.set(itemKey(a.indicator_id, a.hospcode, a.year_bh), { oct: '70', dece: '75' });
      a.dece = '850';
      component.onValueChange(a, 'dece');
      component.aiEnabled = true;
      (component as any).cdr.detectChanges();
      const btn = (fixture.nativeElement as HTMLElement).querySelector('#btn-ai-anomaly') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      component.openAiAnomalyExplain();
      expect(component.aiAnomalyRows).toHaveLength(1);
      const row = component.aiAnomalyRows![0];
      expect(row.monthName).toBe('ธ.ค.');
      expect(row.value).toBe('850');
      expect(row.payload.indicator_id).toBe(Number(a.indicator_id));
      expect(row.payload.month).toBe('dece');
      expect(row.payload.months['dece']).toBe('850');
      expect(Object.keys(row.payload.months)).toHaveLength(12);
      expect(row.payload.prev?.['dece']).toBe('75');
      expect(row.payload.target).toBe(String(a.target_value ?? ''));
      expect((row.payload as any).hospcode).toBeUndefined();     // รหัสหน่วยบริการไม่อยู่ในข้อมูลที่ส่ง
    });
  });

  // ---- ตัวชี้วัดหลายระดับ (19 ต.ค. 2569): หลัก 5 → ย่อย 5.1 → ย่อยระดับ 2 5.1.1 → กิจกรรม 5.1.1.1 ----
  describe('ตัวชี้วัดหลายระดับ (ต้นไม้ในตาราง)', () => {
    const treeData = () => ({
      item_no: '5', sub_rollup_mode: 'auto',
      subs: [
        { id: 1, parent_sub_id: null, sub_indicator_name: 'S1', rollup_mode: 'auto', months: { 10: '999' } },
        { id: 2, parent_sub_id: null, sub_indicator_name: 'S2', rollup_mode: 'manual', months: { 10: '50' } },
        { id: 11, parent_sub_id: 1, sub_indicator_name: 'S11', rollup_mode: 'auto', months: {} },
        { id: 12, parent_sub_id: 1, sub_indicator_name: 'S12', rollup_mode: 'manual', months: { 10: '60' } },
      ],
      activities: [
        { id: 101, sub_indicator_id: 11, activity_name: 'A1', value_type: 'number', months: { 10: '80' } },
        { id: 102, sub_indicator_id: 11, activity_name: 'A2', value_type: 'check', months: { 10: '1', 11: '0' } },
        { id: 103, sub_indicator_id: 1, activity_name: 'A-S1', value_type: 'number', months: { 10: '75' } },
      ],
    });

    it('เรียงแบบต้นไม้ เลขข้อตามสายข้อแม่ (กิจกรรมต่อท้ายข้อลูก) และระดับตามความลึก', () => {
      const rows = buildHierRows(treeData(), '5');
      expect(rows.map(r => r.no)).toEqual(['5.1', '5.1.1', '5.1.1.1', '5.1.1.2', '5.1.2', '5.1.3', '5.2']);
      expect(rows.map(r => r.level)).toEqual([1, 2, 3, 3, 2, 2, 1]);
      expect(rows.find(r => r.no === '5.1.3')!.kind).toBe('activity');   // กิจกรรมของ S1 ต่อจากข้อลูก 5.1.1 / 5.1.2
    });

    it('คำนวณขึ้นสองชั้น: กิจกรรม → ย่อยระดับ 2 → ย่อย (ข้อที่มีลูกกรอกเองไม่ได้)', () => {
      const rows = buildHierRows(treeData(), '5');
      const by = (no: string) => rows.find(r => r.no === no)!;
      expect(by('5.1.1').months['oct']).toBe('90');   // (80 + 100) / 2
      expect(by('5.1.1').months['nov']).toBe('40');
      expect(by('5.1').months['oct']).toBe('75');     // (90 + 60 + 75) / 3
      expect(by('5.1').months['nov']).toBe('58.33');  // (40 + 60 + 75) / 3
      expect([by('5.1').auto, by('5.1.1').auto, by('5.1.2').auto]).toEqual([true, true, false]);
      // แก้ค่ากิจกรรมระดับล่างสุด → ค่าขึ้นถึงข้อบนสุดทันที
      by('5.1.1.1').months['oct'] = '100';
      recomputeHierRows(rows);
      expect(by('5.1.1').months['oct']).toBe('100');
      expect(by('5.1').months['oct']).toBe('78.33');
    });

    it('แถวที่คำนวณจากระดับล่างแก้ไขไม่ได้ ทุกระดับ', () => {
      const item = row('2570', { indicator_id: 9 });
      component.isEditing = true;
      const rows = buildHierRows(treeData(), '5');
      expect(component.canEditHierRow(item, rows[0])).toBe(false);   // 5.1 — มีข้อลูก
      expect(component.canEditHierRow(item, rows[1])).toBe(false);   // 5.1.1 — มีกิจกรรม
      expect(component.canEditHierRow(item, rows[2])).toBe(true);    // กิจกรรม
      expect(component.canEditHierRow(item, rows[4])).toBe(true);    // 5.1.2 กรอกเอง
    });
  });

  // ---- ตัวชี้วัด 3 ระดับ (18 ต.ค. 2569): แถวลูกข้อย่อย 1.1 / กิจกรรม 1.1.1 ----
  describe('ตัวชี้วัด 3 ระดับ (แถวลูกในตาราง)', () => {
    const hierData = () => ({
      item_no: '1', sub_rollup_mode: 'auto',
      subs: [
        { id: 11, sub_indicator_name: 'ข้อย่อยจากกิจกรรม', item_no: null, rollup_mode: 'auto', target: null, target_percentage: '100', months: { 10: '999' }, locked: false },
        { id: 12, sub_indicator_name: 'ข้อย่อยกรอกเอง', item_no: '1.9', rollup_mode: 'manual', target: '80', months: { 10: '60' }, locked: false },
      ],
      activities: [
        { id: 101, sub_indicator_id: 11, activity_name: 'กิจกรรมตัวเลข', item_no: null, value_type: 'number', months: { 10: '80' }, locked: false },
        { id: 102, sub_indicator_id: 11, activity_name: 'กิจกรรมทำแล้ว', item_no: null, value_type: 'check', months: { 10: '1', 11: '0' }, locked: false },
      ],
    });

    it('สร้างแถวลูกพร้อมเลขข้อ และข้อย่อย auto คำนวณจากกิจกรรม (ไม่ใช้ค่าที่กรอกเองเดิม)', () => {
      const rows = buildHierRows(hierData(), '1');
      expect(rows.map(r => r.no)).toEqual(['1.1', '1.1.1', '1.1.2', '1.9']);
      const auto = rows[0];
      expect(auto.auto).toBe(true);
      expect(auto.months['oct']).toBe('90');   // (80 + 100) / 2
      expect(auto.months['nov']).toBe('40');   // (80 ยกยอด + 0) / 2
      expect(auto.months['dece']).toBe('');
      expect(rows[3].auto).toBe(false);
      expect(rows[3].months['oct']).toBe('60');
    });

    it('กรอกกิจกรรม → ข้อย่อยคำนวณใหม่ทันที และนับเป็นช่องที่แก้ไข (ข้อ auto ไม่นับ)', () => {
      const item = row('2570', { indicator_id: 5, sub_rollup_mode: 'auto' });
      component.filteredData = [item];
      const key = component.hierKey(item);
      const rows = buildHierRows(hierData(), '1');
      component.hierData.set(key, rows);
      rows[2].months['dece'] = '1';
      recomputeHierRows(rows);
      expect(rows[0].months['dece']).toBe('90'); // (80 + 100) / 2
      const changes = component.collectHierChanges();
      expect(changes.length).toBe(1);
      expect(changes[0].row.id).toBe(102);
      expect(changes[0].newVal).toBe('1');
      component.restoreHier();
      expect(rows[2].months['dece']).toBe('');
      expect(component.collectHierChanges().length).toBe(0);
    });

    it('ช่องกิจกรรม/ข้อ auto แก้ได้ตามสิทธิ์: ข้อ auto และแถวที่ล็อคแก้ไม่ได้', () => {
      const item = row('2570');
      const rows = buildHierRows(hierData(), '1');
      component.isEditing = true;
      component.myPerms = { ...component.myPerms, can_edit_actual: true };
      expect(component.canEditHierRow(item, rows[0])).toBe(false);  // คำนวณจากกิจกรรม
      expect(component.canEditHierRow(item, rows[1])).toBe(true);
      rows[1].locked = true;
      expect(component.canEditHierRow(item, rows[1])).toBe(false);
      expect(component.canEditHierRow({ ...item, is_locked: 1 }, rows[3])).toBe(false);
    });

    it('กดช่องทำแล้ววน ว่าง → ทำแล้ว → ยังไม่ทำ → ว่าง', () => {
      const item = row('2570');
      component.filteredData = [item];
      const rows = buildHierRows(hierData(), '1');
      component.hierData.set(component.hierKey(item), rows);
      component.isEditing = true;
      component.myPerms = { ...component.myPerms, can_edit_actual: true };
      const chk = rows[2];
      component.cycleHierCheck(item, chk, 'jan');
      expect(chk.months['jan']).toBe('1');
      component.cycleHierCheck(item, chk, 'jan');
      expect(chk.months['jan']).toBe('0');
      component.cycleHierCheck(item, chk, 'jan');
      expect(chk.months['jan']).toBe('');
    });

    it('rowspan ของหมวดหมู่หลักรวมแถวลูกที่ขยายอยู่', () => {
      const a = row('2570', { indicator_id: 1, rowSpan: 2 });
      const b = row('2570', { indicator_id: 2, rowSpan: 0 });
      component.hierData.set(component.hierKey(b), buildHierRows(hierData(), ''));
      expect(component.hierRowSpan([a, b], 0)).toBe(2);
      component.hierExpanded.add(component.hierKey(b));
      expect(component.hierRowSpan([a, b], 0)).toBe(6);
    });

    it('ตัวชี้วัดหลักแบบกรอกเอง: ไม่นำค่าจากข้อย่อยมาทับแถวหลัก', () => {
      const manual = row('2570', { indicator_id: 7, oct: '55' });
      const auto = row('2570', { indicator_id: 8, oct: '55' });
      component.kpiData = [manual, auto];
      component.filteredData = [manual, auto];
      component.subSummaryMap.set('7|10871|2570', { sub_rollup_mode: 'manual', m10: 90, avg_target: 100, last_actual: 90 });
      component.subSummaryMap.set('8|10871|2570', { sub_rollup_mode: 'auto', m10: 90, avg_target: 100, last_actual: 90 });
      component.applySubSummaryToKpiData();
      expect(manual.oct).toBe('55');
      expect(auto.oct).toBe('90');
    });
  });
  describe('เงื่อนไขเป้าหมาย (≥ > ≤ < =) — ร้อยละและผ่านเกณฑ์', () => {
    const row = (cond: any, target: string, last: string) => ({ target_condition: cond, target_value: target, last_actual: last });

    it('≤ ยิ่งน้อยยิ่งดี: ผลงาน 4 จากเป้าหมาย 8 = 100% ผ่าน (ไม่เกินเป้าหมาย = 100% — 30 ต.ค. 2569 เดิม 200%)', () => {
      expect(component.calcPercent(row('LTE', '8', '4'))).toBe(100);
      expect(component.calcPercent(row('LT', '8', '5'))).toBe(100);
      expect(component.calcPercent(row('LTE', '8', '16'))).toBe(50);
      expect(component.isTargetMet(row('LTE', '8', '4'))).toBe(true);
      expect(component.calcPercent(row('LTE', '8', '10'))).toBe(80);
      expect(component.isTargetMet(row('LTE', '8', '10'))).toBe(false);
      expect(component.isTargetMet(row('LT', '8', '8'))).toBe(false);
    });

    it('= ความใกล้เคียง และ > เท่าพอดีไม่ผ่าน', () => {
      expect(component.calcPercent(row('EQ', '100', '125'))).toBe(80);
      expect(component.isTargetMet(row('EQ', '100', '100'))).toBe(true);
      expect(component.isTargetMet(row('GT', '80', '80'))).toBe(false);
    });

    it('ไม่ได้ตั้งเงื่อนไข = ≥ เหมือนเดิม และไม่มีเป้าหมายไม่ระบายแดง', () => {
      expect(component.calcPercent(row(null, '80', '40'))).toBe(50);
      expect(component.isTargetMet(row(null, '80', '40'))).toBe(false);
      expect(component.isTargetMet(row('LTE', '', '40'))).toBe(true);
      expect(component.isTargetMet(row('LTE', '8', ''))).toBe(false);
      expect(component.calcPercent(row('LTE', '', '40'))).toBe(0);
    });

    it('แถวลูกใช้เงื่อนไขของตัวชี้วัดหลัก + สัญลักษณ์หน้าเป้าหมาย', () => {
      const rows = buildHierRows({ subs: [{ id: 1, name: 'ข้อ 1', rollup_mode: 'manual', target: '8', months: { 10: '4' } }], activities: [] }, '1');
      expect(component.hierPct(rows[0], 'LTE')).toBe('100.00');
      expect(component.hierPct(rows[0])).toBe('50.00');
      expect(component.conditionSymbol({ target_condition: 'LT' })).toBe('<');
      expect(component.conditionSymbol({ target_condition: null })).toBe('');
    });
  });
  describe('ค่าฐาน (base) ของสูตร — ตัวชี้วัดการเสียชีวิตจากการจมน้ำ', () => {
    const drowning = (extra: any = {}) => ({
      indicator_id: 9, hospcode: '00228', year_bh: '2570', kpi_indicators_name: 'จมน้ำ', target_value: '30', target_condition: 'GTE',
      result_formula: '(base - SUM(ALL)) / base * 100', cv_base: '4.6',
      oct: '', nov: '', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '', ...extra });

    it('ผลงาน = ร้อยละการลดลงจากค่าฐาน ตรงตารางต้นฉบับ (ขามทะเลสอ 4.6 → 1 ราย = 78.26) และผ่านเกณฑ์ ≥ 30', () => {
      const item: any = drowning({ oct: '1' });
      component.onValueChange(item, 'oct');
      expect(item.last_actual).toBe('78.26');
      expect(component.isTargetMet(item)).toBe(true);
      item.oct = '4';
      component.onValueChange(item, 'oct');
      expect(item.last_actual).toBe('13.04');
      expect(component.isTargetMet(item)).toBe(false);
    });

    it('แก้ค่าฐาน → คำนวณใหม่ทันที และนับเป็นการเปลี่ยนแปลงเฉพาะตัวชี้วัดที่ใช้ค่าฐาน', () => {
      const item: any = drowning({ oct: '1' });
      item._original = { ...item };
      expect(component.isCustomChanged(item)).toBe(false);
      item.cv_base = '9';
      component.onCustomChange(item);
      expect(item.last_actual).toBe('88.89');
      expect(component.isCustomChanged(item)).toBe(true);
      const plain: any = { ...drowning(), result_formula: 'AVG(ALL)', cv_base: '1' };
      plain._original = { ...plain, cv_base: '2' };
      expect(component.customVarDefs(plain)).toEqual([]);
      expect(component.isCustomChanged(plain)).toBe(false);
    });
  });
  describe('ค่าเพิ่มเติม (custom_vars) + สูตรร้อยละ (pct_formula)', () => {
    const rate = (extra: any = {}) => ({
      indicator_id: 7, hospcode: '00222', year_bh: '2570', kpi_indicators_name: 'อัตราต่อแสน', target_value: '5.5', target_condition: 'LTE',
      custom_vars: '[{"key":"pop","label":"ประชากร"}]', result_formula: 'SUM(ALL) / pop * 100000', pct_formula: '(target - result) / target * 100 + 100',
      cv_pop: '25000', oct: '', nov: '', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '', ...extra });

    it('ผลงานใช้ค่า pop ของหน่วยบริการ + ร้อยละตามสูตรร้อยละ (ผ่าน/ไม่ผ่านยังเทียบเป้าหมายตามเงื่อนไข)', () => {
      const item: any = rate({ oct: '1' });
      component.onValueChange(item, 'oct');
      expect(item.last_actual).toBe('4');
      expect(component.calcPercent(item)).toBeCloseTo(127.27, 2);
      expect(component.isTargetMet(item)).toBe(true);
      item.oct = '3';
      component.onValueChange(item, 'oct');
      expect(item.last_actual).toBe('12');
      expect(component.isTargetMet(item)).toBe(false);
    });

    it('ร้อยละที่กรอกเองมาก่อนสูตรร้อยละ', () => {
      const item: any = rate({ oct: '1', pct_manual: 1, manual_pct: '80' });
      component.onValueChange(item, 'oct');
      expect(component.calcPercent(item)).toBe(80);
      expect(component.isTargetMet(item)).toBe(false);
    });

    it('ช่องค่าเพิ่มเติม + payload ส่งเฉพาะค่าที่แก้', () => {
      const item: any = rate({ oct: '1' });
      item._original = { ...item };
      expect(component.customVarDefs(item).map(v => v.key)).toEqual(['pop']);
      expect(component.customPayload(item)).toEqual({});
      item.cv_pop = '50000';
      component.onCustomChange(item);
      expect(item.last_actual).toBe('2');
      expect(component.isCustomChanged(item)).toBe(true);
      expect(component.customPayload(item)).toEqual({ cv_pop: '50000' });
    });
  });

  describe('ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569)', () => {
    const row = (extra: any = {}) => ({
      indicator_id: 9, hospcode: '10871', year_bh: '2570', kpi_indicators_name: 'กรอกเอง', target_value: '80', target_condition: 'GTE',
      result_manual: 1, pct_manual: 1, manual_result: '65', manual_pct: '95.5', is_cumulative: 0, result_formula: null,
      oct: '70', nov: '90', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '', ...extra });

    it('ผลงานล่าสุด = ค่าที่กรอก ไม่คำนวณจากรายเดือน (เดือนล่าสุด 90 ไม่ถูกใช้) / ล้างแล้ว = ว่าง', () => {
      const item: any = row();
      component.onValueChange(item, 'nov');
      expect(item.last_actual).toBe('65');
      item.manual_result = '';
      component.onValueChange(item, '');
      expect(item.last_actual).toBe('');
      // ผลงานกรอกเอง แต่ร้อยละคำนวณ → ร้อยละคิดจากผลงานที่กรอก
      const r2: any = row({ pct_manual: 0, manual_result: '40' });
      component.onValueChange(r2, '');
      expect(component.calcPercent(r2)).toBe(50);
      expect(component.isTargetMet(r2)).toBe(false);
    });

    it('ร้อยละ = ค่าที่กรอก, ผ่านเกณฑ์เมื่อ ≥ 100 (ไม่ขึ้นกับผลงาน/เป้าหมาย), ยังไม่กรอก = "-" และไม่ระบายแดง', () => {
      const item: any = row();
      component.onValueChange(item, '');
      expect(component.calcPercent(item)).toBe(95.5);
      expect(component.isTargetMet(item)).toBe(false);
      expect(component.pctText(item)).toBe('95.50%');
      item.manual_pct = '100';
      expect(component.isTargetMet(item)).toBe(true);    // ผลงาน 65 ต่ำกว่าเป้าหมาย 80 ก็ผ่าน — ตัดสินจากร้อยละที่กรอก
      item.manual_pct = '';
      expect(component.pctText(item)).toBe('-');
      expect(component.isTargetMet(item)).toBe(true);
      item.manual_pct = 'ดีมาก';
      expect(component.isManualPctInvalid(item)).toBe(true);
    });

    it('ตรวจการแก้ไข + payload ส่งเฉพาะช่องที่แก้ (ตัวชี้วัดที่ไม่ได้ตั้งกรอกเองไม่ส่ง)', () => {
      const item: any = row();
      item._original = { ...item };
      expect(component.isManualChanged(item)).toBe(false);
      expect(component.manualPayload(item)).toEqual({});
      item.manual_pct = '102%';
      expect(component.isManualFieldChanged(item, 'manual_pct')).toBe(true);
      expect(component.manualPayload(item)).toEqual({ manual_pct: '102' });
      item.manual_result = '70';
      expect(component.manualPayload(item)).toEqual({ manual_result: '70', manual_pct: '102' });
      const plain: any = row({ result_manual: 0, pct_manual: 0 });
      plain._original = { ...plain };
      plain.manual_result = '1';
      expect(component.isManualChanged(plain)).toBe(false);
      expect(component.manualPayload(plain)).toEqual({});
    });

    it('badge "กรอกเอง" และช่องกรอกแสดงเฉพาะโหมดแก้ไขที่ไม่ล็อค', () => {
      const item: any = row();
      expect(component.getCumulativeBadge(item)?.label).toBe('กรอกเอง');
      component.isEditing = false;
      expect(component.canEditManual(item)).toBe(false);
      component.isEditing = true;
      vi.spyOn(component, 'canEditActual', 'get').mockReturnValue(true);
      expect(component.canEditManual(item)).toBe(true);
      expect(component.canEditManual({ ...item, is_locked: 1 })).toBe(false);
      component.isEditing = false;
    });
  });

  describe('เป้าหมายรายเดือน (target_monthly — 29 ต.ค. 2569)', () => {
    const row = (extra: any = {}) => ({
      indicator_id: 11, hospcode: '10871', year_bh: '2570', kpi_indicators_name: 'เป้ารายเดือน', target_value: '', target_condition: 'GTE',
      target_monthly: 'latest', is_cumulative: 0, result_formula: null,
      oct: '70', nov: '90', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '',
      t_oct: '80', t_nov: '100', t_dece: '120', t_jan: '', t_feb: '', t_mar: '', t_apr: '', t_may: '', t_jun: '', t_jul: '', t_aug: '', t_sep: '', ...extra });

    it('เป้าหมายรวม: ล่าสุด = เป้าเดือนของผลงานล่าสุด / สะสม = รวมถึงเดือนนั้น — คำนวณใหม่เมื่อแก้ผลงานหรือเป้า', () => {
      const item: any = row();
      component.onValueChange(item, 'nov');
      expect(item.target_value).toBe('100');
      expect(component.calcPercent(item)).toBe(90);
      item.dece = '130';
      component.onValueChange(item, 'dece');
      expect(item.target_value).toBe('120');
      expect(component.isTargetMet(item)).toBe(true);
      const c: any = row({ target_monthly: 'cumulative' });
      component.onValueChange(c, 'nov');
      expect(c.target_value).toBe('180');
      c.t_nov = '50';
      component.onValueChange(c, 'nov');
      expect(c.target_value).toBe('130');
      // ตัวชี้วัดปกติ: เป้าหมายไม่ถูกคำนวณทับ
      const p: any = row({ target_monthly: null, target_value: '80' });
      component.onValueChange(p, 'nov');
      expect(p.target_value).toBe('80');
    });

    it('ตรวจการแก้ไขเป้ารายเดือน + payload ส่งครบ 12 เดือนเฉพาะตัวชี้วัดเป้าหมายรายเดือน', () => {
      const item: any = row();
      item._original = { ...item };
      expect(component.isMonthTargetChanged(item)).toBe(false);
      item.t_jan = '140';
      expect(component.isMonthTargetChanged(item)).toBe(true);
      expect(component.isMonthTargetChanged(item, 'jan')).toBe(true);
      expect(component.isMonthTargetChanged(item, 'oct')).toBe(false);
      const pl = component.monthTargetPayload(item);
      expect(Object.keys(pl).length).toBe(12);
      expect([pl['t_oct'], pl['t_jan'], pl['t_sep']]).toEqual(['80', '140', '']);
      const plain: any = row({ target_monthly: '' });
      plain._original = { ...plain };
      plain.t_oct = '1';
      expect(component.isMonthTargetChanged(plain)).toBe(false);
      expect(component.monthTargetPayload(plain)).toEqual({});
    });

    it('ช่องเป้าหมายรวมแก้ตรงไม่ได้ — ช่องเป้ารายเดือนแสดงเมื่อแก้ไขได้ (สิทธิ์เป้าหมาย, ไม่ล็อค)', () => {
      const item: any = row();
      component.isEditing = true;
      vi.spyOn(component, 'canEditTarget', 'get').mockReturnValue(true);
      expect(component.canShowMonthTargetInput(item)).toBe(true);
      expect(component.canShowMonthTargetInput({ ...item, is_locked: 1 })).toBe(false);
      expect(component.canShowMonthTargetInput(row({ target_monthly: '' }))).toBe(false);
      expect(component.monthlyTargetLabel(row({ target_monthly: 'cumulative' }))).toBe('รวมเป้าสะสม');
      component.isEditing = false;
    });
  });

  // บั๊กจริง (30 ต.ค. 2569): ลบตัวชี้วัดสำเร็จแล้วเมนูข้างเปิดไม่ได้ ต้องรีเฟรช — ออกจากโหมดลบโดยไม่คืนโหมดเต็มพื้นที่ (focusMode ค้าง true)
  describe('ออกจากโหมดลบ → คืนเมนูข้าง (focus mode)', () => {
    let focus: boolean;
    beforeEach(() => {
      (component as any).authService.focusMode$.subscribe((v: boolean) => focus = v);
      component.isEditing = false;
      component.isDeleteMode = false;
    });

    it('ลบสำเร็จ (exitDeleteMode) → ปิดโหมดเต็มพื้นที่ + ล้างรายการที่เลือก', () => {
      component.toggleDeleteMode();
      component.deleteSelected.add('1_2570_10871');
      expect(focus).toBe(true);
      component.exitDeleteMode();
      expect(component.isDeleteMode).toBe(false);
      expect(component.deleteSelected.size).toBe(0);
      expect(focus).toBe(false);
    });

    it('สลับจากโหมดลบไปโหมดตรวจสอบ → ปิดโหมดเต็มพื้นที่', () => {
      component.toggleDeleteMode();
      expect(focus).toBe(true);
      component.toggleReviewMode();
      expect(component.isDeleteMode).toBe(false);
      expect(focus).toBe(false);
      component.toggleReviewMode();
    });

    it('ยังอยู่ในโหมดแก้ไข → คงโหมดเต็มพื้นที่ไว้', () => {
      component.isEditing = true;
      component.toggleDeleteMode();
      component.exitDeleteMode();
      expect(focus).toBe(true);
      component.isEditing = false;
    });
  });
  describe('ตัวกรองโซน (30 ต.ค. 2569)', () => {
    const districts = [
      { distid: '3001', distname: 'เมืองนครราชสีมา', zone: '1' },
      { distid: '3019', distname: 'ขามทะเลสอ', zone: '1' },
      { distid: '3021', distname: 'ปากช่อง', zone: '6' },
    ];
    const hospitals = [
      { hoscode: '10666', hosname: 'รพ.มหาราช', distid: '3001', hostype: '05', zone: '1' },
      { hoscode: '11111', hosname: 'รพ.สต.ก', distid: '3019', hostype: '18', zone: '1' },
      { hoscode: '10890', hosname: 'รพ.ปากช่องนานา', distid: '3021', hostype: '07', zone: '6' },
    ];
    const setup = () => {
      const c: any = component;
      c._allDistricts = districts; c._allHospitals = hospitals;
      c._allHosTypes = [{ hostypecode: '05' }, { hostypecode: '07' }, { hostypecode: '18' }];
      c.districtNames = districts.map(d => d.distname);
      c.hospitalNames = hospitals.map(h => h.hosname);
      return c;
    };

    it('เลือกโซน → อำเภอ/หน่วยบริการ/ประเภทเหลือเฉพาะในโซน และอำเภอที่เลือกไว้นอกโซนถูกล้าง', () => {
      const c = setup();
      c.selectedDistricts = ['ปากช่อง'];
      c.selectedZones = ['1'];
      c.onZoneCascade();
      expect(c.districtNames).toEqual(['ขามทะเลสอ', 'เมืองนครราชสีมา'].sort());
      expect(c.selectedDistricts).toEqual([]);
      expect(c.hospitalNames.sort()).toEqual(['รพ.มหาราช', 'รพ.สต.ก'].sort());
      expect(c.hosTypeList.map((t: any) => t.hostypecode).sort()).toEqual(['05', '18']);
      expect(c.zoneFilterLabel()).toBe('โซน 1');
    });

    it('applyFilters กรองแถวตามโซนของหน่วยบริการ', () => {
      const c = setup();
      c.selectedYear = '2570';
      c.kpiData = hospitals.map(h => ({ hospcode: h.hoscode, hosname: h.hosname, year_bh: '2570', target_value: '', last_actual: '' }));
      c.selectedZones = ['6'];
      c.applyFilters();
      expect(c.filteredData.map((r: any) => r.hospcode)).toEqual(['10890']);
    });

    it('หน้าต่างเพิ่มตัวชี้วัด: เลือกแค่โซน = ปลายทางทุกอำเภอในโซน, ไม่มีอำเภอในขอบเขต = ไม่มีปลายทาง', () => {
      const c = setup();
      c.addKpiDistrictList = districts;
      c.addKpiSelZones = ['1'];
      expect(c.addKpiTargetDistricts()).toEqual(['3001', '3019']);
      c.addKpiSelDistricts = ['3021'];
      vi.spyOn(c, 'loadAddKpiList').mockImplementation(() => {});
      c.onAddKpiZoneChange();
      expect(c.addKpiSelDistricts).toEqual([]);   // ปากช่องไม่อยู่ในโซน 1
      c.addKpiSelZones = ['5'];
      expect(c.addKpiTargetDistricts()).toEqual(['__none__']);
      c.addKpiSelZones = [];
      expect(c.addKpiTargetDistricts()).toEqual([]);
    });
  });

  // user_ssj เห็นทุกหน่วยบริการ (6 พ.ย. 2569) — ผู้ใช้ที่ไม่ใช่ผู้ดูแลแก้ไขได้เฉพาะแถวของหน่วยบริการตัวเอง (backend 403 FOREIGN_HOSPCODE)
  describe('แถวของหน่วยบริการอื่น = อ่านอย่างเดียว (ผู้ใช้ทั่วไป)', () => {
    const own = row('2569', { hospcode: '10871' });
    const other = row('2569', { hospcode: '10890' });
    it('ผู้ใช้ทั่วไป: แถวหน่วยบริการอื่นแก้ไม่ได้ทั้งช่องเป้าหมาย/ผลงานกรอกเอง/Excel, แถวตัวเองแก้ได้', () => {
      const c: any = component;
      c.isSuperAdmin = false; c.isAdmin = false; c.isLocalAdmin = false;
      c.currentUser = { ...(c.currentUser || {}), hospcode: '10871', role: 'user_ssj' };
      c.isEditing = true;
      expect(c.isForeignRow(other)).toBe(true);
      expect(c.isRowLocked(other)).toBe(true);
      expect(c.isForeignRow(own)).toBe(false);
      expect(c.isRowLocked({ ...own, is_locked: 1 })).toBe(true);
      expect(c.canShowTargetInput(other)).toBe(false);
      expect(c.canEditManual(other)).toBe(false);
      expect(c.editPerms.rowLocked(other)).toBe(true);
      expect(c.editPerms.rowLocked(own)).toBe(false);
    });
    it('ผู้ดูแล (admin_ssj / ผู้ดูแลพื้นที่) ไม่ถูกจำกัดด้วยกติกานี้', () => {
      const c: any = component;
      c.currentUser = { ...(c.currentUser || {}), hospcode: '10871' };
      c.isSuperAdmin = false; c.isAdmin = true; c.isLocalAdmin = false;
      expect(c.isForeignRow(other)).toBe(false);
      c.isAdmin = false; c.isLocalAdmin = true;
      expect(c.isForeignRow(other)).toBe(false);
    });
  });

  // หน่วยบริการยกเลิก/ปิดบริการ (hos_status = 2 — 18 ธ.ค. 2569): แสดงผลงานเดิม แต่แก้ไขไม่ได้ทุกสิทธิ์ (backend 403 HOSPITAL_CLOSED)
  it('แถวของหน่วยบริการที่ยกเลิก = อ่านอย่างเดียว แม้เป็น super_admin', () => {
    const c: any = component;
    c.isSuperAdmin = true; c.isEditing = true;
    const closed = row('2569', { hospcode: '10890', hos_status: '2' });
    const open = row('2569', { hospcode: '10891', hos_status: '1' });
    expect(c.isClosedHospitalRow(closed)).toBe(true);
    expect(c.isRowLocked(closed)).toBe(true);
    expect(c.editPerms.rowLocked(closed)).toBe(true);
    expect(c.isRowLocked(open)).toBe(false);
  });

  describe('ตัวชี้วัดวัดผลรายไตรมาส (quarter_mode — 10 พ.ย. 2569)', () => {
    it('บันทึกรายไตรมาส: ปิดการกรอกเดือนกลางไตรมาส เปิดเฉพาะ ธ.ค./มี.ค./มิ.ย./ก.ย. และไม่กระทบช่องอื่น', () => {
      const item = row('2570', { quarter_mode: 'quarter', dece: '5' });
      expect(component.MONTH_KEYS.filter(m => !component.isQuarterOffMonth(item, m))).toEqual(['dece', 'mar', 'jun', 'sep']);
      expect(component.isQuarterOffMonth(item, 'target_value')).toBe(false);
      expect(component.isQuarterOffMonth(row('2570'), 'nov')).toBe(false);
      expect(component.quarterCellText(item, 'dece')).toBe('ไตรมาส 1');
      expect(component.quarterCellText(item, 'nov')).toBe('');
      expect(component.quarterBadgeText(item)).toBe('รายไตรมาส');
    });

    it('บันทึกรายเดือน: แสดงค่าของไตรมาสใต้เดือนสุดท้ายของไตรมาส + ผลงานไตรมาสล่าสุดตามสูตร LASTQ', () => {
      const item: any = row('2570', { quarter_mode: 'month_sum', result_formula: 'LASTQ(SUM)', oct: '1', nov: '2', dece: '3', jan: '10' });
      expect(component.isQuarterOffMonth(item, 'nov')).toBe(false);
      expect(component.quarterCellText(item, 'dece')).toBe('ไตรมาส 1: 6');
      expect(component.quarterCellText(item, 'mar')).toBe('ไตรมาส 2: 10');
      expect(component.quarterCellText(item, 'jun')).toBe('ไตรมาส 3: -');
      expect(component.quarterBadgeTitle(item)).toContain('ไตรมาส 1 = 6 | ไตรมาส 2 = 10');
      item.mar = '20';
      component.onValueChange(item, 'mar');
      expect(item.last_actual).toBe('30');
      expect(component.quarterBadgeText(row('2570'))).toBe('');
    });

    it('นำเข้า Excel: เดือนกลางไตรมาสของตัวชี้วัดบันทึกรายไตรมาสไม่นำเข้า (นับเป็นไม่มีสิทธิ์)', () => {
      const items = [row('2570', { quarter_mode: 'quarter' })];
      const file = parseImportAoa([['indicator_id', 'hospcode', 'ปีงบประมาณ', 'พ.ย.', 'ธ.ค.'], [1, '10871', 2570, 4, 9]]).rows;
      const plan = planImport(file, items, { ...component.editPerms, canEditActual: true, canEditTarget: true });
      expect(plan.changes.map(c => c.field)).toEqual(['dece']);
      expect(plan.noPerm).toBe(1);
    });
  });

  describe('ข้อย่อย/กิจกรรมของตัวชี้วัดรายไตรมาส (11 พ.ย. 2569)', () => {
    const hierRow = (months: any = {}, extra: any = {}): any => ({ kind: 'sub', id: 1, subId: 1, parentSubId: null, level: 1, no: '1.1', name: 'ข้อ', valueType: 'number',
      auto: false, target: '10', locked: false, months: { oct: '', nov: '', dece: '', jan: '', feb: '', mar: '', apr: '', may: '', jun: '', jul: '', aug: '', sep: '', ...months }, _orig: {}, ...extra });

    it('แถวลูก: บันทึกรายไตรมาส ปิดช่องเดือนกลางไตรมาส / บันทึกรายเดือน แสดงค่าไตรมาส + ผลงานไตรมาสล่าสุด', () => {
      component.isEditing = true;
      vi.spyOn(component, 'canEditHierRow').mockReturnValue(true);
      const q = row('2570', { quarter_mode: 'quarter' });
      expect(component.canEditHierCell(q, hierRow(), 'nov')).toBe(false);
      expect(component.canEditHierCell(q, hierRow(), 'dece')).toBe(true);
      expect(component.hierQuarterText(q, hierRow(), 'dece')).toBe('');
      const m = row('2570', { quarter_mode: 'month_sum' });
      const r = hierRow({ oct: '1', nov: '2', dece: '3', jan: '10' });
      expect(component.canEditHierCell(m, r, 'nov')).toBe(true);
      expect(component.hierQuarterText(m, r, 'dece')).toBe('ไตรมาส 1: 6');
      expect(component.hierQuarterText(m, hierRow({}, { valueType: 'check' }), 'dece')).toBe('');
      expect(component.hierLastValue(r, m)).toBe('10');
      expect(component.hierLastValue(r)).toBe('10');
      expect(component.hierLastValue(hierRow({ oct: '1', nov: '2', dece: '3' }), m)).toBe('6');
      expect(component.hierPct(hierRow({ oct: '1', nov: '2', dece: '3' }), 'GTE', m)).toBe('60.00');
    });

    it('หน้าต่างบันทึกผลงานย่อย: เดือนกลางไตรมาสอ่านอย่างเดียว / ค่าไตรมาส + ผลงานไตรมาสล่าสุด', () => {
      component.subResultContext = { quarter_mode: 'quarter' };
      expect(component.subMonthColumns.filter(mm => !component.isSubQuarterOff(mm))).toEqual([12, 3, 6, 9]);
      expect(component.subQuarterText({ _actuals: {} }, 12)).toBe('ไตรมาส 1');
      component.subResultContext = { quarter_mode: 'month_avg' };
      const s = { _target: '10', _actuals: { 10: '2', 11: '4', 12: '', 1: '8' } };
      expect(component.isSubQuarterOff(11)).toBe(false);
      expect(component.subQuarterText(s, 12)).toBe('ไตรมาส 1: 3');
      expect(component.subQuarterText(s, 11)).toBe('');
      expect(component.getSubLastActual(s)).toBe('8');
      expect(component.getSubPct({ ...s, _actuals: { 10: '2', 11: '4' } })).toBe('30');
      component.subResultContext = { quarter_mode: null };
      expect(component.getSubLastActual({ _actuals: { 10: '2', 11: '4' } })).toBe('4');
      expect(component.subQuarterText(s, 12)).toBe('');
    });
  });
});
