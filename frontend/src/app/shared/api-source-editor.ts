// หน้าต่าง "ดึงผลงานจาก API (JSON)" ของตัวชี้วัด (13 ธ.ค. 2569 — super_admin) — เปิดจากปุ่มในหน้าจัดการตัวชี้วัด / หน้าจัดการข้อมูล KPI
// ค่าที่ดึงได้เขียนลงตารางส่งออก <table_process> โดยตรง (ไม่ผ่าน kpi_results) | ตัวชี้วัดที่เปิดใช้ = การส่งออกปกติข้ามตัวนี้
// ทดสอบ = ดึงและแสดงตัวอย่าง ไม่เขียน | ดึงตอนนี้ = เขียนตาราง (ค่าว่างไม่ทับ ไม่ลบแถว) | ตามเวลา = วันในสัปดาห์ + เวลา
import { Component, inject, ChangeDetectorRef, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import { getCurrentFiscalYear } from './fiscal-year.util';
import Swal from 'sweetalert2';

export type ApiJsonFormat = 'monthly' | 'wide';
export const API_MONTHS = ['m10', 'm11', 'm12', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09'];
const MONTH_TH: Record<string, string> = { m10: 'ต.ค.', m11: 'พ.ย.', m12: 'ธ.ค.', m01: 'ม.ค.', m02: 'ก.พ.', m03: 'มี.ค.', m04: 'เม.ย.', m05: 'พ.ค.', m06: 'มิ.ย.', m07: 'ก.ค.', m08: 'ส.ค.', m09: 'ก.ย.' };

/** ช่องจับคู่ฟิลด์ตามรูปแบบ JSON — key = ช่องของระบบ, label = คำอธิบาย, required */
export function fieldSlotsOf(format: ApiJsonFormat): { key: string; label: string; required?: boolean }[] {
  if (format === 'monthly') {
    return [
      { key: 'hospcode', label: 'รหัสหน่วยบริการ', required: true },
      { key: 'year', label: 'ปีงบ (พ.ศ.) — ว่าง = ปีที่ดึง' },
      { key: 'month', label: 'เดือน (1–12 / oct / ต.ค.)', required: true },
      { key: 'value', label: 'ผลงานของเดือน', required: true },
      { key: 'target', label: 'เป้าหมาย' },
      { key: 'result', label: 'ผลงานรวม (ว่าง = ระบบคำนวณ)' },
    ];
  }
  return [
    { key: 'hospcode', label: 'รหัสหน่วยบริการ', required: true },
    { key: 'year', label: 'ปีงบ (พ.ศ.) — ว่าง = ปีที่ดึง' },
    { key: 'target', label: 'เป้าหมาย' },
    { key: 'result', label: 'ผลงานรวม (ว่าง = ระบบคำนวณ)' },
    ...API_MONTHS.map(m => ({ key: m, label: `เดือน ${MONTH_TH[m]}` })),
  ];
}

export const DEFAULT_FIELD_MAP: Record<ApiJsonFormat, Record<string, string>> = {
  monthly: { hospcode: 'hospcode', year: 'byear', month: 'month', value: 'result', target: 'target', result: '' },
  wide: { hospcode: 'hospcode', year: 'byear', target: 'target', result: 'result', ...Object.fromEntries(API_MONTHS.map(m => [m, m])) },
};

export interface ApiSourceForm {
  is_enabled: boolean; url: string; auth_type: 'none' | 'bearer' | 'header' | 'query'; auth_name: string; auth_secret: string;
  json_format: ApiJsonFormat; data_path: string; field_map: Record<string, string>;
  schedule_enabled: boolean; days: boolean[]; time_of_day: string;
}

/** ค่าที่ส่ง PUT/preview — เฉพาะช่องของรูปแบบที่เลือก, วันในสัปดาห์ 1 = จ. … 7 = อา. */
export function buildApiSourcePayload(f: ApiSourceForm) {
  const keys = fieldSlotsOf(f.json_format).map(s => s.key);
  const field_map: Record<string, string> = {};
  for (const k of keys) field_map[k] = String(f.field_map[k] ?? '').trim();
  return {
    is_enabled: !!f.is_enabled, url: String(f.url || '').trim(), auth_type: f.auth_type, auth_name: String(f.auth_name || '').trim(),
    auth_secret: f.auth_secret || '', json_format: f.json_format, data_path: String(f.data_path || '').trim(), field_map,
    schedule_enabled: !!f.schedule_enabled, days_of_week: f.days.map((on, i) => (on ? i + 1 : 0)).filter(Boolean), time_of_day: f.time_of_day || '',
  };
}

/** ข้อผิดพลาดก่อนส่ง (ด่านจริงคือ backend) — '' = ผ่าน */
export function apiSourceFormError(f: ApiSourceForm, hasSecret: boolean): string {
  const url = String(f.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return 'URL ต้องขึ้นต้นด้วย https:// (หรือ http:// ของเครือข่ายภายใน)';
  if ((f.auth_type === 'header' || f.auth_type === 'query') && !String(f.auth_name || '').trim()) return f.auth_type === 'header' ? 'กรุณาระบุชื่อ header' : 'กรุณาระบุชื่อพารามิเตอร์';
  if (f.auth_type !== 'none' && !f.auth_secret && !hasSecret) return 'กรุณากรอกค่าลับ (token/key)';
  for (const s of fieldSlotsOf(f.json_format)) if (s.required && !String(f.field_map[s.key] ?? '').trim()) return `กรุณาระบุชื่อฟิลด์ของ "${s.label}"`;
  if (f.schedule_enabled) {
    if (!f.days.some(Boolean)) return 'กรุณาเลือกวันที่ดึงข้อมูลอย่างน้อย 1 วัน';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time_of_day || '')) return 'กรุณาระบุเวลา (HH:MM)';
  }
  return '';
}

const SKIP_LABEL: Record<string, string> = {
  bad_hospcode: 'รหัสหน่วยบริการไม่ถูกต้อง', unknown_hospcode: 'ไม่พบหน่วยบริการในระบบ', bad_year: 'ปีงบไม่ถูกต้อง', bad_month: 'เดือนไม่ถูกต้อง',
  bad_value: 'ค่าไม่ใช่ตัวเลข/ข้อความ', too_long: 'ค่ายาวเกิน 100 ตัวอักษร', not_object: 'แถวไม่ใช่ object',
};
export function skippedLines(skipped: Record<string, number> | null | undefined): string[] {
  return Object.entries(skipped || {}).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${SKIP_LABEL[k] || k}: ${n} แถว`);
}

@Component({
  selector: 'app-api-source-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
  <div *ngIf="show" id="api-source-modal" class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-3" (click)="close()">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto card-scroll" (click)="$event.stopPropagation()">
      <div class="sticky top-0 bg-white border-b border-gray-100 px-5 py-3 flex items-start gap-3 z-10">
        <div class="flex-1 min-w-0">
          <h3 class="font-bold text-gray-800"><i class="fas fa-cloud-arrow-down text-sky-600 me-1"></i>ดึงผลงานจาก API (JSON)</h3>
          <p class="text-xs text-gray-500 truncate">{{ indicator?.kpi_indicators_name }} — ตารางส่งออก <span class="font-mono">{{ tableName }}</span></p>
        </div>
        <button type="button" (click)="close()" class="text-gray-400 hover:text-gray-600"><i class="fas fa-times"></i></button>
      </div>

      <div *ngIf="loading" class="p-6 text-center text-gray-500 text-sm"><i class="fas fa-spinner fa-spin me-1"></i>กำลังโหลด...</div>
      <div *ngIf="!loading && form" class="p-5 space-y-4 text-sm">
        <div class="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-800">
          ค่าที่ดึงได้เขียนลง<b>ตารางส่งออก</b>โดยตรง (ไม่แสดงในหน้าบันทึกผลงาน/รายงาน) — เมื่อเปิดใช้ การส่งออกปกติจะ<b>ข้ามตัวชี้วัดนี้</b>เพื่อไม่เขียนทับ
          | ค่าว่างจาก API ไม่ทับค่าเดิม และไม่ลบแถวที่ API ไม่ส่งมา | ส่งเข้า KHD ด้วยปุ่ม/ตารางเวลาเดิม
        </div>

        <label class="flex items-center gap-2 font-bold text-gray-700">
          <input type="checkbox" id="api-src-enabled" [(ngModel)]="form.is_enabled" name="apiEnabled" class="w-4 h-4">เปิดใช้การดึงผลงานจาก API (แทนการส่งออกจากผลงานในระบบ)
        </label>

        <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label class="md:col-span-4 block"><span class="text-xs font-bold text-gray-600">URL ของ API — ใส่ {{ '{' }}year{{ '}' }} แทนปีงบได้</span>
            <input id="api-src-url" [(ngModel)]="form.url" name="apiUrl" [placeholder]="urlPlaceholder"
              class="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl bg-white font-mono text-xs">
            <span class="text-[11px] text-gray-400">https:// ได้ทุกที่ | http:// เฉพาะเครือข่ายภายใน (เช่น 10.x, 192.168.x)</span></label>
          <label class="block"><span class="text-xs font-bold text-gray-600">การยืนยันตัวตน</span>
            <select id="api-src-auth" [(ngModel)]="form.auth_type" name="apiAuth" class="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl bg-white">
              <option value="none">ไม่มี</option><option value="bearer">Bearer token</option><option value="header">Header กำหนดเอง</option><option value="query">Query parameter</option>
            </select></label>
          <label *ngIf="form.auth_type === 'header' || form.auth_type === 'query'" class="block"><span class="text-xs font-bold text-gray-600">{{ form.auth_type === 'header' ? 'ชื่อ header' : 'ชื่อพารามิเตอร์' }}</span>
            <input id="api-src-auth-name" [(ngModel)]="form.auth_name" name="apiAuthName" [placeholder]="form.auth_type === 'header' ? 'x-api-key' : 'key'" class="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl bg-white font-mono text-xs"></label>
          <label *ngIf="form.auth_type !== 'none'" class="block md:col-span-2"><span class="text-xs font-bold text-gray-600">ค่าลับ (token/key)</span>
            <input id="api-src-secret" type="password" autocomplete="new-password" [(ngModel)]="form.auth_secret" name="apiSecret"
              [placeholder]="hasSecret ? 'บันทึกไว้แล้ว — เว้นว่าง = ใช้ค่าเดิม' : 'กรอกค่าลับ'" class="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"></label>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div class="md:col-span-2"><span class="text-xs font-bold text-gray-600">รูปแบบข้อมูล</span>
            <div class="mt-1 flex flex-col gap-1">
              <label class="flex items-center gap-2"><input type="radio" name="apiFmt" value="monthly" [(ngModel)]="form.json_format" (ngModelChange)="onFormatChange()" id="api-src-fmt-monthly">
                1 แถวต่อหน่วยบริการ × เดือน <span class="font-mono text-[11px] text-gray-400">[{{ '{' }}hospcode, month, result{{ '}' }}]</span></label>
              <label class="flex items-center gap-2"><input type="radio" name="apiFmt" value="wide" [(ngModel)]="form.json_format" (ngModelChange)="onFormatChange()" id="api-src-fmt-wide">
                1 แถวต่อหน่วยบริการ มี 12 เดือน <span class="font-mono text-[11px] text-gray-400">[{{ '{' }}hospcode, m10…m09{{ '}' }}]</span></label>
            </div></div>
          <label class="block"><span class="text-xs font-bold text-gray-600">ตำแหน่งรายการใน JSON</span>
            <input id="api-src-path" [(ngModel)]="form.data_path" name="apiPath" placeholder="เช่น data.items (ว่าง = ทั้งก้อนเป็น array)" class="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl bg-white font-mono text-xs"></label>
        </div>

        <div>
          <span class="text-xs font-bold text-gray-600">จับคู่ชื่อฟิลด์ใน JSON → ช่องของตารางส่งออก (ใช้ a.b ได้)</span>
          <div class="mt-1 grid grid-cols-2 md:grid-cols-4 gap-2" id="api-src-fields">
            <label *ngFor="let s of slots; trackBy: trackSlot" class="block"><span class="text-[11px] text-gray-500">{{ s.label }}<span *ngIf="s.required" class="text-red-500">*</span></span>
              <input [(ngModel)]="form.field_map[s.key]" [name]="'apiF_' + s.key" [attr.data-field]="s.key" class="mt-0.5 w-full px-2 py-1.5 border border-gray-200 rounded-lg bg-white font-mono text-xs"></label>
          </div>
        </div>

        <div class="rounded-xl border border-gray-200 p-3">
          <label class="flex items-center gap-2 font-bold text-gray-700"><input type="checkbox" id="api-src-schedule" [(ngModel)]="form.schedule_enabled" name="apiSched" class="w-4 h-4">ดึงตามเวลา (ปีงบปัจจุบัน)</label>
          <div *ngIf="form.schedule_enabled" class="mt-2 flex flex-wrap items-center gap-2">
            <label *ngFor="let d of dayNames; let i = index" class="flex items-center gap-1 px-2 py-1 rounded-lg border border-gray-200">
              <input type="checkbox" [(ngModel)]="form.days[i]" [name]="'apiDay' + i" [attr.data-day]="i + 1">{{ d }}</label>
            <input type="time" id="api-src-time" [(ngModel)]="form.time_of_day" name="apiTime" class="px-2 py-1 border border-gray-200 rounded-lg bg-white">
            <span class="text-[11px] text-gray-400">เวลาไทย — ไม่ส่ง KHD ต่ออัตโนมัติ</span>
          </div>
        </div>

        <div *ngIf="formError" class="text-xs text-red-600" id="api-src-error">{{ formError }}</div>

        <div class="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          <label class="text-xs text-gray-600">ปีงบ <input [(ngModel)]="year" name="apiYear" maxlength="4" id="api-src-year" class="w-16 px-2 py-1 border border-gray-200 rounded-lg bg-white"></label>
          <button type="button" id="btn-api-src-preview" (click)="preview()" [disabled]="busy || !!formError" class="px-3 py-1.5 rounded-xl border border-sky-300 text-sky-700 bg-white hover:bg-sky-50 font-bold disabled:opacity-50">
            <i class="fas fa-vial me-1"></i>ทดสอบ (ไม่บันทึก)</button>
          <button type="button" id="btn-api-src-save" (click)="save()" [disabled]="busy || !!formError" class="px-3 py-1.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold shadow-md disabled:opacity-50">
            <i class="fas fa-save me-1"></i>บันทึก</button>
          <button type="button" id="btn-api-src-run" (click)="runNow()" [disabled]="busy || !saved?.is_enabled" class="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-md disabled:opacity-50"
            [title]="saved?.is_enabled ? 'ดึงและเขียนตารางส่งออก' : 'บันทึกแบบเปิดใช้งานก่อน'"><i class="fas fa-cloud-arrow-down me-1"></i>ดึงข้อมูลตอนนี้</button>
          <span class="flex-1"></span>
          <button type="button" *ngIf="saved" id="btn-api-src-delete" (click)="remove()" [disabled]="busy" class="px-3 py-1.5 rounded-xl border border-red-300 text-red-600 bg-white hover:bg-red-50 text-xs">
            <i class="fas fa-trash me-1"></i>ลบการตั้งค่า</button>
        </div>

        <div *ngIf="saved?.last_run_at" class="text-xs text-gray-500" id="api-src-last">
          ดึงล่าสุด {{ saved.last_run_at | date:'dd/MM/yyyy HH:mm' }} —
          <span [ngClass]="saved.last_status === 'success' ? 'text-green-700' : 'text-red-600'">{{ saved.last_status === 'success' ? 'สำเร็จ' : 'ล้มเหลว' }}</span>: {{ saved.last_message }}
        </div>

        <div *ngIf="previewResult" class="rounded-xl border border-sky-200 bg-white p-3" id="api-src-preview">
          <div class="font-bold text-gray-700 mb-1">ผลทดสอบ — {{ previewResult.rows_in }} แถวจาก API → {{ previewResult.entries }} หน่วยบริการ×ปีงบ ({{ previewResult.years.join(', ') || '-' }})</div>
          <div class="text-xs text-gray-600">จะเพิ่มใหม่ <b class="text-blue-600">{{ previewResult.inserted }}</b> · แก้ไข <b class="text-orange-600">{{ previewResult.updated }}</b> · เท่าเดิม {{ previewResult.unchanged }}
            <span *ngIf="previewResult.result_computed" class="text-gray-400">(ผลงานรวมคำนวณจากรายเดือน)</span></div>
          <ul *ngIf="skipLines.length" class="mt-1 text-[11px] text-amber-700"><li *ngFor="let l of skipLines">ข้าม — {{ l }}</li></ul>
          <div class="overflow-x-auto mt-2">
            <table class="text-[11px] min-w-full">
              <thead><tr class="bg-gray-50 text-gray-600"><th class="px-2 py-1 text-left">หน่วยบริการ</th><th class="px-2 py-1">ปีงบ</th><th class="px-2 py-1">เป้าหมาย</th><th class="px-2 py-1">ผลงาน</th>
                <th *ngFor="let m of months" class="px-1 py-1">{{ monthTh[m] }}</th></tr></thead>
              <tbody><tr *ngFor="let r of previewResult.sample" class="border-t border-gray-100">
                <td class="px-2 py-1 font-mono">{{ r.hospcode }}</td><td class="px-2 py-1 text-center">{{ r.byear }}</td><td class="px-2 py-1 text-right">{{ r.target }}</td><td class="px-2 py-1 text-right font-bold">{{ r.result }}</td>
                <td *ngFor="let m of months" class="px-1 py-1 text-right">{{ r[m] }}</td></tr></tbody>
            </table>
          </div>
        </div>

        <details class="text-xs" (toggle)="onLogsToggle($event)">
          <summary class="cursor-pointer font-bold text-gray-600">ประวัติการดึง</summary>
          <table class="mt-2 min-w-full text-[11px]" id="api-src-logs">
            <tr *ngFor="let l of logs" class="border-t border-gray-100">
              <td class="px-2 py-1 whitespace-nowrap">{{ l.run_at | date:'dd/MM/yyyy HH:mm' }}</td>
              <td class="px-2 py-1">{{ l.trigger_type === 'schedule' ? 'ตามเวลา' : 'กดเอง' }}{{ l.username ? ' · ' + l.username : '' }}</td>
              <td class="px-2 py-1" [ngClass]="l.status === 'success' ? 'text-green-700' : 'text-red-600'">{{ l.status === 'success' ? ('+' + l.inserted + ' ~' + l.updated_count + ' =' + l.unchanged) : l.error_msg }}</td>
            </tr>
            <tr *ngIf="!logs.length"><td class="px-2 py-1 text-gray-400">ยังไม่มีประวัติ</td></tr>
          </table>
        </details>
      </div>
    </div>
  </div>`,
})
export class ApiSourceEditorComponent {
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  @Output() changed = new EventEmitter<{ indicator_id: number; config: any }>();

