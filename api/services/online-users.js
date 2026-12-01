// ขอบเขตของหน้า "ผู้ใช้งานออนไลน์" (1 ธ.ค. 2569 — ผู้ใช้สั่ง: แสดงเฉพาะผู้ใช้ในขอบเขตของผู้ดูแล)
//   เดิม GET /online-users คืนผู้ใช้ทั้งจังหวัด (ชื่อ หน่วยบริการ IP) ให้ทุก role ที่ถูกเปิดหน้านี้ — ฐานจริงเปิดให้ admin_hos/admin_sso/admin_cup
//   กติกาเดียวกับตาราง Role System: ROLE_SCOPE_HOSPCODE = หน่วยบริการตนเอง, ROLE_SCOPE_DISTRICT = อำเภอตนเอง,
//   ROLE_SCOPE_OWN_DEPT = กลุ่มงานตนเอง (+ กลุ่มงานเพิ่มเติม) — ใช้ร่วมกันได้ (user_cup = อำเภอ ∩ กลุ่มงาน), super_admin = ทั้งหมด
//   ข้อมูลขอบเขตไม่ครบ (ไม่มีหน่วยบริการ/อำเภอ/กลุ่มงาน) = ไม่แสดงใคร (1 = 0) — ไม่ขยายสิทธิ์
const { ROLE_SCOPE_HOSPCODE, ROLE_SCOPE_DISTRICT, ROLE_SCOPE_OWN_DEPT, deptIdsOf, getDistrictId } = require('../core/access');

// คืน { clauses: string[], params: any[], label } — clauses อ้าง u (users) และ h (chospital ที่ JOIN ด้วย u.hospcode)
async function onlineUsersScope(user) {
    const role = user?.role;
    if (role === 'super_admin') return { clauses: [], params: [], label: 'ทั้งหมด' };
    const clauses = [], params = [], parts = [];
    if (ROLE_SCOPE_HOSPCODE.includes(role)) {
        if (!user.hospcode) return { clauses: ['1 = 0'], params: [], label: 'ไม่มีหน่วยบริการในบัญชี' };
        clauses.push('u.hospcode = ?'); params.push(user.hospcode);
        parts.push('หน่วยบริการของท่าน');
    } else if (ROLE_SCOPE_DISTRICT.includes(role)) {
        const distid = user.hospcode ? await getDistrictId(user.hospcode) : null;
        if (!distid) return { clauses: ['1 = 0'], params: [], label: 'ไม่พบอำเภอของบัญชี' };
        clauses.push('h.distid = ?'); params.push(distid);
        parts.push('อำเภอของท่าน');
    }
    if (ROLE_SCOPE_OWN_DEPT.includes(role)) {
        const ids = deptIdsOf(user);
        if (!ids.length) return { clauses: ['1 = 0'], params: [], label: 'ไม่มีกลุ่มงานในบัญชี' };
        clauses.push('u.dept_id IN (?)'); params.push(ids);
        parts.push('กลุ่มงานของท่าน');
    }
    // role อื่นที่ไม่อยู่ในกลุ่มใดเลย (ไม่ควรเกิด — ทุก role ยกเว้น super_admin อยู่อย่างน้อย 1 กลุ่ม) = ไม่แสดงใคร
    if (!clauses.length) return { clauses: ['1 = 0'], params: [], label: 'ไม่มีขอบเขต' };
    return { clauses, params, label: parts.join(' · ') };
}

module.exports = { onlineUsersScope };
