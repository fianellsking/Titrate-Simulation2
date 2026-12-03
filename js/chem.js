/*
 * chem.js — ตัวคำนวณเคมีของการไทเทรต (ไม่ยุ่งกับหน้าเว็บ ใช้ได้ทั้งในเบราว์เซอร์และ Node)
 *
 * หลักการ: หา [H+] จาก "สมดุลประจุ" (charge balance) ของสารละลายทั้งระบบ
 *   [H+] + [Na+] + [BH+] = [OH-] + [Cl-] + [A-] + [HSO4-] + 2[SO4 2-]
 * สมการเดียวใช้ได้ทุกช่วงของกราฟ (เริ่มต้น, บัฟเฟอร์, จุดสมมูล, หลังจุดสมมูล)
 *
 * สมมติฐาน: 25 °C, ใช้ความเข้มข้นแทนแอกทิวิตี, ไม่คิด CO2 จากอากาศ
 */
(function (root) {
    'use strict';

    const KW = 1.0e-14;

    // n = จำนวน H+ ที่ให้ (กรด) หรือรับ (เบส) ต่อ 1 สูตร
    const SUBSTANCES = {
        HCl:     { kind: 'strongAcid', n: 1, formula: 'HCl',     name: 'กรดไฮโดรคลอริก' },
        HNO3:    { kind: 'strongAcid', n: 1, formula: 'HNO₃',    name: 'กรดไนตริก' },
        H2SO4:   { kind: 'sulfuric',   n: 2, formula: 'H₂SO₄',   name: 'กรดซัลฟิวริก', Ka2: 1.2e-2 },
        NaOH:    { kind: 'strongBase', n: 1, formula: 'NaOH',    name: 'โซเดียมไฮดรอกไซด์' },
        KOH:     { kind: 'strongBase', n: 1, formula: 'KOH',     name: 'โพแทสเซียมไฮดรอกไซด์' },
        CH3COOH: { kind: 'weakAcid',   n: 1, formula: 'CH₃COOH', name: 'กรดแอซีติก', Ka: 1.8e-5 },
        HCOOH:   { kind: 'weakAcid',   n: 1, formula: 'HCOOH',   name: 'กรดฟอร์มิก', Ka: 1.8e-4 },
        NH3:     { kind: 'weakBase',   n: 1, formula: 'NH₃',     name: 'แอมโมเนีย', Kb: 1.8e-5 }
    };

    // low/high = ช่วง pH ที่เปลี่ยนสี, acid/base = สี [r,g,b,a] ของรูปกรดและรูปเบส
    // endpoint = pH ที่ถือว่า "เห็นสีเปลี่ยน" (จุดยุติ)
    const INDICATORS = {
        phenolphthalein: {
            name: 'ฟีนอล์ฟทาลีน', low: 8.3, high: 10.0, endpoint: 8.4,
            acidName: 'ไม่มีสี', baseName: 'ชมพู',
            acid: [220, 238, 250, 0.35], base: [233, 30, 140, 0.85]
        },
        bromothymolBlue: {
            name: 'โบรโมไทมอลบลู', low: 6.0, high: 7.6, endpoint: 6.8,
            acidName: 'เหลือง', baseName: 'น้ำเงิน',
            acid: [250, 215, 30, 0.75], base: [30, 100, 225, 0.8]
        },
        methylRed: {
            name: 'เมทิลเรด', low: 4.2, high: 6.2, endpoint: 5.2,
            acidName: 'แดง', baseName: 'เหลือง',
            acid: [225, 45, 55, 0.8], base: [250, 215, 30, 0.75]
        },
        methylOrange: {
            name: 'เมทิลออเรนจ์', low: 3.1, high: 4.4, endpoint: 3.9,
            acidName: 'แดง', baseName: 'เหลือง',
            acid: [230, 60, 45, 0.8], base: [250, 195, 30, 0.75]
        }
    };

    function isAcid(id) {
        const k = SUBSTANCES[id].kind;
        return k === 'strongAcid' || k === 'weakAcid' || k === 'sulfuric';
    }

    // ประจุสุทธิ (บวก - ลบ) ที่ [H+] = h ; เพิ่มขึ้นตาม h เสมอ จึงแบ่งครึ่งช่วงหาคำตอบได้
    function chargeBalance(h, parts) {
        let sum = h - KW / h;
        for (const p of parts) {
            const s = SUBSTANCES[p.id];
            const c = p.conc;
            switch (s.kind) {
                case 'strongAcid': sum -= c; break;
                case 'strongBase': sum += c; break;
                case 'weakAcid':   sum -= c * s.Ka / (s.Ka + h); break;
                case 'weakBase':   sum += c * h / (h + KW / s.Kb); break;
                case 'sulfuric':   sum -= c * (h + 2 * s.Ka2) / (h + s.Ka2); break;
            }
        }
        return sum;
    }

    function solvePH(parts) {
        let lo = -2, hi = 16; // ช่วง pH
        for (let i = 0; i < 60; i++) {
            const mid = (lo + hi) / 2;
            // pH ต่ำ = h มาก = ประจุสุทธิเป็นบวก
            if (chargeBalance(Math.pow(10, -mid), parts) > 0) lo = mid;
            else hi = mid;
        }
        return (lo + hi) / 2;
    }

    /*
     * setup = { analyte, analyteConc (M), analyteVol (mL), titrant, titrantConc (M) }
     * added = ปริมาตรไทแทรนต์ที่หยดลงไปแล้ว (mL)
     */
    function pHAt(setup, added) {
        const total = setup.analyteVol + added;
        return solvePH([
            { id: setup.analyte, conc: setup.analyteConc * setup.analyteVol / total },
            { id: setup.titrant, conc: setup.titrantConc * added / total }
        ]);
    }

    // ปริมาตรไทแทรนต์ที่จุดสมมูล: a·Ca·Va = b·Cb·Vb
    function equivalenceVolume(setup) {
        return SUBSTANCES[setup.analyte].n * setup.analyteConc * setup.analyteVol /
               (SUBSTANCES[setup.titrant].n * setup.titrantConc);
    }

    function analyteConcFromVolume(setup, titrantVol) {
        return SUBSTANCES[setup.titrant].n * setup.titrantConc * titrantVol /
               (SUBSTANCES[setup.analyte].n * setup.analyteVol);
    }

    // ปริมาตรที่อินดิเคเตอร์ชนิดนี้จะบอกจุดยุติ
    function endpointVolume(setup, indicatorId) {
        const target = INDICATORS[indicatorId].endpoint;
        const rising = isAcid(setup.analyte); // เติมเบส pH จะเพิ่มขึ้น
        let lo = 0, hi = equivalenceVolume(setup) * 3;
        for (let i = 0; i < 50; i++) {
            const mid = (lo + hi) / 2;
            const ph = pHAt(setup, mid);
            if (rising ? ph < target : ph > target) lo = mid;
            else hi = mid;
        }
        return (lo + hi) / 2;
    }

    // ร้อยละความคลาดเคลื่อนจากการใช้อินดิเคเตอร์ (บวก = เลยจุดสมมูล)
    function indicatorError(setup, indicatorId) {
        const eq = equivalenceVolume(setup);
        return (endpointVolume(setup, indicatorId) - eq) / eq * 100;
    }

    // สัดส่วนรูปเบสของอินดิเคเตอร์ (0..1)
    function baseFraction(indicatorId, ph) {
        const ind = INDICATORS[indicatorId];
        const mid = (ind.low + ind.high) / 2;
        return 1 / (1 + Math.pow(10, -(ph - mid) * 2 / (ind.high - ind.low)));
    }

    function indicatorColor(indicatorId, ph) {
        const ind = INDICATORS[indicatorId];
        const f = baseFraction(indicatorId, ph);
        const c = ind.acid.map((v, i) => v + (ind.base[i] - v) * f);
        return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${c[3].toFixed(3)})`;
    }

    const api = {
        KW, SUBSTANCES, INDICATORS,
        isAcid, solvePH, pHAt,
        equivalenceVolume, analyteConcFromVolume,
        endpointVolume, indicatorError,
        baseFraction, indicatorColor
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.Chem = api;
})(this);
