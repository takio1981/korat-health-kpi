// กลุ่มงานของฉัน — หน้าต่างเดียว 2 แท็บ: "ขอเพิ่มกลุ่มงาน" (กลุ่มงานเพิ่มเติม) กับ "ขอเปลี่ยนกลุ่มงาน" (กลุ่มงานหลัก) (3 ธ.ค. 2569 — ผู้ใช้เลือกรวมเป็นหน้าต่างเดียว)
// เปิดจากเมนูโปรไฟล์ (layout) ทุกสิทธิ์ยกเว้น super_admin | เนื้อหาแต่ละแท็บคือคอมโพเนนต์เดิมในโหมดฝัง (embedded)
import { Component, ViewChild, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MyDepartmentsComponent } from './my-departments';
import { MyDeptChangeComponent } from './my-dept-change';

export type DeptHubTab = 'add' | 'change';

@Component({
  selector: 'app-my-dept-hub',
  standalone: true,
  imports: [CommonModule, MyDepartmentsComponent, MyDeptChangeComponent],
  template: `
  <div *ngIf="show" class="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4" (click)="close()">
    <div id="my-dept-hub-modal" class="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-auto card-scroll" (click)="$event.stopPropagation()">
      <div class="flex items-center justify-between p-4 border-b border-gray-100">
        <h3 class="text-lg font-bold text-gray-800"><i class="fas fa-building text-blue-500 me-2"></i>กลุ่มงานของฉัน</h3>
        <button type="button" (click)="close()" class="text-gray-400 hover:text-gray-600"><i class="fas fa-times"></i></button>
      </div>
      <div class="px-4 pt-3 flex gap-2">
        <button type="button" id="tab-dept-add" (click)="select('add')" class="px-3 py-1.5 rounded-lg text-xs font-bold border" [ngClass]="tab === 'add' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-700 border-blue-200'"><i class="fas fa-plus me-1"></i>ขอเพิ่มกลุ่มงาน</button>
        <button type="button" id="tab-dept-change" (click)="select('change')" class="px-3 py-1.5 rounded-lg text-xs font-bold border" [ngClass]="tab === 'change' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-sky-700 border-sky-200'"><i class="fas fa-right-left me-1"></i>ขอเปลี่ยนกลุ่มงาน</button>
      </div>
      <div class="px-4 pt-2 text-[11px] text-gray-500">
        <span *ngIf="tab === 'add'">เพิ่มกลุ่มงาน = ดูแลตัวชี้วัดของกลุ่มงานอื่นด้วย โดย<b>คงกลุ่มงานหลักเดิม</b> (ผู้ดูแลระบบสูงสุด หรือผู้ดูแล สสจ. ของกลุ่มงานนั้นอนุมัติ)</span>
        <span *ngIf="tab === 'change'">เปลี่ยนกลุ่มงาน = ย้าย<b>กลุ่มงานหลัก</b>ของท่านไปกลุ่มงานใหม่ (ผู้ดูแลระบบสูงสุดเท่านั้นที่อนุมัติ)</span>
      </div>
      <div [hidden]="tab !== 'add'"><app-my-departments #addTab [embedded]="true"></app-my-departments></div>
      <div [hidden]="tab !== 'change'"><app-my-dept-change #changeTab [embedded]="true"></app-my-dept-change></div>
    </div>
  </div>`,
})
export class MyDeptHubComponent {
  private cdr = inject(ChangeDetectorRef);
  @ViewChild('addTab') addTab?: MyDepartmentsComponent;
  @ViewChild('changeTab') changeTab?: MyDeptChangeComponent;
  show = false;
  tab: DeptHubTab = 'add';

  /** เปิดหน้าต่าง — ไม่ระบุแท็บ = ขอเพิ่มกลุ่มงาน (แท็บแรก) */
  open(tab: DeptHubTab = 'add') {
    this.show = true;
    this.tab = tab;
    this.cdr.detectChanges();   // สร้างคอมโพเนนต์ในแท็บก่อนโหลดข้อมูล (ViewChild เกิดหลังเปิด)
    this.addTab?.load();
    this.changeTab?.load();
  }
  close() { this.show = false; this.cdr.detectChanges(); }
  select(tab: DeptHubTab) { this.tab = tab; this.cdr.detectChanges(); }
}