  show = false;
  loading = false;
  busy = false;
  indicator: any = null;
  saved: any = null;
  hasSecret = false;
  form: ApiSourceForm | null = null;
  year = String(getCurrentFiscalYear());
  previewResult: any = null;
  skipLines: string[] = [];
  logs: any[] = [];
  readonly months = API_MONTHS;
  readonly monthTh = MONTH_TH;
  readonly urlPlaceholder = 'https://api.example.go.th/kpi?year={year}';
  readonly dayNames = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

  // ⚠️ ห้ามเป็น getter: fieldSlotsOf() สร้าง object ใหม่ทุกครั้ง → *ngFor สร้างช่องกรอกใหม่ทุกรอบ change detection → ngModel สั่งตรวจซ้ำไม่จบ หน้าค้าง (พบจริง 13 ธ.ค. 2569)
  slots: { key: string; label: string; required?: boolean }[] = [];
  readonly trackSlot = (_: number, s: { key: string }) => s.key;
  get formError() { return this.form ? apiSourceFormError(this.form, this.hasSecret) : ''; }
  get tableName() { return String(this.indicator?.table_process || '').trim().replace(/-/g, '_') || '(ยังไม่มีชื่อตาราง)'; }

  open(ind: any) {
    this.indicator = ind; this.show = true; this.loading = true; this.previewResult = null; this.skipLines = []; this.logs = []; this.form = null;
    this.year = String(getCurrentFiscalYear());
    this.auth.apiGet(`/kpi-api-sources/${ind.id}`).subscribe({
      next: (res) => { this.applySaved(res?.data || null); this.loading = false; this.cdr.markForCheck(); },
      error: (err) => { this.loading = false; this.show = false; this.cdr.markForCheck(); Swal.fire('ผิดพลาด', err.error?.message || 'โหลดการตั้งค่าไม่ได้', 'error'); },
    });
  }

