import { Component, OnInit, inject, ChangeDetectorRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../services/auth';
import { NgApexchartsModule, ApexOptions } from 'ng-apexcharts';
import { FormsModule } from '@angular/forms';
import { SkeletonTableComponent } from '../shared/skeleton-table/skeleton-table';
import { ToastService } from '../services/toast.service';
import { CriteriaTextPipe } from '../shared/criteria-text.pipe';
import { getCurrentFiscalYear } from '../shared/fiscal-year.util';
import Swal from 'sweetalert2';
import { FormulaBadgeComponent } from '../shared/formula-badge';
import { ZoneBadgeComponent } from '../shared/zone-badge';
import { zoneOptions, zoneLabel, inZone } from '../shared/zone';
import { ITYPES } from '../shared/indicator-types';
import { withTableProcess, IndicatorMetaService, IndicatorBadgesComponent } from '../shared/indicator-badges';
import { AiSummaryPanelComponent } from '../shared/ai-summary-panel';
import { deptIndicatorNote, deptEmptyReason } from '../shared/dept-note';
import { RecordingSummaryViewComponent } from './recording-summary-view';

/** ชื่อแถบรายงานสรุปผลสำหรับหัวข้อแผง AI */
export const REPORT_TAB_LABELS: Record<string, string> = {
  'by-indicator': 'รายตัวชี้วัด', 'by-hospital': 'รายหน่วยบริการ', 'by-district': 'รายอำเภอ', 'by-year': 'รายปีงบประมาณ',
  'by-dept-kpi': 'กลุ่มงานและสถานะการบันทึก',
  'recording-summary': 'สรุปการบันทึกผลงาน',
};

/** มุมมองของแถบกลุ่มงานและสถานะการบันทึก (29 พ.ย. 2569 — รวมแถบสรุปตัวชี้วัดของกลุ่มงาน + สรุปรายกลุ่มงาน + สถานะการบันทึก) */
export type DeptView = 'dept' | 'indicator' | 'hospital';
export const DEPT_VIEW_LABELS: Record<DeptView, string> = { dept: 'รายกลุ่มงาน', indicator: 'รายตัวชี้วัด', hospital: 'รายหน่วยบริการ' };

/** ช่องที่ค้นหาในแต่ละแถบ (23 พ.ย. 2569) — key = แถบ หรือ 'by-dept-kpi:<มุมมอง>' */
export const REPORT_SEARCH_FIELDS: Record<string, string[]> = {
  'by-indicator': ['kpi_indicators_name', 'main_indicator_name', 'dept_name'],
  'by-hospital': ['hosname', 'hospcode', 'distname', 'hostypename'],
  'by-district': ['distname', 'distid'],
  'by-year': ['year_bh'],
  'by-dept-kpi': ['dept_name'],   // ค้นจริงด้วย filterDeptKpiGroups (รวมชื่อตัวชี้วัด/หมวดหมู่หลัก)
  'by-dept-kpi:indicator': ['kpi_indicators_name', 'main_indicator_name', 'dept_name'],
  'by-dept-kpi:hospital': ['hosname', 'hospcode', 'distname', 'hostypename'],
};

export const REPORT_SEARCH_PLACEHOLDER: Record<string, string> = {
  'by-indicator': 'ค้นหาชื่อตัวชี้วัด / หมวดหมู่หลัก / กลุ่มงาน',
  'by-hospital': 'ค้นหาชื่อหรือรหัสหน่วยบริการ / อำเภอ',
  'by-district': 'ค้นหาชื่ออำเภอ',
  'by-year': 'ค้นหาปีงบประมาณ',
  'by-dept-kpi': 'ค้นหาชื่อกลุ่มงาน / ชื่อตัวชี้วัด / หมวดหมู่หลัก',
  'by-dept-kpi:indicator': 'ค้นหาชื่อตัวชี้วัด / หมวดหมู่หลัก / กลุ่มงาน',
  'by-dept-kpi:hospital': 'ค้นหาชื่อหรือรหัสหน่วยบริการ / อำเภอ / ประเภท',
};

const pctOf = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10000) / 100 : 0);

/** มุมมองรายตัวชี้วัด = ตัวชี้วัดของทุกกลุ่มงาน (ชุดเดียวกับรายกลุ่มงาน — ไม่เรียก API แยก) เรียง %บันทึกมาก → น้อย */
export function flattenDeptKpi(groups: any[]): any[] {
  const out: any[] = [];
  for (const g of groups || []) {
    for (const r of g.indicators || []) {
      const total = Number(r.hospital_count) || 0, rec = Number(r.recorded_hospitals) || 0;
      out.push({ ...r, dept_name: r.dept_name || g.dept_name, dept_id: r.dept_id ?? g.dept_id,
        missing_hospitals: Math.max(0, total - rec), recording_pct: pctOf(rec, total) });
    }
  }
  return out.sort((a, b) => b.recording_pct - a.recording_pct
    || String(a.main_indicator_name || '').localeCompare(String(b.main_indicator_name || ''), 'th')
    || String(a.kpi_indicators_name || '').localeCompare(String(b.kpi_indicators_name || ''), 'th'));
}

