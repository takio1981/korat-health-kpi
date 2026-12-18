// ป้ายตัวเลขเมนู "จัดการผู้ใช้งาน" รวมคำขอ 3 หัวข้อ (18 ธ.ค. 2569)
import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { AuthService } from '../services/auth';
import { pendingBreakdownFrom, pendingTotal, pendingUsersTitle, EMPTY_PENDING_USERS } from './pending-users';

describe('pending-users — ฟังก์ชันล้วน', () => {
  it('อ่านคำตอบ /users/pending-count (backend เดิมไม่มี requests = 0)', () => {
    expect(pendingBreakdownFrom({ count: 2, requests: { dept_add: 1, role_change: 3, dept_change: 4 } }))
      .toEqual({ users: 2, dept_add: 1, role_change: 3, dept_change: 4 });
    expect(pendingBreakdownFrom({ count: 5 })).toEqual({ ...EMPTY_PENDING_USERS, users: 5 });
    expect(pendingBreakdownFrom({ count: -1, requests: { dept_add: 'x' } })).toEqual(EMPTY_PENDING_USERS);
  });

  it('รวมเป็นตัวเลขเดียว + ข้อความแยกหัวข้อ (เฉพาะที่มีรายการ)', () => {
    const b = { users: 1, dept_add: 0, role_change: 2, dept_change: 1 };
    expect(pendingTotal(b)).toBe(4);
    expect(pendingUsersTitle(b)).toBe('ผู้ใช้ลงทะเบียนใหม่รออนุมัติ 1 · คำขอเปลี่ยนสิทธิ์ 2 · คำขอเปลี่ยนกลุ่มงาน 1');
    expect(pendingUsersTitle(EMPTY_PENDING_USERS)).toBe('ไม่มีรายการรอพิจารณา');
  });
});

describe('AuthService — จำนวนรอพิจารณาของเมนูจัดการผู้ใช้งาน', () => {
  afterEach(() => localStorage.removeItem('kpi_page_access'));

  it('refreshPendingUsers รวมผู้ใช้ใหม่ + คำขอ, setPendingUsers/setPendingRequests แก้เฉพาะส่วนของตน', () => {
    TestBed.configureTestingModule({ providers: testProviders });
    const auth = TestBed.inject(AuthService);
    const http = TestBed.inject(HttpTestingController);
    let total = -1; let br: any = null;
    auth.pendingUsers$.subscribe(n => total = n);
    auth.pendingUsersBreakdown$.subscribe(b => br = b);

    auth.refreshPendingUsers();
    http.expectOne(r => r.url.endsWith('/users/pending-count'))
      .flush({ success: true, count: 2, requests: { dept_add: 1, role_change: 1, dept_change: 3 }, total: 7 });
    expect(total).toBe(7);

    auth.setPendingUsers(0);                       // หน้าจัดการผู้ใช้งานโหลดรายชื่อแล้ว ไม่มีผู้ใช้ใหม่รอ — คำขอยังอยู่
    expect(total).toBe(5);
    auth.setPendingRequests({ dept_change: 0 });   // อนุมัติคำขอเปลี่ยนกลุ่มงานครบแล้ว
    expect(total).toBe(2);
    expect(br).toEqual({ users: 0, dept_add: 1, role_change: 1, dept_change: 0 });
    http.verify();
  });
});
