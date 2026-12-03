import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../services/auth';
import { ThemeService } from '../services/theme.service';
import { environment } from '../../environments/environment';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './register.html'
})
export class RegisterComponent implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);
  themeService = inject(ThemeService);

  formData: any = {
    username: '',
    password: '',
    firstname: '',
    lastname: '',
    hospcode: '',
    phone: '',
    email: '',
    dept_id: '',
    cid: '',
    role: 'user'
  };

  roleOptions = [
    { value: 'user_hos', label: 'User รพ. — ผู้ใช้งาน (โรงพยาบาล)' },
    { value: 'user_sso', label: 'User รพ.สต. — ผู้ใช้งาน (รพ.สต.)' },
    { value: 'user_cup', label: 'User CUP — ผู้ใช้งาน (อำเภอ)' },
    { value: 'user_ssj', label: 'User SSJ — ผู้ใช้งาน (สสจ.)' },
    { value: 'admin_hos', label: 'Admin รพ. — ผู้ดูแล (โรงพยาบาล)' },
    { value: 'admin_sso', label: 'Admin รพ.สต. — ผู้ดูแล (รพ.สต.)' },
    { value: 'admin_cup', label: 'Admin CUP — ผู้ดูแล (อำเภอ)' },
    { value: 'admin_ssj', label: 'Admin SSJ — ผู้ดูแล (สสจ.)' }
  ];

  confirmPassword: string = '';
  showPassword: boolean = false;
  showConfirmPassword: boolean = false;
  isSubmitting: boolean = false;

  // === Maintenance Mode ===
  maintenanceMode: boolean = false;
  maintenanceMessage: string = '';

  // === SSO providers Login (ใช้เฉพาะ fallback / UI ทั่วไป) ===
  isThaIdEnabled: boolean = false;
  isProviderIdEnabled: boolean = false;

  // === SSO providers Register (แยก toggle จาก Login) ===
  isThaIdRegisterEnabled: boolean = false;
  isProviderIdRegisterEnabled: boolean = false;

  // === ThaiD / ProviderID register pre-fill ===
  thaidRegToken: string = '';
  thaidRegVerified: boolean = false;
  thaidRegLoading: boolean = false;
  ssoProvider: 'thaid' | 'providerid' | '' = '';

  // === Registration method selection ===
  // 'choose' = modal เลือกวิธี (legacy nav) | 'manual' = form กรอก + SSO pre-fill buttons
  registerMode: 'choose' | 'manual' = 'manual';

  selectManualRegister() {
    this.registerMode = 'manual';
  }

  registerWithThaID() {
    if (this.isThaIdRegisterEnabled) {
      sessionStorage.setItem('sso_flow', 'register');
      window.location.href = `${environment.apiUrl}/auth/thaid/register-start`;
    } else {
      this.showSsoUnavailable('ThaID', 'fa-id-card', '#1e40af');
    }
  }

  registerWithProviderID() {
    if (!this.isProviderIdRegisterEnabled) {
      this.showSsoUnavailable('ProviderID (กระทรวงสาธารณสุข)', 'fa-user-md', '#0284c7');
      return;
    }
    sessionStorage.setItem('sso_flow', 'register');
    sessionStorage.setItem('sso_intent', 'providerid');
    window.location.href = `${environment.apiUrl}/auth/providerid/register-start`;
  }

  private showSsoUnavailable(providerName: string, icon: string, color: string) {
    Swal.fire({
      iconHtml: `<i class="fas ${icon}" style="color:${color}"></i>`,
      title: 'ฟีเจอร์รอการเปิดใช้งาน',
      html: `<div style="text-align:left;font-size:13px;line-height:1.7">
        <p>การลงทะเบียนด้วย <b style="color:${color}">${providerName}</b> ขณะนี้อยู่ระหว่างขั้นตอนขอใช้บริการกับกลุ่มงานเจ้าของระบบ</p>
        <p class="text-gray-500" style="margin-top:8px"><i class="fas fa-info-circle mr-1"></i>กรุณาลงทะเบียนด้วยตัวเอง (กรอกแบบฟอร์ม) ไปก่อน</p>
      </div>`,
      confirmButtonText: 'รับทราบ',
      confirmButtonColor: '#10b981'
    });
  }

  departments: any[] = [];
  hospitals: any[] = [];
  districts: any[] = [];
  filteredHospitals: any[] = [];
  selectedDistrictId: string = '';

  // ค่า distid/hospcode ที่ได้จาก JWT ของ ProviderID (best-effort — เดา field name เพราะไม่มีเอกสารยืนยัน)
  // รอ districts + hospitals โหลดเสร็จก่อนค่อย apply กัน dropdown ว่างเพราะข้อมูลยังไม่มา
  private _pendingRegDistid: string = '';
  private _pendingRegHospcode: string = '';

  // ข้อมูลที่ถอดรหัสได้จาก JWT — แสดงเป็น JSON ให้ผู้ใช้ตรวจสอบก่อน แล้วกดปุ่ม "นำไปใช้" เอง
  ssoDecodedPreview: any = null;
  ssoDataApplied: boolean = false;

  private statusPollTimer: any = null;
  private onVisibilityChange = () => {
    if (document.visibilityState === 'visible') this.refreshSsoStatus();
  };

  ngOnInit() {
    this.handleThaidRegCallback(); // ต้องอ่าน query params ก่อนที่ Angular จะ clear URL
    // โหลด maintenance status + SSO toggles + poll ทุก 3s ให้ตอบสนอง toggle ทันที (ใช้ ngZone กัน CD spam)
    this.refreshSsoStatus();
    this.ngZone.runOutsideAngular(() => {
      this.statusPollTimer = setInterval(() => {
        this.ngZone.run(() => this.refreshSsoStatus());
      }, 30000);
    });
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.loadDepartments();
    this.loadHospitals();
    this.loadDistricts();
  }

  ngOnDestroy() {
    if (this.statusPollTimer) { clearInterval(this.statusPollTimer); this.statusPollTimer = null; }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private refreshSsoStatus() {
    this.authService.getMaintenanceStatus().subscribe({
      next: (res: any) => {
        const changed =
          this.maintenanceMode !== !!res.maintenance ||
          this.maintenanceMessage !== (res.message || '') ||
          this.isThaIdEnabled !== !!res.thaid_enabled ||
          this.isProviderIdEnabled !== !!res.providerid_enabled ||
          this.isThaIdRegisterEnabled !== !!res.thaid_register_enabled ||
          this.isProviderIdRegisterEnabled !== !!res.providerid_register_enabled;
        this.maintenanceMode = !!res.maintenance;
        this.maintenanceMessage = res.message || '';
        this.isThaIdEnabled = !!res.thaid_enabled;
        this.isProviderIdEnabled = !!res.providerid_enabled;
        this.isThaIdRegisterEnabled = !!res.thaid_register_enabled;
        this.isProviderIdRegisterEnabled = !!res.providerid_register_enabled;
        if (changed) this.cdr.detectChanges();
      }
    });
  }

  /** อ่าน ThaiD/ProviderID register redirect params → pre-fill ฟอร์ม */
  private handleThaidRegCallback() {
    const qp = this.route.snapshot.queryParams;
    const ssoError   = qp['sso_error']    || '';
    const regToken   = qp['thaid_reg']    || '';
    const fn         = qp['thaid_fn']     || '';
    const ln         = qp['thaid_ln']     || '';
    const ssoProvRaw = qp['sso_provider'] || 'thaid';

    // เคลียร์ query params ออกจาก URL ทันที
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });

    if (ssoError) {
      setTimeout(() => {
        Swal.fire({ icon: 'error', title: 'SSO ไม่สำเร็จ', text: decodeURIComponent(ssoError), confirmButtonColor: '#10b981' });
      }, 50);
      return;
    }

    if (!regToken) return;

    // บันทึก provider ที่ใช้ (thaid / providerid)
    this.ssoProvider = ssoProvRaw as any;

    // เปิดฟอร์มทันที (ไม่รอ HTTP) — ไม่ auto-fill จาก query param อีกต่อไป รอข้อมูล verified
    // จาก server แล้วให้ผู้ใช้ตรวจสอบ + กดปุ่ม "นำไปใช้" เอง (decodedFn/Ln ใช้แค่แสดงใน popup ระหว่างรอ)
    const decodedFn = fn ? decodeURIComponent(fn) : '';
    const decodedLn = ln ? decodeURIComponent(ln) : '';
    this.thaidRegLoading = true;
    this.registerMode    = 'manual';
    this.cdr.detectChanges();

    // ยืนยัน token กับ backend (get cid_hash + ชื่อ/email/phone/ตำแหน่ง verified + ตรวจอายุ)
    // ไม่ auto-fill ฟอร์มทันที — เก็บไว้ให้ดูเป็น JSON ก่อน แล้วกดปุ่ม "นำไปใช้" เองอีกที
    this.authService.getThaidRegData(regToken).subscribe({
      next: (res: any) => {
        this.thaidRegLoading = false;
        if (res.success) {
          this.thaidRegToken    = regToken;
          this.thaidRegVerified = true;
          this.ssoDataApplied   = false;
          this.ssoDecodedPreview = {
            firstname_th: res.firstname_th || '', lastname_th: res.lastname_th || '',
            cid: res.cid || '', email: res.email || '', phone: res.phone || '',
            hospcode: res.hospcode || '', hospname: this.lookupHospname(res.hospcode) || '',
            distid: res.distid || '', distname: this.lookupDistname(res.distid) || '',
          };
          // sync ssoProvider จาก server response (ถ้า backend รู้จริง)
          if (res.provider) this.ssoProvider = res.provider;
          this.cdr.detectChanges();
          const providerLabel = this.ssoProvider === 'providerid' ? 'ProviderID (MOPH)' : 'ThaID (DGA)';
          setTimeout(() => {
            Swal.fire({
              icon: 'success',
              title: `ยืนยันตัวตนด้วย ${providerLabel} สำเร็จ`,
              html: `<div style="font-size:14px">
                <p>🪪 <b>${res.firstname_th || decodedFn} ${res.lastname_th || decodedLn}</b></p>
                <p style="color:#6b7280;font-size:12px;margin-top:6px">ตรวจสอบข้อมูลด้านล่างแล้วกดปุ่ม "นำข้อมูลนี้ไปใช้ในฟอร์ม" เพื่อกรอกอัตโนมัติ</p>
              </div>`,
              timer: 3500,
              showConfirmButton: false
            });
          }, 50);
        }
      },
      error: () => {
        this.thaidRegLoading = false;
        this.registerMode    = 'choose';
        this.cdr.detectChanges();
        setTimeout(() => {
          Swal.fire({ icon: 'warning', title: 'Token SSO หมดอายุ', text: 'กรุณาลองเข้าสู่ระบบใหม่อีกครั้ง', confirmButtonColor: '#10b981' });
        }, 50);
      }
    });
  }

  loadDepartments() {
    this.authService.getPublicDepartments().subscribe({
      next: (res) => {
        if (res.success) {
          this.departments = res.data;
          this.cdr.detectChanges();
        }
      }
    });
  }

  loadHospitals() {
    this.authService.getPublicHospitals().subscribe({
      next: (res) => {
        if (res.success) {
          this.hospitals = res.data;
          this.tryApplyPendingRegLocation();
          this.refreshSsoPreviewNames();
          this.cdr.detectChanges();
        }
      }
    });
  }

  loadDistricts() {
    this.authService.getPublicDistricts().subscribe({
      next: (res) => {
        if (res.success) {
          this.districts = res.data;
          this.tryApplyPendingRegLocation();
          this.refreshSsoPreviewNames();
          this.cdr.detectChanges();
        }
      }
    });
  }

  onDistrictChange() {
    this.filteredHospitals = this.hospitals.filter(h => h.distid === this.selectedDistrictId);
    this.formData.hospcode = '';
    this.cdr.detectChanges();
  }

  /** pre-fill อำเภอ/หน่วยบริการ จาก ProviderID JWT — รอให้ districts + hospitals โหลดเสร็จก่อนค่อย apply */
  private tryApplyPendingRegLocation() {
    if (!this._pendingRegDistid || this.districts.length === 0 || this.hospitals.length === 0) return;
    const distExists = this.districts.some((d: any) => d.distid === this._pendingRegDistid);
    if (distExists) {
      this.selectedDistrictId = this._pendingRegDistid;
      this.onDistrictChange();
      if (this._pendingRegHospcode && this.filteredHospitals.some((h: any) => h.hoscode === this._pendingRegHospcode)) {
        this.formData.hospcode = this._pendingRegHospcode;
      }
    }
    this._pendingRegDistid = '';
    this._pendingRegHospcode = '';
  }

  private lookupHospname(hospcode: string): string {
    if (!hospcode) return '';
    const h = this.hospitals.find((x: any) => x.hoscode === hospcode);
    return h?.hosname || '';
  }

  private lookupDistname(distid: string): string {
    if (!distid) return '';
    const d = this.districts.find((x: any) => x.distid === distid);
    return d?.distname || '';
  }

  /** hospitals/districts โหลดแบบ async แยกจาก reg-data — เติมชื่อที่ยังว่างใน preview เมื่อข้อมูลมาถึงทีหลัง */
  private refreshSsoPreviewNames() {
    if (!this.ssoDecodedPreview) return;
    if (!this.ssoDecodedPreview.hospname && this.ssoDecodedPreview.hospcode) {
      this.ssoDecodedPreview.hospname = this.lookupHospname(this.ssoDecodedPreview.hospcode);
    }
    if (!this.ssoDecodedPreview.distname && this.ssoDecodedPreview.distid) {
      this.ssoDecodedPreview.distname = this.lookupDistname(this.ssoDecodedPreview.distid);
    }
  }

  /** ผู้ใช้กดปุ่ม "นำข้อมูลนี้ไปใช้ในฟอร์ม" หลังตรวจสอบ JSON ที่ถอดรหัสได้แล้ว */
  applySsoDataToForm() {
    if (!this.ssoDecodedPreview) return;
    const d = this.ssoDecodedPreview;
    if (d.firstname_th) this.formData.firstname = d.firstname_th;
    if (d.lastname_th)  this.formData.lastname  = d.lastname_th;
    if (d.email)         this.formData.email     = d.email;
    if (d.phone)          this.formData.phone     = d.phone;
    if (d.cid)             this.formData.cid       = d.cid;
    if (d.distid) {
      this._pendingRegDistid   = d.distid;
      this._pendingRegHospcode = d.hospcode || '';
      this.tryApplyPendingRegLocation();
    }
    this.ssoDataApplied = true;
    this.cdr.detectChanges();
  }

  formatJson(val: any): string {
    if (!val) return '–';
    try { return JSON.stringify(val, null, 2); } catch { return String(val); }
  }

  // === National ID formatting ===
  onNationalIdInput(event: any) {
    let value = event.target.value.replace(/\D/g, '');
    if (value.length > 13) value = value.substring(0, 13);
    this.formData.cid = value;
    event.target.value = this.formatNationalIdDisplay(value);
  }

  formatNationalIdDisplay(id: string): string {
    if (!id) return '';
    const d = id.replace(/\D/g, '');
    if (d.length <= 1) return d;
    if (d.length <= 5) return d.substring(0, 1) + '-' + d.substring(1);
    if (d.length <= 10) return d.substring(0, 1) + '-' + d.substring(1, 5) + '-' + d.substring(5);
    if (d.length <= 12) return d.substring(0, 1) + '-' + d.substring(1, 5) + '-' + d.substring(5, 10) + '-' + d.substring(10);
    return d.substring(0, 1) + '-' + d.substring(1, 5) + '-' + d.substring(5, 10) + '-' + d.substring(10, 12) + '-' + d.substring(12);
  }

  validateNationalId(id: string): boolean {
    if (!/^\d{13}$/.test(id)) return false;
    // Check Digit — Modulus 11
    const digits = id.split('').map(Number);
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += digits[i] * (13 - i);
    }
    const checkDigit = (11 - (sum % 11)) % 10;
    return checkDigit === digits[12];
  }

  // === Username validation ===
  validateUsername(name: string): string | null {
    if (!name) return null;
    if (name.length < 6) return 'ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร';
    if (!/^[a-zA-Z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]+$/.test(name)) {
      return 'ชื่อผู้ใช้งานต้องเป็น a-z, A-Z, 0-9 หรืออักขระพิเศษเท่านั้น';
    }
    return null;
  }

  // === Phone formatting ===
  onPhoneInput(event: any) {
    let value = event.target.value.replace(/\D/g, '');
    if (value.length > 10) value = value.substring(0, 10);
    this.formData.phone = value;
    event.target.value = this.formatPhoneDisplay(value);
  }

  formatPhoneDisplay(phone: string): string {
    if (!phone) return '';
    const digits = phone.replace(/\D/g, '');
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return digits.substring(0, 2) + '-' + digits.substring(2);
    return digits.substring(0, 2) + '-' + digits.substring(2, 6) + '-' + digits.substring(6, 10);
  }

  // === Password validation ===
  // 3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ: บังคับเฉพาะขั้นต่ำ 6 ตัวอักษร (ไม่บังคับพิมพ์เล็ก/พิมพ์ใหญ่/ตัวเลข/อักขระพิเศษ)
  // ต้องตรงกับ POST /register ใน api/routes/auth.js — แถบความแข็งแรง (getPasswordStrength) เป็นคำแนะนำเท่านั้น ไม่ขวางการสมัคร
  validatePassword(pw: string): string | null {
    if (!pw) return null;
    if (pw.length < 6) return 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
    if (!/^[a-zA-Z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]+$/.test(pw)) {
      return 'รหัสผ่านใช้ได้เฉพาะ a-z, A-Z, 0-9 และอักขระพิเศษ (ไม่รองรับภาษาไทยและช่องว่าง)';
    }
    return null;
  }

  getPasswordStrength(pw: string): { level: number; text: string; color: string } {
    if (!pw) return { level: 0, text: '', color: '' };
    let score = 0;
    if (pw.length >= 6) score++;
    if (/[a-z]/.test(pw)) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(pw)) score++;
    if (pw.length >= 10) score++;
    // แถบนี้เป็นคำแนะนำเท่านั้น (3 ธ.ค. 2569) — บังคับแค่ 6 ตัว: สั้นกว่านั้นสมัครไม่ได้ ส่วน 6 ตัวขึ้นไปที่ไม่ผสมชนิดสมัครได้ (ป้ายต้องไม่ดูเหมือนถูกปฏิเสธ)
    if (pw.length < 6) return { level: Math.min(score, 2), text: 'สั้นเกินไป', color: 'bg-red-500' };
    if (score <= 2) return { level: score, text: 'อ่อน (ใช้ได้)', color: 'bg-red-500' };
    if (score <= 4) return { level: score, text: 'ปานกลาง', color: 'bg-yellow-500' };
    return { level: score, text: 'แข็งแรง', color: 'bg-green-500' };
  }

  validatePhone(phone: string): boolean {
    if (!phone) return false;
    return phone.replace(/\D/g, '').length === 10;
  }

  onSubmit() {
    // ตรวจสอบข้อมูลครบถ้วน — ถ้า ThaiD verified ไม่ต้องการ cid จากฟอร์ม
    const needCid = !this.thaidRegVerified;
    if (!this.formData.username || !this.formData.password ||
        !this.formData.firstname || !this.formData.lastname ||
        !this.formData.hospcode || !this.formData.phone || !this.formData.dept_id ||
        (needCid && !this.formData.cid)) {
      Swal.fire('แจ้งเตือน', 'กรุณากรอกข้อมูลให้ครบถ้วนทุกช่อง' + (needCid ? ' (รวมเลขบัตรประชาชนและกลุ่มงาน)' : ''), 'warning');
      return;
    }

    // ตรวจสอบ username
    const usernameError = this.validateUsername(this.formData.username);
    if (usernameError) {
      Swal.fire('แจ้งเตือน', usernameError, 'warning');
      return;
    }

    // ตรวจสอบ email (ถ้ากรอก)
    if (this.formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.formData.email)) {
      Swal.fire('แจ้งเตือน', 'รูปแบบอีเมลไม่ถูกต้อง', 'warning');
      return;
    }

    // ตรวจสอบ cid (13 หลัก + Check Digit Modulus 11) — ข้ามถ้า ThaiD verified
    if (!this.thaidRegVerified && !this.validateNationalId(this.formData.cid)) {
      Swal.fire('แจ้งเตือน', 'เลขบัตรประชาชนไม่ถูกต้อง (ตรวจสอบ 13 หลักและ Check Digit แล้ว)', 'warning');
      return;
    }

    // ตรวจสอบ password
    const pwError = this.validatePassword(this.formData.password);
    if (pwError) {
      Swal.fire('แจ้งเตือน', pwError, 'warning');
      return;
    }

    // ตรวจสอบ confirm password
    if (this.formData.password !== this.confirmPassword) {
      Swal.fire('แจ้งเตือน', 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน', 'warning');
      return;
    }

    // ตรวจสอบเบอร์โทร
    if (!this.validatePhone(this.formData.phone)) {
      Swal.fire('แจ้งเตือน', 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก', 'warning');
      return;
    }

    this.isSubmitting = true;
    const submitData: any = { ...this.formData, phone: this.formData.phone.replace(/\D/g, '') };
    if (this.thaidRegVerified && this.thaidRegToken) {
      submitData.thaid_reg_token = this.thaidRegToken;
      delete submitData.cid; // ไม่ส่ง cid plain text เมื่อใช้ ThaiD
    }

    this.authService.register(submitData).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res.success) {
          Swal.fire({
            icon: 'success',
            title: 'ลงทะเบียนสำเร็จ',
            html: '<p>ระบบได้รับคำขอของคุณแล้ว</p><p class="text-sm text-gray-500 mt-1">กรุณารอการอนุมัติจากผู้ดูแลระบบก่อนเข้าสู่ระบบ</p>',
            confirmButtonColor: '#10b981',
            confirmButtonText: 'รับทราบ'
          }).then(() => {
            this.router.navigate(['/login']);
          });
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        Swal.fire('ผิดพลาด', err.error?.message || 'ไม่สามารถลงทะเบียนได้ กรุณาลองใหม่', 'error');
      }
    });
  }
}
