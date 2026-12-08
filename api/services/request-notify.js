/**
 * แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram) ของคำขอเปลี่ยนกลุ่มงาน + คำขอเพิ่มกลุ่มงาน + คำขอเปลี่ยนสิทธิ์ (Role) (8 ธ.ค. 2569 — ผู้ใช้สั่ง)
 * ใช้แบบแผนเดียวกับ "ผู้สมัครใหม่รออนุมัติ" (routes/auth.js) และ "ผลอนุมัติผู้ใช้" (services/user-approval.js approveUser):
 *   - ส่งคำขอ  → notifyAdmins() = ช่องทางกลางของผู้ดูแล (กลุ่ม Telegram / กลุ่ม LINE / รายชื่ออีเมลผู้ดูแล) ตามสวิตช์ notif_*_enabled ในหน้าตั้งค่า
 *               + ผู้ดูแลที่ตัดสินคำขอนั้นได้ (ไม่ใช่ super_admin) → LINE ส่วนตัว (ถ้าผูกไว้) + อีเมลของตนเอง
 *                 (ขอเพิ่มกลุ่มงาน = admin_ssj ของกลุ่มงานที่ขอ | ขอเปลี่ยนสิทธิ์ = ผู้ดูแลตามขอบเขต+ระดับ | ขอเปลี่ยนกลุ่มงาน = super_admin เท่านั้น จึงไม่มีส่วนตัว)
 *               + ขอเปลี่ยนสิทธิ์ที่ผู้ดูแลยื่นแทน → ผู้ถูกยื่นแทนได้ LINE + อีเมลด้วย (เท่ากับแจ้งเตือนในระบบเดิม)
 *   - ตัดสินแล้ว → ผู้ขอได้ LINE ส่วนตัว + อีเมลของตนเอง (+ ผู้ยื่นแทน เมื่อเป็นคำขอเปลี่ยนสิทธิ์ที่ยื่นแทน)
 * ผู้รับช่องทางภายนอก = กลุ่มเดียวกับแจ้งเตือนในระบบเดิมของแต่ละคำขอ (เพิ่มแค่ช่องทางส่ง ไม่เพิ่มผู้รับใหม่ ยกเว้นช่องทางกลางของผู้ดูแล)
 * ไม่ครอบคลุม: การที่ผู้ดูแลกำหนดกลุ่มงานให้ตรง ๆ และการยกเลิกคำขอ (ผู้ใช้ไม่ได้สั่ง)
 *
 * ทุกฟังก์ชันไม่โยนข้อผิดพลาด (ล้มเหลว = บันทึก log เท่านั้น) — การส่งช่องทางภายนอกต้องไม่ทำให้การยื่น/อนุมัติคำขอล้ม
 * ข้อความจากผู้ใช้ (ชื่อ เหตุผล รายละเอียด) ผ่านการกรองก่อนใส่: ข้อความล้วน (Telegram ใช้ parse_mode HTML, LINE ตัด tag) / HTML ของอีเมล escape
 */
const db = require('../db');
const { notifyAdmins, sendLineToUser, sendMail } = require('../core/notify');

const SYSTEM_NAME = 'ระบบ KPI สสจ.นครราชสีมา';
const ROLE_LABELS = { user: 'User', user_hos: 'User รพ.', user_sso: 'User รพ.สต.', user_cup: 'User CUP', user_ssj: 'User SSJ', admin_hos: 'Admin รพ.', admin_sso: 'Admin รพ.สต.', admin_cup: 'Admin CUP', admin_ssj: 'Admin SSJ', super_admin: 'Super Admin' };
const roleLabel = (r) => ROLE_LABELS[r] || r || '-';

