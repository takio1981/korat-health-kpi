import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import Swal from 'sweetalert2';
import { RegisterComponent } from './register';
import { testProviders } from '../testing/test-providers';

// ลงทะเบียน: รหัสผ่านบังคับเฉพาะขั้นต่ำ 6 ตัวอักษร (3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ)
//   เดิมบังคับให้มีพิมพ์เล็ก + พิมพ์ใหญ่ + ตัวเลข + อักขระพิเศษ ครบทุกชนิด — ต้องตรงกับ POST /register (api/tests/register-password.test.js)
//   ชื่อผู้ใช้งานไม่เคยบังคับให้ผสมชนิดอักขระ (ตรวจแค่ ≥ 6 ตัว + ชนิดอักขระที่ใช้ได้)
describe('RegisterComponent — เงื่อนไขรหัสผ่านและชื่อผู้ใช้งาน', () => {
  let component: RegisterComponent;
  let fixture: ComponentFixture<RegisterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RegisterComponent], providers: testProviders }).compileComponents();
    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
    localStorage.clear();   // Angular unit-test builder ตั้ง Vitest isolate: false — กันค่าที่คอมโพเนนต์เขียนไว้รั่วไปยังไฟล์ทดสอบอื่นใน worker เดียวกัน
  });

  describe('validatePassword', () => {
    it('ขั้นต่ำ 6 ตัวก็พอ — ไม่บังคับพิมพ์เล็ก/พิมพ์ใหญ่/ตัวเลข/อักขระพิเศษ', () => {
      for (const pw of ['abcdef', 'ABCDEF', '123456', '!@#$%^', 'abcdef1', 'Abcdef1!']) {
        expect(component.validatePassword(pw)).toBeNull();
      }
    });

    it('สั้นกว่า 6 ตัว → แจ้งเตือน (แม้ครบทุกชนิด)', () => {
      expect(component.validatePassword('abcd')).toBe('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      expect(component.validatePassword('Aa1!x')).toBe('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
    });

    it('ภาษาไทย/ช่องว่าง → แจ้งชนิดอักขระที่ใช้ได้', () => {
      expect(component.validatePassword('รหัสผ่านไทย')).toContain('a-z, A-Z, 0-9');
      expect(component.validatePassword('abc def')).toContain('a-z, A-Z, 0-9');
    });

    it('ยังไม่พิมพ์ → ไม่แจ้งเตือน', () => {
      expect(component.validatePassword('')).toBeNull();
    });
  });

  describe('getPasswordStrength — คำแนะนำเท่านั้น ไม่ขวางการสมัคร', () => {
    it('สั้นกว่า 6 ตัว = "สั้นเกินไป" (ยังสมัครไม่ได้) แม้ผสมครบทุกชนิด', () => {
      expect(component.getPasswordStrength('abc').text).toBe('สั้นเกินไป');
      expect(component.getPasswordStrength('Aa1!x').text).toBe('สั้นเกินไป');
    });

    it('6 ตัวขึ้นไปแต่ไม่ผสมชนิด = "อ่อน (ใช้ได้)" และสมัครได้จริง', () => {
      for (const pw of ['abcdef', '123456', 'ABCDEF']) {
        expect(component.getPasswordStrength(pw).text).toBe('อ่อน (ใช้ได้)');
        expect(component.validatePassword(pw)).toBeNull();
      }
    });

    it('ผสมครบทุกชนิด = "แข็งแรง"', () => {
      expect(component.getPasswordStrength('Abcdef1!x').text).toBe('แข็งแรง');
    });

    it('ยังไม่พิมพ์ = ไม่แสดงป้าย', () => {
      expect(component.getPasswordStrength('').text).toBe('');
    });
  });

  describe('validateUsername (ไม่เปลี่ยน)', () => {
    it('ขั้นต่ำ 6 ตัว ไม่บังคับให้ผสมชนิดอักขระ', () => {
      for (const name of ['abcdef', '123456', 'ABCDEF', 'somchai.hos']) {
        expect(component.validateUsername(name)).toBeNull();
      }
      expect(component.validateUsername('abcde')).toBe('ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร');
    });

    it('ภาษาไทยยังไม่รองรับ', () => {
      expect(component.validateUsername('สมชาย123')).toContain('a-z, A-Z, 0-9');
    });
  });

  describe('onSubmit', () => {
    const fill = (password: string) => {
      Object.assign(component.formData, {
        username: 'somchai', password, firstname: 'สมชาย', lastname: 'ใจดี',
        hospcode: '10001', phone: '123', dept_id: 1, cid: '1234567890121',   // เบอร์โทรไม่ครบ 10 หลักโดยตั้งใจ — ให้หยุดที่ด่านเบอร์โทร (หลังด่านรหัสผ่าน) ไม่ส่งคำขอจริง
      });
      component.confirmPassword = password;
    };

    it('เลขบัตรตัวอย่างในชุดทดสอบผ่าน Check Digit', () => {
      expect(component.validateNationalId('1234567890121')).toBe(true);
    });

    it('รหัสผ่านพิมพ์เล็กล้วน 6 ตัว ผ่านด่านรหัสผ่าน (ไปหยุดที่ด่านเบอร์โทร)', () => {
      const fire = vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({} as any));
      fill('abcdef');
      component.onSubmit();
      expect(fire).toHaveBeenCalledTimes(1);
      expect(fire.mock.calls[0][1]).toBe('เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก');
    });

    it('รหัสผ่านสั้นกว่า 6 ตัว → หยุดที่ด่านรหัสผ่าน', () => {
      const fire = vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({} as any));
      fill('abc12');
      component.onSubmit();
      expect(fire).toHaveBeenCalledTimes(1);
      expect(fire.mock.calls[0][1]).toBe('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
    });
  });

  describe('หน้าจอ', () => {
    it('ข้อความช่วยเหลือบอกว่าไม่บังคับ — ไม่มี "ครบทุกประเภท"', () => {
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.textContent).not.toContain('ครบทุกประเภท');
      expect(el.querySelector('#pw-hint')?.textContent).toContain('ไม่บังคับ');
    });

    it('พิมพ์รหัสผ่านแล้ว เหลือเงื่อนไขบังคับข้อเดียว (6 ตัว) + คำแนะนำที่ไม่บังคับ', () => {
      fixture.detectChanges();
      component.formData.password = 'abcdef';
      (component as any).cdr.markForCheck();   // แอปเป็น zoneless — แก้ค่าตรงต้องบอกว่าเปลี่ยนแล้ว (แบบเดียวกับ spec อื่น ไม่งั้น NG0100)
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('#pw-req-length')?.textContent).toContain('6 ตัวอักษรขึ้นไป');
      expect(el.querySelector('#pw-recommend')?.textContent).toContain('ไม่บังคับ');
      // รายการเดิมที่เคยเป็นเงื่อนไขบังคับต้องไม่อยู่เป็นรายการติ๊กถูกอีก
      expect(el.textContent).not.toContain('พิมพ์ใหญ่ (A-Z)');
      expect(el.textContent).not.toContain('ตัวเลข (0-9)');
    });

    it('ชื่อผู้ใช้งาน: ข้อความช่วยเหลือบอกว่าไม่บังคับให้มีครบทุกชนิด', () => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('ไม่บังคับต้องมีครบทุกชนิด');
    });
  });
});
