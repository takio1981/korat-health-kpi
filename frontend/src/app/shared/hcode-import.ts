// นำเข้าข้อมูลหน่วยบริการจากไฟล์ hcode.moph.go.th (CSV/Excel) — แท็บหน่วยบริการ หน้าจัดการตัวชี้วัด (18 ธ.ค. 2569 — ผู้ใช้สั่ง)
// ขั้นตอน: เลือกไฟล์ → อ่านเป็นตาราง (SheetJS) → ส่ง server เทียบกับ chospital → ผู้ดูแลติ๊กเลือก → "อัปเดต"
// super_admin เท่านั้น (server ตรวจซ้ำ) | server อ่านไฟล์/เทียบใหม่เองทุกครั้ง หน้าจอส่งแค่รหัสที่เลือก
import { Component, EventEmitter, Output, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import { AuthService } from '../services/auth';

export const HCODE_STATUS_LABEL: Record<string, string> = { '1': 'กำลังใช้งาน', '2': 'ยกเลิก' };

/** ค่าในเซลล์ของไฟล์ hcode: ="00123" → 00123 */
export function hcodeCell(v: any): string {
  let s = String(v ?? '').trim();
  const m = /^="(.*)"$/.exec(s);
  if (m) s = m[1].trim();
  return s;
}

/**
 * ตัดแถวที่ไม่เกี่ยวข้องก่อนส่ง server (ไฟล์ทั้งประเทศ ~44,000 แถว): เก็บหัวตาราง + แถวที่รหัส 5 หลักมีในระบบ หรืออยู่จังหวัดเดียวกับระบบ
 * ไม่พบคอลัมน์ที่ต้องใช้ = ส่งทั้งตาราง (ให้ server แจ้งข้อผิดพลาดของไฟล์)
 */
export function filterHcodeTable(aoa: any[][], localCodes: Set<string>, provinces: Set<string>): any[][] {
  if (!Array.isArray(aoa) || aoa.length < 2) return aoa || [];
  const head = (aoa[0] || []).map(h => String(h ?? '').replace(/^﻿/, '').replace(/\s+/g, ' ').trim());
  const iCode = head.indexOf('รหัส 5 หลัก');
  const iProv = head.indexOf('รหัสจังหวัด');
  if (iCode < 0 || iProv < 0) return aoa;
  const pad = (v: string, n: number) => (/^\d+$/.test(v) && v.length < n ? v.padStart(n, '0') : v);
  return [aoa[0], ...aoa.slice(1).filter(r => Array.isArray(r) && (localCodes.has(pad(hcodeCell(r[iCode]), 5)) || provinces.has(pad(hcodeCell(r[iProv]), 2))))];
}

export const hcodeStatusText = (v: any): string => HCODE_STATUS_LABEL[String(v ?? '').trim()] || (v === null || v === undefined || v === '' ? '-' : String(v));

@Component({
  selector: 'app-hcode-import',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
  <div *ngIf="open" class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-2 sm:p-4" id="hcode-import-modal">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-6xl max-h-[94vh] flex flex-col">
      <div class="flex items-center justify-between px-5 py-3 border-b border-gray-100">
        <h3 class="font-bold text-gray-800"><i class="fas fa-file-import text-teal-600 mr-2"></i>เทียบและอัปเดตหน่วยบริการจาก hcode.moph.go.th</h3>
        <button (click)="close()" class="text-gray-400 hover:text-gray-600" title="ปิด"><i class="fas fa-times"></i></button>
      </div>
      <div class="p-5 overflow-y-auto card-scroll space-y-4">
        <div class="text-sm text-gray-600 bg-teal-50 border border-teal-100 rounded-xl p-3">
          ดาวน์โหลดไฟล์รายชื่อหน่วยบริการ (CSV หรือ Excel) จาก <span class="font-mono">https://hcode.moph.go.th/code/</span> แล้วเลือกไฟล์ที่นี่
          — ระบบเทียบด้วยรหัส 5 หลัก: สถานะการใช้งาน (กำลังใช้งาน = 1, ยกเลิก = 2), ชื่อ, ที่อยู่, หมู่, รหัสไปรษณีย์, รหัส 9 หลัก, จำนวนเตียง
          (ค่าว่างในไฟล์ไม่ทับค่าเดิม) ยังไม่มีการเปลี่ยนแปลงจนกว่าจะติ๊กเลือกแล้วกด "อัปเดต"
          <div class="mt-1 text-xs text-teal-800">หน่วยบริการที่ยกเลิก: ไม่แสดงในตัวเลือกหน่วยบริการ (ลงทะเบียน ตัวกรอง เพิ่มตัวชี้วัด) และบันทึกผลงานใหม่ไม่ได้ — ผลงานเดิมยังอยู่และแสดงในรายงาน</div>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <label class="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-bold cursor-pointer">
            <i class="fas fa-folder-open mr-1"></i> เลือกไฟล์ CSV / Excel
            <input id="hcode-file" type="file" accept=".csv,.xlsx,.xls" class="hidden" (change)="onFile($event)">
          </label>
          <span *ngIf="fileName" class="text-sm text-gray-600"><i class="fas fa-file mr-1"></i>{{ fileName }}</span>
          <span *ngIf="loading" class="text-sm text-teal-700"><i class="fas fa-spinner fa-spin mr-1"></i>{{ loadingText }}</span>
        </div>
        <div *ngIf="error" class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3" id="hcode-error">{{ error }}</div>

        <ng-container *ngIf="result">
          <div class="flex flex-wrap gap-2 text-xs" id="hcode-summary">
            <span class="px-2 py-1 rounded-lg bg-gray-100">ตรงกับระบบ {{ result.summary.matched }} แห่ง</span>
            <span class="px-2 py-1 rounded-lg bg-amber-50 text-amber-800" data-sum="changed">ข้อมูลต่างกัน {{ result.summary.changed }}</span>
            <span class="px-2 py-1 rounded-lg bg-red-50 text-red-700" data-sum="to_close">ยกเลิก/ปิดบริการ {{ result.summary.to_close }}</span>
            <span class="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700" data-sum="to_open">กลับมาใช้งาน {{ result.summary.to_open }}</span>
            <span class="px-2 py-1 rounded-lg bg-sky-50 text-sky-700" data-sum="added">ยังไม่มีในระบบ {{ result.summary.added }}</span>
            <span class="px-2 py-1 rounded-lg bg-gray-50 text-gray-500">ข้อมูลตรงกัน {{ result.summary.unchanged }}</span>
            <span *ngIf="result.summary.missing" class="px-2 py-1 rounded-lg bg-gray-50 text-gray-500">มีในระบบแต่ไม่มีในไฟล์ {{ result.summary.missing }}</span>
          </div>

          <!-- ข้อมูลต่างกัน -->
          <div *ngIf="result.changed.length" class="border border-amber-200 rounded-xl overflow-hidden">
            <div class="flex flex-wrap items-center gap-2 px-3 py-2 bg-amber-50">
              <span class="font-bold text-amber-900 text-sm">หน่วยบริการที่ข้อมูลต่างจากไฟล์ ({{ result.changed.length }})</span>
              <span class="text-xs text-gray-600 ml-2">เลือกช่อง:</span>
              <label *ngFor="let f of result.fields" class="text-xs flex items-center gap-1">
                <input type="checkbox" [checked]="fieldOn[f]" (change)="toggleField(f)" [attr.data-field]="f"> {{ result.field_labels[f] }} ({{ fieldCount[f] || 0 }})
              </label>
              <span class="flex-1"></span>
              <button (click)="selectChanged('status')" class="text-xs px-2 py-1 rounded bg-red-100 text-red-700" id="btn-hcode-select-status">เลือกที่สถานะเปลี่ยน</button>
              <button (click)="selectChanged('all')" class="text-xs px-2 py-1 rounded bg-amber-100 text-amber-800" id="btn-hcode-select-changed">เลือกทั้งหมด</button>
              <button (click)="selectChanged('none')" class="text-xs px-2 py-1 rounded bg-gray-100 text-gray-700">ไม่เลือก</button>
            </div>
            <div class="max-h-80 overflow-y-auto card-scroll">
              <table class="w-full text-xs">
                <thead class="bg-gray-50 sticky top-0"><tr>
                  <th class="px-2 py-1 w-8"></th><th class="px-2 py-1 text-left">รหัส</th><th class="px-2 py-1 text-left">หน่วยบริการ</th><th class="px-2 py-1 text-left">ระบบ → ไฟล์</th>
                </tr></thead>
                <tbody>
                  <tr *ngFor="let c of result.changed; trackBy: trackCode" class="border-t border-gray-100 align-top" [attr.data-row]="c.hoscode">
                    <td class="px-2 py-1"><input type="checkbox" [checked]="selChanged.has(c.hoscode)" (change)="toggle(selChanged, c.hoscode)" [disabled]="!activeDiffs(c).length"></td>
                    <td class="px-2 py-1 font-mono">{{ c.hoscode }}</td>
                    <td class="px-2 py-1">{{ c.hosname }}</td>
                    <td class="px-2 py-1">
                      <div *ngFor="let d of c.diffs" [class.opacity-40]="!fieldOn[d.field]">
                        <span class="text-gray-500">{{ result.field_labels[d.field] }}:</span>
                        <span class="line-through text-gray-400 ml-1">{{ d.field === 'status' ? statusText(d.from) : (d.from || '(ว่าง)') }}</span>
                        <i class="fas fa-arrow-right text-[9px] mx-1 text-gray-400"></i>
                        <span [ngClass]="d.field === 'status' && d.to === '2' ? 'text-red-700 font-bold' : 'text-gray-900'">{{ d.field === 'status' ? statusText(d.to) : d.to }}</span>
                        <span *ngIf="d.field === 'status' && c.closed_date" class="text-gray-400 ml-1">(ปิดบริการ {{ c.closed_date }})</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- ยังไม่มีในระบบ -->
          <div *ngIf="result.added.length" class="border border-sky-200 rounded-xl overflow-hidden">
            <div class="flex flex-wrap items-center gap-2 px-3 py-2 bg-sky-50">
              <span class="font-bold text-sky-900 text-sm">หน่วยบริการในจังหวัดที่ยังไม่มีในระบบ ({{ result.added.length }})</span>
              <span class="flex-1"></span>
              <button (click)="selectAdded('active')" class="text-xs px-2 py-1 rounded bg-sky-100 text-sky-800" id="btn-hcode-select-added">เลือกที่กำลังใช้งาน</button>
              <button (click)="selectAdded('none')" class="text-xs px-2 py-1 rounded bg-gray-100 text-gray-700">ไม่เลือก</button>
            </div>
            <div class="max-h-72 overflow-y-auto card-scroll">
              <table class="w-full text-xs">
                <thead class="bg-gray-50 sticky top-0"><tr>
                  <th class="px-2 py-1 w-8"></th><th class="px-2 py-1 text-left">รหัส</th><th class="px-2 py-1 text-left">ชื่อ</th><th class="px-2 py-1 text-left">อำเภอ</th><th class="px-2 py-1 text-left">สถานะ</th><th class="px-2 py-1 text-left">ประเภท (ในระบบ)</th>
                </tr></thead>
                <tbody>
                  <tr *ngFor="let a of result.added; trackBy: trackCode" class="border-t border-gray-100" [attr.data-add]="a.hoscode">
                    <td class="px-2 py-1"><input type="checkbox" [checked]="selAdded.has(a.hoscode)" (change)="toggle(selAdded, a.hoscode)" [disabled]="!!a.problem"></td>
                    <td class="px-2 py-1 font-mono">{{ a.hoscode }}</td>
                    <td class="px-2 py-1">{{ a.hosname }}<div class="text-gray-400">{{ a.type_text }}</div></td>
                    <td class="px-2 py-1">{{ a.distname || '-' }}</td>
                    <td class="px-2 py-1" [class.text-red-700]="a.status === 2">{{ a.status_text }}</td>
                    <td class="px-2 py-1">
                      <span *ngIf="a.problem" class="text-red-600">{{ a.problem }}</span>
                      <select *ngIf="!a.problem" [(ngModel)]="a.hostype" class="border border-gray-300 rounded px-1 py-0.5 text-xs">
                        <option [ngValue]="null">— เลือกประเภท —</option>
                        <option *ngFor="let t of result.chostypes" [ngValue]="t.hostypecode">{{ t.hostypecode }} {{ t.hostypename }}</option>
                      </select>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div *ngIf="!result.changed.length && !result.added.length" class="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-3">ข้อมูลหน่วยบริการในระบบตรงกับไฟล์ทั้งหมด</div>
        </ng-container>
      </div>
      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100">
        <span *ngIf="result" class="text-xs text-gray-500 mr-auto">เลือกอัปเดต {{ selChanged.size }} แห่ง · เพิ่ม {{ selAdded.size }} แห่ง</span>
        <button (click)="close()" class="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm">ปิด</button>
        <button id="btn-hcode-apply" (click)="apply()" [disabled]="loading || !result || (!selChanged.size && !selAdded.size)"
                class="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold">
          <i class="fas fa-check mr-1"></i> อัปเดต
        </button>
      </div>
    </div>
  </div>`,
})
export class HcodeImportComponent {
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  @Output() applied = new EventEmitter<void>();

  open = false;
  loading = false;
  loadingText = '';
  error = '';
  fileName = '';
  result: any = null;
  table: any[][] = [];
  fieldOn: Record<string, boolean> = {};
  fieldCount: Record<string, number> = {};
  selChanged = new Set<string>();
  selAdded = new Set<string>();
  private localCodes = new Set<string>();
  private provinces = new Set<string>();

  /** hospitals = รายการหน่วยบริการทั้งหมดของแท็บ (รวมที่ยกเลิก) ใช้ตัดแถวที่ไม่เกี่ยวข้องของไฟล์ */
  openWith(hospitals: any[]) {
    this.localCodes = new Set((hospitals || []).map(h => String(h.hoscode).trim()));
    this.provinces = new Set((hospitals || []).map(h => String(h.provcode || String(h.distid || '').slice(0, 2)).trim()).filter(Boolean));
    this.reset();
    this.open = true;
    this.cdr.detectChanges();
  }
  close() { this.open = false; this.reset(); this.cdr.detectChanges(); }
  private reset() {
    this.loading = false; this.error = ''; this.fileName = ''; this.result = null; this.table = [];
    this.selChanged.clear(); this.selAdded.clear();
  }

  statusText = hcodeStatusText;
  trackCode = (_: number, x: any) => x.hoscode;

  onFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    this.reset();
    this.fileName = file.name;
    this.loading = true; this.loadingText = 'กำลังอ่านไฟล์...';
    this.cdr.detectChanges();
    const reader = new FileReader();
    reader.onerror = () => { this.loading = false; this.error = 'อ่านไฟล์ไม่ได้'; this.cdr.detectChanges(); };
    reader.onload = () => {
      try {
        const isCsv = /\.csv$/i.test(file.name);
        const wb = isCsv
          ? XLSX.read(new TextDecoder('utf-8').decode(reader.result as ArrayBuffer), { type: 'string', raw: true })
          : XLSX.read(reader.result as ArrayBuffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, raw: false, defval: '' });
        this.table = filterHcodeTable(aoa, this.localCodes, this.provinces);
        this.compare();
      } catch (e: any) {
        this.loading = false; this.error = 'อ่านไฟล์ไม่ได้: ' + (e?.message || e); this.cdr.detectChanges();
      }
    };
    reader.readAsArrayBuffer(file);
  }

  compare() {
    this.loading = true; this.loadingText = 'กำลังเทียบกับข้อมูลในระบบ...'; this.error = '';
    this.cdr.detectChanges();
    this.auth.apiPost('/hospitals/hcode-compare', { table: this.table }).subscribe({
      next: (res: any) => {
        this.loading = false;
        if (!res?.success) { this.error = res?.message || 'เทียบข้อมูลไม่สำเร็จ'; this.cdr.detectChanges(); return; }
        this.result = res;
        this.fieldOn = {};
        this.fieldCount = {};
        for (const f of res.fields || []) this.fieldOn[f] = true;
        for (const c of res.changed || []) for (const d of c.diffs) this.fieldCount[d.field] = (this.fieldCount[d.field] || 0) + 1;
        this.cdr.detectChanges();
      },
      error: (err) => { this.loading = false; this.error = err?.error?.message || `เทียบข้อมูลไม่สำเร็จ (HTTP ${err?.status ?? 0})`; this.cdr.detectChanges(); },
    });
  }

  activeDiffs(c: any) { return (c.diffs || []).filter((d: any) => this.fieldOn[d.field]); }
  toggleField(f: string) {
    this.fieldOn[f] = !this.fieldOn[f];
    for (const c of this.result?.changed || []) if (!this.activeDiffs(c).length) this.selChanged.delete(c.hoscode);
    this.cdr.detectChanges();
  }
  toggle(set: Set<string>, code: string) { set.has(code) ? set.delete(code) : set.add(code); this.cdr.detectChanges(); }
  selectChanged(mode: 'all' | 'status' | 'none') {
    this.selChanged.clear();
    if (mode === 'status') this.fieldOn['status'] = true;
    if (mode !== 'none') {
      for (const c of this.result?.changed || []) {
        const ds = this.activeDiffs(c);
        if (mode === 'all' ? ds.length : ds.some((d: any) => d.field === 'status')) this.selChanged.add(c.hoscode);
      }
    }
    this.cdr.detectChanges();
  }
  selectAdded(mode: 'active' | 'none') {
    this.selAdded.clear();
    if (mode === 'active') for (const a of this.result?.added || []) if (!a.problem && a.status === 1) this.selAdded.add(a.hoscode);
    this.cdr.detectChanges();
  }

  /** ข้อมูลที่ส่งไปอัปเดต (แยกให้ทดสอบได้) */
  buildPayload() {
    const fields = Object.keys(this.fieldOn).filter(f => this.fieldOn[f]);
    const updates = [...this.selChanged].map(hoscode => ({ hoscode, fields }));
    const adds: { hoscode: string; hostype: string | null }[] = (this.result?.added || []).filter((a: any) => this.selAdded.has(a.hoscode)).map((a: any) => ({ hoscode: a.hoscode, hostype: a.hostype }));
    return { table: this.table, updates, adds };
  }

  async apply() {
    const p = this.buildPayload();
    const noType = p.adds.filter(a => !a.hostype).length;
    if (noType) { Swal.fire('ยังไม่ได้เลือกประเภท', `หน่วยบริการที่จะเพิ่ม ${noType} แห่งยังไม่ได้เลือกประเภทหน่วยบริการ`, 'warning'); return; }
    const closing = (this.result?.changed || []).filter((c: any) => this.selChanged.has(c.hoscode) && this.activeDiffs(c).some((d: any) => d.field === 'status' && d.to === '2')).length;
    const r = await Swal.fire({
      title: 'ยืนยันอัปเดตหน่วยบริการ', icon: 'question', showCancelButton: true, confirmButtonColor: '#0d9488',
      confirmButtonText: 'อัปเดต', cancelButtonText: 'ยกเลิก',
      html: `อัปเดต <b>${p.updates.length}</b> แห่ง · เพิ่มใหม่ <b>${p.adds.length}</b> แห่ง` +
        (closing ? `<br><span style="color:#b91c1c">เปลี่ยนเป็น "ยกเลิก" ${closing} แห่ง — จะซ่อนจากตัวเลือกและบันทึกผลงานใหม่ไม่ได้</span>` : ''),
    });
    if (!r.isConfirmed) return;
    this.loading = true; this.loadingText = 'กำลังอัปเดต...'; this.cdr.detectChanges();
    this.auth.apiPost('/hospitals/hcode-apply', p).subscribe({
      next: (res: any) => {
        this.loading = false;
        if (!res?.success) { this.error = res?.message || 'อัปเดตไม่สำเร็จ'; this.cdr.detectChanges(); return; }
        const skipped = (res.skipped || []).length;
        Swal.fire({ icon: 'success', title: 'อัปเดตเรียบร้อย', html: `อัปเดต ${res.updated} แห่ง · เพิ่ม ${res.added} แห่ง` + (skipped ? `<br>ข้าม ${skipped} รายการ` : ''), timer: 2500, showConfirmButton: false });
        this.applied.emit();
        this.selChanged.clear(); this.selAdded.clear();
        this.compare();
      },
      error: (err) => { this.loading = false; this.error = err?.error?.message || `อัปเดตไม่สำเร็จ (HTTP ${err?.status ?? 0})`; this.cdr.detectChanges(); },
    });
  }
}