  close() { this.show = false; this.cdr.markForCheck(); }

  private applySaved(c: any) {
    this.saved = c; this.hasSecret = !!c?.has_secret;
    const fmt: ApiJsonFormat = c?.json_format === 'wide' ? 'wide' : 'monthly';
    const days = String(c?.days_of_week || '').split(',').map(Number);
    this.form = {
      is_enabled: c ? !!c.is_enabled : true, url: c?.url || '', auth_type: c?.auth_type || 'none', auth_name: c?.auth_name || '', auth_secret: '',
      json_format: fmt, data_path: c?.data_path || '', field_map: { ...DEFAULT_FIELD_MAP[fmt], ...(c?.field_map || {}) },
      schedule_enabled: !!c?.schedule_enabled, days: [1, 2, 3, 4, 5, 6, 7].map(d => days.includes(d)), time_of_day: c?.time_of_day || '02:00',
    };
    this.slots = fieldSlotsOf(fmt);
  }

  onFormatChange() {
    if (!this.form) return;
    this.form.field_map = { ...DEFAULT_FIELD_MAP[this.form.json_format] };
    this.slots = fieldSlotsOf(this.form.json_format);
    this.previewResult = null;
  }

  preview() {
    if (!this.form || this.formError) return;
    this.busy = true; this.previewResult = null;
    this.auth.apiPost(`/kpi-api-sources/${this.indicator.id}/preview`, { year: this.year, config: buildApiSourcePayload(this.form) }).subscribe({
      next: (res) => { this.busy = false; this.previewResult = res?.data || null; this.skipLines = skippedLines(this.previewResult?.skipped); this.cdr.markForCheck(); },
      error: (err) => { this.busy = false; this.cdr.markForCheck(); Swal.fire('ทดสอบไม่สำเร็จ', err.error?.message || 'เรียก API ไม่ได้', 'error'); },
    });
  }

