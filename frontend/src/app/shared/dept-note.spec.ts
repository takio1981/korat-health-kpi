import { deptIndicatorNote, deptEmptyReason } from './dept-note';

describe('หมายเหตุกลุ่มงาน (29 พ.ย. 2569)', () => {
  it('ข้อความจำนวนตัวชี้วัดเปิด/ปิดการบันทึก', () => {
    expect(deptIndicatorNote({ ind_active: 3, ind_inactive: 1 })).toBe('ตัวชี้วัดเปิดการบันทึก 3 · ปิดการบันทึก 1');
    expect(deptIndicatorNote({ ind_active: 0, ind_inactive: 0 })).toBe('ยังไม่มีตัวชี้วัด');
    expect(deptIndicatorNote({ ind_active: null })).toBe('');
    expect(deptIndicatorNote(null)).toBe('');
  });
  it('เหตุผลที่กลุ่มงานไม่มีข้อมูล', () => {
    expect(deptEmptyReason({ ind_active: 0, ind_inactive: 0 })).toBe('ยังไม่มีตัวชี้วัดในกลุ่มงานนี้');
    expect(deptEmptyReason({ ind_active: 0, ind_inactive: 2 })).toBe('ตัวชี้วัดทั้งหมดปิดการบันทึก');
    expect(deptEmptyReason({ ind_active: 2, ind_inactive: 0 })).toBe('ยังไม่มีหน่วยบริการที่ต้องกรอกตามตัวกรอง');
    expect(deptEmptyReason({})).toBe('ไม่มีข้อมูลตามตัวกรอง');
  });
});
