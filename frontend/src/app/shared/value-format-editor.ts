// ตัวตั้งค่ารูปแบบการกรอก เกณฑ์ / เป้าหมาย / ผลงาน (17 ธ.ค. 2569) — ใช้ในหน้าต่างตัวชี้วัด ข้อย่อย และกิจกรรม (kpi-manage)
// รับค่าที่เก็บไว้ [value] (JSON/object) → แก้ในหน้าต่าง → ส่งค่าใหม่ทาง (formatChange) (ValueFormat | null = ตัวเลขทุกช่อง)
// และ (errorChange) (ข้อความผิดพลาด | null) — กติกาตรวจ = normalizeValueFormat ตัวเดียวกับ backend
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  DecideMode, PRESET_OPTIONS, VALUE_FORMAT_LABEL, VALUE_FORMAT_TYPES, ValueFormat, ValueFormatField, ValueFormatType,
  normalizeValueFormat, parseValueFormat,
} from './kpi-value-format';

export interface FieldDraft { type: ValueFormatType; optionsText: string; pass: string[]; }
export interface ValueFormatDraft { criterion: FieldDraft; target: FieldDraft; result: FieldDraft; decide: DecideMode; }

const FIELD_LABEL: Record<ValueFormatField, string> = { criterion: 'เกณฑ์', target: 'เป้าหมาย', result: 'ผลงาน' };

/** ค่าที่เก็บไว้ → ร่างสำหรับแก้ไข */
export function draftFromFormat(raw: any): ValueFormatDraft {
  const vf = parseValueFormat(raw);
  const f = (k: ValueFormatField): FieldDraft => {
    const s = vf && vf[k];
    return s ? { type: s.type, optionsText: s.type === 'choice' ? s.options.join('\n') : '', pass: (s.pass || []).slice() }
             : { type: 'number', optionsText: '', pass: [] };
  };
  return { criterion: f('criterion'), target: f('target'), result: f('result'), decide: vf?.decide === 'any' ? 'any' : 'latest' };
}

/** ตัวเลือกของช่องตามร่างปัจจุบัน (ตัวเลข = []) */
export function draftOptions(d: FieldDraft): string[] {
  if (d.type === 'number') return [];
  if (d.type === 'choice') {
    const out: string[] = [];
    for (const x of String(d.optionsText || '').split(/\r?\n/)) { const s = x.trim(); if (s && !out.includes(s)) out.push(s); }
    return out;
  }
  return PRESET_OPTIONS[d.type].slice();
}

/** ร่าง → { value, error } (เฉพาะช่องที่แสดงในหน้าต่าง — ช่องอื่นเป็นตัวเลข) */
export function draftToFormat(d: ValueFormatDraft, fields: ValueFormatField[]): { value: ValueFormat | null; error: string | null } {
  const src: any = {};
  for (const k of fields) {
    const fd = d[k];
    if (fd.type === 'number') continue;
    src[k] = { type: fd.type, options: draftOptions(fd) };
    if (k === 'result') src[k].pass = fd.pass.filter(p => draftOptions(fd).includes(p));
  }
  if (src.result) src.decide = d.decide;
  return normalizeValueFormat(src);
}

