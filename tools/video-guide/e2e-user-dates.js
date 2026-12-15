// ทดสอบหน้าจอจริง (15 ธ.ค. 2569): วันที่ลงทะเบียน/อนุมัติในหน้าจัดการผู้ใช้งาน (แท็บสถิติ + รายชื่อ) และตัวกรองวันที่ใน Data Synchronization
// ฐานทดสอบเท่านั้น: VG_KHD_MOCK_DB=khups_khd_mock_test node start-backend.js (:3710) + ng serve :4520 — ไม่กด Sync → KHD
const path = require('path');
const { FE, VIEW, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const shot = (page, n) => page.screenshot({ path: path.join(__dirname, 'cache', `e2e-user-dates-${n}.png`) });

(async () => {
    // ตั้งวันที่ให้บัญชี test_vg_* (ฐานทดสอบ) — 2 คนลงทะเบียน/อนุมัติ ต.ค. 2569, 1 คน พ.ย.
    const ids = await withDb(async c => {
        const [us] = await c.query("SELECT id, username FROM users WHERE username IN ('test_vg_user_hos', 'test_vg_user_sso', 'test_vg_admin_hos') ORDER BY username");
        const dates = { test_vg_admin_hos: ['2026-10-05 09:00:00', '2026-10-06 11:30:00'], test_vg_user_hos: ['2026-10-20 08:00:00', '2026-10-20 10:00:00'], test_vg_user_sso: ['2026-11-02 13:00:00', '2026-11-04 13:00:00'] };
        for (const u of us) await c.query('UPDATE users SET registered_at = ?, approved_at = ? WHERE id = ?', [...dates[u.username], u.id]);
        return us.map(u => u.id);
    });
    console.log('ผู้ใช้ทดสอบ', ids);

    await resetSessions('test_vg_super_admin');
    const browser = await launch();
    const state = await loginState(browser, 'test_vg_super_admin', PASSWORD);
    const ctx = await browser.newContext({ viewport: VIEW, locale: 'th-TH', storageState: state });
    await guardContext(ctx);
    await ctx.addInitScript(() => { try { const u = JSON.parse(localStorage.getItem('kpi_user') || 'null'); localStorage.setItem('kpi_mascot_assistant_off', '1'); if (u) localStorage.setItem('kpi_mascot_assistant_off_' + u.id, '1'); } catch (e) { } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errs.push(m.text().slice(0, 600)); });

    // ===== 1) แท็บสถิติ =====
    await page.goto(FE + '/users');
    await page.waitForSelector('#stats-monthly', { timeout: 90000 });
    await page.waitForTimeout(1500); await closeSwal(page);
    check('กราฟรายเดือนแสดง', await page.locator('#stats-monthly [data-month="2026-10"]').count() > 0);
    check('กล่องระยะเวลารออนุมัติแสดง', await page.locator('#stats-wait [data-wait="avg"]').count() > 0, ((await page.locator('#stats-wait').textContent()) || '').replace(/\s+/g, ' ').slice(0, 160));
    await shot(page, '1-stats');

    const t0 = Date.now();
    await page.selectOption('#stats-date-field', { label: 'วันที่ลงทะเบียน' });
    await page.fill('#stats-date-from', '2026-10-01'); await page.dispatchEvent('#stats-date-from', 'change');
    await page.fill('#stats-date-to', '2026-10-31'); await page.dispatchEvent('#stats-date-to', 'change');
    await page.waitForSelector('#stats-date-note', { timeout: 20000 });
    await page.waitForTimeout(1500);
    check('ตั้งตัวกรองวันที่ไม่ค้าง', Date.now() - t0 < 20000, `${Date.now() - t0} ms`);
    const cardTotal = await page.locator('div[title="ดูผู้ใช้งานทั้งหมด"] p').first().textContent();
    check('การ์ดผู้ใช้ทั้งหมด = 2 (ลงทะเบียน ต.ค.)', cardTotal.trim() === '2', cardTotal.trim());
    check('กราฟมีเฉพาะเดือน ต.ค.', await page.locator('#stats-monthly [data-month]').count() === 1);
    await page.click('div[title="ดูผู้ใช้ที่ใช้งานอยู่"]');
    await page.waitForTimeout(800);
    const drillReg = await page.locator('td[data-cell="registered_at"]:visible').allTextContents();
    check('รายชื่อเจาะลึกตรงกับการ์ด + คอลัมน์วันที่', drillReg.length === 2 && drillReg.every(t => /ต.ค. 2569/.test(t)), drillReg.map(t => t.trim()).join(' | '));
    await shot(page, '2-stats-filter');

    // ===== 2) แท็บรายชื่อ =====
    await page.click('button:has-text("รายชื่อผู้ใช้")');
    await page.waitForTimeout(800);
    await page.fill('input[placeholder*="Username / ชื่อ-นามสกุล"]', 'test_vg_user_sso');
    await page.waitForTimeout(800);
    const reg = ((await page.locator('table td[data-cell="registered_at"]:visible').first().textContent()) || '').trim();
    const appr = ((await page.locator('table td[data-cell="approved_at"]:visible').first().textContent()) || '').trim();
    check('รายชื่อแสดงวันที่ลงทะเบียน/อนุมัติ', reg === '2 พ.ย. 2569 13:00' && appr === '4 พ.ย. 2569 13:00', `${reg} / ${appr}`);
    await shot(page, '3-list');

    // ===== 3) Data Synchronization (KHD จำลอง — ไม่กด Sync) =====
    await page.click('button:has-text("Data Synchronization")');
    await page.waitForSelector('#sync-date-filter', { timeout: 60000 });
    await page.selectOption('#sync-date-field', { label: 'วันที่อนุมัติ' });
    await page.fill('#sync-date-from', '2026-10-01'); await page.dispatchEvent('#sync-date-from', 'change');
    await page.fill('#sync-date-to', '2026-10-31'); await page.dispatchEvent('#sync-date-to', 'change');
    await page.waitForSelector('#sync-date-note', { timeout: 10000 });
    const note = ((await page.locator('#sync-date-note').textContent()) || '').replace(/\s+/g, ' ');
    const rows = await page.locator('#sync-date-filter ~ div table tbody tr td[data-cell="approved_at"]').allTextContents();
    check('Sync กรองวันที่อนุมัติ ต.ค. = 2 คน', /พบ 2 คน/.test(note) && rows.length === 2, note.slice(0, 160));
    const btnTxt = ((await page.locator('button:has-text("Sync → KHD")').textContent()) || '').replace(/\s+/g, ' ');
    check('ปุ่ม Sync แสดงจำนวนที่เลือกตามผลกรอง', /\((\d+)\)/.test(btnTxt) && Number(/\((\d+)\)/.exec(btnTxt)[1]) <= 2, btnTxt);
    await shot(page, '4-sync');

    check('ไม่มี error ในหน้า', errs.length === 0, errs.slice(0, 3).join(' | '));
    await browser.close();
    const fail = results.filter(r => !r.ok).length;
    console.log(`\nผล: ${results.length - fail}/${results.length}`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
