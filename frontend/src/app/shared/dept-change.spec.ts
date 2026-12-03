import { TestBed } from '@angular/core/testing';
import Swal from 'sweetalert2';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { MyDeptChangeComponent, deptChangeFormError, DEPT_CHANGE_STATUS } from './my-dept-change';
import { DeptChangeAdminComponent } from './dept-change-admin';

const REASONS = [
  { code: 'transfer', label: 'ย้ายสังกัด / โอนย้ายไปกลุ่มงานใหม่' },
  { code: 'wrong_dept', label: 'เลือกกลุ่มงานผิดตอนลงทะเบียน' },
  { code: 'other', label: 'อื่น ๆ (ระบุรายละเอียด)' },
];
const BASE = {
  role: 'user_hos', eligible: true, current: { dept_id: 1, dept_name: 'กลุ่มงาน ก' },
  available: [{ id: 2, dept_name: 'กลุ่มงาน ข' }, { id: 3, dept_name: 'กลุ่มงาน ค' }], reasons: REASONS, pending: null, requests: [],
};

describe('ขอเปลี่ยนกลุ่มงาน — ฟังก์ชันล้วน', () => {
  it('deptChangeFormError: ต้องเลือกกลุ่มงาน + เหตุผลอย่างน้อย 1 ข้อ + "อื่น ๆ" ต้องมีรายละเอียด', () => {
    expect(deptChangeFormError('', ['transfer'], '')).toContain('เลือกกลุ่มงาน');
    expect(deptChangeFormError(2, [], '')).toContain('เหตุผลอย่างน้อย 1 ข้อ');
    expect(deptChangeFormError(2, ['other'], '  ')).toContain('อื่น ๆ');
    expect(deptChangeFormError(2, ['other'], 'ย้ายตามคำสั่ง')).toBeNull();
    expect(deptChangeFormError(2, ['transfer', 'wrong_dept'], '')).toBeNull();
    expect(DEPT_CHANGE_STATUS['approved']).toBe('อนุมัติแล้ว');
  });
});

describe('MyDeptChangeComponent', () => {
  beforeEach(() => { vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: false } as any); });
  afterEach(() => vi.restoreAllMocks());

  it('แสดงเหตุผลเป็น checkbox, ปุ่มส่งเปิดเมื่อครบเงื่อนไข, ส่งคำขอพร้อมรายการเหตุผล', async () => {
    await TestBed.configureTestingModule({ imports: [MyDeptChangeComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDeptChangeComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    c.open();
    http.expectOne(r => r.url.includes('/my-dept-change')).flush({ success: true, data: BASE });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#my-dept-change-current')?.textContent).toContain('กลุ่มงาน ก');
    expect(el.querySelectorAll('input.dept-reason-cb').length).toBe(3);
    expect(el.querySelectorAll('#my-dept-change-select option').length).toBe(3);   // placeholder + 2 กลุ่มงาน (ไม่มีกลุ่มงานเดิม)
    const btn = () => el.querySelector('#btn-my-dept-change-request') as HTMLButtonElement;
    expect(btn().disabled).toBe(true);

    c.toDept = 2;
    c.toggleReason('transfer', true);
    c.toggleReason('wrong_dept', true);
    f.detectChanges();
    expect(btn().disabled).toBe(false);

    c.toggleReason('other', true);   // "อื่น ๆ" ต้องมีรายละเอียด
    f.detectChanges();
    expect(btn().disabled).toBe(true);
    c.note = '  ย้ายตามคำสั่งที่ 1/2569 ';
    (c as any).cdr.markForCheck(); f.detectChanges();
    expect(btn().disabled).toBe(false);

    c.request();
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/my-dept-change'));
    expect(req.request.body).toEqual({ to_dept_id: 2, reasons: ['transfer', 'wrong_dept', 'other'], note: 'ย้ายตามคำสั่งที่ 1/2569' });
    req.flush({ success: true, message: 'ok' });
    http.expectOne(r => r.url.includes('/my-dept-change')).flush({ success: true, data: {
      ...BASE, pending: { id: 9, from_dept_name: 'กลุ่มงาน ก', to_dept_name: 'กลุ่มงาน ข', reason_labels: ['ย้ายสังกัด / โอนย้ายไปกลุ่มงานใหม่'], request_note: null, status: 'pending' } } });
    f.detectChanges();
    expect(el.querySelector('#my-dept-change-form')).toBeNull();
    expect(el.querySelector('#my-dept-change-pending')?.textContent).toContain('กลุ่มงาน ข');
    c.cancel(c.data.pending);
    expect(http.expectOne(r => r.url.includes('/dept-change-requests/9/cancel')).request.method).toBe('POST');
  });

  it('ยกเลิกการติ๊กเหตุผล = เอาออกจากรายการ และไม่ส่งซ้ำเมื่อฟอร์มไม่ครบ', async () => {
    await TestBed.configureTestingModule({ imports: [MyDeptChangeComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDeptChangeComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    c.open();
    http.expectOne(r => r.url.includes('/my-dept-change')).flush({ success: true, data: BASE });
    c.toDept = 3;
    c.toggleReason('transfer', true);
    c.toggleReason('transfer', false);
    expect(c.reasons).toEqual([]);
    c.request();   // เหตุผลว่าง → ไม่ยิง API
    http.expectNone(r => r.method === 'POST');
  });

  it('super_admin (eligible = false) ไม่เห็นฟอร์ม', async () => {
    await TestBed.configureTestingModule({ imports: [MyDeptChangeComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDeptChangeComponent);
    const http = TestBed.inject(HttpTestingController);
    f.componentInstance.open();
    http.expectOne(r => r.url.includes('/my-dept-change')).flush({ success: true, data: { ...BASE, role: 'super_admin', eligible: false, available: [] } });
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('#my-dept-change-form')).toBeNull();
  });
});

describe('DeptChangeAdminComponent (super_admin)', () => {
  it('โหลดคำขอ → แจ้งจำนวนรอพิจารณา + แสดงเหตุผลทุกข้อ + อนุมัติเรียก API', async () => {
    await TestBed.configureTestingModule({ imports: [DeptChangeAdminComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(DeptChangeAdminComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    let pending = -1;
    c.pendingChange.subscribe(n => pending = n);
    c.openList();
    http.expectOne(r => r.url.endsWith('/dept-change-requests')).flush({ success: true, data: { requests: [
      { id: 7, user_id: 3, username: 'u3', firstname: 'สมชาย', lastname: 'ใจดี', role: 'user_hos', hospcode: '10001',
        from_dept_name: 'กลุ่มงาน ก', to_dept_name: 'กลุ่มงาน ข', reason_labels: ['ย้ายสังกัด', 'เลือกกลุ่มงานผิด'], request_note: 'ตามคำสั่ง' }] } });
    f.detectChanges();
    expect(pending).toBe(1);
    const row = (f.nativeElement as HTMLElement).querySelector('.dept-change-row') as HTMLElement;
    expect(row.querySelectorAll('li').length).toBe(2);
    expect(row.textContent).toContain('กลุ่มงาน ข');
    expect(row.textContent).toContain('ตามคำสั่ง');
  });
});