  save() {
    if (!this.form || this.formError) return;
    this.busy = true;
    this.auth.apiPut(`/kpi-api-sources/${this.indicator.id}`, buildApiSourcePayload(this.form)).subscribe({
      next: (res) => {
        this.busy = false; this.applySaved(res?.data || null); this.cdr.markForCheck();
        this.changed.emit({ indicator_id: this.indicator.id, config: this.saved });
        Swal.fire({ icon: 'success', title: 'สำเร็จ', text: res?.message || 'บันทึกแล้ว', timer: 2000, showConfirmButton: false });
      },
      error: (err) => { this.busy = false; this.cdr.markForCheck(); Swal.fire('ผิดพลาด', err.error?.message || 'บันทึกไม่ได้', 'error'); },
    });
  }

  runNow() {
    if (!this.saved?.is_enabled) return;
    Swal.fire({
      title: 'ดึงข้อมูลจาก API ตอนนี้?', icon: 'question',
      html: `เขียนลงตารางส่งออก <b>${this.tableName}</b> (ปีงบที่ API ส่งมา — ไม่ระบุ = ${this.year})<br><span style="font-size:12px;color:#6b7280">ค่าว่างไม่ทับค่าเดิม และไม่ลบแถว</span>`,
      showCancelButton: true, confirmButtonColor: '#10b981', confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก',
    }).then(r => {
      if (!r.isConfirmed) return;
      this.busy = true; this.cdr.markForCheck();
      this.auth.apiPost(`/kpi-api-sources/${this.indicator.id}/run`, { year: this.year }).subscribe({
        next: (res) => {
          this.busy = false; const d = res?.data || {};
          const skip = skippedLines(d.skipped);
          this.reload();
          Swal.fire({ icon: 'success', title: 'ดึงข้อมูลแล้ว', html: `เพิ่ม ${d.inserted} · แก้ไข ${d.updated} · เท่าเดิม ${d.unchanged}${skip.length ? '<br><span style="font-size:12px;color:#b45309">ข้าม: ' + skip.join(', ') + '</span>' : ''}` });
        },
        error: (err) => { this.busy = false; this.reload(); Swal.fire('ดึงข้อมูลไม่สำเร็จ', err.error?.message || 'เรียก API ไม่ได้', 'error'); },
      });
    });
  }

