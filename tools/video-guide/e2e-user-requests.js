// ทดสอบหน้าจอจริง (18 ธ.ค. 2569): หน้าจัดการผู้ใช้งาน
//  1) ตัวเลขรอพิจารณาที่เมนูข้าง = ผู้ใช้ใหม่ + คำขอกลุ่มงานเพิ่มเติม/เปลี่ยนสิทธิ์/เปลี่ยนกลุ่มงาน, ปุ่ม 3 หัวข้อตรงกัน, อัปเดตเองภายใน 1 นาที
//  2) หน้าต่างจัดการสิทธิ์การแก้ไข: บันทึกสำเร็จ = ปิดทันที + ป้ายสิทธิ์ในตารางเปลี่ยน
// ฐานทดสอบเท่านั้น: node start-backend.js (:3710) + ng serve :4520 + node setup-data.js up
const path = require('path');
const { FE, VIEW, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const shot = (page, n) => page.screenshot({ path: path.join(__dirname, 'cache', `e2e-user-requests-${n}.png`) });
const num = async (loc) => (await loc.count()) ? Number(((await loc.first().textContent()) || '').trim()) : 0;

(async () => {
    // เตรียมคำขอรอพิจารณาในฐานทดสอบ: เพิ่มกลุ่มงาน 2, เปลี่ยนสิทธิ์ 1, เปลี่ยนกลุ่มงาน 1 (ของบัญชี test_vg_*)
    const ctxData = await withDb(async c => {
        const [us] = await c.query("SELECT id, username, role, dept_id FROM users WHERE username IN ('test_vg_user_hos', 'test_vg_user_sso', 'test_vg_super_admin')");
        const by = Object.fromEntries(us.map(u => [u.username, u]));
        if (!by.test_vg_user_hos || !by.test_vg_user_sso) throw new Error('ไม่มีบัญชี test_vg_* — รัน node setup-data.js up ก่อน');
        const ids = [by.test_vg_user_hos.id, by.test_vg_user_sso.id];
        await c.query('DELETE FROM user_departments WHERE user_id IN (?)', [ids]);
        await c.query('DELETE FROM user_role_requests WHERE user_id IN (?)', [ids]);
        await c.query('DELETE FROM user_dept_change_requests WHERE user_id IN (?)', [ids]);
        const [ds] = await c.query('SELECT id FROM departments WHERE id NOT IN (?) ORDER BY id LIMIT 2', [[by.test_vg_user_hos.dept_id || -1, by.test_vg_user_sso.dept_id || -1]]);
        await c.query("INSERT INTO user_departments (user_id, dept_id, status, request_reasons, requested_by) VALUES (?, ?, 'pending', 'data_entry', ?), (?, ?, 'pending', 'data_entry', ?)",
            [ids[0], ds[0].id, ids[0], ids[1], ds[1].id, ids[1]]);
        await c.query("INSERT INTO user_role_requests (user_id, from_role, to_role, status, request_note, requested_by) VALUES (?, ?, 'admin_hos', 'pending', 'ทดสอบ', ?)",
            [ids[0], by.test_vg_user_hos.role, ids[0]]);
        const [[pu]] = await c.query("SELECT COUNT(*) n FROM users WHERE is_approved = 0 AND role <> 'super_admin'");
        return { ids, ds, by, pendingUsers: Number(pu.n) };
    });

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

    await page.goto(FE + '/users');
    await page.waitForSelector('#btn-dept-requests', { timeout: 90000 });
    await page.waitForTimeout(2500); await closeSwal(page);
    const side = page.locator('aside [data-badge="pending-users"]:visible, nav [data-badge="pending-users"]:visible');
    const expectTotal = ctxData.pendingUsers + 2 + 1;
    const total1 = await num(side);
    check('เมนูข้าง = ผู้ใช้ใหม่ + คำขอ 3 หัวข้อ', total1 === expectTotal, `แสดง ${total1} คาด ${expectTotal}`);
    const title = await side.first().getAttribute('title').catch(() => '');
    check('ชี้ที่ตัวเลขเห็นแยกหัวข้อ', /คำขอกลุ่มงานเพิ่มเติม 2/.test(title || '') && /คำขอเปลี่ยนสิทธิ์ 1/.test(title || ''), title || '');
    check('ปุ่มกลุ่มงานเพิ่มเติม = 2', await num(page.locator('#dept-requests-badge')) === 2);
    check('ปุ่มคำขอเปลี่ยนสิทธิ์ = 1', await num(page.locator('#role-requests-badge')) === 1);
    check('ปุ่มคำขอเปลี่ยนกลุ่มงาน = 0 (ไม่แสดง)', await page.locator('#dept-change-badge').count() === 0);
    await shot(page, '1-badges');

    // คำขอใหม่เข้ามาระหว่างเปิดหน้า → อัปเดตเองภายใน 1 นาที (ไม่โหลดหน้าใหม่)
    await withDb(c => c.query("INSERT INTO user_dept_change_requests (user_id, from_dept_id, to_dept_id, reasons, request_note, status) VALUES (?, ?, ?, 'transfer', 'ทดสอบ', 'pending')",
        [ctxData.ids[1], ctxData.by.test_vg_user_sso.dept_id, ctxData.ds[0].id]));
    const t0 = Date.now();
    let changed = false;
    while (Date.now() - t0 < 75000) {
        if (await num(page.locator('#dept-change-badge')) === 1 && await num(side) === expectTotal + 1) { changed = true; break; }
        await page.waitForTimeout(2000);
    }
    check('คำขอใหม่ขึ้นเองโดยไม่โหลดหน้าใหม่ (ปุ่ม + เมนูข้าง)', changed, `${Math.round((Date.now() - t0) / 1000)} วินาที`);
    await shot(page, '2-auto-refresh');

    // ===== หน้าต่างจัดการสิทธิ์การแก้ไข =====
    await page.click('button:has-text("รายชื่อผู้ใช้")').catch(() => {});
    await page.waitForTimeout(800);
    await page.fill('input[placeholder*="Username / ชื่อ-นามสกุล"]', 'test_vg_user_sso');
    await page.waitForTimeout(800);
    const row = page.locator('table tbody tr:visible').filter({ hasText: 'test_vg_user_sso' }).first();
    const tgt = row.locator('[data-cell="edit-perms"] [data-perm="target"]');
    check('ตารางแสดงป้ายสิทธิ์ผลงาน/เป้าหมาย', await row.locator('[data-cell="edit-perms"] [data-perm]').count() === 2);
    const before = await tgt.getAttribute('data-on');
    await row.locator('button[title="จัดการสิทธิ์การแก้ไข"]').click();
    await page.waitForSelector('text=จัดการสิทธิ์การแก้ไข >> visible=true');
    await page.locator('label:has-text("แก้ไขเป้าหมาย (target)") input[type=checkbox]').click();
    const t1 = Date.now();
    await page.click('button:has-text("บันทึกสิทธิ์")');
    let closed = false;
    while (Date.now() - t1 < 8000) { if (!(await page.locator('h3:has-text("จัดการสิทธิ์การแก้ไข")').isVisible())) { closed = true; break; } await page.waitForTimeout(200); }
    check('บันทึกสิทธิ์สำเร็จ → หน้าต่างปิดทันที', closed, `${Date.now() - t1} ms`);
    const after = await tgt.getAttribute('data-on');
    check('ป้ายเป้าหมายในตารางเปลี่ยนตาม', after !== before, `${before} → ${after}`);
    const [[dbRow]] = await withDb(c => c.query('SELECT can_edit_target FROM users WHERE id = ?', [ctxData.ids[1]]));
    check('ค่าในฐานข้อมูลตรงกับป้าย', String(Number(dbRow.can_edit_target) === 1) === after, `can_edit_target=${dbRow.can_edit_target}`);
    await shot(page, '3-perm-saved');
    // คืนค่าเดิม
    await withDb(c => c.query('UPDATE users SET can_edit_target = ? WHERE id = ?', [before === 'true' ? 1 : 0, ctxData.ids[1]]));

    check('ไม่มี error ในหน้า', errs.length === 0, errs.slice(0, 3).join(' | '));
    await browser.close();
    // ล้างคำขอที่สร้าง
    await withDb(async c => {
        await c.query('DELETE FROM user_departments WHERE user_id IN (?)', [ctxData.ids]);
        await c.query('DELETE FROM user_role_requests WHERE user_id IN (?)', [ctxData.ids]);
        await c.query('DELETE FROM user_dept_change_requests WHERE user_id IN (?)', [ctxData.ids]);
    });
    const fail = results.filter(r => !r.ok).length;
    console.log(`\nผล: ${results.length - fail}/${results.length}`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
