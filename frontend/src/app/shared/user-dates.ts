/**
 * วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569) — ฟังก์ชันล้วน
 *   - ค่าจาก GET /users = 'YYYY-MM-DD HH:mm:ss' (เวลาไทยของฐาน) | จาก /users/sync-compare = ISO (Date → JSON) → แปลงเป็นเวลาไทย
 *   - ตัวกรองช่วงวันที่ความหมายเดียวกับ backend services/user-dates.js (รวมวันปลายทั้ง 2 ข้าง, ไม่มีวันที่ = ไม่ผ่านตัวกรอง)
 */

export type UserDateField = '' | 'registered' | 'approved';
export interface UserDateFilter { field: UserDateField; from: string; to: string; }

export const USER_DATE_FIELDS: { value: UserDateField; label: string }[] = [
  { value: '', label: 'ไม่กรองวันที่' },
  { value: 'registered', label: 'วันที่ลงทะเบียน' },
  { value: 'approved', label: 'วันที่อนุมัติ' },
];

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/** แยกส่วนวันเวลา (เวลาไทย) — ค่าว่าง/ผิด = null */
export function userDateParts(v: any): { y: number; m: number; d: number; hh: number; mi: number } | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') {
    const m = LOCAL_RE.exec(v.trim());
    if (m) return { y: +m[1], m: +m[2], d: +m[3], hh: +(m[4] || 0), mi: +(m[5] || 0) };
  }
  const dt = v instanceof Date ? v : new Date(v);
  if (isNaN(dt.getTime())) return null;
  // ค่า ISO/Date → เวลาไทย (UTC+7 ไม่มีเวลาออมแสง)
  const t = new Date(dt.getTime() + 7 * 3600 * 1000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mi: t.getUTCMinutes() };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' (ค.ศ. เวลาไทย) — ไม่มีค่า = '' */
export function userDateKey(v: any): string {
  const p = userDateParts(v);
  return p ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : '';
}

/** แสดงผล "15 พ.ย. 2569 16:08" — ไม่มีค่า = '' (หน้าจอแสดง "ไม่มีข้อมูล") */
export function thaiDateTime(v: any, withTime = true): string {
  const p = userDateParts(v);
  if (!p) return '';
  const s = `${p.d} ${TH_MONTHS[p.m - 1]} ${p.y + 543}`;
  return withTime ? `${s} ${pad(p.hh)}:${pad(p.mi)}` : s;
}

/** ป้ายเดือน "พ.ย. 69" จาก 'YYYY-MM' */
export function thaiMonthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!m) return ym || '';
  return `${TH_MONTHS[+m[2] - 1]} ${String(+m[1] + 543).slice(-2)}`;
}

export function isUserDateFilterActive(f: UserDateFilter | null | undefined): boolean {
  return !!f && (f.field === 'registered' || f.field === 'approved') && !!(f.from || f.to);
}

/** ผู้ใช้อยู่ในช่วงวันที่ของตัวกรอง — ตัวกรองไม่ทำงาน = true */
export function inUserDateRange(u: any, f: UserDateFilter | null | undefined): boolean {
  if (!isUserDateFilterActive(f)) return true;
  const key = userDateKey(f!.field === 'registered' ? u?.registered_at : u?.approved_at);
  if (!key) return false;
  if (f!.from && key < f!.from) return false;
  if (f!.to && key > f!.to) return false;
  return true;
}

/** ข้อผิดพลาดของตัวกรอง (ใช้ปิดปุ่ม/แจ้งเตือน) — '' = ใช้ได้ */
export function userDateFilterError(f: UserDateFilter): string {
  if (!f.field) return '';
  if (f.from && f.to && f.from > f.to) return 'วันที่เริ่มต้นต้องไม่หลังวันที่สิ้นสุด';
  return '';
}

/** พารามิเตอร์ของ GET /users/stats — ตัวกรองไม่ทำงาน/ผิด = {} */
export function userDateQuery(f: UserDateFilter | null | undefined): Record<string, string> {
  if (!isUserDateFilterActive(f) || userDateFilterError(f!)) return {};
  const q: Record<string, string> = { date_field: f!.field };
  if (f!.from) q['date_from'] = f!.from;
  if (f!.to) q['date_to'] = f!.to;
  return q;
}

/** ระยะเวลาเป็นข้อความ "2 วัน 3 ชม." / "45 นาที" — null = '-' */
export function durationText(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(Number(min))) return '-';
  let m = Math.max(0, Math.round(Number(min)));
  if (m < 60) return `${m} นาที`;
  const d = Math.floor(m / 1440); m -= d * 1440;
  const h = Math.floor(m / 60); const mi = m - h * 60;
  if (d > 0) return h > 0 ? `${d} วัน ${h} ชม.` : `${d} วัน`;
  return mi > 0 ? `${h} ชม. ${mi} นาที` : `${h} ชม.`;
}
