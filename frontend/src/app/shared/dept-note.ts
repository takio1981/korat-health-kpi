// หมายเหตุใต้ชื่อกลุ่มงานในหน้ารายงานสถิติ (29 พ.ย. 2569 — ผู้ใช้สั่ง: แสดงทุกกลุ่มงาน + บอกจำนวนตัวชี้วัดที่เปิด-ปิดการบันทึก)
// ข้อมูลจาก backend services/dept-roster.js: ind_active = ตัวชี้วัด is_active = 1, ind_inactive = is_active = 0 (null = ไม่ทราบ เช่น "ไม่ระบุกลุ่มงาน")

export function deptIndicatorNote(r: any): string {
  if (!r || r.ind_active == null) return '';
  const a = Number(r.ind_active) || 0, n = Number(r.ind_inactive) || 0;
  if (a + n === 0) return 'ยังไม่มีตัวชี้วัด';
  return `ตัวชี้วัดเปิดการบันทึก ${a} · ปิดการบันทึก ${n}`;
}

/** เหตุผลที่กลุ่มงานไม่มีข้อมูลในรายงาน (ใช้กับแถวที่ไม่มีคู่ที่ต้องกรอก) */
export function deptEmptyReason(r: any): string {
  if (!r || r.ind_active == null) return 'ไม่มีข้อมูลตามตัวกรอง';
  const a = Number(r.ind_active) || 0, n = Number(r.ind_inactive) || 0;
  if (a + n === 0) return 'ยังไม่มีตัวชี้วัดในกลุ่มงานนี้';
  if (a === 0) return 'ตัวชี้วัดทั้งหมดปิดการบันทึก';
  return 'ยังไม่มีหน่วยบริการที่ต้องกรอกตามตัวกรอง';
}
