/**
 * แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram) ของคำขอเปลี่ยนกลุ่มงาน + คำขอเพิ่มกลุ่มงาน (8 ธ.ค. 2569 — ผู้ใช้สั่ง)
 * ใช้แบบแผนเดียวกับ "ผู้สมัครใหม่รออนุมัติ" (routes/auth.js) และ "ผลอนุมัติผู้ใช้" (services/user-approval.js approveUser):
 *   - ส่งคำขอ  → notifyAdmins() = ช่องทางกลางของผู้ดูแล (กลุ่ม Telegram / กลุ่ม LINE / รายชื่ออีเมลผู้ดูแล) ตามสวิตช์ notif_*_enabled ในหน้าตั้งค่า
 *               + ผู้ดูแล สสจ. (admin_ssj) ของกลุ่มงานที่ขอเพิ่ม → LINE ส่วนตัว (ถ้าผูกไว้) + อีเมลของตนเอง (ไม่ซ้ำกับช่องทางกลาง — super_admin ได้ทางช่องทางกลางตามเดิม)
 *   - ตัดสินแล้ว → ผู้ขอได้ LINE ส่วนตัว + อีเมลของตนเอง
 * ไม่ครอบคลุม: คำขอเปลี่ยนสิทธิ์ (Role) และการที่ผู้ดูแลกำหนดกลุ่มงานให้ตรง ๆ (ผู้ใช้ไม่ได้สั่ง — ยังเป็นแจ้งเตือนในระบบอย่างเดียว)
 *
 * ทุกฟังก์ชันไม่โยนข้อผิดพลาด (ล้มเหลว = บันทึก log เท่านั้น) — การส่งช่องทางภายนอกต้องไม่ทำให้การยื่น/อนุมัติคำขอล้ม
 * ข้อความจากผู้ใช้ (ชื่อ เหตุผล รายละเอียด) ผ่านการกรองก่อนใส่: ข้อความล้วน (Telegram ใช้ parse_mode HTML, LINE ตัด tag) / HTML ของอีเมล escape
 */
const db = require('../db');
const { notifyAdmins, sendLineToUser, sendMail } = require('../core/notify');

const SYSTEM_NAME = 'ระบบ KPI สสจ.นครราชสีมา';
const ROLE_LABELS = { user: 'User', user_hos: 'User รพ.', user_sso: 'User รพ.สต.', user_cup: 'User CUP', user_ssj: 'User SSJ', admin_hos: 'Admin รพ.', admin_sso: 'Admin รพ.สต.', admin_cup: 'Admin CUP', admin_ssj: 'Admin SSJ', super_admin: 'Super Admin' };

const KINDS = {
    dept_change: { icon: '🔄', label: 'เปลี่ยนกลุ่มงาน', color: '#0284c7', approver: 'ผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น', page: '/users' },
    dept_add: { icon: '➕', label: 'เพิ่มกลุ่มงาน', color: '#2563eb', approver: 'ผู้ดูแลระบบสูงสุด หรือผู้ดูแล สสจ. ของกลุ่มงานนั้น', page: '/users' },
};

/** ลิงก์เข้าระบบ — ไม่มี APP_URL = โดเมนระบบจริง (เหมือน approveUser) | รองรับ APP_URL ทั้งแบบมีและไม่มี /khupskpi ต่อท้าย */
function appUrl(page) {
    const base = String(process.env.APP_URL || 'https://apikorat.moph.go.th').replace(/\/+$/, '').replace(/\/khupskpi$/i, '');
    return `${base}/khupskpi${page || '/login'}`;
}

/** ข้อความล้วนสำหรับ Telegram (HTML mode) + LINE (ตัด tag): แทน < > & ด้วยอักขระหน้าตาใกล้เคียง ไม่ให้แยกวิเคราะห์ผิดหรือแสดง &amp; ตรง ๆ */
const plain = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/</g, '‹').replace(/>/g, '›').replace(/&/g, '＆').trim();
/** escape สำหรับ HTML ของอีเมล */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fullName = (u) => (`${u?.firstname || ''} ${u?.lastname || ''}`.trim() || u?.username || '-');

