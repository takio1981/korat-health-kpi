// แถบ "สรุปการบันทึกผลงาน" ในหน้ารายงานสรุปผล (22 ธ.ค. 2569 — ผู้ใช้สั่ง)
// สรุปรายกลุ่มงาน + รายตัวชี้วัด เลือกช่วงได้: ทั้งปีงบ / เดือนของผลงาน / เดือนปฏิทินที่บันทึก / ช่วงวันที่บันทึก
// ข้อมูลคำนวณที่ server (api/services/recording-summary.js) ตามขอบเขตผู้เรียก — ตัวกรองปีงบ/กลุ่มงาน/โซน/อำเภอ/ประเภท มาจากหน้ารายงาน (params)
import { Component, Input, OnChanges, SimpleChanges, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import { ZoneBadgeComponent } from '../shared/zone-badge';
import { FormulaBadgeComponent } from '../shared/formula-badge';
import { IndicatorBadgesComponent } from '../shared/indicator-badges';
import { deptIndicatorNote, deptEmptyReason } from '../shared/dept-note';

export type RecPeriod = 'year' | 'perf_month' | 'rec_month' | 'rec_date';
export type RecView = 'dept' | 'indicator';
export const REC_PERIOD_LABELS: Record<RecPeriod, string> = {
  year: 'ทั้งปีงบประมาณ', perf_month: 'เดือนของผลงาน', rec_month: 'เดือนที่บันทึก', rec_date: 'ช่วงวันที่บันทึก',
};
export const REC_MONTHS: { value: number; label: string }[] = [
  { value: 10, label: 'ต.ค.' }, { value: 11, label: 'พ.ย.' }, { value: 12, label: 'ธ.ค.' }, { value: 1, label: 'ม.ค.' },
  { value: 2, label: 'ก.พ.' }, { value: 3, label: 'มี.ค.' }, { value: 4, label: 'เม.ย.' }, { value: 5, label: 'พ.ค.' },
  { value: 6, label: 'มิ.ย.' }, { value: 7, label: 'ก.ค.' }, { value: 8, label: 'ส.ค.' }, { value: 9, label: 'ก.ย.' },
];
const TH_MONTH = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export interface RecPeriodState { period: RecPeriod; monthBh: number; recMonth: string; dateFrom: string; dateTo: string; }

const pad = (n: number) => String(n).padStart(2, '0');
/** วันที่ตามเวลาไทย 'YYYY-MM-DD' (ไม่ขึ้นกับ timezone ของเครื่อง) */
export function thaiToday(now: Date = new Date()): string {
  const t = new Date(now.getTime() + 7 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
export function addDays(dateKey: string, n: number): string {
  const d = new Date(dateKey + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** ค่าตั้งต้นของช่วง: เดือนผลงาน = เดือนก่อนหน้า (เดือนที่ควรรายงานล่าสุด), เดือนที่บันทึก = เดือนนี้, ช่วงวันที่ = วันนี้ */
export function defaultPeriodState(now: Date = new Date()): RecPeriodState {
  const today = thaiToday(now);
  const m = Number(today.slice(5, 7));
  return { period: 'year', monthBh: m === 1 ? 12 : m - 1, recMonth: today.slice(0, 7), dateFrom: today, dateTo: today };
}

/** พารามิเตอร์ช่วงที่ส่งให้ server (ฟังก์ชันล้วน) */
export function periodParams(s: RecPeriodState): Record<string, string> {
  if (s.period === 'perf_month') return { period: s.period, month_bh: String(s.monthBh) };
  if (s.period === 'rec_month') return { period: s.period, rec_month: s.recMonth };
  if (s.period === 'rec_date') return { period: s.period, date_from: s.dateFrom, date_to: s.dateTo };
  return { period: 'year' };
}

/** ช่วงที่เลือกยังไม่ครบ/ผิด → ข้อความ (ไม่เรียก server) */
export function periodError(s: RecPeriodState): string {
  if (s.period === 'rec_month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(s.recMonth || '')) return 'กรุณาเลือกเดือนที่บันทึก';
  if (s.period === 'rec_date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.dateFrom || '') || !/^\d{4}-\d{2}-\d{2}$/.test(s.dateTo || '')) return 'กรุณาเลือกช่วงวันที่บันทึก';
    if (s.dateFrom > s.dateTo) return 'วันที่เริ่มต้องไม่หลังวันที่สิ้นสุด';
  }
  return '';
}

/** 'YYYY-MM-DD HH:mm:ss' → '22 ธ.ค. 2569 10:40' */
export function thaiDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${TH_MONTH[Number(m[2])]} ${Number(m[1]) + 543}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

/** ค้นหาในตาราง (ทุกคำต้องพบ) — แถวกลุ่มงาน: ชื่อกลุ่มงาน, แถวตัวชี้วัด: ชื่อตัวชี้วัด/หมวดหมู่หลัก/กลุ่มงาน */
export function filterRecRows(rows: any[], q: string): any[] {
  const words = (q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows || [];
  return (rows || []).filter(r => {
    const text = [r.gname, r.dept_name, r.main_indicator_name].filter(Boolean).join(' ').toLowerCase();
    return words.every(w => text.includes(w));
  });
}

const recordersText = (r: any) => (r.recorders || []).map((x: any) => `${x.name} (${x.cells})`).join(', ');

/** แถว Excel ตามมุมมอง (ฟังก์ชันล้วน) — dateMode = มีคอลัมน์เหตุการณ์ในช่วง */
export function recExcelRows(rows: any[], view: RecView, dateMode: boolean): any[] {
  return (rows || []).map(r => {
    const o: any = view === 'dept'
      ? { 'กลุ่มงาน': r.gname, 'จำนวนตัวชี้วัด': r.indicator_count }
      : { 'ตัวชี้วัด': r.gname, 'กลุ่มงาน': r.dept_name || '', 'หมวดหมู่หลัก': r.main_indicator_name || '' };
    Object.assign(o, {
      'หน่วยบริการที่ต้องกรอก': r.hospital_count, 'หน่วยบริการที่บันทึกแล้ว': r.recorded_hospitals, 'หน่วยบริการที่ยังไม่บันทึก': r.not_recorded_hospitals,
      'คู่ที่ต้องกรอก (ตัวชี้วัด×หน่วยบริการ)': r.pairs, 'คู่ที่บันทึกแล้ว': r.recorded_pairs, 'ร้อยละที่บันทึก': r.recording_pct ?? '',
      'รายการที่บันทึก': r.recorded_cells, 'รอตรวจสอบ': r.pending_cells, 'อนุมัติแล้ว': r.approved_cells, 'ส่งกลับแก้ไข': r.returned_cells,
    });
    if (dateMode) Object.assign(o, { 'อนุมัติในช่วง': r.approved_events, 'ส่งกลับในช่วง': r.rejected_events, 'ปลดล็อคในช่วง': r.unlocked_events });
    Object.assign(o, { 'จำนวนผู้บันทึก': r.recorder_count, 'ผู้บันทึก (รายการ)': recordersText(r), 'บันทึกล่าสุด': r.last_recorded_at ? thaiDateTime(r.last_recorded_at) : '' });
    return o;
  });
}

@Component({
  selector: 'app-recording-summary-view',
  standalone: true,
  imports: [CommonModule, FormsModule, ZoneBadgeComponent, FormulaBadgeComponent, IndicatorBadgesComponent],
  templateUrl: './recording-summary-view.html',
})
export class RecordingSummaryViewComponent implements OnChanges {
  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  /** ตัวกรองของหน้ารายงาน (year_bh, dept_id, zone, distid, hostype, itype) */
  @Input() params: any = {};

  readonly periodLabels = REC_PERIOD_LABELS;
  readonly periods: RecPeriod[] = ['year', 'perf_month', 'rec_month', 'rec_date'];
  readonly months = REC_MONTHS;
  readonly thaiDateTime = thaiDateTime;
  deptIndicatorNote = deptIndicatorNote;
  deptEmptyReason = deptEmptyReason;

  state: RecPeriodState = defaultPeriodState();
  view: RecView = 'dept';
  search = '';
  loading = false;
  error = '';
  data: any = null;
  /** แถวที่แสดง — คำนวณใน applySearch() (ไม่ใช่ getter) */
  deptRows: any[] = [];
  indRows: any[] = [];
  /** ตัวชี้วัดของแต่ละกลุ่มงาน (key = gkey) — คำนวณตอนโหลด */
  indByDept: Record<string, any[]> = {};
  /** กลุ่มงานที่ขยายดูตัวชี้วัด */
  openDepts = new Set<string>();
  /** รายหน่วยบริการของตัวชี้วัดที่เปิด */
  hosFor: number | null = null;
  hosRows: any[] = [];
  hosLoading = false;
  private seq = 0;

  ngOnChanges(ch: SimpleChanges) {
    if (ch['params']) this.load();
  }

  setPeriod(p: RecPeriod) {
    if (this.state.period === p) return;
    this.state = { ...this.state, period: p };
    this.load();
  }
  onPeriodValueChange() { this.load(); }
  quickDays(days: number) {
    const today = thaiToday();
    this.state = { ...this.state, period: 'rec_date', dateFrom: addDays(today, -(days - 1)), dateTo: today };
    this.load();
  }

  get dateMode(): boolean { return !!this.data?.date_mode; }
  get periodLabel(): string { return this.data?.period?.label || ''; }

  private query(extra: any = {}) {
    return { ...(this.params || {}), ...periodParams(this.state), ...extra };
  }

  load() {
    this.error = periodError(this.state);
    this.hosFor = null; this.hosRows = [];
    if (this.error) { this.data = null; this.applySearch(); this.cdr.detectChanges(); return; }
    if (!this.params?.year_bh) { this.error = 'กรุณาเลือกปีงบประมาณ'; this.data = null; this.applySearch(); this.cdr.detectChanges(); return; }
    const my = ++this.seq;
    this.loading = true;
    this.cdr.detectChanges();
    this.authService.getRecordingSummary(this.query()).subscribe({
      next: (res: any) => {
        if (my !== this.seq) return;
        this.loading = false;
        this.data = res?.success && res.overall ? res : null;
        if (!res?.success) this.error = res?.message || 'ไม่สามารถดึงข้อมูลได้';
        this.applySearch();
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        if (my !== this.seq) return;
        this.loading = false;
        this.data = null;
        this.error = err?.error?.message || 'ไม่สามารถดึงข้อมูลได้';
        this.applySearch();
        this.cdr.detectChanges();
      },
    });
  }

  applySearch() {
    const byDept: Record<string, any[]> = {};
    for (const r of this.data?.by_indicator || []) (byDept[String(r.dept_id ?? '0')] ||= []).push(r);
    this.indByDept = byDept;
    this.deptRows = filterRecRows(this.data?.by_dept || [], this.view === 'dept' ? this.search : '');
    this.indRows = filterRecRows(this.data?.by_indicator || [], this.view === 'indicator' ? this.search : '');
  }
  setView(v: RecView) { this.view = v; this.search = ''; this.applySearch(); }

  toggleDept(d: any) {
    const k = String(d.gkey);
    if (this.openDepts.has(k)) this.openDepts.delete(k); else this.openDepts.add(k);
  }
  isDeptOpen(d: any) { return this.openDepts.has(String(d.gkey)); }

  toggleHospitals(ind: any) {
    if (this.hosFor === ind.indicator_id) { this.hosFor = null; this.hosRows = []; return; }
    this.hosFor = ind.indicator_id;
    this.hosRows = [];
    this.hosLoading = true;
    const my = this.seq;
    this.authService.getRecordingSummaryHospitals(this.query({ indicator_id: ind.indicator_id })).subscribe({
      next: (res: any) => {
        if (my !== this.seq || this.hosFor !== ind.indicator_id) return;
        this.hosLoading = false;
        this.hosRows = res?.success ? res.rows || [] : [];
        this.cdr.detectChanges();
      },
      error: () => { this.hosLoading = false; this.cdr.detectChanges(); },
    });
  }

  pctClass(p: number | null): string {
    if (p == null) return 'text-gray-400';
    if (p >= 80) return 'text-emerald-700';
    if (p >= 50) return 'text-amber-700';
    return 'text-red-700';
  }
  trackKey = (_: number, r: any) => r.gkey;
  trackHos = (_: number, r: any) => r.hospcode;

  /** เรียกจากปุ่ม Excel ของหน้ารายงาน */
  exportExcel() {
    if (!this.data) return;
    const rows = this.view === 'dept' ? this.deptRows.filter(r => !r.no_pairs) : this.indRows;
    const sheet = this.view === 'dept' ? 'สรุปการบันทึก-กลุ่มงาน' : 'สรุปการบันทึก-ตัวชี้วัด';
    const data = recExcelRows(rows, this.view, this.dateMode);
    const period = this.periodLabel;
    import('xlsx').then(XLSX => {
      const ws = XLSX.utils.json_to_sheet(data);
      XLSX.utils.sheet_add_aoa(ws, [[`ปีงบประมาณ ${this.data.year_bh} · ${period}`]], { origin: { r: data.length + 2, c: 0 } });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
      XLSX.writeFile(wb, `KPI_${sheet}_${this.data.year_bh}.xlsx`);
    });
  }
}
