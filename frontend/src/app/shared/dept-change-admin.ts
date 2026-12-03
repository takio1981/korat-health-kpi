// super_admin พิจารณาคำขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลัก) (3 ธ.ค. 2569) — ใช้ในหน้าจัดการผู้ใช้งาน (ปุ่มแสดงเฉพาะ super_admin)
// backend: GET /dept-change-requests, POST /dept-change-requests/:id/approve|reject (requireSuperAdminStrict — ผู้ดูแลอื่นเรียกได้ 403)
import { Component, EventEmitter, Output, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import Swal from 'sweetalert2';
import { AuthService } from '../services/auth';

@Component({
  selector: 'app-dept-change-admin',
  standalone: true,
  imports: [CommonModule],
  template: `
  <div *ngIf="showList" class="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4" (click)="showList = false">
    <div id="dept-change-modal" class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col" (click)="$event.stopPropagation()">
      <div class="flex items-center justify-between p-4 border-b border-gray-100">
        <h3 class="text-lg font-bold text-gray-800"><i class="fas fa-right-left text-blue-500 me-2"></i>คำขอเปลี่ยนกลุ่มงาน</h3>
        <button type="button" (click)="showList = false" class="text-gray-400 hover:text-gray-600"><i class="fas fa-times"></i></button>
      </div>
      <div class="p-4 overflow-auto card-scroll text-sm">
        <p class="text-[11px] text-gray-500 mb-2">อนุมัติได้เฉพาะผู้ดูแลระบบสูงสุด (Super Admin) — อนุมัติแล้วกลุ่มงานหลักของผู้ใช้เปลี่ยนทันที และผู้ใช้ต้องเข้าสู่ระบบใหม่</p>
        <table class="w-full text-xs">
          <thead class="bg-blue-50 text-blue-900"><tr><th class="px-2 py-2 text-left">ผู้ใช้</th><th class="px-2 py-2 text-left">ขอเปลี่ยน</th><th class="px-2 py-2 text-left">เหตุผล</th><th class="px-2 py-2"></th></tr></thead>
          <tbody>
            <tr *ngFor="let r of requests" class="border-t border-gray-100 dept-change-row">
              <td class="px-2 py-2">{{ r.firstname }} {{ r.lastname }}<div class="text-[10px] text-gray-400">{{ r.username }} · {{ r.role }} · {{ r.hospcode || '-' }}</div></td>
              <td class="px-2 py-2"><span class="text-gray-500">{{ r.from_dept_name || 'ไม่ระบุ' }}</span><br><i class="fas fa-arrow-down text-[9px] text-gray-400"></i> <b class="text-blue-700">{{ r.to_dept_name }}</b></td>
              <td class="px-2 py-2 text-gray-600">
                <ul class="list-disc ps-4"><li *ngFor="let l of r.reason_labels">{{ l }}</li></ul>
                <div *ngIf="r.request_note" class="mt-0.5">รายละเอียด: {{ r.request_note }}</div>
                <div class="text-[10px] text-gray-400">{{ r.requested_at | date:'d MMM yy HH:mm' }}</div></td>
              <td class="px-2 py-2 text-right whitespace-nowrap">
                <button type="button" (click)="decide(r, true)" class="px-2 py-1 rounded-lg bg-green-600 text-white font-bold me-1 btn-dept-approve"><i class="fas fa-check me-1"></i>อนุมัติ</button>
                <button type="button" (click)="decide(r, false)" class="px-2 py-1 rounded-lg bg-white border border-red-300 text-red-700 font-bold btn-dept-reject"><i class="fas fa-times me-1"></i>ไม่อนุมัติ</button>
              </td>
            </tr>
            <tr *ngIf="!requests.length"><td colspan="4" class="px-2 py-4 text-center text-gray-400">ไม่มีคำขอเปลี่ยนกลุ่มงานที่รออนุมัติ</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>`,
})
export class DeptChangeAdminComponent {
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  @Output() changed = new EventEmitter<void>();
  @Output() pendingChange = new EventEmitter<number>();

  showList = false;
  requests: any[] = [];

  load() {
    this.auth.apiGet('/dept-change-requests').subscribe({
      next: (r: any) => {
        this.requests = r?.data?.requests || [];
        this.pendingChange.emit(this.requests.length);
        this.cdr.detectChanges();
      },
      error: () => { this.requests = []; this.cdr.detectChanges(); },
    });
  }
  openList() { this.showList = true; this.load(); }

  decide(r: any, approve: boolean) {
    const go = (note: string) => this.auth.apiPost(`/dept-change-requests/${r.id}/${approve ? 'approve' : 'reject'}`, { note }).subscribe({
      next: (res: any) => {
        Swal.fire({ icon: 'success', title: 'สำเร็จ', text: res?.message || '', timer: 2200, showConfirmButton: false });
        this.load(); this.changed.emit();
      },
      error: (e: any) => Swal.fire('ผิดพลาด', e?.error?.message || 'ดำเนินการไม่สำเร็จ', 'error'),
    });
    if (approve) {
      Swal.fire({
        title: 'อนุมัติการเปลี่ยนกลุ่มงาน', icon: 'question',
        html: `${r.firstname || ''} ${r.lastname || ''} (${r.username})<br><b>${r.from_dept_name || 'ไม่ระบุ'} → ${r.to_dept_name}</b><br><span style="font-size:12px;color:#6b7280">ผู้ใช้จะถูกออกจากระบบและต้องเข้าสู่ระบบใหม่</span>`,
        showCancelButton: true, confirmButtonText: 'อนุมัติ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#10b981',
      }).then(x => { if (x.isConfirmed) go(''); });
      return;
    }
    Swal.fire({
      title: 'ไม่อนุมัติคำขอ', input: 'textarea', inputPlaceholder: 'เหตุผล (ส่งถึงผู้ใช้)', showCancelButton: true,
      confirmButtonText: 'ไม่อนุมัติ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626',
      inputValidator: (v: string) => (String(v || '').trim() ? null : 'กรุณาระบุเหตุผล'),
    }).then(x => { if (x.isConfirmed) go(String(x.value).trim()); });
  }
}
