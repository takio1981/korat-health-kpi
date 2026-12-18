import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { UserManagementComponent, permSaveErrorText, userEditPermOn } from './user-management';
import Swal from 'sweetalert2';
import { AuthService } from '../services/auth';
import { testProviders } from '../testing/test-providers';

describe('UserManagementComponent', () => {
  let component: UserManagementComponent;
  let fixture: ComponentFixture<UserManagementComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserManagementComponent],
      providers: testProviders,
    }).compileComponents();

    fixture = TestBed.createComponent(UserManagementComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  const rerender = () => { (component as any).cdr.markForCheck(); fixture.detectChanges(); };
  const users = [
    { id: 1, username: 'u1', firstname: 'ก', lastname: 'ข', role: 'user_hos', dept_id: 1, hospcode: '11000', is_approved: 1, is_active: 1, registered_at: '2026-11-03 09:00:00', approved_at: '2026-11-04 10:30:00' },
    { id: 2, username: 'u2', firstname: 'ค', lastname: 'ง', role: 'user_hos', dept_id: 1, hospcode: '11000', is_approved: 1, is_active: 1, registered_at: null, approved_at: null },
    { id: 3, username: 'u3', firstname: 'จ', lastname: 'ฉ', role: 'user_sso', dept_id: 1, hospcode: '11000', is_approved: 0, is_active: 1, registered_at: '2026-12-01 08:00:00', approved_at: null },
  ];

  const EMPTY_STATS = { success: true, summary: { total: 0, active: 0, pending: 0, rejected: 0, disabled: 0, approved: 0 }, byRole: [], byDistrict: [], byHospital: [], byDept: [] };

  // 18 ธ.ค. 2569: ตัวเลขบนปุ่ม 3 หัวข้อ = ชุดเดียวกับป้ายเมนูข้าง (ดึงใหม่ทุก 1 นาที) และปุ่มอัปเดตป้ายเมนูข้างกลับ
  it('ตัวเลขบนปุ่มกลุ่มงานเพิ่มเติม/คำขอเปลี่ยนสิทธิ์/คำขอเปลี่ยนกลุ่มงาน อัปเดตตามจำนวนกลาง และส่งกลับเมื่อโหลดรายการ', () => {
    const auth = TestBed.inject(AuthService);
    fixture.detectChanges();
    http.match(() => true).forEach(r => r.flush(r.request.url.endsWith('/users/stats') ? EMPTY_STATS : { success: true, data: [] }));
    component.isSuperAdmin = true; component.isAdmin = true; component.isCentralAdmin = true;
    auth.setPendingRequests({ dept_add: 2, role_change: 1, dept_change: 3 });
    rerender();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#dept-requests-badge')?.textContent?.trim()).toBe('2');
    expect(el.querySelector('#role-requests-badge')?.textContent?.trim()).toBe('1');
    expect(el.querySelector('#dept-change-badge')?.textContent?.trim()).toBe('3');
    let total = -1; auth.pendingUsers$.subscribe(n => total = n);
    component.onRolePending(0);          // หน้าต่างคำขอโหลดใหม่หลังอนุมัติ → ป้ายเมนูข้างลดทันที
    expect(total).toBe(5);
    rerender();
    expect(el.querySelector('#role-requests-badge')).toBeNull();
  });

  // 17 ธ.ค. 2569: บันทึกสิทธิ์สำเร็จ = ปิดหน้าต่าง, ไม่สำเร็จ = แจ้งสาเหตุ + ไอคอนสิทธิ์ในตารางรายชื่อ
  describe('สิทธิ์การแก้ไขรายบุคคล', () => {
    it('userEditPermOn: ค่าว่าง = มีสิทธิ์, 0 = ไม่มี, super_admin มีเสมอ', () => {
      expect(userEditPermOn({ role: 'user_hos' }, 'can_edit_target')).toBe(true);
      expect(userEditPermOn({ role: 'user_hos', can_edit_target: 0 }, 'can_edit_target')).toBe(false);
      expect(userEditPermOn({ role: 'user_hos', can_edit_target: '0' }, 'can_edit_target')).toBe(false);
      expect(userEditPermOn({ role: 'user_hos', can_edit_actual: 1 }, 'can_edit_actual')).toBe(true);
      expect(userEditPermOn({ role: 'super_admin', can_edit_target: 0 }, 'can_edit_target')).toBe(true);
    });

    it('permSaveErrorText: แจ้งสาเหตุตามสถานะ', () => {
      expect(permSaveErrorText({ status: 0 })).toContain('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
      expect(permSaveErrorText({ status: 403, error: { message: 'Access Denied' } })).toContain('ไม่มีสิทธิ์จัดการสิทธิ์');
      expect(permSaveErrorText({ status: 403, error: { message: 'Access Denied' } })).toContain('Access Denied');
      expect(permSaveErrorText({ status: 404, error: { message: 'ไม่พบผู้ใช้' } })).toContain('ไม่พบผู้ใช้นี้ในระบบ');
      expect(permSaveErrorText({ status: 400, error: { message: 'ไม่สามารถแก้สิทธิ์ super_admin ได้' } })).toBe('ไม่สามารถแก้สิทธิ์ super_admin ได้');
      expect(permSaveErrorText({ status: 500, error: { message: 'ER_LOCK' } })).toContain('HTTP 500');
      expect(permSaveErrorText({ status: 401 })).toContain('เข้าสู่ระบบใหม่');
    });

    it('ตารางรายชื่อแสดงไอคอนสิทธิ์ผลงาน/เป้าหมายของแต่ละคน', () => {
      fixture.detectChanges();
      component.activeTab = 'list';
      component.users = [{ ...users[0], can_edit_actual: 1, can_edit_target: 0 }, { ...users[1], can_edit_actual: 1, can_edit_target: 1 }];
      component.applyFilters();
      rerender();
      const cells = [...(fixture.nativeElement as HTMLElement).querySelectorAll('table td [data-cell="edit-perms"]')];
      expect(cells.length).toBe(2);
      const state = (c: Element) => [...c.querySelectorAll('[data-perm]')].map(e => e.getAttribute('data-perm') + '=' + e.getAttribute('data-on'));
      expect(state(cells[0])).toEqual(['actual=true', 'target=false']);
      expect(state(cells[1])).toEqual(['actual=true', 'target=true']);
    });

    it('บันทึกสำเร็จ → ปิดหน้าต่างทันที และไอคอนในตารางเปลี่ยนตาม', () => {
      fixture.detectChanges();
      http.match(() => true).forEach(r => r.flush(r.request.url.endsWith('/users/stats') ? EMPTY_STATS : { success: true, data: [] }));
      const u: any = { ...users[0], can_edit_actual: 1, can_edit_target: 1 };
      component.activeTab = 'list';
      component.users = [u];
      component.applyFilters();
      component.openPermModal(u);
      rerender();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('จัดการสิทธิ์การแก้ไข');
      component.permForm.can_edit_target = false;
      component.savePermissions();
      const req = http.expectOne(r => r.url.endsWith('/users/1/permissions'));
      expect(req.request.body).toEqual({ can_edit_actual: true, can_edit_target: false });
      req.flush({ success: true });
      expect(component.showPermModal).toBe(false);
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('จัดการสิทธิ์การแก้ไข');
      expect(u.can_edit_target).toBe(0);
      const cell = (fixture.nativeElement as HTMLElement).querySelector('table td [data-perm="target"]');
      expect(cell?.getAttribute('data-on')).toBe('false');
    });

    it('บันทึกไม่สำเร็จ → แจ้งสาเหตุ และคงหน้าต่างไว้ (ทั้ง HTTP error และ success: false)', () => {
      const fire = vi.spyOn(Swal, 'fire').mockResolvedValue({} as any);
      fixture.detectChanges();
      http.match(() => true).forEach(r => r.flush(r.request.url.endsWith('/users/stats') ? EMPTY_STATS : { success: true, data: [] }));
      const u: any = { ...users[0], can_edit_actual: 1, can_edit_target: 1 };
      component.openPermModal(u);
      component.permForm.can_edit_target = false;
      component.savePermissions();
      http.expectOne(r => r.url.endsWith('/users/1/permissions')).flush({ success: false, message: 'Access Denied' }, { status: 403, statusText: 'Forbidden' });
      expect(component.showPermModal).toBe(true);
      expect(component.permSaving).toBe(false);
      expect(u.can_edit_target).toBe(1);
      expect((fire.mock.calls.at(-1)![0] as any).text).toContain('ไม่มีสิทธิ์จัดการสิทธิ์');
      component.savePermissions();
      http.expectOne(r => r.url.endsWith('/users/1/permissions')).flush({ success: false, message: 'บันทึกไม่ได้เพราะ X' });
      expect(component.showPermModal).toBe(true);
      expect((fire.mock.calls.at(-1)![0] as any).text).toBe('บันทึกไม่ได้เพราะ X');
      fire.mockRestore();
    });
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('ตารางรายชื่อผู้ใช้แสดงวันที่ลงทะเบียน/อนุมัติ (ไม่มี = ไม่มีข้อมูล)', () => {
    fixture.detectChanges();
    component.activeTab = 'list';
    component.users = users;
    component.applyFilters();
    rerender();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('th[data-col="registered_at"]')?.textContent).toContain('วันที่ลงทะเบียน');
    const regCells = [...el.querySelectorAll('table td[data-cell="registered_at"]')].map(c => c.textContent!.trim());
    const apprCells = [...el.querySelectorAll('table td[data-cell="approved_at"]')].map(c => c.textContent!.trim());
    expect(regCells).toEqual(['3 พ.ย. 2569 09:00', 'ไม่มีข้อมูล', '1 ธ.ค. 2569 08:00']);
    expect(apprCells).toEqual(['4 พ.ย. 2569 10:30', 'ไม่มีข้อมูล', 'ไม่มีข้อมูล']);
  });

  it('แท็บสถิติ: ส่งตัวกรองวันที่ไป /users/stats, กราฟรายเดือน, รายชื่อเจาะลึกกรองวันที่ตรงกับการ์ด', () => {
    fixture.detectChanges();
    http.match(() => true).forEach(r => r.flush(r.request.url.endsWith('/users/stats') ? EMPTY_STATS : { success: true, data: [] }));
    component.users = users;
    component.statsDate = { field: 'registered', from: '2026-11-01', to: '2026-11-30' };
    component.onStatsDateChange();
    const req = http.expectOne(r => r.url.endsWith('/users/stats'));
    expect(req.request.params.get('date_field')).toBe('registered');
    expect(req.request.params.get('date_from')).toBe('2026-11-01');
    expect(req.request.params.get('date_to')).toBe('2026-11-30');
    req.flush({
      success: true, summary: { total: 1, active: 1, pending: 0, rejected: 0, disabled: 0, approved: 1 },
      byRole: [{ role: 'user_hos', count: 1 }], byDistrict: [], byHospital: [], byDept: [],
      monthly: [{ ym: '2026-11', registered: 1, approved: 1 }],
      wait: { count: 1, avg_min: 1530, median_min: 1530, max_min: 1530, min_min: 1530, instant: 0, pending_count: 0, pending_oldest_min: null },
      dateCoverage: { total: 3, reg_known: 2, reg_unknown: 1, appr_known: 1, appr_unknown: 1 },
      dateFilter: { field: 'registered', from: '2026-11-01', to: '2026-11-30' },
    });
    expect(component.monthlyBars).toEqual([{ ym: '2026-11', label: 'พ.ย. 69', registered: 1, approved: 1, regPct: 100, apprPct: 100 }]);
    component.drillDown('role', 'user_hos', 'User รพ.');
    // u2 (user_hos) ไม่มีวันที่ลงทะเบียน → ไม่อยู่ในผลกรอง (ตรงกับการ์ด 1 คน)
    expect(component.drillUsers.map(u => u.username)).toEqual(['u1']);
    rerender();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#stats-date-note')?.textContent).toContain('1 คน');
    expect(el.querySelector('[data-wait="avg"]')?.textContent).toContain('1 วัน 1 ชม.');
    expect(el.querySelector('[data-month="2026-11"]')).toBeTruthy();
  });

  it('Data Synchronization: กรองวันที่อนุมัติแล้วเลือก sync เฉพาะผู้ที่ต่างกัน/เฉพาะ Local ในช่วง', () => {
    fixture.detectChanges();
    const all = [
      { username: 'a', _syncStatus: 'different', approved_at: '2026-11-10T03:00:00.000Z' },
      { username: 'b', _syncStatus: 'local_only', approved_at: '2026-10-10T03:00:00.000Z' },
      { username: 'c', _syncStatus: 'matched', approved_at: '2026-11-12T03:00:00.000Z' },
      { username: 'd', _syncStatus: 'local_only', approved_at: null },
      { username: 'e', _syncStatus: 'khd_only', approved_at: '2026-11-15T03:00:00.000Z' },
    ];
    (component as any)._syncAllList = all;
    component.reselectSyncByDate();
    expect([...component.syncSelected].sort()).toEqual(['a', 'b', 'd']);
    component.syncDate = { field: 'approved', from: '2026-11-01', to: '2026-11-30' };
    component.onSyncDateChange();
    expect([...component.syncSelected]).toEqual(['a']);
    expect(component.syncListFiltered.map(u => u.username)).toEqual(['a', 'c', 'e']);
    expect(component.syncDateMatched).toBe(3);
    component.clearSyncDate();
    expect([...component.syncSelected].sort()).toEqual(['a', 'b', 'd']);
    expect(component.syncListFiltered.length).toBe(5);
  });
});