/** มุมมองรายหน่วยบริการ (จาก /report/by-hospital) — ตัวชี้วัดที่ต้องกรอก/บันทึกแล้ว/ค้าง เรียงค้างมากสุดก่อน */
export function hospitalRecordingRows(rows: any[]): any[] {
  return (rows || []).map(r => {
    const total = Number(r.indicator_count) || 0, rec = Number(r.recorded_indicators) || 0;
    return { ...r, total_indicators: total, recorded_indicators: rec, missing_indicators: Math.max(0, total - rec), recording_pct: pctOf(rec, total) };
  }).sort((a, b) => a.recording_pct - b.recording_pct || String(a.hospcode).localeCompare(String(b.hospcode)));
}

/** นับรายการตามสถานะการบันทึก — ครบ 100% / บางส่วน / ยังไม่บันทึก + ร้อยละรวม (บันทึกรวม ÷ ต้องกรอกรวม) */
export function recordingCounts(rows: any[], totalKey: string, recKey: string) {
  let full = 0, partial = 0, none = 0, total = 0, rec = 0;
  for (const r of rows || []) {
    const t = Number(r[totalKey]) || 0, n = Number(r[recKey]) || 0;
    if (t <= 0) continue;
    total += t; rec += n;
    if (n >= t) full++; else if (n > 0) partial++; else none++;
  }
  return { count: full + partial + none, full, partial, none, total, recorded: rec, pct: pctOf(rec, total) };
}

/** ค้นหาในแถบสรุปข้อมูลตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569) — ทุกคำต้องพบในชื่อกลุ่มงาน + ชื่อตัวชี้วัด/หมวดหมู่หลัก/table_process
 *  ชื่อกลุ่มงานตรงทุกคำ = คงตัวชี้วัดทั้งหมด | ไม่งั้นคงเฉพาะตัวชี้วัดที่ตรง (กลุ่มงานที่ไม่เหลือตัวชี้วัด = ตัดออก) — ไม่มีคำค้น = คืน array เดิม */
export function filterDeptKpiGroups(groups: any[], q: string): any[] {
  const words = String(q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length || !Array.isArray(groups)) return groups || [];
  const out: any[] = [];
  for (const g of groups) {
    const dept = String(g?.dept_name || '').toLowerCase();
    if (words.every(w => dept.includes(w))) { out.push(g); continue; }
    const inds = (g?.indicators || []).filter((r: any) => {
      const hay = [dept, r?.kpi_indicators_name, r?.main_indicator_name].map(v => String(v ?? '')).join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    });
    if (inds.length) out.push({ ...g, indicators: inds, _filtered: true });
  }
  return out;
}

/** แถวสำหรับไฟล์ Excel ของแถบสรุปข้อมูลตัวชี้วัดของกลุ่มงาน — 1 แถว = 1 ตัวชี้วัด (มีคอลัมน์สรุปของกลุ่มงาน) */
export function deptKpiExcelRows(groups: any[]): any[] {
  const rows: any[] = [];
  for (const g of groups || []) {
    const onOff = {
      'ตัวชี้วัดเปิดการบันทึก': g.ind_active ?? '',
      'ตัวชี้วัดปิดการบันทึก': g.ind_inactive ?? '',
    };
    // กลุ่มงานที่ไม่มีตัวชี้วัดให้กรอก = 1 แถวพร้อมหมายเหตุ (29 พ.ย. 2569 — แสดงทุกกลุ่มงาน)
    if (!(g.indicators || []).length) {
      rows.push({ กลุ่มงาน: g.dept_name, 'ร้อยละการบันทึกของกลุ่มงาน': '', ...onOff, หมายเหตุ: deptEmptyReason(g) });
      continue;
    }
    for (const r of g.indicators || []) {
      rows.push({
        กลุ่มงาน: g.dept_name,
        'ร้อยละการบันทึกของกลุ่มงาน': g.recording_pct,
        ...onOff,
        indicator_id: r.indicator_id,
        kpi_indicators_name: r.kpi_indicators_name,
        หมวดหมู่หลัก: r.main_indicator_name || '',
        'วิธีนับเป้าหมาย/ผลงาน': r.target_mode === 'units' ? 'จำนวนหน่วยบริการ (ตัวชี้วัดร้อยละ)' : 'ผลรวม',
        เป้าหมายรวม: r.target_value,
        ผลงานรวม: r.total_actual,
        'หน่วยบริการที่ต้องกรอก': r.hospital_count,
        'หน่วยบริการที่บันทึกแล้ว': r.recorded_hospitals,
        'ร้อยละ (ผลงาน ÷ เป้าหมาย)': r.achievement_pct,
      });
    }
  }
  return rows;
}

