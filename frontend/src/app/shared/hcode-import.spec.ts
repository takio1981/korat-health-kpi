import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { testProviders } from '../testing/test-providers';
import { HcodeImportComponent, filterHcodeTable, hcodeCell, hcodeStatusText } from './hcode-import';

describe('hcode-import (ฟังก์ชันล้วน)', () => {
  it('อ่านค่า ="…" และสถานะ', () => {
    expect(hcodeCell('="02552"')).toBe('02552');
    expect(hcodeCell(' 30 ')).toBe('30');
    expect(hcodeStatusText('2')).toBe('ยกเลิก');
    expect(hcodeStatusText(1)).toBe('กำลังใช้งาน');
    expect(hcodeStatusText(null)).toBe('-');
  });

  it('ตัดแถวจังหวัดอื่นก่อนส่ง (เก็บรหัสที่มีในระบบ + จังหวัดเดียวกัน, เติมเลข 0 ที่หาย)', () => {
    const aoa = [
      ['ชื่อ', 'รหัส 5 หลัก', 'รหัสจังหวัด'],
      ['ก', '="02552"', '30'],
      ['ข', '2690', '99'],
      ['ค', '="11111"', '10'],
      ['ง', '="22222"', '30'],
    ];
    const out = filterHcodeTable(aoa, new Set(['02552', '02690']), new Set(['30']));
    expect(out.map(r => r[0])).toEqual(['ชื่อ', 'ก', 'ข', 'ง']);
  });

  it('ไม่พบคอลัมน์ = ส่งทั้งตาราง (ให้ server แจ้งไฟล์ผิด)', () => {
    const aoa = [['x'], ['1']];
    expect(filterHcodeTable(aoa, new Set(), new Set())).toBe(aoa);
  });
});

describe('HcodeImportComponent', () => {
  const result = {
    success: true,
    fields: ['status', 'hosname', 'bed'],
    field_labels: { status: 'สถานะการใช้งาน', hosname: 'ชื่อหน่วยบริการ', bed: 'จำนวนเตียง' },
    chostypes: [{ hostypecode: '16', hostypename: 'คลินิกเอกชน' }],
    summary: { matched: 2, changed: 2, to_close: 1, to_open: 0, added: 2, unchanged: 0, missing: 0 },
    changed: [
      { hoscode: '10001', hosname: 'ก', diffs: [{ field: 'status', from: '1', to: '2' }] },
      { hoscode: '10002', hosname: 'ข', diffs: [{ field: 'hosname', from: 'ข', to: 'ข ใหม่' }] },
    ],
    added: [
      { hoscode: '20001', hosname: 'ใหม่', hostype: '16', status: 1, problem: null },
      { hoscode: '20002', hosname: 'ปิด', hostype: '16', status: 2, problem: null },
    ],
  };

  function setup() {
    TestBed.configureTestingModule({ imports: [HcodeImportComponent], providers: testProviders });
    const fixture = TestBed.createComponent(HcodeImportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = fixture.componentInstance;
    c.openWith([{ hoscode: '10001', provcode: '30' }]);
    c.table = [['h'], ['r']];
    c.compare();
    http.expectOne(r => r.url.endsWith('/hospitals/hcode-compare')).flush(result);
    fixture.detectChanges();
    return { fixture, c, http };
  }

  it('แสดงสรุปผลเทียบ + ยังไม่มีรายการที่เลือก (ปุ่มอัปเดตปิด)', () => {
    const { fixture } = setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-sum="to_close"]')?.textContent).toContain('1');
    expect(el.querySelectorAll('[data-row]').length).toBe(2);
    expect((el.querySelector('#btn-hcode-apply') as HTMLButtonElement).disabled).toBe(true);
  });

  it('เลือกที่สถานะเปลี่ยน / เลือกหน่วยใหม่ที่กำลังใช้งาน → ข้อมูลที่ส่งอัปเดต', () => {
    const { c } = setup();
    c.selectChanged('status');
    c.selectAdded('active');
    const p = c.buildPayload();
    expect(p.updates).toEqual([{ hoscode: '10001', fields: ['status', 'hosname', 'bed'] }]);
    expect(p.adds).toEqual([{ hoscode: '20001', hostype: '16' }]);
  });

  it('ปิดช่องข้อมูล → แถวที่เหลือแต่ช่องนั้นถูกเอาออกจากที่เลือก', () => {
    const { c } = setup();
    c.selectChanged('all');
    expect(c.selChanged.size).toBe(2);
    c.toggleField('hosname');
    expect([...c.selChanged]).toEqual(['10001']);
    expect(c.buildPayload().updates[0].fields).toEqual(['status', 'bed']);
  });

  it('เทียบไม่สำเร็จ = แสดงสาเหตุ', () => {
    TestBed.configureTestingModule({ imports: [HcodeImportComponent], providers: testProviders });
    const fixture = TestBed.createComponent(HcodeImportComponent);
    const http = TestBed.inject(HttpTestingController);
    const c = fixture.componentInstance;
    c.openWith([]);
    c.compare();
    http.expectOne(r => r.url.endsWith('/hospitals/hcode-compare')).flush({ success: false, message: 'ไม่ใช่ไฟล์จาก hcode' }, { status: 400, statusText: 'Bad' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#hcode-error')?.textContent).toContain('ไม่ใช่ไฟล์จาก hcode');
  });
});
