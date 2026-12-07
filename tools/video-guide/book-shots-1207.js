// ภาพหน้าจอสำหรับเล่มผลงาน (7 ธ.ค. 2569 — ผู้ใช้สั่ง): กลุ่มงานของฉัน 2 แท็บ / คำขอเปลี่ยนกลุ่มงาน (super_admin) / ประเภทตัวชี้วัด 6 แบบ
// ฐานทดสอบเท่านั้น: node start-backend.js + ng serve :4520 + node setup-data.js up — node book-shots-1207.js <โฟลเดอร์ผลลัพธ์>
// คำขอเปลี่ยนกลุ่มงานตัวอย่างที่สร้างเพื่อถ่ายภาพ ถูกลบทิ้งท้ายสคริปต์ (บัญชีถ่ายวิดีโอกลับสู่สภาพเดิม)
const path = require('path');
const fs = require('fs');
const { FE, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const OUT = process.argv[2] || path.join(__dirname, 'cache', 'book-shots-1207');
const VIEW = { width: 1400, height: 875 };

async function openCtx(browser, username) {
    await resetSessions(username);
    const state = await loginState(browser, username, PASSWORD);
    const ctx = await browser.newContext({ viewport: VIEW, locale: 'th-TH', storageState: state });
    await guardContext(ctx);
    await ctx.addInitScript(() => { try { const u = JSON.parse(localStorage.getItem('kpi_user') || 'null'); localStorage.setItem('kpi_mascot_assistant_off', '1'); if (u) localStorage.setItem('kpi_mascot_assistant_off_' + u.id, '1'); } catch (e) { } });
    return ctx;
}
const shot = async (page, name) => { await page.waitForTimeout(800); await page.screenshot({ path: path.join(OUT, name) }); console.log('✓', name); };

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await launch();
    try {
        // 1–2) ผู้ใช้ รพ.สต.: หน้าต่างกลุ่มงานของฉัน
        let ctx = await openCtx(browser, 'test_vg_user_hos');
        let page = await ctx.newPage();
        await page.goto(FE + '/dashboard'); await page.waitForTimeout(3500); await closeSwal(page);
        await page.locator('button:has-text("user_hos")').last().click(); await page.waitForTimeout(800);
        await page.locator('#btn-my-departments').click(); await page.waitForSelector('#my-dept-hub-modal');
        await page.waitForSelector('#my-dept-add-reasons input');
        await page.locator('#my-dept-hub-modal #my-dept-select').selectOption({ index: 2 });
        await page.locator('#dept-add-reason-indicator_owner').check(); await page.locator('#dept-add-reason-data_entry').check();
        await shot(page, 'a-my-dept-add.png');
        await page.locator('#tab-dept-change').click();
        await page.locator('#my-dept-change-select').selectOption({ index: 3 });
        await page.locator('#dept-change-reason-transfer').check(); await page.locator('#dept-change-reason-reassigned').check();
        await shot(page, 'a-my-dept-change.png');
        // ส่งคำขอจริง (ฐานทดสอบ) เพื่อให้ภาพของผู้ดูแลมีรายการ — ลบทิ้งท้ายสคริปต์
        await page.locator('#btn-my-dept-change-request').click(); await page.waitForTimeout(1500); await closeSwal(page);
        await ctx.close();

        // 3) super_admin: คำขอเปลี่ยนกลุ่มงาน
        ctx = await openCtx(browser, 'test_vg_super_admin');
        page = await ctx.newPage();
        await page.goto(FE + '/users'); await page.waitForTimeout(3500); await closeSwal(page);
        await page.locator('#btn-dept-change-requests').click(); await page.waitForSelector('#dept-change-modal .dept-change-row', { timeout: 15000 });
        await shot(page, 'a-dept-change-requests.png');
        await page.locator('#dept-change-modal button:has(i.fa-times)').first().click();

        // 4) super_admin: ประเภทตัวชี้วัดในหน้าต่างเพิ่มตัวชี้วัด
        await page.goto(FE + '/kpi-manage'); await page.waitForTimeout(4000); await closeSwal(page);
        await page.locator('button:has-text("เพิ่มข้อมูล")').first().click(); await page.waitForTimeout(1500);
        const opt = page.locator('.itype-option').first();
        await opt.scrollIntoViewIfNeeded(); await page.locator('.itype-option[data-itype="ceo_policy"] input').check(); await page.locator('.itype-option[data-itype="inspection_kpi"] input').check();
        await page.evaluate(() => { const el = document.querySelector('.itype-option'); if (el) el.scrollIntoView({ block: 'center' }); });
        await shot(page, 'a-kpi-types.png');
        await ctx.close();

        // 5) ผู้ดูแล สสจ.: ป้ายประเภทในหน้าบันทึกผลงาน + ตัวกรองประเภท
        ctx = await openCtx(browser, 'test_vg_admin_hos');
        page = await ctx.newPage();
        await page.goto(FE + '/dashboard'); await page.waitForTimeout(5000); await closeSwal(page);
        await page.locator('button:has-text("ประเภท:")').last().click().catch(() => {});
        await shot(page, 'a-dash-types.png');
        await ctx.close();
    } finally {
        await browser.close();
        await withDb(c => c.query("DELETE FROM user_dept_change_requests WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'test\\_vg\\_%')"));
        await withDb(c => c.query("DELETE FROM notifications WHERE title = 'คำขอเปลี่ยนกลุ่มงาน' AND user_id IN (SELECT id FROM users WHERE username LIKE 'test\\_vg\\_%')"));
        await resetSessions();
    }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