/** สวิตช์ช่องทางกลางจากหน้าตั้งค่า — ไม่ตั้ง = เปิด (เหมือนตอนลงทะเบียน) */
async function channelToggles() {
    try {
        const [rows] = await db.query("SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('notif_telegram_enabled','notif_email_enabled','notif_line_enabled')");
        const m = Object.fromEntries(rows.map(r => [r.setting_key, r.setting_value]));
        return { telegram: m.notif_telegram_enabled !== 'false', email: m.notif_email_enabled !== 'false', line: m.notif_line_enabled !== 'false' };
    } catch (_) { return { telegram: true, email: true, line: true }; }
}

async function hospitalName(code) {
    if (!code) return null;
    try { const [[h]] = await db.query('SELECT hosname FROM chospital WHERE hoscode = ?', [code]); return h ? h.hosname : null; } catch (_) { return null; }
}

/** กรอบอีเมลแบบเดียวกับอีเมลผู้สมัครใหม่: หัวสี + ตาราง + ปุ่มเข้าสู่ระบบ */
function emailHtml({ icon, title, color, rows, buttonText, url, footer }) {
    const tr = rows.filter(r => r[1] !== null && r[1] !== undefined && r[1] !== '')
        .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b7280;vertical-align:top;width:34%">${esc(k)}</td><td style="font-weight:bold">${esc(v)}</td></tr>`).join('');
    return `<div style="font-family:Sarabun,sans-serif;max-width:500px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
        <div style="background:${color};padding:20px;text-align:center;color:white"><h2 style="margin:0;font-size:18px">${icon} ${esc(title)}</h2></div>
        <div style="padding:20px"><table style="width:100%;font-size:14px;border-collapse:collapse">${tr}</table>
        ${url ? `<div style="text-align:center;margin-top:20px"><a href="${esc(url)}" style="display:inline-block;padding:12px 28px;background:${color};color:white;font-weight:bold;font-size:14px;text-decoration:none;border-radius:10px">${esc(buttonText || 'เข้าสู่ระบบ')}</a></div>` : ''}
        ${footer ? `<p style="color:#6b7280;font-size:12px;margin:16px 0 0">${esc(footer)}</p>` : ''}</div></div>`;
}

/** ตัดข้อความแจ้งเตือนเป็นบรรทัด — บรรทัดที่ไม่มีค่าไม่แสดง */
const lines = (arr) => arr.filter(Boolean).join('\n');

/**
 * ยื่นคำขอแล้ว → แจ้งผู้อนุมัติ
 * kind: 'dept_change' | 'dept_add' | requester: { id, username, firstname, lastname, role, hospcode } | fromDept/toDept: ชื่อกลุ่มงาน
 * reasons: ข้อความเหตุผลที่ติ๊ก (คั่นจุลภาค) | note: รายละเอียดเพิ่มเติม
 * personalApprovers: [{ id, email, role }] ผู้ดูแลที่ไม่ใช่ super_admin ที่มีสิทธิ์อนุมัติ (ส่งส่วนตัว) — super_admin ได้ทางช่องทางกลาง
 * → { central: boolean, personal: number } (ใช้ในชุดทดสอบ/บันทึกผล)
 */