@Component({
  selector: 'app-value-format-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
  <div class="value-format-editor border border-violet-200 rounded-xl p-3 bg-violet-50/40" data-value-format-editor>
    <label class="block text-xs font-bold text-gray-700 mb-1"><i class="fas fa-list-check text-violet-600 mr-1"></i>รูปแบบการกรอก</label>
    <p class="text-[10px] text-gray-500 mb-2">กำหนดว่าช่องใดกรอกเป็นตัวเลข หรือเลือกจากตัวเลือก (เช่น มี/ไม่มี, ผ่าน/ไม่ผ่าน) — ผลงานแบบตัวเลือกตัดสินผ่าน/ไม่ผ่านตามค่าที่กำหนด ร้อยละ = 100 / 0</p>
    <div class="grid grid-cols-1 gap-2">
      <div *ngFor="let k of fields; trackBy: trackField" class="rounded-lg bg-white/70 border border-violet-100 p-2" [attr.data-vf-field]="k">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-bold text-gray-700 w-16">{{ fieldLabel[k] }}</span>
          <select class="vf-type flex-1 min-w-[180px] px-2 py-1 border rounded-lg text-sm bg-white" [(ngModel)]="draft[k].type" (ngModelChange)="onTypeChange(k)">
            <option *ngFor="let t of types" [value]="t">{{ typeLabel[t] }}</option>
          </select>
        </div>
        <div *ngIf="draft[k].type === 'choice'" class="mt-1.5">
          <textarea class="vf-options w-full px-2 py-1 border rounded-lg text-sm bg-white" rows="3" [(ngModel)]="draft[k].optionsText" (ngModelChange)="onOptionsChange(k)"
                    placeholder="บรรทัดละ 1 ตัวเลือก เช่น&#10;ดี&#10;พอใช้&#10;ปรับปรุง"></textarea>
        </div>
        <div *ngIf="k === 'result' && draft.result.type !== 'number'" class="mt-1.5 text-xs">
          <div class="text-gray-600 mb-1">ค่าที่นับว่า <b class="text-emerald-700">ผ่าน</b>:</div>
          <div class="flex flex-wrap gap-x-3 gap-y-1">
            <label *ngFor="let o of options.result; trackBy: trackOpt" class="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" class="vf-pass" [checked]="draft.result.pass.includes(o)" (change)="togglePass(o, $any($event.target).checked)"> {{ o }}
            </label>
          </div>
          <div class="text-gray-600 mt-2 mb-1">วิธีตัดสินผลงานของปีงบ:</div>
          <div class="flex flex-wrap gap-x-4 gap-y-1">
            <label class="inline-flex items-center gap-1 cursor-pointer"><input type="radio" class="vf-decide" name="vf-decide-{{ uid }}" value="latest" [(ngModel)]="draft.decide" (ngModelChange)="emit()"> ผลงานเดือนล่าสุดที่กรอก</label>
            <label class="inline-flex items-center gap-1 cursor-pointer"><input type="radio" class="vf-decide" name="vf-decide-{{ uid }}" value="any" [(ngModel)]="draft.decide" (ngModelChange)="emit()"> มีเดือนใดผ่าน = ผ่าน</label>
          </div>
          <p class="text-[10px] text-violet-700 mt-1">ใช้ร่วมกับสูตรคำนวณผลงาน ตัวชี้วัดสะสม หรือผลงาน/ร้อยละแบบกรอกเองไม่ได้ — รายงานสรุปผลนับเป็นจำนวนหน่วยบริการที่ผ่าน (ยังไม่กรอก = ไม่ผ่าน)</p>
        </div>
      </div>
    </div>
    <p *ngIf="error" class="vf-error text-[11px] text-red-600 mt-2"><i class="fas fa-triangle-exclamation mr-1"></i>{{ error }}</p>
  </div>`,
})
export class ValueFormatEditorComponent implements OnChanges {
  private static _seq = 0;
  @Input() value: any = null;
  @Input() fields: ValueFormatField[] = ['criterion', 'target', 'result'];
  @Output() formatChange = new EventEmitter<ValueFormat | null>();
  @Output() errorChange = new EventEmitter<string | null>();

  readonly uid = ++ValueFormatEditorComponent._seq;
  readonly types = VALUE_FORMAT_TYPES;
  readonly typeLabel = VALUE_FORMAT_LABEL;
  readonly fieldLabel = FIELD_LABEL;
  draft: ValueFormatDraft = draftFromFormat(null);
  options: Record<ValueFormatField, string[]> = { criterion: [], target: [], result: [] };
  error: string | null = null;

  ngOnChanges(ch: SimpleChanges) {
    if (ch['value'] || ch['fields']) {
      this.draft = draftFromFormat(this.value);
      this.refreshOptions();
      this.error = draftToFormat(this.draft, this.fields).error;
    }
  }

  trackField = (_: number, k: string) => k;
  trackOpt = (_: number, o: string) => o;

  private refreshOptions() {
    for (const k of ['criterion', 'target', 'result'] as ValueFormatField[]) this.options[k] = draftOptions(this.draft[k]);
  }

  onTypeChange(k: ValueFormatField) {
    const fd = this.draft[k];
    if (k === 'result') fd.pass = fd.type === 'choice' ? [] : (PRESET_OPTIONS[fd.type] ? [PRESET_OPTIONS[fd.type][0]] : []);
    this.emit();
  }

  onOptionsChange(k: ValueFormatField) {
    if (k === 'result') this.draft.result.pass = this.draft.result.pass.filter(p => draftOptions(this.draft.result).includes(p));
    this.emit();
  }

  togglePass(o: string, on: boolean) {
    const p = this.draft.result.pass.filter(x => x !== o);
    if (on) p.push(o);
    this.draft.result.pass = draftOptions(this.draft.result).filter(x => p.includes(x));   // คงลำดับตามตัวเลือก
    this.emit();
  }

  emit() {
    this.refreshOptions();
    const r = draftToFormat(this.draft, this.fields);
    this.error = r.error;
    this.errorChange.emit(r.error);
    this.formatChange.emit(r.value);
  }
}
