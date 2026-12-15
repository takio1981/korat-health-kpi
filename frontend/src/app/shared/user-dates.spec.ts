import { userDateKey, thaiDateTime, thaiMonthLabel, inUserDateRange, userDateQuery, userDateFilterError, durationText, isUserDateFilterActive } from './user-dates';

describe('user-dates (วันที่ลงทะเบียน/อนุมัติ)', () => {
  it('userDateKey: รูปแบบฐาน + ISO แปลงเป็นเวลาไทย', () => {
    expect(userDateKey('2026-11-15 16:08:29')).toBe('2026-11-15');
    // 31 ธ.ค. 20:30 UTC = 1 ม.ค. 03:30 เวลาไทย
    expect(userDateKey('2026-12-31T20:30:00.000Z')).toBe('2027-01-01');
    expect(userDateKey(null)).toBe('');
    expect(userDateKey('')).toBe('');
    expect(userDateKey('abc')).toBe('');
  });
  it('thaiDateTime / thaiMonthLabel ใช้ปี พ.ศ.', () => {
    expect(thaiDateTime('2026-11-15 16:08:29')).toBe('15 พ.ย. 2569 16:08');
    expect(thaiDateTime('2026-11-15 16:08:29', false)).toBe('15 พ.ย. 2569');
    expect(thaiDateTime(undefined)).toBe('');
    expect(thaiMonthLabel('2026-11')).toBe('พ.ย. 69');
  });
  it('inUserDateRange รวมวันปลาย + ไม่มีวันที่ = ไม่ผ่าน', () => {
    const f = { field: 'registered' as const, from: '2026-11-01', to: '2026-11-30' };
    expect(inUserDateRange({ registered_at: '2026-11-30 23:59:00' }, f)).toBe(true);
    expect(inUserDateRange({ registered_at: '2026-11-01 00:00:00' }, f)).toBe(true);
    expect(inUserDateRange({ registered_at: '2026-12-01 00:00:00' }, f)).toBe(false);
    expect(inUserDateRange({ registered_at: null, approved_at: '2026-11-05 00:00:00' }, f)).toBe(false);
    expect(inUserDateRange({ approved_at: '2026-11-05 00:00:00' }, { ...f, field: 'approved' })).toBe(true);
    expect(inUserDateRange({}, { field: '', from: '', to: '' })).toBe(true);
    expect(inUserDateRange({}, { field: 'approved', from: '', to: '' })).toBe(true);
  });
  it('userDateQuery / userDateFilterError', () => {
    expect(userDateQuery({ field: 'approved', from: '2026-01-01', to: '' })).toEqual({ date_field: 'approved', date_from: '2026-01-01' });
    expect(userDateQuery({ field: '', from: '2026-01-01', to: '' })).toEqual({});
    expect(userDateFilterError({ field: 'registered', from: '2026-02-01', to: '2026-01-01' })).toBeTruthy();
    expect(userDateQuery({ field: 'registered', from: '2026-02-01', to: '2026-01-01' })).toEqual({});
    expect(isUserDateFilterActive({ field: 'registered', from: '', to: '2026-01-01' })).toBe(true);
  });
  it('durationText', () => {
    expect(durationText(null)).toBe('-');
    expect(durationText(45)).toBe('45 นาที');
    expect(durationText(60)).toBe('1 ชม.');
    expect(durationText(125)).toBe('2 ชม. 5 นาที');
    expect(durationText(1440 * 2 + 180)).toBe('2 วัน 3 ชม.');
  });
});