async function notifyRequestSubmitted({ kind, requester, fromDept, toDept, reasons, note, personalApprovers = [] }) {
    const out = { central: false, personal: 0 };
    try {
        const k = KINDS[kind];
        if (!k) return out;
        const hos = (await hospitalName(requester?.hospcode)) || requester?.hospcode || '-';
        const role = ROLE_LABELS[requester?.role] || requester?.role || '-';
        const url = appUrl(k.page);
        const deptLine = kind === 'dept_change'
            ? `🏢 กลุ่มงาน: ${plain(fromDept || 'ไม่ระบุ')} → ${plain(toDept)}`
            : `🏢 ขอเพิ่ม: ${plain(toDept)} (กลุ่มงานหลัก: ${plain(fromDept || 'ไม่ระบุ')})`;
        const title = `คำขอ${k.label}รอการอนุมัติ`;
        const text = lines([
            `${k.icon} ${title}`,
            '━━━━━━━━━━━━━━━',
            `👤 ${plain(fullName(requester))} (${plain(requester?.username)})`,
            `📋 สิทธิ์: ${plain(role)}   🏥 ${plain(hos)}`,
            deptLine,
            `📝 เหตุผล: ${plain(reasons) || '-'}`,
            note ? `💬 รายละเอียด: ${plain(note)}` : '',
            `✅ ผู้อนุมัติ: ${k.approver}`,
            `👉 ${url}`,
        ]);
        const html = emailHtml({
            icon: k.icon, title, color: k.color, url, buttonText: '🔑 เข้าสู่ระบบเพื่อพิจารณา',
            rows: [
                ['ชื่อ-นามสกุล', fullName(requester)], ['Username', requester?.username], ['สิทธิ์', role], ['หน่วยบริการ', hos],
                [kind === 'dept_change' ? 'กลุ่มงานเดิม' : 'กลุ่มงานหลัก', fromDept || 'ไม่ระบุ'],
                [kind === 'dept_change' ? 'กลุ่มงานใหม่' : 'ขอเพิ่มกลุ่มงาน', toDept],
                ['เหตุผล', reasons || '-'], ['รายละเอียด', note], ['ผู้อนุมัติ', k.approver],
            ],
            footer: 'พิจารณาได้ที่หน้าจัดการผู้ใช้งาน',
        });
        const subject = `${k.icon} ${title} — ${SYSTEM_NAME}`;

        // ช่องทางกลาง (Telegram / LINE กลุ่ม / อีเมลผู้ดูแล) ตามสวิตช์ในหน้าตั้งค่า
        try { await notifyAdmins(subject, html, text, await channelToggles()); out.central = true; }
        catch (e) { console.error('[RequestNotify] notifyAdmins failed:', e.message); }

        // ผู้ดูแล สสจ. ของกลุ่มงาน (ไม่ใช่ super_admin) → ส่วนตัว
        for (const a of personalApprovers) {
            if (!a || (requester && Number(a.id) === Number(requester.id)) || a.role === 'super_admin') continue;
            try {
                await sendLineToUser(a.id, text);
                if (a.email) sendMail(a.email, subject, html);
                out.personal++;
            } catch (e) { console.error('[RequestNotify] personal approver failed:', e.message); }
        }
    } catch (e) { console.error('[RequestNotify] submitted failed:', e.message); }
    return out;
}

/**
 * ตัดสินคำขอแล้ว → แจ้งผู้ขอ (LINE ส่วนตัว + อีเมลของตนเอง — เหมือนผลอนุมัติผู้ใช้)
 * requester: { id, email, username, firstname, lastname } | toDept: ชื่อกลุ่มงานที่ขอ | note: เหตุผลที่ไม่อนุมัติ
 */
async function notifyRequestDecided({ kind, requester, approved, toDept, note }) {
    const out = { line: false, email: false };
    try {
        const k = KINDS[kind];
        if (!k || !requester) return out;
        const verb = approved ? 'อนุมัติแล้ว' : 'ไม่อนุมัติ';
        const title = `คำขอ${k.label}${verb}`;
        const tail = approved
            ? (kind === 'dept_change' ? 'กลุ่มงานหลักของท่านเปลี่ยนแล้ว — กรุณาเข้าสู่ระบบใหม่เพื่อใช้งานตามกลุ่มงานใหม่' : 'ท่านบันทึกผลงานตัวชี้วัดของกลุ่มงานนี้ได้แล้ว (โหลดหน้าใหม่เพื่อเห็นตัวชี้วัด)')
            : `เหตุผล: ${plain(note) || '-'}`;
        const text = lines([`${approved ? '✅' : '❌'} ${title}`, `🏢 กลุ่มงาน: ${plain(toDept)}`, tail, `👉 ${appUrl('/login')}`]);
        out.line = !!(await sendLineToUser(requester.id, text));
        if (requester.email) {
            sendMail(requester.email, `${approved ? '✅' : '❌'} ${title} — ${SYSTEM_NAME}`, emailHtml({
                icon: approved ? '✅' : '❌', title, color: approved ? '#16a34a' : '#dc2626', url: appUrl('/login'), buttonText: 'เข้าสู่ระบบ',
                rows: [['ผู้ขอ', fullName(requester)], ['กลุ่มงานที่ขอ', toDept], ['ผล', verb], [approved ? 'หมายเหตุ' : 'เหตุผลที่ไม่อนุมัติ', approved ? tail : note]],
            }));
            out.email = true;
        }
    } catch (e) { console.error('[RequestNotify] decided failed:', e.message); }
    return out;
}

module.exports = { notifyRequestSubmitted, notifyRequestDecided, appUrl, plain, channelToggles };
