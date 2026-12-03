import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import Swal from 'sweetalert2';
import { RegisterComponent } from './register';
import { testProviders } from '../testing/test-providers';

// ลงทะเบียน: ชื่อผู้ใช้งานบังคับเฉพาะขั้นต่ำ 6 ตัวอักษร ไม่จำกัดชนิดอักขระ (3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ)
//   ต้องตรงกับ POST /register (api/tests/register-username.test.js)
//   ⚠️ รหัสผ่านไม่เปลี่ยน — ยังต้องมีพิมพ์เล็ก/พิมพ์ใหญ่/ตัวเลข/อักขระพิเศษ ครบทุกชนิด (ผู้ใช้สั่งเฉพาะชื่อผู้ใช้) — ล็อกไว้ด้วย
describe('RegisterComponent — เงื่อนไขชื่อผู้ใช้งานและรหัสผ่าน', () => {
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

  describe('validateUsername', () => {
    it('ขั้นต่ำ 6 ตัวก็พอ — ไม่จำกัดชนิดอักขระ (รวมภาษาไทย/ช่องว่าง)', () => {
      for (const name of ['abcdef', '123456', 'ABCDEF', 'somchai.hos', 'สมชาย123', 'ab cdef', 'ab~€ñ_x']) {
        expect(component.validateUsername(name)).toBeNull();
      }
    });

    it('สั้นกว่า 6 ตัว → แจ้งเตือน', () => {
      expect(component.validateUsername('abcde')).toBe('ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร');
    });

    it('ยังไม่พิมพ์ → ไม่แจ้งเตือน', () => {
      expect(component.validateUsername('')).toBeNull();
    });
  });

  describe('validatePassword (ไม่เปลี่ยน — กฎเดิม)', () => {
    it('ครบทุกชนิดและ ≥ 6 ตัว → ผ่าน', () => {
      expect(component.validatePassword('Abcdef1!')).toBeNull();
    });

    it('สั้นกว่า 6 ตัว → แจ้งเตือน', () => {
      expect(component.validatePassword('Aa1!x')).toBe('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
    });

    it('ขาดชนิดใดชนิดหนึ่ง → แจ้งเตือนตามชนิดที่ขาด', () => {
      expect(component.validatePassword('ABCDE1!')).toBe('รหัสผ่านต้องมีตัวอักษรพิมพ์เล็ก (a-z) อย่างน้อย 1 ตัว');
      expect(component.validatePassword('abcde1!')).toBe('รหัสผ่านต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว');
      expect(component.validatePassword('Abcdef!')).toBe('รหัสผ่านต้องมีตัวเลข (0-9) อย่างน้อย 1 ตัว');
      expect(component.validatePassword('Abcdef1')).toBe('รหัสผ่านต้องมีอักขระพิเศษอย่างน้อย 1 ตัว');
    });

    it('พิมพ์เล็กล้วน 6 ตัว → ยังไม่ผ่าน', () => {
      expect(component.validatePassword('abcdef')).not.toBeNull();
    });

    it('ยังไม่พิมพ์ → ไม่แจ้งเตือน', () => {
      expect(component.validatePassword('')).toBeNull();
    });
  });

  describe('onSubmit', () => {
    const fill = (username: string, password = 'Abcdef1!') => {
      Object.assign(component.formData, {
        username, password, firstname: 'สมชาย', lastname: 'ใจดี',
        hospcode: '10001', phone: '123', dept_id: 1, cid: '1234567890121',   // เบอร์โทรไม่ครบ 10 หลักโดยตั้งใจ — ให้หยุดที่ด่านเบอร์โทร ไม่ส่งคำขอจริง
      });
      component.confirmPassword = password;
    };

    it('เลขบัตรตัวอย่างในชุดทดสอบผ่าน Check Digit', () => {
      expect(component.validateNationalId('1234567890121')).toBe(true);
    });

    it('ชื่อผู้ใช้ภาษาไทย/พิมพ์เล็กล้วน ผ่านด่านชื่อผู้ใช้ (ไปหยุดที่ด่านเบอร์โทร)', () => {
      for (const name of ['abcdef', 'สมชาย123']) {
        const fire = vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({} as any));
        fill(name);
        component.onSubmit();
        expect(fire).toHaveBeenCalledTimes(1);
        expect(fire.mock.calls[0][1]).toBe('เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก');
        fire.mockRestore();
      }
    });

    it('ชื่อผู้ใช้สั้นกว่า 6 ตัว → หยุดที่ด่านชื่อผู้ใช้', () => {
      const fire = vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({} as any));
      fill('abc12');
      component.onSubmit();
      expect(fire).toHaveBeenCalledTimes(1);
      expect(fire.mock.calls[0][1]).toBe('ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร');
    });

    it('รหัสผ่านพิมพ์เล็กล้วน → ยังถูกปฏิเสธตามกฎเดิม', () => {
      const fire = vi.spyOn(Swal, 'fire').mockReturnValue(Promise.resolve({} as any));
      fill('somchai', 'abcdef');
      component.onSubmit();
      expect(fire).toHaveBeenCalledTimes(1);
      expect(fire.mock.calls[0][1]).toBe('รหัสผ่านต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว');
    });
  });

  describe('หน้าจอ', () => {
    it('ข้อความช่วยเหลือของชื่อผู้ใช้: ขั้นต่ำ 6 ตัว ไม่จำกัดชนิดอักขระ', () => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('#username-hint')?.textContent).toContain('ไม่จำกัดชนิดอักขระ');
    });

    it('ข้อความช่วยเหลือของรหัสผ่านยังบอกว่าต้องครบทุกประเภท (ไม่เปลี่ยน)', () => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('ครบทุกประเภท');
    });
  });
});
