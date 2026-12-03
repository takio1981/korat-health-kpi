// ขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลัก) (3 ธ.ค. 2569) — ผู้ใช้/ผู้ดูแลทุกระดับ (ยกเว้น super_admin) เลือกกลุ่มงานใหม่ + เหตุผล (checkbox)
// → ผู้ดูแลระบบสูงสุด (super_admin) เท่านั้นที่อนุมัติ | เปิดจากเมนูโปรไฟล์ (layout)
// backend: GET|POST /my-dept-change, POST /dept-change-requests/:id/cancel — รายการเหตุผลมาจาก backend (ไม่ hardcode ซ้ำ)
import { Component, Input, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { AuthService } from '../services/auth';

export const DEPT_CHANGE_STATUS: Record<string, string> = { pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ', cancelled: 'ยกเลิกแล้ว' };

/** รหัสเหตุผลที่ต้องระบุรายละเอียดเพิ่ม — ตรงกับ api services/user-dept-change.js */
export const DEPT_CHANGE_NOTE_REQUIRED = 'other';

/** ตรวจฟอร์มก่อนส่ง (ฟังก์ชันล้วน) → ข้อความที่ต้องแก้ หรือ null เมื่อส่งได้ */
export function deptChangeFormError(toDept: number | '' | null, reasons: string[], note: string): string | null {
  if (!toDept) return 'กรุณาเลือกกลุ่มงานที่ต้องการเปลี่ยนไป';
  if (!reasons.length) return 'กรุณาเลือกเหตุผลอย่างน้อย 1 ข้อ';
  if (reasons.includes(DEPT_CHANGE_NOTE_REQUIRED) && !String(note || '').trim()) return 'กรุณาระบุรายละเอียดของเหตุผล "อื่น ๆ"';
  return null;
}

@Component({
  selector: 'app-my-dept-change',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
  <ng-container *ngIf="embedded; else modalTpl"><ng-container *ngTemplateOutlet="bodyTpl"></ng-container></ng-container>
  <ng-template #modalTpl>
  <div *ngIf="show" class="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4" (click)="close()">
    <div id="my-dept-change-modal" class="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-auto card-scroll" (click)="$event.stopPropagation()">
      <div class="flex items-center justify-between p-4 border-b border-gray-100">
        <h3 class="text-lg font-bold text-gray-800"><i class="fas fa-right-left text-blue-500 me-2"></i>ขอเปลี่ยนกลุ่มงาน</h3>
        <button type="button" (click)="close()" class="text-gray-400 hover:text-gray-600"><i class="fas fa-times"></i></button>
      </div>
      <ng-container *ngTemplateOutlet="bodyTpl"></ng-container>
    </div>
  </div>
  </ng-template>
  <ng-template #bodyTpl>
      <div class="p-4 space-y-3 text-sm" *ngIf="data; else loadingTpl">
        <div class="flex items-center gap-2">
          <span class="text-xs text-gray-500">กลุ่มงานปัจจุบัน</span>
          <span id="my-dept-change-current" class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{{ data.current?.dept_name || 'ไม่ระบุ' }}</span>
        </div>
        <div *ngIf="!data.eligible" class="text-xs text-gray-500 bg-gray-50 rounded-lg p-2">บัญชีผู้ดูแลระบบสูงสุดไม่ใช้การขอเปลี่ยนกลุ่มงาน (แก้ไขได้ที่หน้าจัดการผู้ใช้งานโดยตรง)</div>

        <div *ngIf="data.pending as p" id="my-dept-change-pending" class="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
          <div class="text-xs font-bold text-amber-800"><i class="fas fa-hourglass-half me-1"></i>คำขอรออนุมัติ: {{ p.from_dept_name || 'ไม่ระบุ' }} → {{ p.to_dept_name }}</div>
          <div class="text-[11px] text-amber-900">เหตุผล: {{ p.reason_labels.join(', ') }}<span *ngIf="p.request_note"> ({{ p.request_note }})</span></div>
          <div class="text-[11px] text-amber-700">ผู้อนุมัติ: ผู้ดูแลระบบสูงสุด (Super Admin) — อนุมัติแล้วต้องเข้าสู่ระบบใหม่</div>
          <button type="button" id="btn-my-dept-change-cancel" (click)="cancel(p)" class="text-[11px] text-gray-600 underline">ยกเลิกคำขอ</button>
        </div>

        <div *ngIf="data.eligible && !data.pending" id="my-dept-change-form" class="rounded-xl border border-blue-100 bg-blue-50 p-3 space-y-2">
          <select [(ngModel)]="toDept" id="my-dept-change-select" class="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white text-sm">
            <option [ngValue]="''">-- เลือกกลุ่มงานที่ต้องการเปลี่ยนไป --</option>
            <option *ngFor="let d of data.available" [ngValue]="d.id">{{ d.dept_name }}</option>
          </select>
          <div class="text-xs font-bold text-gray-700">เหตุผล (เลือกได้มากกว่า 1 ข้อ)</div>
          <div class="space-y-1" id="my-dept-change-reasons">
            <label *ngFor="let r of data.reasons" class="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
              <input type="checkbox" class="mt-0.5 dept-reason-cb" [id]="'dept-change-reason-' + r.code" [checked]="reasons.includes(r.code)" (change)="toggleReason(r.code, $any($event.target).checked)">
              <span>{{ r.label }}</span>
            </label>
          </div>
          <textarea [(ngModel)]="note" id="my-dept-change-note" rows="2" maxlength="500" [placeholder]="needNote ? 'รายละเอียดของเหตุผล (จำเป็น)' : 'รายละเอียดเพิ่มเติม (ไม่บังคับ)'" class="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white text-sm"></textarea>
          <div class="text-[11px] text-blue-700">ผู้อนุมัติ: ผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น — อนุมัติแล้วต้องเข้าสู่ระบบใหม่</div>
          <button type="button" id="btn-my-dept-change-request" (click)="request()" [disabled]="busy || !!formError" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"><i class="fas fa-paper-plane me-1"></i>ส่งคำขอ</button>
        </div>

        <div *ngIf="history.length" class="space-y-1">
          <div class="text-xs font-bold text-gray-600">ประวัติคำขอ</div>
          <div *ngFor="let x of history" class="flex items-start gap-2 text-[11px] border-t border-gray-100 pt-1 dept-change-history">
            <div class="min-w-0">
              <div class="text-gray-700">{{ x.from_dept_name || 'ไม่ระบุ' }} → {{ x.to_dept_name }}</div>
              <div class="text-red-600" *ngIf="x.status === 'rejected' && x.decision_note">เหตุผลที่ไม่อนุมัติ: {{ x.decision_note }}</div>
            </div>
            <span class="ms-auto px-2 py-0.5 rounded-full font-bold whitespace-nowrap"
                  [ngClass]="x.status === 'approved' ? 'bg-green-100 text-green-700' : x.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'">{{ statusLabel(x.status) }}</span>
          </div>
        </div>
      </div>
      <ng-template #loadingTpl><div class="p-6 text-center text-gray-400 text-sm"><i class="fas fa-spinner fa-spin me-1"></i>กำลังโหลด...</div></ng-template>
  </ng-template>`,
})
export class MyDeptChangeComponent {
  /** true = ฝังในหน้าต่างรวม (my-dept-hub) — ไม่วาดกรอบหน้าต่างของตัวเอง */
  @Input() embedded = false;
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  show = false;
  data: any = null;
  history: any[] = [];
  toDept: number | '' = '';
  reasons: string[] = [];
  note = '';
  busy = false;
  statusLabel = (s: string) => DEPT_CHANGE_STATUS[s] || s;

  get needNote(): boolean { return this.reasons.includes(DEPT_CHANGE_NOTE_REQUIRED); }
  get formError(): string | null { return deptChangeFormError(this.toDept, this.reasons, this.note); }

  open() { this.show = true; this.load(); }
  close() { this.show = false; this.cdr.detectChanges(); }

  toggleReason(code: string, on: boolean) {
    this.reasons = on ? [...new Set([...this.reasons, code])] : this.reasons.filter(c => c !== code);
    this.cdr.detectChanges();
  }

  load() {
    this.data = null;
    this.auth.apiGet('/my-dept-change').subscribe({
      next: (r: any) => {
        this.data = r?.data || null;
        this.history = (this.data?.requests || []).filter((x: any) => x.status !== 'pending');
        this.toDept = ''; this.reasons = []; this.note = '';
        this.cdr.detectChanges();
      },
      error: (e: any) => { this.show = false; Swal.fire('ผิดพลาด', e?.error?.message || 'โหลดข้อมูลไม่สำเร็จ', 'error'); this.cdr.detectChanges(); },
    });
  }

  request() {
    if (this.formError || this.busy) return;
    this.busy = true;
    this.auth.apiPost('/my-dept-change', { to_dept_id: this.toDept, reasons: this.reasons, note: this.note.trim() }).subscribe({
      next: (r: any) => { this.busy = false; this.load(); Swal.fire({ icon: 'success', title: 'ส่งคำขอแล้ว', text: r?.message || '', timer: 2500, showConfirmButton: false }); },
      error: (e: any) => { this.busy = false; Swal.fire('ส่งคำขอไม่สำเร็จ', e?.error?.message || 'เกิดข้อผิดพลาด', 'error'); this.cdr.detectChanges(); },
    });
  }

  cancel(p: any) {
    this.auth.apiPost(`/dept-change-requests/${p.id}/cancel`, {}).subscribe({
      next: () => this.load(),
      error: (e: any) => Swal.fire('ผิดพลาด', e?.error?.message || 'ยกเลิกไม่สำเร็จ', 'error'),
    });
  }
}
