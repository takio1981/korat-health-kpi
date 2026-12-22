import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, BehaviorSubject } from 'rxjs';
import { tap, timeout, shareReplay, catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { environment } from '../../environments/environment';
import { PendingUsersBreakdown, EMPTY_PENDING_USERS, pendingBreakdownFrom, pendingTotal } from '../shared/pending-users';

@Injectable({
  providedIn: 'root'
})

export class AuthService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;

  // Shared realtime notification count
  private _unreadCount$ = new BehaviorSubject<number>(0);
  unreadCount$ = this._unreadCount$.asObservable();

  // Shared realtime pending KPI stats
  private _pendingStats$ = new BehaviorSubject<any>({ deptCount: 0, hosCount: 0, indicatorCount: 0 });
  pendingStats$ = this._pendingStats$.asObservable();

  // Shared realtime — จำนวน user รออนุมัติ (badge เมนูจัดการผู้ใช้งาน)
  // 18 ธ.ค. 2569: = ผู้ใช้ใหม่ + คำขอกลุ่มงานเพิ่มเติม/เปลี่ยนสิทธิ์/เปลี่ยนกลุ่มงาน (รวมเป็นตัวเลขเดียว) — แยกหัวข้อดูที่ pendingUsersBreakdown$
  private _pendingUsers$ = new BehaviorSubject<number>(0);
  pendingUsers$ = this._pendingUsers$.asObservable();
  private _pendingUsersBreakdown$ = new BehaviorSubject<PendingUsersBreakdown>({ ...EMPTY_PENDING_USERS });
  pendingUsersBreakdown$ = this._pendingUsersBreakdown$.asObservable();
  private emitPendingUsers(b: PendingUsersBreakdown) {
    this._pendingUsersBreakdown$.next(b);
    this._pendingUsers$.next(pendingTotal(b));
  }

  // Focus mode — เมื่อผู้ใช้อยู่ในโหมดที่ต้องการพื้นที่เต็ม (edit/delete KPI)
  // Layout จะปิด sidebar ซ่อนจนกว่าจะออกจากโหมด
  private _focusMode$ = new BehaviorSubject<boolean>(false);
  focusMode$ = this._focusMode$.asObservable();
  setFocusMode(v: boolean) { this._focusMode$.next(!!v); }

  constructor() { }

  // ฟังก์ชันยิง API ไปที่ Backend เพื่อ Login
  login(credentials: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/login`, credentials);
  }
  // ฟังก์ชันลงทะเบียนผู้ใช้งานใหม่ (Public - ไม่ต้อง login)
  register(userData: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/register`, userData);
  }

  // === Public endpoints สำหรับหน้าลงทะเบียน (ไม่ต้อง login) ===
  getPublicDepartments(): Observable<any> {
    return this.http.get(`${this.apiUrl}/public/departments`);
  }
  getPublicHospitals(): Observable<any> {
    return this.http.get(`${this.apiUrl}/public/hospitals`);
  }
  getPublicDistricts(): Observable<any> {
    return this.http.get(`${this.apiUrl}/public/districts`);
  }

  // 1. ฟังก์ชันบันทึก Token เมื่อล็อกอินสำเร็จ
  saveToken(token: string) {
    localStorage.setItem('kpi_token', token);
  }

  // 1.1 ฟังก์ชันบันทึกข้อมูลผู้ใช้
  saveUser(user: any) {
    localStorage.setItem('kpi_user', JSON.stringify(user));
    this.refreshPageAccessCache();
    this.refreshActionAccessCache();
  }

  // === Role × Page Access — cache สิทธิ์การเข้าถึงหน้าของ role ปัจจุบัน (โหลดหลัง login ทุกช่องทาง) ===
  private refreshPageAccessCache() {
    if (this.getUserRole() === 'super_admin') { localStorage.removeItem('kpi_page_access'); return; }
    this.getMyPageAccess().subscribe({
      next: (res: any) => { if (res?.success) localStorage.setItem('kpi_page_access', JSON.stringify(res.access)); },
      error: () => {} // เงียบไว้ — canAccessPage() fail-open ถ้ายังไม่มี cache กันบล็อกผิดพลาดช่วงรอ fetch
    });
  }

  // === Role × Action Access — cache สิทธิ์ "เพิ่ม"/"แก้ไข" ของ role ปัจจุบัน (คนละมิติกับสิทธิ์เข้าหน้า) ===
  private refreshActionAccessCache() {
    if (this.getUserRole() === 'super_admin') { localStorage.removeItem('kpi_action_access'); return; }
    this.getMyActionAccess().subscribe({
      next: (res: any) => { if (res?.success) localStorage.setItem('kpi_action_access', JSON.stringify(res.access)); },
      error: () => {}
    });
  }

  getMyActionAccess(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/my-action-access`, { headers });
  }

  getRoleActionAccess(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/role-action-access`, { headers });
  }

  saveRoleActionAccess(items: { role: string; page_key: string; action: string; is_enabled: boolean }[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/role-action-access`, { items }, { headers });
  }

  // true = role ปัจจุบัน "เพิ่ม"/"แก้ไข" ข้อมูลในหน้านี้ได้ — super_admin ผ่านเสมอ, หน้าที่ไม่อยู่ใน matrix (ไม่มี add/edit
  // ให้ควบคุม) หรือยังไม่มี cache = fail-open เหมือน canAccessPage (backend เป็นด่านตัดสินจริงเสมอ)
  canPerformAction(pageKey: string, action: 'add' | 'edit'): boolean {
    if (this.getUserRole() === 'super_admin') return true;
    try {
      const raw = localStorage.getItem('kpi_action_access');
      if (!raw) return true;
      const map = JSON.parse(raw);
      if (!map[pageKey]) return true; // หน้านี้ไม่อยู่ใน matrix เลย — ไม่ถูกควบคุมด้วยระบบนี้
      return map[pageKey][action] !== false;
    } catch { return true; }
  }

  getMyPageAccess(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/my-page-access`, { headers });
  }

  getRolePageAccess(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/role-page-access`, { headers });
  }

  saveRolePageAccess(items: { role: string; page_key: string; is_enabled: boolean }[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/role-page-access`, { items }, { headers });
  }

  // true = role ปัจจุบันเข้าหน้านี้ได้ — super_admin ผ่านเสมอ, ไม่มี cache (ยังรอ fetch/หน้าที่ไม่อยู่ใน matrix) = fail-open
  // (backend เป็นด่านตัดสินจริงเสมอ — ฝั่งนี้แค่กันไม่ให้ navigate ไปหน้าที่ไม่ควรเห็นแบบ proactive)
  canAccessPage(pageKey: string): boolean {
    if (this.getUserRole() === 'super_admin') return true;
    try {
      const raw = localStorage.getItem('kpi_page_access');
      if (!raw) return true;
      const map = JSON.parse(raw);
      return map[pageKey] !== false;
    } catch { return true; }
  }

  // 1.2 ฟังก์ชันดึงข้อมูลผู้ใช้ปัจจุบัน
  getUser(): any {
    const userStr = localStorage.getItem('kpi_user');
    return userStr ? JSON.parse(userStr) : null;
  }

  // === Token Refresh & Expiry Watcher ===
  private _tokenWatcherInterval: any = null;

  refreshToken(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/auth/refresh-token`, {}, { headers });
  }

  /** ดึงเวลาหมดอายุของ JWT (ms) จาก localStorage — คืน 0 ถ้า decode ไม่ได้ */
  getTokenExpiry(): number {
    const token = localStorage.getItem('kpi_token');
    if (!token) return 0;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.exp ? payload.exp * 1000 : 0;
    } catch { return 0; }
  }

  /**
   * เริ่ม watcher ตรวจสอบ token expiry ทุก 5 นาที
   * - ถ้า token หมดอายุแล้ว → logout ทันที
   * - ถ้าเหลือ < 30 นาที → refresh อัตโนมัติ (ขยาย session อีก 8h)
   * ควรเรียกใน LayoutComponent.ngOnInit() และ stop ใน ngOnDestroy()
   */
  startTokenExpiryWatcher() {
    this.stopTokenExpiryWatcher();
    const REFRESH_THRESHOLD_MS = 30 * 60 * 1000; // 30 นาที

    const check = () => {
      if (!this.isLoggedIn()) return;
      const exp = this.getTokenExpiry();
      if (!exp) return;
      const remaining = exp - Date.now();
      if (remaining <= 0) {
        // หมดอายุแล้ว — clear local state (interceptor จัดการ redirect)
        localStorage.removeItem('kpi_token');
        localStorage.removeItem('kpi_user');
        return;
      }
      if (remaining < REFRESH_THRESHOLD_MS) {
        this.refreshToken().subscribe({
          next: (res: any) => {
            if (res?.success && res?.token) {
              localStorage.setItem('kpi_token', res.token);
            }
          },
          error: () => {} // fail silently — interceptor จัดการเมื่อ 403
        });
      }
    };

    check(); // รันทันทีหลัง login
    this._tokenWatcherInterval = setInterval(check, 5 * 60 * 1000);
  }

  stopTokenExpiryWatcher() {
    if (this._tokenWatcherInterval) {
      clearInterval(this._tokenWatcherInterval);
      this._tokenWatcherInterval = null;
    }
  }

  // 2. ฟังก์ชันลบ Token เมื่อออกจากระบบ
  // เรียก backend POST /logout เพื่อเคลียร์ active_session_id (fire-and-forget)
  logout() {
    const token = localStorage.getItem('kpi_token');
    if (token) {
      const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
      this.http.post(`${this.apiUrl}/logout`, {}, { headers }).subscribe({
        next: () => {},
        error: () => {}  // ignore error — clear local state ไม่ว่ายังไง
      });
    }
    localStorage.removeItem('kpi_token');
    localStorage.removeItem('kpi_user');
    localStorage.removeItem('kpi_page_access');
    localStorage.removeItem('kpi_action_access');
    this._aiStatus$ = null;
  }

  // 3. ฟังก์ชันเช็คว่าล็อกอินอยู่หรือไม่ (เช็คว่ามี Token ไหม)
  isLoggedIn(): boolean {
    const token = localStorage.getItem('kpi_token');
    return !!token; // คืนค่า true ถ้ามีข้อมูล, false ถ้าเป็น null หรือว่าง
  }

  // 4. ฟังก์ชันดึง Role ของผู้ใช้จาก Token
  getUserRole(): string {
    const token = localStorage.getItem('kpi_token');
    if (!token) return '';
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.role || '';
    } catch (e) {
      return '';
    }
  }

  getKpiResults(filters?: { year?: string, hospcode?: string, dept?: string, district?: string, indicator?: string, main?: string, hostype?: string, indicator_off_type?: string, zone?: string, q?: string }): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    const p = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([k, v]) => { if (v) p.set(k, v); });
    }
    const qs = p.toString() ? `?${p.toString()}` : '';
    // 90s timeout — กัน hanging UI ตอน production query ช้า/504
    return this.http.get(`${this.apiUrl}/kpi-results${qs}`, { headers })
      .pipe(timeout(90000));
  }

  // ลบ kpi_results + kpi_sub_results ตามรายการ (super_admin)
  bulkDeleteKpiResults(items: { indicator_id: number; year_bh: string; hospcode: string }[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/kpi-results/bulk-delete`, { items }, { headers });
  }

  // ฟังก์ชันดึงข้อมูลสถิติ Dashboard
  getDashboardStats(year: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.get(`${this.apiUrl}/dashboard-stats?year=${year}`, { headers });
  }

  // ฟังก์ชันสำหรับบันทึกผล KPI ที่แก้ไขแล้ว
  // mode: 'setup_overwrite' = KPI-Setup เพิ่มทั้งหมด (เขียนทับ)
  //        'setup_insert_new' = KPI-Setup เพิ่มเฉพาะที่ยังไม่มี
  //        undefined = Dashboard ปกติ
  // === Online Users (realtime monitoring — super_admin) ===
  getOnlineUsers(windowMin: number = 5): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/online-users?window=${windowMin}`, { headers });
  }

  updateKpiResults(data: any[], targetHospcode: string = '', mode: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });

    let payload: any;
    if (targetHospcode || mode) {
        payload = { updates: data, targetHospcode, mode };
    } else {
        payload = data; // กรณีปกติส่งเป็น Array ตรงๆ
    }

    return this.http.post(`${this.apiUrl}/update-kpi`, payload, { headers });
  }

  // ตรวจสอบข้อมูล KPI ที่มีอยู่สำหรับ KPI-Setup
  checkKpiSetup(hospcode: string, yearBh: string, deptId: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    let url = `${this.apiUrl}/kpi-setup-check?hospcode=${hospcode}&year_bh=${yearBh}`;
    if (deptId) url += `&dept_id=${deptId}`;
    return this.http.get(url, { headers });
  }

  // ฟังก์ชันสำหรับอนุมัติผล KPI
  approveKpiResults(data: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.post(`${this.apiUrl}/approve-kpi`, data, { headers });
  }

  // --- User Management APIs ---
  getUsers(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users`, { headers });
  }

  /** params = ตัวกรองช่วงวันที่ลงทะเบียน/อนุมัติ (date_field, date_from, date_to — 15 ธ.ค. 2569) */
  getUserStats(params: Record<string, string> = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/stats`, { headers, params });
  }

  getDepartments(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/departments`, { headers });
  }

  /** includeClosed = รวมหน่วยบริการที่ยกเลิก (status 2) — ใช้เฉพาะแท็บหน่วยบริการของหน้าจัดการตัวชี้วัด */
  getHospitals(includeClosed = false): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/hospitals${includeClosed ? '?include_closed=1' : ''}`, { headers });
  }
  createHospital(data: any): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.post(`${this.apiUrl}/hospitals`, data, { headers });
  }
  updateHospital(hoscode: string, data: any): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.put(`${this.apiUrl}/hospitals/${encodeURIComponent(hoscode)}`, data, { headers });
  }
  deleteHospital(hoscode: string): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.delete(`${this.apiUrl}/hospitals/${encodeURIComponent(hoscode)}`, { headers });
  }

  /** รหัสหน่วยบริการ → โซน (ทุกแห่ง) — ใช้แสดงป้ายโซนต่อท้ายชื่อหน่วยบริการ (shared/zone-badge.ts) */
  getHospitalZones(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/hospital-zones`, { headers });
  }

  getDistricts(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/districts`, { headers });
  }
  getHosTypes(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/hostype`, { headers });
  }

  createUser(userData: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.post(`${this.apiUrl}/users`, userData, { headers });
  }

  updateUser(id: number, userData: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.put(`${this.apiUrl}/users/${id}`, userData, { headers });
  }

  deleteUser(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.delete(`${this.apiUrl}/users/${id}`, { headers });
  }

  // บังคับ logout user (super_admin) — เคลียร์ active_session_id
  forceLogoutUser(userId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/admin/force-logout-user/${userId}`, {}, { headers });
  }

  resetPassword(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.put(`${this.apiUrl}/users/${id}/reset-password`, {}, { headers });
  }

  approveUser(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/${id}/approve`, {}, { headers });
  }

  rejectUser(id: number, reason: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/${id}/reject`, { reason }, { headers });
  }

  toggleUserActive(id: number, isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/${id}/toggle-active`, { is_active: isActive }, { headers });
  }

  bulkToggleActive(isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/bulk-toggle-active`, { is_active: isActive }, { headers });
  }

  getMaintenanceStatus(): Observable<any> {
    return this.http.get(`${this.apiUrl}/system/maintenance-status`);
  }

  getThaidRegData(token: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/auth/thaid/reg-data`, { params: { token } });
  }

  verifyThaidToken(token: string, hintProvider: string = 'thaid'): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/thaid/verify-token`, { token, hint_provider: hintProvider });
  }

  /** เข้าสู่ระบบอัตโนมัติจาก KHD (9 พ.ย. 2569) — token = JWT จาก ?khd_token= | force = ยืนยันเข้าใช้ที่เครื่องนี้ (บัญชีใช้อยู่ที่อื่น) */
  khdLogin(token: string, force: boolean = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/khd/login`, { token, force_login: force });
  }

  checkSsoConnectivity(): Observable<any> {
    return this.http.get(`${this.apiUrl}/sso/connectivity`);
  }

  decodeSsoToken(token: string): Observable<any> {
    const authToken = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${authToken}` });
    return this.http.post(`${this.apiUrl}/auth/sso/decode-token`, { token }, { headers });
  }

setMaintenanceMode(enabled: boolean, message: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/system/maintenance-mode`, { enabled, message }, { headers });
  }

  bulkAddKpiPreview(year_bh: string, dept_id: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const p = new URLSearchParams({ year: year_bh });
    if (dept_id) p.set('dept_id', dept_id);
    return this.http.get(`${this.apiUrl}/bulk-add-kpi/preview?${p.toString()}`, { headers });
  }

  bulkAddKpi(year_bh: string, dept_id: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/bulk-add-kpi`, { year_bh, dept_id: dept_id || undefined }, { headers });
  }

  getUserById(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/${id}/basic`, { headers });
  }

  changePassword(currentPassword: string, newPassword: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/change-password`, { currentPassword, newPassword }, { headers });
  }

  forgotPassword(username: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/forgot-password`, { username });
  }

  getSystemLogs(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.get(`${this.apiUrl}/system-logs`, { headers });
  }

  // ค่าการแสดงผลส่วนตัวต่อบัญชีผู้ใช้ (เช่น คอลัมน์ที่แสดงในหน้าบันทึกผลงาน)
  getUiPref(key: string): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.get(`${this.apiUrl}/my-ui-prefs/${key}`, { headers });
  }

  saveUiPref(key: string, value: any): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.put(`${this.apiUrl}/my-ui-prefs/${key}`, { value }, { headers });
  }

  /** yearBh (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ) = ค่าของปีนั้น + เฉพาะตัวชี้วัดในปีงบ | includeNotInYear = รวมตัวที่ยังไม่อยู่ในปีงบ (in_year = 0) */
  getKpiTemplate(includeInactive = false, yearBh?: string, includeNotInYear = false): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    const q: string[] = [];
    if (includeInactive) q.push('include_inactive=1');
    if (yearBh) q.push('year_bh=' + encodeURIComponent(yearBh));
    if (yearBh && includeNotInYear) q.push('include_not_in_year=1');
    return this.http.get(`${this.apiUrl}/kpi-template${q.length ? '?' + q.join('&') : ''}`, { headers });
  }

  /** หน่วยบริการที่เพิ่มตัวชี้วัดแล้วในปีงบ (ตามขอบเขตสิทธิ์) — data = { [indicator_id]: hospcode[] } */
  getKpiTemplateAdded(yearBh: string): Observable<any> {
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
    return this.http.get(`${this.apiUrl}/kpi-template/added`, { headers, params: { year_bh: String(yearBh || '') } });
  }

  getSettings(): Observable<any> {
    // ไม่แนบ Authorization ถ้ายังไม่ login (เช่น IdleTimeoutService.start() ที่ทำงานตั้งแต่หน้า login ก่อน login จริง)
    // กัน backend ได้ "Bearer null" แล้วตีความเป็น token ผิดรูปแบบ → 403 TOKEN_EXPIRED ซึ่ง interceptor จะโชว์ popup
    // "Session หมดอายุ" หลอกผู้ใช้ทั้งที่ไม่เคย login เลย — ไม่มี token จริงๆ ควรได้ 401 เงียบๆ แทน
    const token = localStorage.getItem('kpi_token');
    const headers = token ? new HttpHeaders({ 'Authorization': `Bearer ${token}` }) : undefined;
    return this.http.get(`${this.apiUrl}/settings`, headers ? { headers } : {});
  }

  updateSettings(settings: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.post(`${this.apiUrl}/settings`, settings, { headers });
  }

  // --- Log Management APIs ---
  // === ENV Config ===
  getEnvConfig(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/env-config`, { headers });
  }
  saveEnvConfig(settings: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/env-config`, { settings }, { headers });
  }

  // === DB Compare (KHD) ===
  /** year_bh = นับแถวของปีงบนั้นในตารางของระบบ (หน้าจัดการข้อมูล KPI — 27 พ.ย. 2569) */
  dbCompare(yearBh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const params: any = yearBh ? { year_bh: yearBh } : {};
    return this.http.get(`${this.apiUrl}/db-compare`, { headers, params });
  }
  dbCompareCreateLocal(tables: string[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/db-compare/create-local`, { tables }, { headers });
  }
  dbCompareSyncData(tables: string[], confirmText: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/db-compare/sync-data`, { tables, confirm_text: confirmText }, { headers });
  }
  dbCompareCreateRemote(tables: string[], confirmText: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/db-compare/create-remote`, { tables, confirm_text: confirmText }, { headers });
  }
  dbCompareSyncToKhd(tables: string[], confirmText: string = ''): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/db-compare/sync-to-khd`, { tables, confirm_text: confirmText }, { headers });
  }

  reportCompare(year_bh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const url = year_bh ? `${this.apiUrl}/report-compare?year_bh=${encodeURIComponent(year_bh)}` : `${this.apiUrl}/report-compare`;
    return this.http.get(url, { headers });
  }
  syncKhdLink(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/sync-khd-link`, {}, { headers });
  }
  reportCompareSync(khd_report_ids: number[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/sync`, { khd_report_ids }, { headers });
  }
  reportCompareAddFromKhd(khd_report_id: number, dept_id: number|null, main_indicator_id: number|null, year_bh: string|null = null): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/add-from-khd`, { khd_report_id, dept_id, main_indicator_id, year_bh }, { headers });
  }
  reportCompareBulkAddFromKhd(khd_report_ids: number[], dept_id: number|null, main_indicator_id: number|null, year_bh: string|null = null): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/bulk-add-from-khd`, { khd_report_ids, dept_id, main_indicator_id, year_bh }, { headers });
  }
  // จับคู่ข้อมูล KHD ↔ Local (kind: 'dept' | 'main' | 'yut')
  getKhdMappings(kind: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/khd-mappings?kind=${encodeURIComponent(kind)}`, { headers });
  }
  saveKhdMapping(body: { kind: string; khd_value: string; local_id?: number | null; ignore?: boolean }): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/khd-mappings`, body, { headers });
  }
  reportCompareStrategies(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/report-compare/strategies`, { headers });
  }
  reportCompareAddStrategy(yut_name: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/add-strategy`, { yut_name }, { headers });
  }
  reportCompareDepartments(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/report-compare/departments`, { headers });
  }
  reportCompareAddDepartment(dept_name: string, dept_code: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/add-department`, { dept_name, dept_code }, { headers });
  }
  reportCompareMainIndicators(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/report-compare/main-indicators`, { headers });
  }
  reportCompareHospitals(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/report-compare/hospitals`, { headers });
  }
  reportCompareAddHospital(hoscode: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/add-hospital`, { hoscode }, { headers });
  }

  reportCompareAddMainIndicator(khd_name: string, yut_id: number|null): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/report-compare/add-main-indicator`, { khd_name, yut_id }, { headers });
  }

  testTelegram(token: string, chatId: string): Observable<any> {
    const authToken = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${authToken}` });
    return this.http.post(`${this.apiUrl}/test-telegram`, { bot_token: token, chat_id: chatId }, { headers });
  }

  testAdminEmail(emails: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/test-admin-email`, { emails }, { headers });
  }

  testLine(channelToken: string, groupId: string): Observable<any> {
    const authToken = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${authToken}` });
    return this.http.post(`${this.apiUrl}/test-line`, { channel_token: channelToken, group_id: groupId }, { headers });
  }

  // === Personal LINE (ของตัวเอง) ===
  getMyLine(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/me/line`, { headers });
  }

  updateMyLine(line_user_id: string, notif_line_enabled: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/me/line`, { line_user_id, notif_line_enabled }, { headers });
  }

  testMyLine(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/me/line/test`, {}, { headers });
  }

  // === Admin LINE management (super_admin) ===
  getLineInbox(showArchived: boolean = false): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/admin/line-inbox${showArchived ? '?archived=1' : ''}`, { headers });
  }

  assignLineInbox(inboxId: number, userId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/admin/line-inbox/${inboxId}/assign`, { user_id: userId }, { headers });
  }

  archiveLineInbox(inboxId: number, archived: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/admin/line-inbox/${inboxId}/archive`, { archived }, { headers });
  }

  adminSetUserLine(userId: number, line_user_id: string, notif_line_enabled: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/admin/users/${userId}/line`, { line_user_id, notif_line_enabled }, { headers });
  }

  adminTestUserLine(userId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/admin/users/${userId}/line/test`, {}, { headers });
  }

  backupDatabase(): Observable<Blob> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/backup-database`, { headers, responseType: 'blob' });
  }

  backupKpiData(): Observable<Blob> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/backup-kpi-data`, { headers, responseType: 'blob' });
  }

  clearAllKpiData(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/clear-kpi-data`, {}, { headers });
  }

  backupLogs(): Observable<Blob> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.get(`${this.apiUrl}/logs/backup`, { 
      headers, 
      responseType: 'blob' 
    });
  }

  clearLogs(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${token}`
    });
    return this.http.delete(`${this.apiUrl}/logs/clear`, { headers });
  }

  // --- KPI Approval & Lock APIs ---
  /** throughMonth = อนุมัติถึงเดือน ('oct' … 'sep') — ไม่ส่ง = เดือนล่าสุดที่มีผลงาน (อนุมัติรายเดือน 22 พ.ย. 2569) */
  approveKpi(indicatorId: number, yearBh: string, hospcode?: string, throughMonth?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/approve-kpi`, { indicator_id: indicatorId, year_bh: yearBh, hospcode, ...(throughMonth ? { through_month: throughMonth } : {}) }, { headers });
  }

  unlockKpi(indicatorId: number, yearBh: string, hospcode: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/unlock-kpi`, { indicator_id: indicatorId, year_bh: yearBh, hospcode }, { headers });
  }

  unlockAllKpi(yearBh: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/unlock-kpi-all`, { year_bh: yearBh }, { headers });
  }

  getPendingKpiCount(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/notifications/pending-kpi`, { headers });
  }

  // --- KPI Management APIs ---
  // Main Yut
  getMainYut(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/main-yut`, { headers });
  }
  createMainYut(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/main-yut`, data, { headers });
  }
  updateMainYut(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/main-yut/${id}`, data, { headers });
  }
  deleteMainYut(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/main-yut/${id}`, { headers });
  }

  // Main Indicators
  getMainIndicators(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/main-indicators`, { headers });
  }
  createMainIndicator(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/main-indicators`, data, { headers });
  }
  updateMainIndicator(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/main-indicators/${id}`, data, { headers });
  }
  deleteMainIndicator(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/main-indicators/${id}`, { headers });
  }

  // KPI Indicators
  // ค่าเริ่มต้นได้เฉพาะตัวชี้วัดที่เปิดใช้งาน — includeInactive=true ใช้เฉพาะหน้าจัดการตัวชี้วัด (เห็นทุกตัว)
  // yearBh (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ) = ค่าของปีงบนั้น (สถานะ/เกณฑ์/ประเภท/ยุทธศาสตร์/หมวดหมู่/น้ำหนัก) + in_year | ไม่ส่ง = ค่าในตารางหลัก
  getIndicators(includeInactive = false, yearBh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const q: string[] = [];
    if (includeInactive) q.push('include_inactive=1');
    if (yearBh) q.push('year_bh=' + encodeURIComponent(yearBh));
    return this.http.get(`${this.apiUrl}/indicators${q.length ? '?' + q.join('&') : ''}`, { headers });
  }
  /** คัดลอกตัวชี้วัดทั้งปีงบ (ตัวชี้วัดรายปีงบ) */
  copyIndicatorYear(from: string, to: string): Observable<any> {
    return this.apiPost('/indicator-years/copy', { from, to });
  }
  /** เพิ่ม (inYear = true) / เอาออก (false) ตัวชี้วัดจากปีงบ — มีผลงานแล้วเอาออกไม่ได้ (blocked) */
  setIndicatorYearMembers(year: string, ids: number[], inYear: boolean): Observable<any> {
    return this.apiPost(`/indicator-years/${encodeURIComponent(year)}/members`, { ids, in_year: inYear });
  }
  /** ดึงค่าทั้งปีงบจาก KHD report_fiscal_year_config (ids ว่าง = ทุกตัวที่จับคู่ได้) */
  applyKhdYear(year_bh: string, ids?: number[]): Observable<any> {
    return this.apiPost('/indicators/apply-khd-year', { year_bh, ...(ids && ids.length ? { ids } : {}) });
  }
  // รหัสที่ระบบแนะนำสำหรับตัวชี้วัดใหม่ (ชื่อตาราง + รหัสตัวชี้วัด) ตามกลุ่มงานที่เลือก
  suggestIndicatorCode(deptId: number | null): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const qs = deptId ? `?dept_id=${deptId}` : '';
    return this.http.get(`${this.apiUrl}/indicators/suggest-code${qs}`, { headers });
  }
  createIndicator(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/indicators`, data, { headers });
  }
  bulkImportIndicators(rows: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/indicators/bulk-import`, { rows }, { headers });
  }
  updateIndicator(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/indicators/${id}`, data, { headers });
  }
  deleteIndicator(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/indicators/${id}`, { headers });
  }
  getIndicatorResultSummary(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/indicators/${id}/result-summary`, { headers });
  }

  // Sub-Indicators CRUD
  getSubIndicators(indicator_id?: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const url = indicator_id ? `${this.apiUrl}/sub-indicators?indicator_id=${indicator_id}` : `${this.apiUrl}/sub-indicators`;
    return this.http.get(url, { headers });
  }
  createSubIndicator(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/sub-indicators`, data, { headers });
  }
  bulkImportSubIndicators(indicator_id: number, rows: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/sub-indicators/bulk-import`, { indicator_id, rows }, { headers });
  }
  updateSubIndicator(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/sub-indicators/${id}`, data, { headers });
  }
  deleteSubIndicator(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/sub-indicators/${id}`, { headers });
  }
  toggleSubIndicatorActive(id: number, isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/sub-indicators/${id}/toggle-active`, { is_active: isActive }, { headers });
  }
  // Sub-Results (บันทึกผลงาน)
  getSubResults(filters: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const qs = new URLSearchParams(filters).toString();
    return this.http.get(`${this.apiUrl}/sub-results?${qs}`, { headers });
  }
  getSubResultSummary(year_bh?: string, hospcode?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const params: any = {};
    if (year_bh) params.year_bh = year_bh;
    if (hospcode) params.hospcode = hospcode;
    const qs = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/sub-results/summary?${qs}`, { headers });
  }
  upsertSubResult(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/sub-results/upsert`, data, { headers });
  }

  // ตัวชี้วัด 3 ระดับ — กิจกรรมใต้ตัวชี้วัดย่อย (CRUD) + ผลงานข้อย่อย/กิจกรรมของ 1 แถวในหน้าบันทึกผลงาน
  private authHeaders(): HttpHeaders {
    return new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` });
  }
  getSubActivities(sub_indicator_id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/sub-activities?sub_indicator_id=${sub_indicator_id}`, { headers: this.authHeaders() });
  }
  createSubActivity(data: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/sub-activities`, data, { headers: this.authHeaders() });
  }
  updateSubActivity(id: number, data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/sub-activities/${id}`, data, { headers: this.authHeaders() });
  }
  toggleSubActivityActive(id: number, isActive: boolean): Observable<any> {
    return this.http.put(`${this.apiUrl}/sub-activities/${id}/toggle-active`, { is_active: isActive }, { headers: this.authHeaders() });
  }
  deleteSubActivity(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/sub-activities/${id}`, { headers: this.authHeaders() });
  }
  getHierarchyResults(indicator_id: number, year_bh: string, hospcode: string): Observable<any> {
    const qs = new URLSearchParams({ indicator_id: String(indicator_id), year_bh, hospcode }).toString();
    return this.http.get(`${this.apiUrl}/hierarchy-results?${qs}`, { headers: this.authHeaders() });
  }
  saveHierarchyResults(data: { year_bh: string; hospcode: string; sub?: any[]; activity?: any[] }): Observable<any> {
    return this.http.post(`${this.apiUrl}/hierarchy-results/save`, data, { headers: this.authHeaders() });
  }

  // System Announcements
  getActiveAnnouncement(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/announcement/active`, { headers });
  }
  getAnnouncements(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/announcements`, { headers });
  }
  createAnnouncement(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/announcements`, data, { headers });
  }
  updateAnnouncement(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/announcements/${id}`, data, { headers });
  }
  deleteAnnouncement(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/announcements/${id}`, { headers });
  }
  activateAnnouncement(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/announcements/${id}/activate`, {}, { headers });
  }
  sendAnnouncementEmail(id: number, data: { scope: string; dept_ids?: number[]; user_ids?: number[] }): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/announcements/${id}/send-email`, data, { headers });
  }

  // Users Data Sync (Local ↔ KHD)
  usersSyncCompare(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/sync-compare`, { headers });
  }
  usersSyncToKhd(usernames?: string[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/users/sync-to-khd`, { usernames }, { headers });
  }
  getUsersStructureCompare(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/structure-compare`, { headers });
  }
  getUsersSyncMapping(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/sync-mapping`, { headers });
  }
  saveUsersSyncMapping(payload: { exclude: string[]; mapping: Record<string, string> }): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/users/sync-mapping`, payload, { headers });
  }

  // Departments (CRUD)
  createDepartment(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/departments`, data, { headers });
  }
  updateDepartment(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/departments/${id}`, data, { headers });
  }
  deleteDepartment(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/departments/${id}`, { headers });
  }

  // --- Toggle is_active APIs ---
  // fiscalYear (30 พ.ย. 2569) = เปิด/ปิดเฉพาะปีงบนั้น | ไม่ส่ง = ตารางหลัก
  toggleIndicatorActive(id: number, isActive: boolean, fiscalYear?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/indicators/${id}/toggle-active`, { is_active: isActive, ...(fiscalYear ? { fiscal_year: fiscalYear } : {}) }, { headers });
  }
  toggleMainIndicatorActive(id: number, isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/main-indicators/${id}/toggle-active`, { is_active: isActive }, { headers });
  }
  toggleStrategyActive(id: number, isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/main-yut/${id}/toggle-active`, { is_active: isActive }, { headers });
  }
  toggleDepartmentActive(id: number, isActive: boolean): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/departments/${id}/toggle-active`, { is_active: isActive }, { headers });
  }

  // --- KPI Replies API ---
  getKpiReplies(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/kpi-replies`, { headers });
  }

  // --- Report Summary APIs ---
  // --- Rejection & Notification APIs ---
  rejectKpi(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/reject-kpi`, data, { headers });
  }

  rejectKpiResults(data: any[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/reject-kpi`, data, { headers });
  }

  getNotifications(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/notifications`, { headers });
  }

  markNotificationsRead(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/notifications/mark-read`, data, { headers });
  }

  getUnreadNotificationCount(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/notifications/unread-count`, { headers }).pipe(
      tap((res: any) => {
        if (res.success) this._unreadCount$.next(res.count);
      })
    );
  }

  /** เรียกเพื่อ refresh unread count จากทุกที่ (layout, notifications, dashboard) */
  refreshUnreadCount() {
    this.getUnreadNotificationCount().subscribe();
  }

  /** อัพเดท pending stats จากทุกที่ */
  refreshPendingStats() {
    this.getPendingKpiCount().subscribe({
      next: (res: any) => {
        if (res.success) this._pendingStats$.next(res.data);
      }
    });
  }

  /** จำนวน user รออนุมัติ (badge เมนูจัดการผู้ใช้งาน) */
  getPendingUsersCount(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/users/pending-count`, { headers });
  }
  refreshPendingUsers() {
    // role ที่ถูกปิดสิทธิ์หน้า "จัดการผู้ใช้งาน" (ตั้งที่ /role-page-access) ไม่ต้องเรียก API — backend ตอบ 403
    // ทุกหน้า (layout เรียกตอนโหลดทุกครั้ง) และเมนูนั้นถูกซ่อนอยู่แล้ว badge จึงไม่มีความหมาย
    if (!this.canAccessPage('users')) { this.emitPendingUsers({ ...EMPTY_PENDING_USERS }); return; }
    this.getPendingUsersCount().subscribe({
      next: (res: any) => { if (res.success) this.emitPendingUsers(pendingBreakdownFrom(res)); }
    });
  }
  /** จำนวนผู้ใช้ใหม่รออนุมัติ (หน้าจัดการผู้ใช้งานหลังโหลดรายชื่อ) — คงจำนวนคำขอเดิม */
  setPendingUsers(n: number) { this.emitPendingUsers({ ...this._pendingUsersBreakdown$.value, users: Math.max(0, Number(n) || 0) }); }
  /** จำนวนคำขอรายหัวข้อ (ปุ่มในหน้าจัดการผู้ใช้งานหลังโหลด/อนุมัติ) — ให้ป้ายเมนูข้างตรงกันทันที */
  setPendingRequests(part: Partial<PendingUsersBreakdown>) { this.emitPendingUsers({ ...this._pendingUsersBreakdown$.value, ...part }); }

  getRejectionComments(indicatorId: number, yearBh: string, hospcode: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/rejection-comments/${indicatorId}/${yearBh}/${hospcode}`, { headers });
  }

  replyKpi(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/reply-kpi`, data, { headers });
  }

  getReportByIndicator(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-indicator${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportByHospital(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-hospital${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportByDistrict(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-district${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportByYear(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-year${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  // กราฟและสถิติ: ผลรวมทุกมิติ (ยุทธศาสตร์/หมวดหมู่/กลุ่มงาน/ตัวชี้วัด/อำเภอ/ประเภท/รายเดือน) คำนวณที่ backend
  /** แถบกราฟและสถิติ = รายงานการบันทึกผลงาน เชิงปริมาณ + คุณภาพ (28 พ.ย. 2569) */
  getReportRecordingStats(params: any = {}): Observable<any> {
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/recording-stats${queryStr ? '?' + queryStr : ''}`, { headers: new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` }) });
  }

  getReportChartStats(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/chart-stats${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  // ===== ผู้ช่วย AI (7 พ.ย. 2569) =====
  // สถานะเปิด/ปิด — แคชตลอดการเข้าใช้ (ล้างเมื่อบันทึกการตั้งค่า) ใช้ซ่อน/แสดงปุ่ม AI ทุกหน้า
  private _aiStatus$: Observable<any> | null = null;
  getAiStatus(): Observable<any> {
    if (!this._aiStatus$) {
      this._aiStatus$ = this.http.get(`${this.apiUrl}/ai/status`, { headers: this.authHeaders() })
        .pipe(catchError(() => of({ success: true, enabled: false })), shareReplay(1));
    }
    return this._aiStatus$;
  }
  getAiSettings(): Observable<any> {
    return this.http.get(`${this.apiUrl}/ai/settings`, { headers: this.authHeaders() });
  }
  saveAiSettings(data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/ai/settings`, data, { headers: this.authHeaders() })
      .pipe(tap(() => { this._aiStatus$ = null; }));
  }
  // รายชื่อรุ่นโมเดลจากผู้ให้บริการ — refresh = ดึงใหม่ (ไม่ส่ง = ผลล่าสุดที่เก็บไว้)
  getAiModels(body: { provider: string; base_url: string; api_key?: string; refresh?: boolean }): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/models`, body, { headers: this.authHeaders() });
  }
  // ผู้ช่วย AI ระยะที่ 2: เสนอสูตรคำนวณผลงาน/สูตรร้อยละจากคำอธิบาย (คืนเฉพาะสูตรที่ผ่านตัวตรวจของระบบ)
  suggestAiFormula(body: { description: string; kind: 'result' | 'pct'; custom_vars?: any[]; target_condition?: string; indicator_name?: string; indicator?: any }): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/formula-suggest`, body, { headers: this.authHeaders() });
  }
  // ผู้ช่วย AI ระยะที่ 3: เสนอการจับคู่ค่าใน KHD กับรายการของระบบ (super_admin) — ไม่บันทึกให้
  suggestAiKhdMapping(body: { kind: string; khd_values?: string[] }): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/khd-mapping-suggest`, body, { headers: this.authHeaders() });
  }
  // ผู้ช่วยคู่มือ: ตอบจากเนื้อหาคู่มือที่สิทธิ์ของผู้ถามเห็น (ระยะที่ 4)
  askAiHelp(question: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/help-ask`, { question }, { headers: this.authHeaders() });
  }
  // ระยะที่ 5: ตรวจคุณภาพข้อมูลทั้งปีงบ (ตรวจแบบกฎ ไม่ใช้ AI) + ให้ AI สรุป (super_admin — หน้าจัดการข้อมูลผลงาน)
  getDataQuality(yearBh: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/kpi-results/manage/data-quality?year_bh=${encodeURIComponent(yearBh)}`, { headers: this.authHeaders() });
  }
  explainDataQuality(yearBh: string, refresh = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/data-quality-explain`, { year_bh: yearBh, refresh }, { headers: this.authHeaders() });
  }
  // ระยะที่ 5: AI อธิบายคำเตือนค่าที่อาจผิดปกติของช่องที่กำลังแก้ (หน้าบันทึกผลงาน) — เตือนเท่านั้น
  explainAnomalies(items: any[], refresh = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/anomaly-explain`, { items, refresh }, { headers: this.authHeaders() });
  }
  testAi(): Observable<any> {
    return this.http.post(`${this.apiUrl}/ai/test`, {}, { headers: this.authHeaders() });
  }
  getAiReportSummary(params: any = {}, refresh = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/report/ai-summary`, { ...params, refresh }, { headers: this.authHeaders() });
  }

  /** AI สรุป/วิเคราะห์รายงานสรุปผลรายแถบ (15 พ.ย. 2569) — params: tab, view (สถานะการบันทึก), year_bh, dept_id, distid, hostype, zone */
  getAiReportTabSummary(params: any = {}, refresh = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/report/ai-tab-summary`, { ...params, refresh }, { headers: this.authHeaders() });
  }

  // ระบบเตือนล่วงหน้า (ข้อเสนอแนวคิด — 8 พ.ย. 2569): ตัวชี้วัดเสี่ยงตามขอบเขตสิทธิ์ — params: year_bh, through (ดู ณ เดือน 0–11)
  getReportForecast(params: any = {}): Observable<any> {
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/forecast${queryStr ? '?' + queryStr : ''}`, { headers: this.authHeaders() });
  }

  getReportRecordingStatus(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/recording-status${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportRecordingStatusByHospital(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/recording-status/by-hospital${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  setUploadExcel(id: number, upload_excel: 0 | 1): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/indicators/${id}/upload-excel`, { upload_excel }, { headers });
  }

  // ปรับเกณฑ์ (criterion + target_condition) ให้เท่ากับ KHD ของปีงบที่เลือก — server อ่านค่าจาก KHD เอง
  applyKhdCriteria(ids: number[], year_bh: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/indicators/apply-khd-criteria`, { ids, year_bh }, { headers });
  }
  // ชื่อเดียวกันแต่ table_process ต่างกัน: ใช้ table_process ของ KHD (9 พ.ย. 2569) — server ตรวจชื่อ/ซ้ำ/ตารางชื่อเดิมเอง
  applyKhdTableProcess(id: number, khd_report_id: number): Observable<any> {
    return this.apiPost('/indicators/apply-khd-table-process', { id, khd_report_id });
  }
  // ปรับประเภทตัวชี้วัด / ประเภทหน่วยบริการให้เท่ากับ KHD (9 พ.ย. 2569) — parts: 'types' | 'hostype', server อ่านค่าจาก KHD เอง
  applyKhdTypes(ids: number[], year_bh: string, parts: ('types' | 'hostype')[]): Observable<any> {
    return this.apiPost('/indicators/apply-khd-types', { ids, year_bh, parts });
  }
  // ประเภท HDC/key_in / สถานะเปิดใช้งานของปีงบ / รหัสตัวชี้วัด ให้เท่ากับ KHD (16 ธ.ค. 2569) — server อ่านค่าจาก KHD เอง
  applyKhdFields(ids: number[], year_bh: string, parts: ('source' | 'active' | 'code')[]): Observable<any> {
    return this.apiPost('/indicators/apply-khd-fields', { ids, year_bh, parts });
  }
  // กลุ่มงาน / หมวดหมู่หลักให้ตรงกับ KHD (11 พ.ย. 2569) — parts: 'dept' | 'main', server อ่านค่าจาก KHD + ตัวจับคู่เอง
  applyKhdOrg(ids: number[], parts: ('dept' | 'main')[], year_bh?: string): Observable<any> {
    return this.apiPost('/indicators/apply-khd-org', { ids, parts, ...(year_bh ? { year_bh } : {}) });
  }
  // ปีงบประมาณของตัวชี้วัด (9 พ.ย. 2569): ใช้ปีงบตาม KHD (server อ่านเอง) / ตั้งเอง (mode 'replace' | 'add', years ว่าง = ล้าง)
  applyKhdFiscalYear(ids: number[], year_bh?: string): Observable<any> {
    return this.apiPost('/indicators/apply-khd-fiscal-year', { ids, ...(year_bh ? { year_bh } : {}) });
  }
  // ใช้รหัส KHD (24 พ.ย. 2569): รหัสอ้างอิง + khd_report_id = report_id ของรายงาน KHD ปีงบที่จับคู่ได้ (server จับคู่เอง)
  applyKhdRef(ids: number[], year_bh: string): Observable<any> {
    return this.apiPost('/indicators/apply-khd-ref', { ids, year_bh });
  }
  setIndicatorFiscalYear(ids: number[], years: string[], mode: 'replace' | 'add' = 'replace'): Observable<any> {
    return this.apiPost('/indicators/set-fiscal-year', { ids, years, mode });
  }
  bulkSetUploadExcel(ids: number[], upload_excel: 0 | 1): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/indicators/bulk-upload-excel`, { ids, upload_excel }, { headers });
  }

  getReportRecordingMissingByHospital(hospcode: string, params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/recording-missing/by-hospital/${encodeURIComponent(hospcode)}${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  /** สรุปข้อมูลตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569) — { summary, data: กลุ่มงาน + indicators } */
  getReportByDeptKpi(params: any = {}): Observable<any> {
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-dept-kpi${queryStr ? '?' + queryStr : ''}`, { headers: new HttpHeaders({ 'Authorization': `Bearer ${localStorage.getItem('kpi_token')}` }) });
  }

  /** รายงานสรุปการบันทึกผลงาน (22 ธ.ค. 2569) — period = year | perf_month | rec_month | rec_date */
  getRecordingSummary(params: any = {}): Observable<any> {
    return this.apiGet('/report/recording-summary', params);
  }

  getRecordingSummaryHospitals(params: any = {}): Observable<any> {
    return this.apiGet('/report/recording-summary/hospitals', params);
  }

  getReportByDeptSummary(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-dept-summary${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportByDeptSummaryIndicators(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-dept-summary/indicators${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  getReportByDeptSummaryHospitals(params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/report/by-dept-summary/hospitals${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  // Export KPI Tables
  getExportableIndicators(yearBh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const q = yearBh ? `?year_bh=${encodeURIComponent(yearBh)}` : '';
    return this.http.get(`${this.apiUrl}/exportable-indicators${q}`, { headers });
  }

  exportKpiTables(yearBh: string, indicatorIds: number[] | 'all'): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/export-kpi-tables`, { year_bh: yearBh, indicator_ids: indicatorIds }, { headers });
  }

  // === Export Schedules (ตารางเวลา export อัตโนมัติ) ===
  getExportSchedules(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/export-schedules`, { headers });
  }
  createExportSchedule(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/export-schedules`, data, { headers });
  }
  updateExportSchedule(id: number, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/export-schedules/${id}`, data, { headers });
  }
  deleteExportSchedule(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/export-schedules/${id}`, { headers });
  }
  runExportScheduleNow(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/export-schedules/${id}/run-now`, {}, { headers });
  }
  getExportScheduleLogs(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/export-schedules/${id}/logs`, { headers });
  }

  /** opts.indicator_ids = เฉพาะตัวชี้วัดที่เลือก, opts.year_bh = นับ/วางแผนเฉพาะปีงบนั้น (ไม่ส่ง = ทุกตาราง/ทุกปี) */
  syncToKhdPreview(opts: { indicator_ids?: number[]; year_bh?: string } = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/sync-to-khd/preview`, opts, { headers });
  }

  syncToKhdExecute(tables: any[], yearBh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/sync-to-khd/execute`, yearBh ? { tables, year_bh: yearBh } : { tables }, { headers });
  }

  // === KPI Summary (fast) ===
  // ผลงานรายเดือนของปีงบที่แล้ว (ตามขอบเขตสิทธิ์) — ใช้อ้างอิงเตือนค่าผิดปกติตอนบันทึกผลงาน
  getPrevYearMonths(yearBh: string, hospcodes: string[] = []): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const p = new URLSearchParams({ year_bh: String(yearBh) });
    if (hospcodes.length > 0) p.set('hospcodes', hospcodes.join(','));
    return this.http.get(`${this.apiUrl}/kpi-summary/prev-year-months?${p.toString()}`, { headers });
  }

  getKpiSummary(filters?: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const p = new URLSearchParams();
    if (filters) Object.entries(filters).forEach(([k, v]) => { if (v) p.set(k, v as string); });
    const qs = p.toString();
    return this.http.get(`${this.apiUrl}/kpi-summary${qs ? '?' + qs : ''}`, { headers });
  }

  refreshSummaryPrepare(year_bh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/refresh-summary/prepare`, { year_bh }, { headers });
  }
  refreshSummaryBatch(indicator_ids: number[], year_bh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/refresh-summary/batch`, { indicator_ids, year_bh }, { headers });
  }
  refreshSummaryFinalize(year_bh?: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/refresh-summary/finalize`, { year_bh }, { headers });
  }

  // === Feedback Board ===
  getFeedbackUnreadCount(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/feedback/unread-count`, { headers });
  }
  markFeedbackRead(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/feedback/mark-read`, {}, { headers });
  }
  getFeedbackPosts(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/feedback`, { headers });
  }
  createFeedbackPost(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/feedback`, data, { headers });
  }
  getFeedbackReplies(postId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/feedback/${postId}/replies`, { headers });
  }
  createFeedbackReply(postId: number, message: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/feedback/${postId}/replies`, { message }, { headers });
  }
  updateFeedbackStatus(postId: number, status: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.put(`${this.apiUrl}/feedback/${postId}/status`, { status }, { headers });
  }
  deleteFeedbackPost(postId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/feedback/${postId}`, { headers });
  }

  checkKpiExport(yearBh: string, indicatorIds: number[] | 'all'): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/check-kpi-export`, { year_bh: yearBh, indicator_ids: indicatorIds }, { headers });
  }

  // Data Entry Lock
  getDataEntryLock(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/data-entry-lock`, { headers });
  }

  // Appeal (อุทธรณ์)
  getAppealSettings(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/appeal-settings`, { headers });
  }

  appealKpi(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/appeal-kpi`, data, { headers });
  }

  approveAppeal(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/appeal-approve`, data, { headers });
  }

  notifyAppealEdited(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/appeal-edited`, data, { headers });
  }

  rejectAppeal(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/appeal-reject`, data, { headers });
  }

  // --- Target Edit Request APIs ---
  getTargetEditRequests(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/target-edit-requests`, { headers });
  }

  requestTargetEdit(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/target-edit-request`, data, { headers });
  }

  approveTargetEditRequest(requestId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/target-edit-approve`, { request_id: requestId }, { headers });
  }

  rejectTargetEditRequest(requestId: number, reason: string): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/target-edit-reject`, { request_id: requestId, reason }, { headers });
  }

  completeTargetEditRequest(requestId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/target-edit-complete`, { request_id: requestId }, { headers });
  }

  // --- Form Builder APIs ---
  getFormSchemas(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/form-schemas`, { headers });
  }

  getAllIndicatorsWithSchema(): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/form-schemas/all-indicators`, { headers });
  }

  getFormSchemaByIndicator(indicatorId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.get(`${this.apiUrl}/form-schemas/indicator/${indicatorId}`, { headers });
  }

  saveFormSchema(data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/form-schemas`, data, { headers });
  }

  deleteFormSchema(id: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/form-schemas/${id}`, { headers });
  }

  getDynamicData(tableName: string, params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/dynamic-data/${tableName}${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  saveDynamicData(tableName: string, data: any): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/dynamic-data/${tableName}`, data, { headers });
  }

  getDynamicDataMonths(tableName: string, params: any = {}): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    const queryStr = new URLSearchParams(params).toString();
    return this.http.get(`${this.apiUrl}/dynamic-data-months/${tableName}${queryStr ? '?' + queryStr : ''}`, { headers });
  }

  // batch: { year_bh, items: [{table_process, hospcode}, ...] } → { "table|hospcode": [months] }
  getDynamicDataMonthsBatch(year_bh: string, items: { table_process: string; hospcode: string }[]): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(`${this.apiUrl}/dynamic-data-months/batch`, { year_bh, items }, { headers });
  }

  deleteDynamicData(tableName: string, recordId: number): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.delete(`${this.apiUrl}/dynamic-data/${tableName}/${recordId}`, { headers });
  }

  // ========== Backup & Restore (Phase 1) ==========
  private bkHeaders() {
    const token = localStorage.getItem('kpi_token');
    return new HttpHeaders({ 'Authorization': `Bearer ${token}` });
  }

  // Connections
  getBackupConnections(): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/connections`, { headers: this.bkHeaders() });
  }
  createBackupConnection(data: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/connections`, data, { headers: this.bkHeaders() });
  }
  updateBackupConnection(id: number, data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/backup/connections/${id}`, data, { headers: this.bkHeaders() });
  }
  deleteBackupConnection(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/backup/connections/${id}`, { headers: this.bkHeaders() });
  }
  testBackupConnection(id: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/connections/${id}/test`, {}, { headers: this.bkHeaders() });
  }
  verifyBackupPrivileges(id: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/connections/${id}/verify-privileges`, {}, { headers: this.bkHeaders() });
  }

  // Run backup (returns job_id immediately — poll getBackupJob to check progress)
  runBackup(connectionId: number, compress = true, skipPrivilegeCheck = false): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/run`,
      { connection_id: connectionId, compress, trigger_type: 'manual', skip_privilege_check: skipPrivilegeCheck },
      { headers: this.bkHeaders() });
  }
  getBackupJob(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/jobs/${id}`, { headers: this.bkHeaders() });
  }

  // Files
  getBackupFiles(connectionId?: number, limit = 100): Observable<any> {
    let url = `${this.apiUrl}/backup/files?limit=${limit}`;
    if (connectionId) url += `&connection_id=${connectionId}`;
    return this.http.get(url, { headers: this.bkHeaders() });
  }
  getBackupJobs(limit = 50): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/jobs?limit=${limit}`, { headers: this.bkHeaders() });
  }
  deleteBackupFile(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/backup/files/${id}`, { headers: this.bkHeaders() });
  }
  // Download via window.open with token in URL (or use blob via http) — use blob approach
  downloadBackupFile(id: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/backup/files/${id}/download`,
      { headers: this.bkHeaders(), responseType: 'blob' });
  }

  // Restore
  restoreBackup(fileId: number, mode: 'new_db'|'replace', targetDb?: string, autoBackupFirst = true): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/restore`,
      { file_id: fileId, mode, target_db: targetDb, auto_backup_first: autoBackupFirst },
      { headers: this.bkHeaders() });
  }
  getRestoreJob(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/restore-jobs/${id}`, { headers: this.bkHeaders() });
  }

  // Logs
  getBackupLog(fileId: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/files/${fileId}/log`, { headers: this.bkHeaders() });
  }
  getRestoreLog(jobId: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/restore-jobs/${jobId}/log`, { headers: this.bkHeaders() });
  }
  downloadBackupLog(fileId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/backup/files/${fileId}/log?download=1`,
      { headers: this.bkHeaders(), responseType: 'blob' });
  }
  downloadRestoreLog(jobId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/backup/restore-jobs/${jobId}/log?download=1`,
      { headers: this.bkHeaders(), responseType: 'blob' });
  }

  // ===== Backup Schedules (Phase 2) =====
  getBackupSchedules(): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/schedules`, { headers: this.bkHeaders() });
  }
  createBackupSchedule(data: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/schedules`, data, { headers: this.bkHeaders() });
  }
  updateBackupSchedule(id: number, data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/backup/schedules/${id}`, data, { headers: this.bkHeaders() });
  }
  deleteBackupSchedule(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/backup/schedules/${id}`, { headers: this.bkHeaders() });
  }
  cleanupBackupSchedule(id: number, preview: boolean): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/schedules/${id}/cleanup`, { preview }, { headers: this.bkHeaders() });
  }
  runBackupScheduleNow(id: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/schedules/${id}/run-now`, {}, { headers: this.bkHeaders() });
  }
  getBackupScheduleLogs(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/schedules/${id}/logs`, { headers: this.bkHeaders() });
  }
  testBackupNotification(email: boolean, telegram: boolean): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/schedules/test-notification`,
      { email, telegram }, { headers: this.bkHeaders() });
  }

  // ===== Cloud (Phase 3 - Google Drive) =====
  getCloudSettings(): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/cloud/settings`, { headers: this.bkHeaders() });
  }
  saveCloudSettings(data: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/cloud/settings`, data, { headers: this.bkHeaders() });
  }
  testCloudConnection(): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/cloud/test`, {}, { headers: this.bkHeaders() });
  }
  getCloudOAuthUrl(): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/cloud/oauth/auth-url`, {}, { headers: this.bkHeaders() });
  }
  disconnectCloud(): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/cloud/disconnect`, {}, { headers: this.bkHeaders() });
  }
  uploadFileToCloud(id: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/files/${id}/upload-cloud`, {}, { headers: this.bkHeaders() });
  }
  deleteFileFromCloud(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/backup/files/${id}/cloud`, { headers: this.bkHeaders() });
  }
  // กู้คืนจากไฟล์บน Google Drive (16 พ.ย. 2569): รายการไฟล์ในโฟลเดอร์ / เตรียมไฟล์ (ดาวน์โหลดถ้ายังไม่มี) แล้วใช้ /backup/restore เดิม
  listCloudBackupFiles(): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/cloud/files`, { headers: this.bkHeaders() });
  }
  fetchCloudBackupFile(fileId: string, connectionId: number | null): Observable<any> {
    return this.http.post(`${this.apiUrl}/backup/cloud/files/${encodeURIComponent(fileId)}/fetch`, connectionId ? { connection_id: connectionId } : {}, { headers: this.bkHeaders() });
  }
  deleteBackupFileWithCloud(id: number, deleteCloud = false): Observable<any> {
    return this.http.delete(`${this.apiUrl}/backup/files/${id}?delete_cloud=${deleteCloud ? 1 : 0}`, { headers: this.bkHeaders() });
  }

  // ===== Monitor Dashboard =====
  getBackupMonitor(): Observable<any> {
    return this.http.get(`${this.apiUrl}/backup/monitor`, { headers: this.bkHeaders() });
  }

  // ===== User Permissions (per-user) =====
  updateUserPermissions(userId: number, canEditActual: boolean, canEditTarget: boolean): Observable<any> {
    return this.http.put(`${this.apiUrl}/users/${userId}/permissions`,
      { can_edit_actual: canEditActual, can_edit_target: canEditTarget }, { headers: this.bkHeaders() });
  }
  getMyPermissions(): Observable<any> {
    return this.http.get(`${this.apiUrl}/my-permissions`, { headers: this.bkHeaders() });
  }

  // ===== KPI Save Audit + Digest =====
  getKpiAuditSettings(): Observable<any> {
    return this.http.get(`${this.apiUrl}/kpi-audit/settings`, { headers: this.bkHeaders() });
  }
  saveKpiAuditSettings(data: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/kpi-audit/settings`, data, { headers: this.bkHeaders() });
  }
  getKpiAuditRecords(limit = 200, onlyUnnotified = false): Observable<any> {
    return this.http.get(`${this.apiUrl}/kpi-audit/records?limit=${limit}${onlyUnnotified ? '&only_unnotified=1' : ''}`,
      { headers: this.bkHeaders() });
  }
  runKpiAuditDigestNow(): Observable<any> {
    return this.http.post(`${this.apiUrl}/kpi-audit/run-digest-now`, {}, { headers: this.bkHeaders() });
  }

  // === Generic helpers สำหรับ SSO Logs ===
  apiGet(path: string, params?: Record<string, any>): Observable<any> {
    const token = localStorage.getItem('kpi_token');
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    let qp = '';
    if (params) {
      const p = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
      qp = p.toString() ? '?' + p.toString() : '';
    }
    return this.http.get(`${this.apiUrl}${path}${qp}`, { headers });
  }

  apiPost(path: string, body: any): Observable<any> {
    return this.http.post(`${this.apiUrl}${path}`, body, { headers: this.bkHeaders() });
  }

  apiPut(path: string, body: any): Observable<any> {
    return this.http.put(`${this.apiUrl}${path}`, body, { headers: this.bkHeaders() });
  }

  apiDelete(path: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}${path}`, { headers: this.bkHeaders() });
  }
}