/** Excel มุมมองรายตัวชี้วัด (แถบกลุ่มงานและสถานะการบันทึก) */
export function deptIndicatorExcelRows(rows: any[]): any[] {
  return (rows || []).map(r => ({
    กลุ่มงาน: r.dept_name || '', หมวดหมู่หลัก: r.main_indicator_name || '',
    indicator_id: r.indicator_id, kpi_indicators_name: r.kpi_indicators_name,
    'วิธีนับเป้าหมาย/ผลงาน': r.target_mode === 'units' ? 'จำนวนหน่วยบริการ (ตัวชี้วัดร้อยละ)' : 'ผลรวม',
    เป้าหมายรวม: r.target_value, ผลงานรวม: r.total_actual, 'ร้อยละ (ผลงาน ÷ เป้าหมาย)': r.achievement_pct,
    'หน่วยบริการที่ต้องกรอก': r.hospital_count, 'หน่วยบริการที่บันทึกแล้ว': r.recorded_hospitals,
    'หน่วยบริการที่ยังไม่บันทึก': r.missing_hospitals, 'ร้อยละการบันทึก': r.recording_pct,
  }));
}

/** Excel มุมมองรายหน่วยบริการ (แถบกลุ่มงานและสถานะการบันทึก) */
export function deptHospitalExcelRows(rows: any[]): any[] {
  return (rows || []).map(r => ({
    รหัสหน่วยบริการ: r.hospcode, หน่วยบริการ: r.hosname || '', อำเภอ: r.distname || '', ประเภท: r.hostypename || '',
    'ตัวชี้วัดที่ต้องกรอก': r.total_indicators, 'บันทึกแล้ว': r.recorded_indicators, 'ค้างบันทึก': r.missing_indicators,
    'ร้อยละการบันทึก': r.recording_pct,
  }));
}

/** กรองแถวรายงานด้วยคำค้น — ทุกคำ (คั่นด้วยช่องว่าง) ต้องพบในช่องของแถบนั้น ไม่สนตัวพิมพ์ — ไม่มีคำค้น = คืน array เดิม */
export function filterReportRows(rows: any[], key: string, q: string): any[] {
  const words = String(q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length || !Array.isArray(rows)) return rows || [];
  const fields = REPORT_SEARCH_FIELDS[key] || [];
  return rows.filter(r => {
    const hay = fields.map(f => (r && r[f] != null ? String(r[f]) : '')).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  });
}