  remove() {
    Swal.fire({
      title: 'ลบการตั้งค่าการดึงจาก API?', text: 'ตัวชี้วัดนี้จะกลับไปส่งออกจากผลงานในระบบ (ข้อมูลในตารางส่งออกไม่ถูกลบ)', icon: 'warning',
      showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก',
    }).then(r => {
      if (!r.isConfirmed) return;
      this.auth.apiDelete(`/kpi-api-sources/${this.indicator.id}`).subscribe({
        next: () => { this.applySaved(null); this.changed.emit({ indicator_id: this.indicator.id, config: null }); this.cdr.markForCheck(); },
        error: (err) => Swal.fire('ผิดพลาด', err.error?.message || 'ลบไม่ได้', 'error'),
      });
    });
  }

  onLogsToggle(ev: Event) {
    if ((ev.target as HTMLDetailsElement)?.open) this.loadLogs();
  }

  private loadLogs() {
    this.auth.apiGet(`/kpi-api-sources/${this.indicator.id}/logs`).subscribe({
      next: (res) => { this.logs = res?.data || []; this.cdr.markForCheck(); },
      error: () => { this.logs = []; this.cdr.markForCheck(); },
    });
  }

  private reload() {
    this.auth.apiGet(`/kpi-api-sources/${this.indicator.id}`).subscribe({
      next: (res) => {
        const keepForm = this.form; this.saved = res?.data || null; this.hasSecret = !!this.saved?.has_secret; this.form = keepForm;
        this.changed.emit({ indicator_id: this.indicator.id, config: this.saved });
        this.cdr.markForCheck();
      },
    });
  }
}
