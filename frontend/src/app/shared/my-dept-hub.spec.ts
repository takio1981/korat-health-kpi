import { TestBed } from '@angular/core/testing';
import Swal from 'sweetalert2';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { MyDeptHubComponent } from './my-dept-hub';
import { MyDepartmentsComponent, deptAddFormError } from './my-departments';

const ADD_REASONS = [
  { code: 'indicator_owner', label: 'รับผิดชอบตัวชี้วัดของกลุ่มงานนี้ร่วมด้วย' },
  { code: 'follow_up', label: 'ต้องติดตาม/ตรวจสอบผลงานตัวชี้วัดของกลุ่มงานนี้' },
  { code: 'other', label: 'อื่น ๆ (ระบุรายละเอียด)' },
];
const ADD_DATA = { eligible: true, primary: { dept_id: 1, dept_name: 'ก' }, extras: [], available: [{ id: 7, dept_name: 'ค' }], reasons: ADD_REASONS };
const CHANGE_DATA = {
  role: 'admin_hos', eligible: true, current: { dept_id: 1, dept_name: 'ก' }, available: [{ id: 2, dept_name: 'ข' }],
  reasons: [{ code: 'transfer', label: 'ย้ายสังกัด' }], pending: null, requests: [],
};

describe('ขอเพิ่มกลุ่มงาน — ฟังก์ชันล้วน', () => {
  it('deptAddFormError: ต้องเลือกกลุ่มงาน + เหตุผล >= 1 ข้อ + "อื่น ๆ" ต้องมีรายละเอียด', () => {
    expect(deptAddFormError(null, ['follow_up'], '')).toContain('เลือกกลุ่มงาน');
    expect(deptAddFormError(7, [], '')).toContain('เหตุผลอย่างน้อย 1 ข้อ');
    expect(deptAddFormError(7, ['other'], ' ')).toContain('อื่น ๆ');
    expect(deptAddFormError(7, ['other'], 'ช่วยงานโครงการ')).toBeNull();
    expect(deptAddFormError(7, ['indicator_owner', 'follow_up'], '')).toBeNull();
  });
});

describe('MyDepartmentsComponent — เหตุผลแบบ checkbox', () => {
  beforeEach(() => { vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: false } as any); });
  afterEach(() => vi.restoreAllMocks());

  it('ปุ่มส่งเปิดเมื่อเลือกกลุ่มงาน + เหตุผล และไม่ส่งถ้าไม่ได้เลือกเหตุผล', async () => {
    await TestBed.configureTestingModule({ imports: [MyDepartmentsComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDepartmentsComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    c.open();
    http.expectOne(r => r.url.includes('/my-departments')).flush({ success: true, data: ADD_DATA });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('input.dept-add-reason-cb').length).toBe(3);
    const btn = () => el.querySelector('#btn-my-dept-request') as HTMLButtonElement;
    expect(btn().disabled).toBe(true);
    c.reqDept = 7;
    c.request();   // ยังไม่เลือกเหตุผล → ไม่ยิง API
    http.expectNone(r => r.method === 'POST');
    c.toggleReason('other', true);
    f.detectChanges();
    expect(btn().disabled).toBe(true);   // "อื่น ๆ" ต้องมีรายละเอียด
    c.reqNote = 'ช่วยงานโครงการ';
    (c as any).cdr.markForCheck(); f.detectChanges();
    expect(btn().disabled).toBe(false);
  });
});

describe('MyDeptHubComponent (หน้าต่างเดียว 2 แท็บ)', () => {
  beforeEach(() => { vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: false } as any); });
  afterEach(() => vi.restoreAllMocks());

  it('เปิดแล้วโหลดทั้ง 2 แท็บ, สลับแท็บแสดง/ซ่อนเนื้อหา, แท็บแรก = ขอเพิ่มกลุ่มงาน', async () => {
    await TestBed.configureTestingModule({ imports: [MyDeptHubComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDeptHubComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    c.open();
    http.expectOne(r => r.url.endsWith('/my-departments')).flush({ success: true, data: ADD_DATA });
    http.expectOne(r => r.url.endsWith('/my-dept-change')).flush({ success: true, data: CHANGE_DATA });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#my-dept-hub-modal')).toBeTruthy();
    expect(el.querySelectorAll('#my-departments-modal, #my-dept-change-modal').length).toBe(0);   // โหมดฝัง = ไม่มีกรอบหน้าต่างซ้อน
    const wrap = (sel: string, tag: string) => (el.querySelector(sel) as HTMLElement).closest(tag)!.parentElement as HTMLElement;   // div[hidden] ของแท็บ
    expect(c.tab).toBe('add');
    expect(wrap('#my-dept-request', 'app-my-departments').hidden).toBe(false);
    expect(wrap('#my-dept-change-form', 'app-my-dept-change').hidden).toBe(true);
    (el.querySelector('#tab-dept-change') as HTMLButtonElement).click();
    f.detectChanges();
    expect(c.tab).toBe('change');
    expect(wrap('#my-dept-request', 'app-my-departments').hidden).toBe(true);
    expect(wrap('#my-dept-change-form', 'app-my-dept-change').hidden).toBe(false);
  });

  it('open("change") เปิดที่แท็บขอเปลี่ยนกลุ่มงาน และ close() ปิดหน้าต่าง', async () => {
    await TestBed.configureTestingModule({ imports: [MyDeptHubComponent], providers: testProviders }).compileComponents();
    const f = TestBed.createComponent(MyDeptHubComponent);
    const c = f.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    c.open('change');
    http.expectOne(r => r.url.endsWith('/my-departments')).flush({ success: true, data: ADD_DATA });
    http.expectOne(r => r.url.endsWith('/my-dept-change')).flush({ success: true, data: CHANGE_DATA });
    expect(c.tab).toBe('change');
    c.close();
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('#my-dept-hub-modal')).toBeNull();
  });
});
