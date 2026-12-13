// งานเบื้องหลัง: ดึงผลงานตัวชี้วัดจาก API ตามเวลาที่ตั้งต่อตัวชี้วัด (วันในสัปดาห์ + เวลา, เวลาไทย, ตรวจทุก 30 วินาที ช่วง 2 นาที)
// ดึงปีงบปัจจุบัน ({year} ใน URL) — แถวที่ API ระบุปีอื่นเขียนตามปีที่ส่งมา | ไม่ส่ง KHD ต่อ (ผู้ใช้เลือก 13 ธ.ค. 2569)

const db = require('../db');
const { runApiSource } = require('../services/kpi-api-source');
const { currentFiscalYear } = require('../core/fiscal-year');

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
function bkk(date) {
    const parts = fmt.formatToParts(date);
    const get = (t) => parts.find(p => p.type === t)?.value || '';
    const hour = get('hour') === '24' ? '00' : get('hour');
    const dow = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[get('weekday')] || 1;
    return { hhmm: `${hour}:${get('minute')}`, dow };
}

/** แถวที่ถึงเวลา (ฟังก์ชันล้วน — ใช้ในชุดทดสอบ) */
function isDue(row, now = new Date()) {
    if (!row || Number(row.is_enabled) !== 1 || Number(row.schedule_enabled) !== 1) return false;
    const cur = bkk(now), prev = bkk(new Date(now.getTime() - 60000));
    if (row.time_of_day !== cur.hhmm && row.time_of_day !== prev.hhmm) return false;
    const days = String(row.days_of_week || '').split(',').map(d => parseInt(d, 10));
    return days.includes(cur.dow);
}

async function checkDue(now = new Date()) {
    const [rows] = await db.query(`SELECT indicator_id, is_enabled, schedule_enabled, days_of_week, time_of_day FROM kpi_api_sources
        WHERE is_enabled = 1 AND schedule_enabled = 1 AND (last_scheduled_at IS NULL OR TIMESTAMPDIFF(SECOND, last_scheduled_at, NOW()) > 120)`);
    const due = rows.filter(r => isDue(r, now));
    for (const r of due) {
        await db.query('UPDATE kpi_api_sources SET last_scheduled_at = NOW() WHERE indicator_id = ?', [r.indicator_id]);   // ล็อคกันรันซ้ำ
        try {
            const out = await runApiSource(r.indicator_id, { year: currentFiscalYear(now), trigger: 'schedule' });
            console.log(`[KpiApiSource] ตัวชี้วัด ${r.indicator_id}: เพิ่ม ${out.inserted} แก้ไข ${out.updated} เท่าเดิม ${out.unchanged}`);
        } catch (e) {
            console.error(`[KpiApiSource] ตัวชี้วัด ${r.indicator_id} ล้มเหลว:`, e.message || String(e));
        }
    }
    return due.map(r => r.indicator_id);
}

function startKpiApiSourceScheduler() {
    const tick = () => checkDue().catch(e => console.error('[KpiApiSource] check failed:', e.message || String(e)));
    tick();
    setInterval(tick, 30000);
}

module.exports = { startKpiApiSourceScheduler, checkDue, isDue };
