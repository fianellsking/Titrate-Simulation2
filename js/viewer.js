// เปิดไฟล์ PDF จากโฟลเดอร์ assets/pdf/ ตามค่า ?doc=
(async function () {
    'use strict';

    const DOCS = {
        slides: { title: 'สไลด์เนื้อหาการไทเทรตกรด-เบส', file: 'assets/pdf/titration-slides.pdf' },
        key:    { title: 'สไลด์เฉลยแบบฝึกหัดกรด-เบส',    file: 'assets/pdf/answer-key.pdf' }
    };

    const doc = DOCS[new URLSearchParams(location.search).get('doc')] || DOCS.slides;
    const $ = (id) => document.getElementById(id);
    const notice = $('notice');

    document.title = doc.title;
    $('docTitle').textContent = doc.title;
    $('openLink').href = doc.file;
    $('downloadLink').href = doc.file;

    function showNotice(html) {
        notice.innerHTML = html;
        notice.hidden = false;
    }

    // ตรวจว่ามีไฟล์จริงไหม (ทำได้เมื่อเปิดผ่านเว็บเซิร์ฟเวอร์ ไม่ใช่การดับเบิลคลิกไฟล์)
    if (location.protocol.startsWith('http')) {
        try {
            const res = await fetch(doc.file, { method: 'HEAD' });
            if (!res.ok) {
                $('openLink').hidden = $('downloadLink').hidden = true;
                showNotice(`<h2>ยังไม่มีไฟล์เอกสาร</h2><p>วางไฟล์ PDF ไว้ที่ <code>${doc.file}</code></p>`);
                return;
            }
        } catch (e) { /* ตรวจไม่ได้ ให้ลองแสดงตามปกติ */ }
    }

    // เบราว์เซอร์บางตัว (เช่น มือถือ Android) แสดง PDF ในหน้าเว็บไม่ได้
    // iPhone/iPad แสดง PDF ในกรอบได้แค่หน้าแรก จึงให้เปิดเต็มจอแทน
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS || navigator.pdfViewerEnabled === false) {
        showNotice('<p>อุปกรณ์นี้แสดง PDF ในหน้าเว็บไม่ได้ กด “เปิดเต็มจอ” หรือ “ดาวน์โหลด” ด้านบน</p>');
        return;
    }

    $('frame').src = doc.file;
    $('frame').hidden = false;
    if (location.protocol === 'file:') {
        document.querySelector('.viewer').insertAdjacentHTML('beforeend',
            `<small class="hint">ถ้าเอกสารไม่ขึ้น ให้ตรวจว่ามีไฟล์ <code>${doc.file}</code></small>`);
    }
})();
