// ป้ายตัวเลขเมนู "จัดการผู้ใช้งาน" (18 ธ.ค. 2569 — ผู้ใช้เลือก: รวมเป็นตัวเลขเดียว + อัปเดตเองเป็นระยะ)
// = ผู้ใช้ลงทะเบียนใหม่รออนุมัติ + คำขอกลุ่มงานเพิ่มเติม + คำขอเปลี่ยนสิทธิ์ + คำขอเปลี่ยนกลุ่มงาน ที่ผู้ดูแลคนนั้นพิจารณาได้
// ที่มา: GET /users/pending-count (count + requests) — ปุ่ม 3 หัวข้อในหน้าจัดการผู้ใช้งานใช้ตัวเลขชุดเดียวกัน

export interface PendingUsersBreakdown { users: number; dept_add: number; role_change: number; dept_change: number; }

export const EMPTY_PENDING_USERS: PendingUsersBreakdown = { users: 0, dept_add: 0, role_change: 0, dept_change: 0 };

/** ความถี่ดึงจำนวนใหม่ (มิลลิวินาที) */
export const PENDING_USERS_POLL_MS = 60 * 1000;

const num = (v: any) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

/** คำตอบของ /users/pending-count → จำนวนแยกหัวข้อ (backend รุ่นเก่าไม่มี requests = 0) */
export function pendingBreakdownFrom(res: any): PendingUsersBreakdown {
  const r = res?.requests || {};
  return { users: num(res?.count), dept_add: num(r.dept_add), role_change: num(r.role_change), dept_change: num(r.dept_change) };
}

export function pendingTotal(b: PendingUsersBreakdown): number {
  return num(b?.users) + num(b?.dept_add) + num(b?.role_change) + num(b?.dept_change);
}

/** ข้อความเมื่อชี้ที่ป้าย — แสดงเฉพาะหัวข้อที่มีรายการ */
export function pendingUsersTitle(b: PendingUsersBreakdown): string {
  const parts = [
    [b?.users, 'ผู้ใช้ลงทะเบียนใหม่รออนุมัติ'],
    [b?.dept_add, 'คำขอกลุ่มงานเพิ่มเติม'],
    [b?.role_change, 'คำขอเปลี่ยนสิทธิ์'],
    [b?.dept_change, 'คำขอเปลี่ยนกลุ่มงาน'],
  ].filter(([n]) => num(n) > 0).map(([n, label]) => `${label} ${num(n)}`);
  return parts.length ? parts.join(' · ') : 'ไม่มีรายการรอพิจารณา';
}