const KINDS = {
    dept_change: { icon: '🔄', label: 'เปลี่ยนกลุ่มงาน', color: '#0284c7', approver: 'ผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น', page: '/users' },
    dept_add: { icon: '➕', label: 'เพิ่มกลุ่มงาน', color: '#2563eb', approver: 'ผู้ดูแลระบบสูงสุด หรือผู้ดูแล สสจ. ของกลุ่มงานนั้น', page: '/users' },
    role_change: { icon: '🔑', label: 'เปลี่ยนสิทธิ์การใช้งาน', color: '#7c3aed', approver: 'ผู้ดูแลที่มีระดับสูงกว่าตามขอบเขต หรือผู้ดูแลระบบสูงสุด', page: '/users' },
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

/** ส่งส่วนตัวถึงผู้ใช้คนหนึ่ง: LINE (ถ้าผูกไว้) + อีเมล (ถ้ามี) → { line, email } — ไม่โยนข้อผิดพลาด */
async function sendPersonal(user, text, subject, html) {
    const out = { line: false, email: false };
    if (!user) return out;
    try {
        out.line = !!(await sendLineToUser(user.id, text));
        if (user.email) { sendMail(user.email, subject, html); out.email = true; }
    } catch (e) { console.error('[RequestNotify] personal failed:', e.message); }
    return out;
}

/**
 * ยื่นคำขอแล้ว → แจ้งผู้อนุมัติ
 * kind: 'dept_change' | 'dept_add' | 'role_change' | requester: { id, username, firstname, lastname, role, hospcode } (ผู้ที่คำขอเป็นของ) | fromDept/toDept: ชื่อกลุ่มงาน
 * reasons: ข้อความเหตุผลที่ติ๊ก (คั่นจุลภาค) — คำขอเปลี่ยนสิทธิ์ใช้เหตุผลที่พิมพ์ | note: รายละเอียดเพิ่มเติม
 * role: { from, to } (เฉพาะ role_change) | filedBy: ผู้ดูแลที่ยื่นแทน { id, username, firstname, lastname } (เฉพาะ role_change ที่ยื่นแทน)
 * personalApprovers: [{ id, email, role }] ผู้ดูแลที่ตัดสินคำขอได้และไม่ใช่ super_admin (ส่งส่วนตัว) — super_admin ได้ทางช่องทางกลาง
 * → { central: boolean, personal: number, target?: { line, email } } (ใช้ในชุดทดสอบ/บันทึกผล)
 */
async function notifyRequestSubmitted({ kind, requester, fromDept, toDept, reasons, note, personalApprovers = [], role = null, filedBy = null }) {
    const out = { central: false, personal: 0 };
    try {
        const k = KINDS[kind];
        if (!k) return out;
        const isRole = kind === 'role_change';
        const hos = (await hospitalName(requester?.hospcode)) || requester?.hospcode || '-';
        const reqRole = roleLabel(requester?.role);
        const url = appUrl(k.page);
        const deptName = fromDept || 'ไม่ระบุ';
        // บรรทัดรายละเอียดเฉพาะชนิดคำขอ (ข้อความล้วน) + แถวของอีเมล
        let detail, rows;
        if (kind === 'dept_change') {
            detail = [`🏢 กลุ่มงาน: ${plain(deptName)} → ${plain(toDept)}`];
            rows = [['กลุ่มงานเดิม', deptName], ['กลุ่มงานใหม่', toDept]];
        } else if (kind === 'dept_add') {
            detail = [`🏢 ขอเพิ่ม: ${plain(toDept)} (กลุ่มงานหลัก: ${plain(deptName)})`];
            rows = [['กลุ่มงานหลัก', deptName], ['ขอเพิ่มกลุ่มงาน', toDept]];
        } else {
            detail = [`🔑 ขอเปลี่ยนสิทธิ์: ${plain(roleLabel(role?.from))} → ${plain(roleLabel(role?.to))}`, `🏢 กลุ่มงาน: ${plain(deptName)}`];
            rows = [['สิทธิ์ปัจจุบัน', roleLabel(role?.from)], ['สิทธิ์ที่ขอ', roleLabel(role?.to)], ['กลุ่มงาน', deptName]];
        }
        const title = `คำขอ${k.label}รอการอนุมัติ`;
        const text = lines([
            `${k.icon} ${title}`,
            '━━━━━━━━━━━━━━━',
            `👤 ${plain(fullName(requester))} (${plain(requester?.username)})`,
            isRole ? `🏥 ${plain(hos)}` : `📋 สิทธิ์: ${plain(reqRole)}   🏥 ${plain(hos)}`,
            ...detail,
            `📝 เหตุผล: ${plain(reasons) || '-'}`,
            note ? `💬 รายละเอียด: ${plain(note)}` : '',
            filedBy ? `🙋 ยื่นโดยผู้ดูแล: ${plain(fullName(filedBy))} (${plain(filedBy.username)})` : '',
            `✅ ผู้อนุมัติ: ${k.approver}`,
            `👉 ${url}`,
        ]);
        const html = emailHtml({
            icon: k.icon, title, color: k.color, url, buttonText: '🔑 เข้าสู่ระบบเพื่อพิจารณา',
            rows: [
                ['ชื่อ-นามสกุล', fullName(requester)], ['Username', requester?.username], isRole ? null : ['สิทธิ์', reqRole], ['หน่วยบริการ', hos],
                ...rows,
                ['เหตุผล', reasons || '-'], ['รายละเอียด', note],
                filedBy ? ['ยื่นโดยผู้ดูแล', `${fullName(filedBy)} (${filedBy.username})`] : null,
                ['ผู้อนุมัติ', k.approver],
            ].filter(Boolean),
            footer: 'พิจารณาได้ที่หน้าจัดการผู้ใช้งาน',
        });
        const subject = `${k.icon} ${title} — ${SYSTEM_NAME}`;

        // ช่องทางกลาง (Telegram / LINE กลุ่ม / อีเมลผู้ดูแล) ตามสวิตช์ในหน้าตั้งค่า
        try { await notifyAdmins(subject, html, text, await channelToggles()); out.central = true; }
        catch (e) { console.error('[RequestNotify] notifyAdmins failed:', e.message); }

        // ผู้ดูแลที่ตัดสินคำขอได้ (ไม่ใช่ super_admin / ผู้ขอ / ผู้ยื่นแทน) → ส่วนตัว
        for (const a of personalApprovers) {
            if (!a || (requester && Number(a.id) === Number(requester.id)) || (filedBy && Number(a.id) === Number(filedBy.id)) || a.role === 'super_admin') continue;
            try {
                await sendLineToUser(a.id, text);
                if (a.email) sendMail(a.email, subject, html);
                out.personal++;
            } catch (e) { console.error('[RequestNotify] personal approver failed:', e.message); }
        }

        // คำขอเปลี่ยนสิทธิ์ที่ผู้ดูแลยื่นแทน → แจ้งผู้ถูกยื่นแทน (เท่ากับแจ้งเตือนในระบบเดิม)
        if (isRole && filedBy && requester && Number(filedBy.id) !== Number(requester.id)) {
            const t = `มีการยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน`;
            const tText = lines([
                `${k.icon} ${t}`, '━━━━━━━━━━━━━━━',
                `🙋 ผู้ดูแล ${plain(fullName(filedBy))} (${plain(filedBy.username)}) ยื่นคำขอเปลี่ยนสิทธิ์ของท่าน`,
                `🔑 ${plain(roleLabel(role?.from))} → ${plain(roleLabel(role?.to))}`,
                `📝 เหตุผล: ${plain(reasons) || '-'}`,
                '⏳ รอผู้ดูแลระดับสูงกว่าอนุมัติ',
                `👉 ${appUrl('/login')}`,
            ]);
            out.target = await sendPersonal(requester, tText, `${k.icon} ${t} — ${SYSTEM_NAME}`, emailHtml({
                icon: k.icon, title: t, color: k.color, url: appUrl('/login'), buttonText: 'เข้าสู่ระบบ',
                rows: [['ยื่นโดยผู้ดูแล', `${fullName(filedBy)} (${filedBy.username})`], ['สิทธิ์ปัจจุบัน', roleLabel(role?.from)], ['สิทธิ์ที่ขอ', roleLabel(role?.to)], ['เหตุผล', reasons || '-'], ['สถานะ', 'รอผู้ดูแลระดับสูงกว่าอนุมัติ']],
            }));
        }
    } catch (e) { console.error('[RequestNotify] submitted failed:', e.message); }
    return out;
}

/**
 * ตัดสินคำขอแล้ว → แจ้งผู้ขอ (LINE ส่วนตัว + อีเมลของตนเอง — เหมือนผลอนุมัติผู้ใช้)
 * requester: { id, email, username, firstname, lastname } ผู้ที่คำขอเป็นของ | toDept: ชื่อกลุ่มงานที่ขอ (คำขอกลุ่มงาน) | note: เหตุผลที่ไม่อนุมัติ
 * role: { from, to } (เฉพาะ role_change) | filer: ผู้ดูแลที่ยื่นแทน (เฉพาะ role_change ที่ยื่นแทน — ได้รับแจ้งผลด้วย)
 * → { line, email, filer?: { line, email } }
 */
async function notifyRequestDecided({ kind, requester, approved, toDept, note, role = null, filer = null }) {
    const out = { line: false, email: false };
    try {
        const k = KINDS[kind];
        if (!k || !requester) return out;
        const isRole = kind === 'role_change';
        const verb = approved ? 'อนุมัติแล้ว' : 'ไม่อนุมัติ';
        const mark = approved ? '✅' : '❌';
        const title = `คำขอ${k.label}${verb}`;
        const roleChange = `${roleLabel(role?.from)} → ${roleLabel(role?.to)}`;
        const tail = approved
            ? (kind === 'dept_change' ? 'กลุ่มงานหลักของท่านเปลี่ยนแล้ว — กรุณาเข้าสู่ระบบใหม่เพื่อใช้งานตามกลุ่มงานใหม่'
                : isRole ? 'สิทธิ์การใช้งานของท่านเปลี่ยนแล้ว — กรุณาเข้าสู่ระบบใหม่เพื่อใช้สิทธิ์ใหม่'
                    : 'ท่านบันทึกผลงานตัวชี้วัดของกลุ่มงานนี้ได้แล้ว (โหลดหน้าใหม่เพื่อเห็นตัวชี้วัด)')
            : `เหตุผล: ${plain(note) || '-'}`;
        const text = lines([`${mark} ${title}`, isRole ? `🔑 สิทธิ์: ${plain(roleChange)}` : `🏢 กลุ่มงาน: ${plain(toDept)}`, tail, `👉 ${appUrl('/login')}`]);
        const resultRow = [approved ? 'หมายเหตุ' : 'เหตุผลที่ไม่อนุมัติ', approved ? tail : note];
        const sent = await sendPersonal(requester, text, `${mark} ${title} — ${SYSTEM_NAME}`, emailHtml({
            icon: mark, title, color: approved ? '#16a34a' : '#dc2626', url: appUrl('/login'), buttonText: 'เข้าสู่ระบบ',
            rows: isRole
                ? [['ผู้ขอ', fullName(requester)], ['สิทธิ์เดิม', roleLabel(role?.from)], ['สิทธิ์ที่ขอ', roleLabel(role?.to)], ['ผล', verb], resultRow]
                : [['ผู้ขอ', fullName(requester)], ['กลุ่มงานที่ขอ', toDept], ['ผล', verb], resultRow],
        }));
        out.line = sent.line; out.email = sent.email;

        // ผู้ดูแลที่ยื่นแทน → แจ้งผลของคำขอที่ตนยื่น (เท่ากับแจ้งเตือนในระบบเดิม)
        if (isRole && filer && Number(filer.id) !== Number(requester.id)) {
            const fTitle = `คำขอเปลี่ยนสิทธิ์การใช้งานที่ท่านยื่นแทน${verb}`;
            const fText = lines([`${mark} ${fTitle}`, `👤 ${plain(fullName(requester))} (${plain(requester.username)})`, `🔑 สิทธิ์: ${plain(roleChange)}`,
                approved ? 'สิทธิ์ของผู้ใช้เปลี่ยนแล้ว (ผู้ใช้ต้องเข้าสู่ระบบใหม่)' : `เหตุผล: ${plain(note) || '-'}`]);
            out.filer = await sendPersonal(filer, fText, `${mark} ${fTitle} — ${SYSTEM_NAME}`, emailHtml({
                icon: mark, title: fTitle, color: approved ? '#16a34a' : '#dc2626', url: appUrl('/users'), buttonText: 'เข้าสู่ระบบ',
                rows: [['ผู้ใช้', fullName(requester)], ['สิทธิ์เดิม', roleLabel(role?.from)], ['สิทธิ์ที่ขอ', roleLabel(role?.to)], ['ผล', verb], approved ? null : ['เหตุผลที่ไม่อนุมัติ', note]].filter(Boolean),
            }));
        }
    } catch (e) { console.error('[RequestNotify] decided failed:', e.message); }
    return out;
}

module.exports = { notifyRequestSubmitted, notifyRequestDecided, appUrl, plain, channelToggles, roleLabel };