@Component({
  selector: 'app-report',
  standalone: true,
  imports: [IndicatorBadgesComponent, CommonModule, RouterModule, NgApexchartsModule, FormsModule, SkeletonTableComponent, CriteriaTextPipe, FormulaBadgeComponent, ZoneBadgeComponent, AiSummaryPanelComponent, RecordingSummaryViewComponent],
  templateUrl: './report.html',
  styleUrl: './report.css'
})
export class ReportComponent implements OnInit {
  private authService = inject(AuthService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private toast = inject(ToastService);
  private indicatorMeta = inject(IndicatorMetaService);   // table_process ในไฟล์ Excel

  isLoading: boolean = false;

  // Report Tab
  activeTab: string = 'by-indicator';

  /** แถบสรุปการบันทึกผลงาน (22 ธ.ค. 2569) — คอมโพเนนต์แยก โหลดข้อมูลเองเมื่อ recParams เปลี่ยน (ตั้งใน loadReport เท่านั้น) */
  @ViewChild('recSummary') recSummary?: RecordingSummaryViewComponent;
  recParams: any = {};

  // Filters
  selectedYear: string = '';
  selectedDeptId: string = '';
  selectedZone: string = '';
  selectedDistId: string = '';
  zoneLabel = zoneLabel;
  get zoneList(): string[] { return zoneOptions(this.districts); }
  /** อำเภอในตัวกรอง — เฉพาะอำเภอในโซนที่เลือก */
  get zoneDistricts(): any[] { return this.districts.filter((d: any) => inZone(d, this.selectedZone)); }
  onZoneChange() {
    if (this.selectedDistId && !this.zoneDistricts.some((d: any) => d.distid === this.selectedDistId)) this.selectedDistId = '';
    this.onFilterChange();
  }
  selectedHosType: string = '';
  /** ประเภทตัวชี้วัด r9/moph/ssj/rmw/other/none (20 พ.ย. 2569) */
  selectedItype: string = '';
  readonly itypes = ITYPES;
  filterYears: string[] = [];
  departments: any[] = [];
  districts: any[] = [];
  hosTypes: any[] = [];

  // Report Data
  reportData: any[] = [];
  /** แถวที่แสดงในตาราง (กรองด้วยคำค้นของแถบ) — คำนวณใน applySearch() ไม่ใช่ getter */
  viewData: any[] = [];
  /** คำค้นแยกตามแถบ (สลับแถบแล้วกลับมา คำค้นเดิมยังอยู่) */
  searchByTab: Record<string, string> = {};
  get searchKey(): string { return this.activeTab === 'by-dept-kpi' && this.deptView !== 'dept' ? 'by-dept-kpi:' + this.deptView : this.activeTab; }
  get searchQuery(): string { return this.searchByTab[this.searchKey] || ''; }
  get searchPlaceholder(): string { return REPORT_SEARCH_PLACEHOLDER[this.searchKey] || 'ค้นหา'; }
  onSearchChange(q: string) {
    this.searchByTab[this.searchKey] = q || '';
    this.applySearch();
  }
  applySearch() {
    this.viewData = filterReportRows(this.reportData, this.searchKey, this.searchQuery);
    this.deptKpiViewData = filterDeptKpiGroups(this.deptKpiData, this.searchByTab['by-dept-kpi'] || '');
    this.deptIndViewData = filterReportRows(this.deptIndRows, 'by-dept-kpi:indicator', this.searchByTab['by-dept-kpi:indicator'] || '');
    this.deptHosViewData = filterReportRows(this.deptHosRows, 'by-dept-kpi:hospital', this.searchByTab['by-dept-kpi:hospital'] || '');
  }

  // === กลุ่มงานและสถานะการบันทึก (29 พ.ย. 2569 — รวม 3 แถบเดิม) — มุมมองรายกลุ่มงาน / รายตัวชี้วัด / รายหน่วยบริการ ===
  deptView: DeptView = 'dept';
  readonly deptViewLabels = DEPT_VIEW_LABELS;
  readonly deptViews: DeptView[] = ['dept', 'indicator', 'hospital'];
  deptIndRows: any[] = [];
  deptIndViewData: any[] = [];
  deptHosRows: any[] = [];
  deptHosViewData: any[] = [];
  deptHosLoading = false;
  /** คีย์ตัวกรองของข้อมูลรายหน่วยบริการที่โหลดแล้ว (โหลดเมื่อเปิดมุมมองนี้ — ตัวกรองเปลี่ยน = โหลดใหม่) */
  private deptHosKey = '';
  indStats = recordingCounts([], 'hospital_count', 'recorded_hospitals');
  hosStats = recordingCounts([], 'total_indicators', 'recorded_indicators');
  switchDeptView(v: DeptView) {
    this.deptView = v;
    this.selectedIndForHospDrilldown = null;
    this.hospDrilldownData = [];
    if (v === 'hospital') this.loadDeptHospitals(this.currentParams());
    this.refreshAiParams();
    this.applySearch();
  }
  private loadDeptHospitals(params: any) {
    if (!params.year_bh) { this.deptHosRows = []; this.hosStats = recordingCounts([], 'total_indicators', 'recorded_indicators'); this.applySearch(); return; }
    const key = JSON.stringify(params);
    if (key === this.deptHosKey && !this.deptHosLoading) return;
    this.deptHosKey = key;
    this.deptHosLoading = true;
    this.authService.getReportByHospital(params).subscribe({
      next: (res: any) => {
        if (key !== this.deptHosKey) return;   // ตัวกรองเปลี่ยนระหว่างโหลด
        this.deptHosLoading = false;
        this.deptHosRows = res?.success ? hospitalRecordingRows(res.data || []) : [];
        this.hosStats = recordingCounts(this.deptHosRows, 'total_indicators', 'recorded_indicators');
        this.applySearch();
        this.cdr.detectChanges();
      },
      error: () => { this.deptHosLoading = false; this.deptHosKey = ''; this.cdr.detectChanges(); }
    });
  }

  // === สรุปข้อมูลตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569) — ทุก role ตามขอบเขตเดียวกับแถบรายข้อตัวชี้วัด ===
  deptKpiData: any[] = [];
  deptKpiViewData: any[] = [];
  deptKpiSummary: any = { total_depts: 0, total_indicators: 0, total_pairs: 0, recorded_pairs: 0, recording_pct: 0, depts_ge_80: 0, depts_lt_50: 0 };
  /** กลุ่มงานที่ขยายดูรายตัวชี้วัด (key = deptKpiKey) */
  deptKpiOpen = new Set<string>();
  /** หมายเหตุใต้ชื่อกลุ่มงาน — จำนวนตัวชี้วัดเปิด/ปิดการบันทึก (29 พ.ย. 2569) */
  deptNote(g: any): string { return deptIndicatorNote(g); }
  deptEmpty(g: any): string { return deptEmptyReason(g); }
  deptKpiKey(g: any): string { return g?.dept_id != null ? 'd' + g.dept_id : 'n:' + (g?.dept_name || ''); }
  isDeptKpiOpen(g: any): boolean { return this.deptKpiOpen.has(this.deptKpiKey(g)) || (!!this.searchByTab['by-dept-kpi'] && !!g?._filtered); }
  toggleDeptKpi(g: any) {
    const k = this.deptKpiKey(g);
    if (this.deptKpiOpen.has(k)) this.deptKpiOpen.delete(k); else this.deptKpiOpen.add(k);
  }
  expandAllDeptKpi(open: boolean) {
    this.deptKpiOpen = new Set(open ? this.deptKpiViewData.map(g => this.deptKpiKey(g)) : []);
  }
  pctTone(p: number): string { return p >= 80 ? 'emerald' : p >= 50 ? 'amber' : 'rose'; }

  // AI วิเคราะห์และสรุปรายแถบ (15 พ.ย. 2569) — object ใหม่ทุกครั้งที่โหลดรายงาน (แถบ/มุมมอง/ตัวกรองเปลี่ยน → แผงล้างสรุปเดิม)
  aiTabParams: any = {};
  aiTabHeading = '';

  // Summary Stats
  summaryStats = {
    totalIndicators: 0,
    totalHospitals: 0,
    avgAchievement: 0,
    totalTarget: 0,
    totalActual: 0
  };

  // === รายชื่อหน่วยบริการที่บันทึกแล้ว/ยังไม่บันทึกของตัวชี้วัด (คลิกจำนวนในแถวตัวชี้วัด) ===
  selectedIndForHospDrilldown: { ind: any, filter: 'recorded' | 'missing' } | null = null;
  hospDrilldownData: any[] = [];
  hospDrilldownLoading: boolean = false;
  isHospOpen(ind: any, filter?: 'recorded' | 'missing'): boolean {
    const s = this.selectedIndForHospDrilldown;
    return !!s && s.ind?.indicator_id === ind?.indicator_id && (!filter || s.filter === filter);
  }

  // Drill-down: ตัวชี้วัดที่ค้างบันทึกของหน่วยบริการที่เลือก
  drilldownHospcode: string = '';
  drilldownHosname: string = '';
  drilldownLoading: boolean = false;
  drilldownData: any[] = [];
  showDrilldown: boolean = false;

  openDrilldown(item: any) {
    this.drilldownHospcode = item.hospcode;
    this.drilldownHosname = item.hosname || item.hospcode;
    this.drilldownData = [];
    this.drilldownLoading = true;
    this.showDrilldown = true;
    const params: any = { year_bh: this.selectedYear };
    if (this.selectedDeptId) params.dept_id = this.selectedDeptId;
    if (this.selectedItype) params.itype = this.selectedItype;
    this.authService.getReportRecordingMissingByHospital(item.hospcode, params).subscribe({
      next: (res: any) => {
        this.drilldownLoading = false;
        if (res.success) this.drilldownData = res.data || [];
        this.cdr.detectChanges();
      },
      error: () => { this.drilldownLoading = false; this.cdr.detectChanges(); }
    });
  }

  closeDrilldown() {
    this.showDrilldown = false;
    this.drilldownData = [];
    this.drilldownHospcode = '';
    this.drilldownHosname = '';
  }

  // Charts
  public barChartOptions: Partial<ApexOptions> | any = {
    series: [], chart: { type: 'bar', height: 400, fontFamily: 'Sarabun, sans-serif' }
  };
  public pieChartOptions: Partial<ApexOptions> | any = {
    series: [], chart: { type: 'pie', height: 350, fontFamily: 'Sarabun, sans-serif' }
  };

  ngOnInit() {
    this.loadFilters();
  }

  loadFilters() {
    this.authService.getDepartments().subscribe({
      next: (res) => { if (res.success) { this.departments = res.data; this.cdr.detectChanges(); } }
    });
    this.authService.getDistricts().subscribe({
      next: (res) => { if (res.success) { this.districts = res.data; this.cdr.detectChanges(); } }
    });
    this.authService.getHosTypes().subscribe({
      next: (res: any) => { if (res.success) { this.hosTypes = res.data; this.cdr.detectChanges(); } }
    });
    // Get available years from kpi_results
    this.authService.getKpiSummary({}).subscribe({
      next: (res) => {
        if (res.success) {
          this.filterYears = [...new Set(res.data.map((item: any) => String(item.year_bh)))].sort().reverse() as string[];
          this.setDefaultYear();
          this.loadReport();
        }
      }
    });
  }

  setDefaultYear() {
    // ลำดับการเลือก: ปีงบประมาณปัจจุบัน (คำนวณจากวันที่จริง ต.ค.-ก.ย.) -> ปีล่าสุดที่มีข้อมูล
    // เดิม hardcode '2569' ตรงๆ ทำให้ค้างที่ปีเดิมตลอดไปไม่ขยับตามปีงบจริง — ห้าม hardcode ปีซ้ำอีก
    const currentYear = String(getCurrentFiscalYear());
    if (this.filterYears.includes(currentYear)) {
      this.selectedYear = currentYear;
    } else if (this.filterYears.length > 0) {
      this.selectedYear = this.filterYears[0];
    }
  }

  switchTab(tab: string) {
    this.activeTab = tab;
    this.selectedIndForHospDrilldown = null;
    this.hospDrilldownData = [];
    this.loadReport();
  }

  /** รายชื่อหน่วยบริการที่บันทึกแล้ว / ยังไม่บันทึกของตัวชี้วัด — กดซ้ำ = ปิด */
  openHospDrilldown(ind: any, filter: 'recorded' | 'missing') {
    if (this.isHospOpen(ind, filter)) {
      this.selectedIndForHospDrilldown = null;
      this.hospDrilldownData = [];
      return;
    }
    this.selectedIndForHospDrilldown = { ind, filter };
    this.hospDrilldownData = [];
    this.hospDrilldownLoading = true;
    const params: any = { year_bh: this.selectedYear, indicator_id: ind.indicator_id, filter };
    if (this.selectedHosType) params.hostype = this.selectedHosType;
    if (this.selectedDistId) params.distid = this.selectedDistId;
    if (this.selectedZone) params.zone = this.selectedZone;
    this.authService.getReportByDeptSummaryHospitals(params).subscribe({
      next: (res: any) => {
        this.hospDrilldownLoading = false;
        if (res.success) this.hospDrilldownData = res.data || [];
        this.cdr.detectChanges();
      },
      error: () => { this.hospDrilldownLoading = false; this.cdr.detectChanges(); }
    });
  }

  /** ตัวกรองปัจจุบัน (ส่งให้ทุกเส้นทางรายงาน) */
  private currentParams(): any {
    const params: any = {};
    if (this.selectedYear) params.year_bh = this.selectedYear;
    if (this.selectedDeptId) params.dept_id = this.selectedDeptId;
    if (this.selectedDistId) params.distid = this.selectedDistId;
    if (this.selectedHosType) params.hostype = this.selectedHosType;
    if (this.selectedItype) params.itype = this.selectedItype;
    if (this.selectedZone) params.zone = this.selectedZone;
    return params;
  }

  /** แผง AI: แถบกลุ่มงานและสถานะการบันทึก ใช้สรุปรายกลุ่มงาน (ข้อมูลชุดเดียวกันทุกมุมมอง) */
  private refreshAiParams() {
    this.aiTabParams = { ...this.currentParams(), tab: this.activeTab };
    this.aiTabHeading = 'AI วิเคราะห์และสรุป — ' + (REPORT_TAB_LABELS[this.activeTab] || '');
  }

  onFilterChange() {
    this.loadReport();
  }

  clearFilters() {
    this.selectedYear = this.filterYears.length > 0 ? this.filterYears[0] : '';
    this.selectedDeptId = '';
    this.selectedHosType = '';
    this.selectedItype = '';
    this.selectedZone = '';
    this.selectedDistId = '';
    this.loadReport();
  }

  loadReport() {
    if (this.activeTab === 'recording-summary') {
      this.isLoading = false;
      this.indicatorMeta.setYear(this.selectedYear);
      this.recParams = this.currentParams();
      this.cdr.detectChanges();
      return;
    }
    this.isLoading = true;
    const params = this.currentParams();
    this.indicatorMeta.setYear((params as any).year_bh);   // ป้ายคุณสมบัติตัวชี้วัด = ค่าของปีงบที่แสดง (ตัวชี้วัดรายปีงบ 30 พ.ย. 2569)
    this.refreshAiParams();

    let observable;
    switch (this.activeTab) {
      case 'by-indicator': observable = this.authService.getReportByIndicator(params); break;
      case 'by-hospital': observable = this.authService.getReportByHospital(params); break;
      case 'by-district': observable = this.authService.getReportByDistrict(params); break;
      case 'by-year': observable = this.authService.getReportByYear(params); break;
      case 'by-dept-kpi':
        if (!this.selectedYear) {
          this.isLoading = false;
          this.deptKpiData = [];
          this.deptIndRows = [];
          this.deptHosRows = [];
          this.deptHosKey = '';
          this.indStats = recordingCounts([], 'hospital_count', 'recorded_hospitals');
          this.hosStats = recordingCounts([], 'total_indicators', 'recorded_indicators');
          this.deptKpiSummary = { total_depts: 0, total_indicators: 0, total_pairs: 0, recorded_pairs: 0, recording_pct: 0, depts_ge_80: 0, depts_lt_50: 0 };
          this.applySearch();
          this.cdr.detectChanges();
          return;
        }
        if (this.deptView === 'hospital') this.loadDeptHospitals(params);
        else this.deptHosKey = '';   // ตัวกรองเปลี่ยน — เปิดมุมมองรายหน่วยบริการครั้งถัดไปโหลดใหม่
        observable = this.authService.getReportByDeptKpi(params);
        break;
      default: observable = this.authService.getReportByIndicator(params);
    }

    observable.subscribe({
      next: (res: any) => {
        this.isLoading = false;
        if (res.success) {
          this.reportData = res.data || [];
          if (this.activeTab === 'by-dept-kpi') {
            this.deptKpiSummary = res.summary || this.deptKpiSummary;
            this.deptKpiData = (res.data || []).map((g: any) => ({
              ...g,
              recording_pct: Number(g.recording_pct) || 0,
              indicators: (g.indicators || []).map((r: any) => ({
                ...r,
                _target_display: r.target_value === null || r.target_value === undefined ? '' : String(Number.isInteger(Number(r.target_value)) ? Number(r.target_value) : Number(r.target_value).toFixed(2)),
                total_actual: parseFloat(r.total_actual) || 0,
                achievement_pct: Number(r.achievement_pct) || 0,
                target_value: Number(r.target_value) || 0,
                hospital_count: Number(r.hospital_count) || 0,
                recorded_hospitals: Number(r.recorded_hospitals) || 0,
              })),
            }));
            this.deptKpiOpen = new Set();
            this.deptIndRows = flattenDeptKpi(this.deptKpiData);
            this.indStats = recordingCounts(this.deptIndRows, 'hospital_count', 'recorded_hospitals');
            this.selectedIndForHospDrilldown = null;
            this.hospDrilldownData = [];
            this.applySearch();
            this.cdr.detectChanges();
            return;
          }
          // แปลงค่าให้ปลอดภัย (รองรับข้อความ)
          // _display field: int → ไม่มีทศนิยม / float → ปัด 2 ตำแหน่ง (กันค่ายาว เช่น 77.77777778)
          const formatDisplay = (v: any): string => {
            if (v === null || v === undefined || v === '') return '';
            const n = parseFloat(v);
            if (isNaN(n)) return String(v);
            return Number.isInteger(n) ? String(n) : n.toFixed(2);
          };
          const numMonths = ['oct', 'nov', 'dece', 'jan', 'feb', 'mar', 'apr', 'may_val', 'jun', 'jul', 'aug', 'sep'];
          this.reportData.forEach((item: any) => {
            item._target_display = formatDisplay(item.target_value);
            item.target_value = parseFloat(item.target_value) || 0;
            item.total_actual = parseFloat(item.total_actual) || parseFloat(item.last_actual) || 0;
            numMonths.forEach(m => {
              item['_' + m + '_display'] = formatDisplay(item[m]);
              item[m] = parseFloat(item[m]) || 0;
            });
          });
          this.calculateSummary();
          this.updateChart();
          this.applySearch();
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.isLoading = false;
        console.error('Report error:', err);
        this.cdr.detectChanges();
      }
    });
  }

  calculateSummary() {
    // ยอดรวมทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มี) — ร้อยละ = ผลงานรวม ÷ เป้าหมายรวม × 100 ทุกแถบ (28 พ.ย. 2569)
    const sum = (k: string) => this.reportData.reduce((s, d) => s + (Number(d[k]) || 0), 0);
    if (this.activeTab === 'by-indicator') {
      this.summaryStats.totalIndicators = this.reportData.length;
      this.summaryStats.totalHospitals = Math.max(0, ...this.reportData.map(d => Number(d.hospital_count) || 0));
      this.summaryStats.totalTarget = sum('target_value');
    } else if (this.activeTab === 'by-hospital') {
      this.summaryStats.totalHospitals = this.reportData.length;
      this.summaryStats.totalIndicators = Math.max(0, ...this.reportData.map(d => Number(d.indicator_count) || 0));
      this.summaryStats.totalTarget = sum('total_target');
    } else {
      this.summaryStats.totalHospitals = this.activeTab === 'by-district' ? sum('hospital_count') : Math.max(0, ...this.reportData.map(d => Number(d.hospital_count) || 0));
      this.summaryStats.totalIndicators = Math.max(0, ...this.reportData.map(d => Number(d.indicator_count) || 0));
      this.summaryStats.totalTarget = sum('total_target');
    }
    this.summaryStats.totalActual = sum('total_actual');
    this.summaryStats.avgAchievement = this.summaryStats.totalTarget > 0
      ? Math.round((this.summaryStats.totalActual / this.summaryStats.totalTarget) * 10000) / 100 : 0;
  }


  updateChart() {
    switch (this.activeTab) {
      case 'by-indicator': {
        const data = this.reportData.slice(0, 20);
        const labels = data.map(d => (d.kpi_indicators_name || '').substring(0, 35));
        this.barChartOptions = {
          series: [
            { name: 'เป้าหมาย', data: data.map(d => Number(d.target_value) || 0) },
            { name: 'ผลงานรวม', data: data.map(d => Number(d.total_actual) || 0) }
          ],
          chart: { type: 'bar', height: 450, fontFamily: 'Sarabun, sans-serif' },
          plotOptions: { bar: { horizontal: false, columnWidth: '55%', borderRadius: 4 } },
          dataLabels: { enabled: false },
          stroke: { show: true, width: 2, colors: ['transparent'] },
          xaxis: { categories: labels, labels: { rotate: -45, style: { fontSize: '10px' } } },
          yaxis: { title: { text: 'คะแนน' }, labels: { formatter: (v: number) => v.toFixed(2) } },
          colors: ['#fbbf24', '#10b981'],
          title: { text: 'เปรียบเทียบ เป้าหมาย VS ผลงาน (รายตัวชี้วัด)', align: 'left' },
          tooltip: { y: { formatter: (v: any) => Number(v).toFixed(2) + ' คะแนน' } }
        };
        break;
      }
      case 'by-hospital': {
        const data = this.reportData.slice(0, 25);
        this.barChartOptions = {
          series: [{ name: 'ร้อยละ', data: data.map(d => Number(d.achievement_pct) || 0) }],
          chart: { type: 'bar', height: Math.max(400, data.length * 28), fontFamily: 'Sarabun, sans-serif' },
          plotOptions: { bar: { horizontal: true, barHeight: '70%', borderRadius: 4 } },
          dataLabels: { enabled: true, formatter: (v: any) => v.toFixed(2) + '%' },
          xaxis: { title: { text: 'ร้อยละ (ผลงาน ÷ เป้าหมาย)' } },
          yaxis: { labels: { style: { fontSize: '11px' } } },
          colors: ['#10b981'],
          title: { text: 'ร้อยละผลงาน (ผลงานรวม ÷ เป้าหมายรวม) แยกรายหน่วยบริการ', align: 'left' },
          labels: data.map(d => (d.hosname || d.hospcode || '').substring(0, 30))
        };
        break;
      }
      case 'by-district': {
        const labels = this.reportData.map(d => d.distname || d.distid || '');
        const values = this.reportData.map(d => Number(d.achievement_pct) || 0);
        const actuals = this.reportData.map(d => Number(d.total_actual) || 0);
        this.barChartOptions = {
          series: [{ name: 'ร้อยละ', data: values }],
          chart: { type: 'bar', height: 400, fontFamily: 'Sarabun, sans-serif' },
          plotOptions: { bar: { columnWidth: '60%', borderRadius: 4 } },
          dataLabels: { enabled: true, formatter: (v: any) => v.toFixed(2) + '%' },
          xaxis: { categories: labels, labels: { rotate: -45, style: { fontSize: '10px' } } },
          yaxis: { title: { text: 'ร้อยละ (ผลงาน ÷ เป้าหมาย)' } },
          colors: ['#3b82f6'],
          title: { text: 'ร้อยละผลงาน (ผลงานรวม ÷ เป้าหมายรวม) แยกรายอำเภอ', align: 'left' }
        };
        this.pieChartOptions = {
          series: actuals,
          chart: { type: 'pie', height: 380, fontFamily: 'Sarabun, sans-serif' },
          labels: labels,
          title: { text: 'สัดส่วนผลงานรวมแยกรายอำเภอ', align: 'left' },
          tooltip: { y: { formatter: (v: any) => Number(v).toFixed(2) } },
          dataLabels: { formatter: (v: any) => v.toFixed(1) + '%' },
          responsive: [{ breakpoint: 480, options: { chart: { width: 280 }, legend: { position: 'bottom' } } }]
        };
        break;
      }
      case 'by-year': {
        const labels = this.reportData.map(d => 'ปี ' + d.year_bh);
        this.barChartOptions = {
          series: [
            { name: 'เป้าหมายรวม', data: this.reportData.map(d => Number(d.total_target) || 0) },
            { name: 'ผลงานรวม', data: this.reportData.map(d => Number(d.total_actual) || 0) }
          ],
          chart: { type: 'bar', height: 400, fontFamily: 'Sarabun, sans-serif' },
          plotOptions: { bar: { columnWidth: '50%', borderRadius: 4 } },
          dataLabels: { enabled: true, formatter: (v: any) => Number(v).toFixed(2) },
          xaxis: { categories: labels },
          yaxis: { title: { text: 'คะแนน' }, labels: { formatter: (v: number) => v.toFixed(2) } },
          colors: ['#fbbf24', '#10b981'],
          title: { text: 'เปรียบเทียบ เป้าหมาย VS ผลงาน (รายปีงบประมาณ)', align: 'left' },
          tooltip: { y: { formatter: (v: any) => Number(v).toFixed(2) + ' คะแนน' } }
        };
        break;
      }
    }
  }

  exportExcel() {
    if (this.activeTab === 'recording-summary') { this.recSummary?.exportExcel(); return; }
    import('xlsx').then(XLSX => {
      const tabNames: any = {
        'by-indicator': 'รายข้อตัวชี้วัด',
        'by-hospital': 'รายหน่วยบริการ',
        'by-district': 'รายอำเภอ',
        'by-year': 'รายปีงบประมาณ',
      };
      // ส่งออกตามที่แสดงในตาราง (มีคำค้น = เฉพาะแถวที่ตรง)
      // + คอลัมน์ table_process ต่อจากชื่อตัวชี้วัด (26 พ.ย. 2569)
      const byId = this.indicatorMeta.meta$.value?.byId;
      const isDept = this.activeTab === 'by-dept-kpi';
      const src = !isDept ? this.viewData
        : this.deptView === 'indicator' ? deptIndicatorExcelRows(this.deptIndViewData)
        : this.deptView === 'hospital' ? deptHospitalExcelRows(this.deptHosViewData)
        : deptKpiExcelRows(this.deptKpiViewData);
      const sheet = isDept ? 'กลุ่มงาน-' + DEPT_VIEW_LABELS[this.deptView] : (tabNames[this.activeTab] || 'Report');
      const exportData = withTableProcess(src, id => byId?.get(id));
      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
      XLSX.writeFile(wb, `KPI_Report_${sheet}_${this.selectedYear || 'all'}.xlsx`);
    });
  }

  printReport() {
    window.print();
  }
}
