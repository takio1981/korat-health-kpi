/**
 * ประเภทตัวชี้วัด (20 พ.ย. 2569) — คีย์ตรงกับ api/services/indicator-types.js (ITYPE_ALL) และธง r9/moph/ssj/rmw/other ใน kpi_indicators
 * สีป้ายเดียวกับหน้าบันทึกผลงาน (R9 ฟ้า, MOPH แดง, SSJ เขียว, RMW เหลือง) — ตัวชี้วัดหนึ่งตัวอยู่ได้หลายประเภท
 */
// 3 ธ.ค. 2569 (ผู้ใช้สั่ง): ตรงกับ KHD report_fiscal_year_config — ชื่อภาษาไทยตามที่สั่ง เรียงตามลำดับที่สั่ง | ตัด "อื่น ๆ" ออก (ข้อมูลเดิมในฐานไม่ลบ)
export type ItypeKey = 'moph' | 'ceo_policy' | 'inspection_kpi' | 'rmw' | 'r9' | 'ssj' | 'none';

export interface ItypeInfo { key: ItypeKey; short: string; label: string; color: string; badge: string; }

/** ประเภทตัวชี้วัด (ไม่รวม none) — คีย์ = ชื่อคอลัมน์ใน kpi_indicators และใน KHD report_fiscal_year_config */
export const ITYPE_KEYS: Exclude<ItypeKey, 'none'>[] = ['moph', 'ceo_policy', 'inspection_kpi', 'rmw', 'r9', 'ssj'];

export const ITYPES: ItypeInfo[] = [
  { key: 'moph', short: 'กระทรวง', label: 'กระทรวง', color: '#dc2626', badge: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'ceo_policy', short: 'ผู้ว่าฯ', label: 'ผู้ว่าฯ', color: '#ea580c', badge: 'bg-orange-100 text-orange-700 border-orange-200' },
  { key: 'inspection_kpi', short: 'ตรวจราชการ', label: 'ตรวจราชการ', color: '#0d9488', badge: 'bg-teal-100 text-teal-700 border-teal-200' },
  { key: 'rmw', short: 'รมว.', label: 'รมว.', color: '#ca8a04', badge: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  { key: 'r9', short: 'เขตฯ', label: 'เขตฯ', color: '#2563eb', badge: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'ssj', short: 'สสจ.', label: 'สสจ.', color: '#16a34a', badge: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'none', short: 'ไม่ระบุ', label: 'ไม่ระบุประเภท', color: '#94a3b8', badge: 'bg-gray-100 text-gray-600 border-gray-200' },
];

const BY_KEY = new Map(ITYPES.map(t => [t.key, t]));
export function itypeInfo(key: string): ItypeInfo | undefined { return BY_KEY.get(key as ItypeKey); }

/** ประเภทของตัวชี้วัดจากธง (ITYPE_KEYS) → ['moph','r9'] หรือ ['none'] */
export function itypesOfRow(row: any): ItypeKey[] {
  const ks = (ITYPE_KEYS as ItypeKey[]).filter(k => Number(row?.[k]) === 1);
  return ks.length ? ks : ['none'];
}
