/*
 * lab.js — หน้าห้องปฏิบัติการ ใช้ร่วมกันทั้ง 3 การทดลอง
 * เลือกการทดลองด้วย <body data-lab="..."> ; การคำนวณเคมีทั้งหมดอยู่ใน chem.js
 * ปริมาตรเก็บเป็นไมโครลิตร (จำนวนเต็ม) เพื่อไม่ให้ทศนิยมสะสมผิด
 */
(function () {
    'use strict';

    const LABS = {
        'strong-strong': {
            title: 'กรดแก่ – เบสแก่', sub: 'Strong Acid + Strong Base',
            analytes: ['HCl', 'HNO3', 'H2SO4'], titrants: ['NaOH', 'KOH'],
            indicator: 'phenolphthalein'
        },
        'weak-acid': {
            title: 'กรดอ่อน – เบสแก่', sub: 'Weak Acid + Strong Base',
            analytes: ['CH3COOH', 'HCOOH'], titrants: ['NaOH', 'KOH'],
            indicator: 'phenolphthalein'
        },
        'weak-base': {
            title: 'เบสอ่อน – กรดแก่', sub: 'Weak Base + Strong Acid',
            analytes: ['NH3'], titrants: ['HCl'],
            indicator: 'methylRed'
        }
    };

    const BURETTE_UL = 50000;   // บิวเรต 50.00 mL
    const DROP_UL = 50;         // 1 หยด = 0.05 mL
    const HALF_UL = 20;
    const MAX_TRIALS = 6;
    const CONC_TOLERANCE = 0.02;
    const SPEEDS = {
        slow:   { ul: 50,  ms: 400, label: 'ทีละหยด' },
        medium: { ul: 50,  ms: 90,  label: 'หยดเร็ว' },
        fast:   { ul: 200, ms: 60,  label: 'ไหลเป็นสาย' }
    };

    const lab = LABS[document.body.dataset.lab];
    const $ = (id) => document.getElementById(id);
    const mL = (ul) => (ul / 1000).toFixed(2);

    const state = {
        unknown: 0,        // ความเข้มข้นจริง (ไม่แสดงบนหน้าจอจนกว่าจะเฉลย)
        initialUL: 0,      // ขีดเริ่มต้นของบิวเรต
        addedUL: 0,
        recorded: false,
        revealed: false,
        trials: [],
        points: [],        // [mL, pH] สำหรับวาดกราฟ
        timer: null,
        endpointML: 0,     // ปริมาตรที่อินดิเคเตอร์จะเปลี่ยนสี (ใช้กำหนดความนานของสีวาบ)
        lastPlume: 0,
        mode: 'practice',  // practice | exam
        speed: 'slow'
    };

    /* ---------------- สร้างหน้า ---------------- */

    const subOptions = (ids) => ids.map(id => {
        const s = Chem.SUBSTANCES[id];
        return `<option value="${id}">${s.formula} (${s.name})</option>`;
    }).join('');

    const indicatorOptions = Object.entries(Chem.INDICATORS).map(([id, i]) =>
        `<option value="${id}">${i.name} (pH ${i.low.toFixed(1)}–${i.high.toFixed(1)})</option>`
    ).join('');

    const analyteIsAcid = Chem.isAcid(lab.analytes[0]);

    document.getElementById('app').innerHTML = `
    <header class="topbar">
        <a class="back" href="selection.html">← เลือกการทดลอง</a>
        <div class="title">
            <h1>การไทเทรต ${lab.title}</h1>
            <small>${lab.sub} · 25 °C</small>
        </div>
        <div class="segmented" id="mode" role="group" aria-label="โหมด">
            <button type="button" data-v="practice" aria-pressed="true">ฝึกฝน</button>
            <button type="button" data-v="exam" aria-pressed="false">ทดสอบ</button>
        </div>
    </header>

    <p class="mission">ภารกิจ: หาความเข้มข้นของ<strong>${analyteIsAcid ? 'กรด' : 'เบส'}ตัวอย่าง</strong>ในขวดรูปชมพู่
        โดยไทเทรตจนถึงจุดยุติ บันทึกผลอย่างน้อย 3 ครั้ง แล้วคำนวณด้วย <em>aC<sub>a</sub>V<sub>a</sub> = bC<sub>b</sub>V<sub>b</sub></em></p>
    <p class="mode-note" id="modeNote"></p>

    <div class="lab-grid">
        <section class="col setup">
            <div class="card">
                <h2>ขวดรูปชมพู่ (สารตัวอย่าง)</h2>
                <label for="analyte">สาร</label>
                <select id="analyte" autocomplete="off">${subOptions(lab.analytes)}</select>
                <label for="analyteVol">ปิเปตสารตัวอย่าง</label>
                <select id="analyteVol" autocomplete="off">
                    <option value="10">10.00 mL</option>
                    <option value="20">20.00 mL</option>
                    <option value="25" selected>25.00 mL</option>
                </select>
                <label>ความเข้มข้น</label>
                <div class="unknown" id="unknownDisp">ยังไม่ทราบ</div>
            </div>
            <div class="card">
                <h2>บิวเรต (สารมาตรฐาน)</h2>
                <label for="titrant">สาร</label>
                <select id="titrant" autocomplete="off">${subOptions(lab.titrants)}</select>
                <label for="titrantConc">ความเข้มข้น</label>
                <select id="titrantConc" autocomplete="off">
                    <option value="0.1">0.1000 M</option>
                    <option value="0.2">0.2000 M</option>
                </select>
            </div>
            <div class="card">
                <h2>อินดิเคเตอร์</h2>
                <select id="indicator" autocomplete="off" aria-label="อินดิเคเตอร์">${indicatorOptions}</select>
                <div class="swatches" id="swatches"></div>
            </div>
            <p class="hint" id="lockNote" hidden>🔒 การตั้งค่าถูกล็อก: เปลี่ยนอินดิเคเตอร์กด “รอบใหม่” · เปลี่ยนสารหรือปริมาตรกด “สารตัวอย่างใหม่”</p>
        </section>

        <section class="col bench">
            <div class="card apparatus-card">
                <div class="apparatus-row">
                    ${apparatusSVG()}
                    <figure class="magnifier">
                        <svg id="magnifier" viewBox="0 0 120 220" role="img" aria-label="ภาพขยายสเกลบิวเรต"></svg>
                        <figcaption>ขยายสเกลบิวเรต<br><small>อ่านที่ท้องน้ำ (ล่างสุดของส่วนโค้ง)</small></figcaption>
                    </figure>
                </div>
                <div class="controls">
                    <div class="live practice-only">
                        <span>ใช้ไป <output data-live="used"></output></span>
                        <span>pH <output data-live="ph"></output></span>
                    </div>
                    <div class="segmented" id="speed" role="group" aria-label="อัตราการไหล">
                        ${Object.entries(SPEEDS).map(([k, s]) =>
                            `<button type="button" data-v="${k}" aria-pressed="${k === 'slow'}">${s.label}</button>`).join('')}
                    </div>
                    <button type="button" id="holdBtn" class="btn primary hold">กดค้างเพื่อเปิดก๊อก</button>
                    <div class="row">
                        <button type="button" id="dropBtn" class="btn">+ 1 หยด <small>0.05 mL</small></button>
                        <button type="button" id="halfBtn" class="btn">+ ครึ่งหยด <small>0.02 mL</small></button>
                    </div>
                    <button type="button" id="recordBtn" class="btn accent">บันทึกจุดยุติ</button>
                    <div class="row">
                        <button type="button" id="newRunBtn" class="btn">รอบใหม่ <small>สารตัวอย่างเดิม</small></button>
                        <button type="button" id="newSampleBtn" class="btn danger">สารตัวอย่างใหม่</button>
                    </div>
                    <p class="status" id="status" role="status" aria-live="polite"></p>
                </div>
            </div>
        </section>

        <section class="col readings">
            <div class="card">
                <h2>ค่าที่อ่านได้</h2>
                <div class="practice-only">
                    <div class="readout"><span>ขีดบนบิวเรต</span><output id="reading"></output></div>
                    <div class="readout"><span>ปริมาตรที่ใช้</span><output id="used"></output></div>
                    <div class="readout"><span>pH มิเตอร์</span><output id="ph"></output></div>
                </div>
                <p class="exam-only hint">โหมดทดสอบ: อ่านปริมาตรจากภาพขยายสเกลเอง และใช้สีอินดิเคเตอร์บอกจุดยุติ</p>
            </div>
            <div class="card practice-only">
                <h2>กราฟการไทเทรต</h2>
                <canvas id="chart" width="440" height="340" aria-label="กราฟ pH กับปริมาตรไทแทรนต์"></canvas>
            </div>
        </section>
    </div>

    <section class="card results">
        <h2>ตารางบันทึกผล</h2>
        <div class="table-wrap">
            <table>
                <thead><tr><th>ใช้คิด</th><th>ครั้งที่</th><th>อินดิเคเตอร์</th><th>ขีดเริ่มต้น (mL)</th><th>ขีดสุดท้าย (mL)</th><th>ปริมาตรที่ใช้ (mL)</th></tr></thead>
                <tbody id="trialBody"></tbody>
            </table>
        </div>
        <p id="average" class="average"></p>

        <form id="answerForm" class="answer" autocomplete="off" novalidate>
            <label for="answer">ความเข้มข้นของสารตัวอย่างที่คำนวณได้ (mol/L)</label>
            <div class="row">
                <input id="answer" name="answer" autocomplete="off" type="number" step="any" min="0" inputmode="decimal" placeholder="เช่น 0.0950">
                <button type="submit" class="btn primary">ตรวจคำตอบ</button>
                <button type="button" id="revealBtn" class="btn">ดูเฉลย</button>
            </div>
        </form>
        <div id="feedback" aria-live="polite"></div>
    </section>

    <dialog id="readDialog">
        <form method="dialog" id="readForm" autocomplete="off" novalidate>
            <h2>บันทึกค่าที่อ่านจากบิวเรต</h2>
            <label for="readInitial">ขีดเริ่มต้น (mL)</label>
            <input id="readInitial" autocomplete="off" type="number" step="0.01" min="0" max="50" inputmode="decimal">
            <label for="readFinal">ขีดสุดท้าย (mL)</label>
            <input id="readFinal" autocomplete="off" type="number" step="0.01" min="0" max="50" inputmode="decimal">
            <div class="scales">
                <figure><svg id="initialMagnifier" viewBox="0 0 120 220" role="img" aria-label="สเกลบิวเรตก่อนเริ่มไทเทรต"></svg><figcaption>ก่อนไทเทรต</figcaption></figure>
                <figure><svg id="finalMagnifier" viewBox="0 0 120 220" role="img" aria-label="สเกลบิวเรตที่จุดยุติ"></svg><figcaption>ที่จุดยุติ</figcaption></figure>
            </div>
            <div class="row">
                <button type="button" class="btn" id="readCancel">ยกเลิก</button>
                <button type="submit" class="btn primary">บันทึก</button>
            </div>
        </form>
    </dialog>

    <dialog id="popup" class="popup" aria-labelledby="popupTitle">
        <form method="dialog">
            <div class="popup-icon" id="popupIcon" aria-hidden="true"></div>
            <h2 id="popupTitle"></h2>
            <p id="popupText"></p>
            <div class="row">
                <button class="btn" id="popupCancel" value="cancel">ยกเลิก</button>
                <button class="btn accent" id="popupOk" value="ok"></button>
            </div>
        </form>
    </dialog>`;

    /* ---------------- ภาพอุปกรณ์ ---------------- */

    // บิวเรต: ขีด 0 ที่ y=30, ขีด 50 ที่ y=280
    function apparatusSVG() {
        let ticks = '';
        for (let v = 0; v <= 50; v++) {
            const y = 30 + v * 5;
            const len = v % 10 === 0 ? 9 : v % 5 === 0 ? 7 : 4;
            ticks += `<line x1="150" x2="${150 + len}" y1="${y}" y2="${y}"/>`;
            if (v % 10 === 0) ticks += `<text x="146" y="${y + 3}" text-anchor="end">${v}</text>`;
        }
        const flask = 'M143 352 L143 382 L104 456 Q98 470 114 470 L206 470 Q222 470 216 456 L177 382 L177 352';
        return `
        <svg class="apparatus" viewBox="0 0 320 500" role="img" aria-label="ชุดอุปกรณ์ไทเทรต">
            <rect x="40" y="484" width="240" height="10" rx="3" fill="#8795a5"/>
            <rect x="58" y="14" width="7" height="470" rx="3" fill="#b8c2cc"/>
            <rect x="62" y="90" width="92" height="7" rx="2" fill="#8795a5"/>
            <rect x="62" y="250" width="92" height="7" rx="2" fill="#8795a5"/>

            <rect x="150" y="20" width="20" height="270" rx="3" fill="#f7fbff"/>
            <rect id="buretteLiquid" x="151" y="30" width="18" height="260" fill="#bfe3f7"/>
            <rect x="150" y="20" width="20" height="270" rx="3" fill="none" stroke="#6b7a8c" stroke-width="1.5"/>
            <g stroke="#475569" stroke-width="0.7" font-size="8" fill="#475569">${ticks.replace(/<text/g, '<text stroke="none"')}</g>

            <path d="M153 290 L157 305 L163 305 L167 290" fill="#bfe3f7" stroke="#6b7a8c"/>
            <rect x="154" y="305" width="12" height="14" fill="#e2e8f0" stroke="#6b7a8c"/>
            <g id="stopcock"><rect x="144" y="309" width="32" height="6" rx="3" fill="#2f80c3"/></g>
            <path d="M157 319 L159 344 L161 344 L163 319" fill="#bfe3f7" stroke="#6b7a8c"/>

            <rect x="86" y="473" width="148" height="9" rx="2" fill="#ffffff" stroke="#cbd5e1"/>
            <defs>
                <clipPath id="liquidClip"><rect id="liquidClipRect" x="90" y="430" width="140" height="45"/></clipPath>
                <radialGradient id="plumeGrad">
                    <stop offset="0" stop-opacity="1"/>
                    <stop offset="0.55" stop-opacity="0.75"/>
                    <stop offset="1" stop-opacity="0"/>
                </radialGradient>
                <filter id="wisp" filterUnits="userSpaceOnUse" x="80" y="340" width="160" height="150">
                    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="7" result="noise"/>
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="22" xChannelSelector="R" yChannelSelector="G"/>
                    <feGaussianBlur stdDeviation="0.8"/>
                </filter>
            </defs>
            <g id="flask">
                <clipPath id="flaskClip"><path d="${flask} Z"/></clipPath>
                <g clip-path="url(#flaskClip)">
                    <rect id="flaskLiquid" x="90" y="430" width="140" height="45"/>
                    <g clip-path="url(#liquidClip)">
                        <g id="plume" filter="url(#wisp)"></g>
                    </g>
                    <ellipse id="ripple" cx="160" cy="440" rx="16" ry="3.5" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0"/>
                </g>
                <path d="${flask}" fill="none" stroke="#6b7a8c" stroke-width="2.5" stroke-linejoin="round"/>
                <line x1="139" x2="181" y1="352" y2="352" stroke="#6b7a8c" stroke-width="3" stroke-linecap="round"/>
            </g>
            <ellipse id="drop" cx="160" cy="348" rx="2.5" ry="4" fill="#7cc4ec" opacity="0"/>
        </svg>`;
    }

    // ภาพขยาย: แสดงช่วง ±1.1 mL รอบระดับของเหลว
    function drawMagnifier(svg, readingUL) {
        const reading = readingUL / 1000;
        const PX = 100; // พิกเซลต่อ 1 mL
        const y = (v) => 110 + (v - reading) * PX;
        let out = `<rect x="20" y="0" width="80" height="220" fill="#f7fbff"/>
            <path d="M20 ${y(reading) - 12} Q60 ${y(reading) + 12} 100 ${y(reading) - 12} L100 220 L20 220 Z" fill="#bfe3f7"/>
            <path d="M20 ${y(reading) - 12} Q60 ${y(reading) + 12} 100 ${y(reading) - 12}" fill="none" stroke="#2b6f99" stroke-width="1.5"/>`;
        const first = Math.ceil((reading - 1.1) * 10);
        const last = Math.floor((reading + 1.1) * 10);
        for (let i = Math.max(0, first); i <= Math.min(500, last); i++) {
            const yy = y(i / 10).toFixed(1);
            const major = i % 10 === 0;
            const x2 = major ? 62 : i % 5 === 0 ? 48 : 38;
            out += `<line x1="20" x2="${x2}" y1="${yy}" y2="${yy}" stroke="#334155" stroke-width="${major ? 1.4 : 0.8}"/>`;
            if (major) out += `<text x="68" y="${+yy + 5}" font-size="14" fill="#334155">${i / 10}</text>`;
        }
        out += `<path d="M20 0 V220 M100 0 V220" stroke="#6b7a8c" stroke-width="2" fill="none"/>`;
        svg.innerHTML = out;
    }

    /* ---------------- การตั้งค่า ---------------- */

    function setup() {
        return {
            analyte: $('analyte').value,
            analyteConc: state.unknown,
            analyteVol: Number($('analyteVol').value),
            titrant: $('titrant').value,
            titrantConc: Number($('titrantConc').value)
        };
    }

    const readingUL = () => state.initialUL + state.addedUL;
    const currentPH = () => Chem.pHAt(setup(), state.addedUL / 1000);

    function newSample() {
        const n = Chem.SUBSTANCES[$('analyte').value].n;
        // สุ่ม 0.0700–0.1200 M (หารด้วยจำนวน H+ เพื่อให้ปริมาตรไม่เกินบิวเรต)
        state.unknown = Math.round((700 + Math.random() * 500) / n) / 10000;
        state.trials = [];
        state.revealed = false;
        $('answer').value = '';
        $('feedback').innerHTML = '';
        newRun();
        renderTrials();
        renderUnknown();
    }

    function newRun() {
        stopFlow();
        state.initialUL = Math.floor(Math.random() * 151) * 10; // 0.00–1.50 mL
        state.addedUL = 0;
        state.recorded = false;
        state.points = [[0, currentPH()]];
        $('plume').replaceChildren();
        updateEndpoint();
        setStatus('เติมอินดิเคเตอร์แล้ว พร้อมไทเทรต');
        render();
    }

    /* ---------------- การหยด ---------------- */

    function addVolume(ul) {
        if (state.recorded) {
            setStatus('บันทึกรอบนี้แล้ว กด “รอบใหม่” เพื่อไทเทรตครั้งต่อไป', true);
            return false;
        }
        const add = Math.min(ul, BURETTE_UL - readingUL());
        if (add <= 0) {
            setStatus('สารในบิวเรตถึงขีด 50.00 mL แล้ว กด “รอบใหม่”', true);
            return false;
        }
        state.addedUL += add;
        state.points.push([state.addedUL / 1000, currentPH()]);
        animateDrop(add);
        setStatus('');
        render();
        return true;
    }

    function startFlow() {
        if (state.timer) return;
        const speed = SPEEDS[state.speed];
        if (!addVolume(speed.ul)) return;
        $('stopcock').classList.add('open');
        $('holdBtn').classList.add('active');
        $('flask').classList.add('swirl');
        state.timer = setInterval(() => { if (!addVolume(speed.ul)) stopFlow(); }, speed.ms);
    }

    function stopFlow() {
        clearInterval(state.timer);
        state.timer = null;
        $('stopcock').classList.remove('open');
        $('holdBtn').classList.remove('active');
        $('flask').classList.remove('swirl');
    }

    function updateEndpoint() {
        state.endpointML = Chem.endpointVolume(setup(), $('indicator').value);
    }

    const random = (min, max) => min + Math.random() * (max - min);

    function animateDrop(ul) {
        if (!$('drop').animate) return;
        const top = liquidTop();
        $('drop').animate(
            [{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${top - 348}px)`, opacity: 1 }],
            { duration: 200, easing: 'ease-in' });
        $('ripple').setAttribute('cy', top + 2);
        $('ripple').animate(
            [{ transform: 'scale(0.2)', opacity: 0.9 }, { transform: 'scale(1.6)', opacity: 0 }],
            { duration: 380, delay: 200, easing: 'ease-out' });

        // ตอนไหลเร็ว ไม่ต้องสร้างกลุ่มสีทุกหยด
        const now = performance.now();
        if (now - state.lastPlume < 110) return;
        state.lastPlume = now;
        spawnPlume(ul, top);
    }

    /*
     * สีวาบตรงจุดที่หยด: บริเวณนั้นมีไทแทรนต์เกินชั่วขณะ จึงเป็นสีอีกรูปของอินดิเคเตอร์
     * แล้วม้วนตัวจมลงและจางหายเมื่อผสมกัน ยิ่งใกล้จุดยุติ ยิ่งกว้างและหายช้า
     */
    function spawnPlume(ul, top) {
        const id = $('indicator').value;
        const toBase = Chem.isAcid($('analyte').value);
        const color = Chem.INDICATORS[id][toBase ? 'base' : 'acid'];
        const fraction = Chem.baseFraction(id, currentPH());
        const strength = toBase ? 1 - fraction : fraction; // สารละลายเปลี่ยนสีแล้ว จะไม่เห็นสีวาบ
        if (strength < 0.04) return;

        const remaining = state.endpointML - state.addedUL / 1000;
        const near = Math.min(1, Math.max(0, 1 - remaining / (state.endpointML * 0.18)));
        const slow = near * near;
        const duration = 450 + 2300 * slow;
        const radius = (8 + 16 * slow) * Math.min(1.5, Math.sqrt(ul / DROP_UL));
        const peak = strength * (0.5 + 0.5 * slow);
        const depth = 475 - top;

        // สีที่เกือบใส (ฟีนอล์ฟทาลีนรูปกรด) แสดงเป็นหย่อมจางลง
        const rgb = color[3] < 0.5 ? '244,250,255' : color.slice(0, 3).join(',');
        for (const stop of $('plumeGrad').children) stop.setAttribute('stop-color', `rgb(${rgb})`);

        const plume = $('plume');
        const count = 4 + Math.round(4 * slow);
        for (let i = 0; i < count; i++) {
            const blob = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
            const rx = radius * random(0.45, 1);
            blob.setAttribute('class', 'blob');
            blob.setAttribute('cx', 160 + random(-6, 6));
            blob.setAttribute('cy', top + random(3, 9));
            blob.setAttribute('rx', rx);
            blob.setAttribute('ry', rx * random(0.35, 0.7));
            blob.setAttribute('fill', 'url(#plumeGrad)');
            blob.setAttribute('opacity', 0);
            plume.appendChild(blob);

            const x = random(-34, 34) * (0.45 + slow * 0.65);
            const y = random(0.1, 0.8) * depth;
            const turn = random(-70, 70);
            const move = blob.animate([
                { transform: 'translate(0px, 0px) scale(0.2) rotate(0deg)', opacity: 0 },
                { transform: `translate(${x * 0.25}px, ${y * 0.35}px) scale(0.85) rotate(${turn * 0.3}deg)`, opacity: peak, offset: 0.14 },
                { transform: `translate(${x * 0.8}px, ${y * 0.8}px) scale(1.3) rotate(${turn * 0.7}deg)`, opacity: peak * 0.55, offset: 0.6 },
                { transform: `translate(${x}px, ${y}px) scale(1.8) rotate(${turn}deg)`, opacity: 0 }
            ], { duration: duration * random(0.75, 1.1), delay: 200 + i * random(10, 35), easing: 'ease-out' });
            move.onfinish = () => blob.remove();
        }
        while (plume.childElementCount > 48) plume.firstElementChild.remove();
    }

    /* ---------------- แสดงผล ---------------- */

    function liquidTop() {
        const total = Number($('analyteVol').value) + state.addedUL / 1000;
        return 470 - Math.min(80, 14 + total * 1.1);
    }

    function render() {
        const ph = currentPH();
        const y = 30 + readingUL() / 1000 * 5;
        $('buretteLiquid').setAttribute('y', y);
        $('buretteLiquid').setAttribute('height', Math.max(0, 290 - y));
        const top = liquidTop();
        $('flaskLiquid').setAttribute('y', top);
        $('flaskLiquid').setAttribute('height', 475 - top);
        $('liquidClipRect').setAttribute('y', top);
        $('liquidClipRect').setAttribute('height', 475 - top);
        $('flaskLiquid').setAttribute('fill', Chem.indicatorColor($('indicator').value, ph));

        drawMagnifier($('magnifier'), readingUL());
        $('reading').textContent = mL(readingUL()) + ' mL';
        $('used').textContent = mL(state.addedUL) + ' mL';
        $('ph').textContent = ph.toFixed(2);
        document.querySelector('[data-live=used]').textContent = mL(state.addedUL) + ' mL';
        document.querySelector('[data-live=ph]').textContent = ph.toFixed(2);

        const locked = state.addedUL > 0;
        $('indicator').disabled = locked;
        // สาร/ความเข้มข้น/ปริมาตร เปลี่ยนไม่ได้เมื่อมีข้อมูลของสารตัวอย่างนี้แล้ว
        const sampleLocked = locked || state.trials.length > 0;
        for (const id of ['analyte', 'analyteVol', 'titrant', 'titrantConc']) $(id).disabled = sampleLocked;
        $('lockNote').hidden = !sampleLocked;

        $('recordBtn').disabled = state.recorded || state.addedUL === 0 || state.trials.length >= MAX_TRIALS;
        drawChart();
    }

    function renderSwatches() {
        const i = Chem.INDICATORS[$('indicator').value];
        const dot = (c) => `<i style="background: rgba(${c.join(',')})"></i>`;
        $('swatches').innerHTML =
            `<span>${dot(i.acid)} ${i.acidName}</span><span>⇌</span><span>${dot(i.base)} ${i.baseName}</span>`;
    }

    function renderUnknown() {
        $('unknownDisp').textContent = state.revealed ? state.unknown.toFixed(4) + ' M' : 'ยังไม่ทราบ';
    }

    function setStatus(text, warn) {
        $('status').textContent = text;
        $('status').classList.toggle('warn', Boolean(warn));
    }

    function drawChart() {
        const canvas = $('chart');
        const g = canvas.getContext('2d');
        const W = canvas.width, H = canvas.height, L = 50, R = 14, T = 14, B = 46;
        const eq = state.revealed ? Chem.equivalenceVolume(setup()) : 0;
        const last = state.points[state.points.length - 1][0];
        const xMax = Math.max(10, Math.ceil(Math.max(last * 1.1, eq * 1.5) / 5) * 5);
        const X = (v) => L + v / xMax * (W - L - R);
        const Y = (p) => H - B - p / 14 * (H - T - B);

        g.clearRect(0, 0, W, H);
        g.font = '18px Sarabun, sans-serif';
        g.lineWidth = 1;
        g.strokeStyle = '#e2e8f0';
        g.fillStyle = '#64748b';
        g.textAlign = 'right';
        for (let p = 0; p <= 14; p += 2) {
            g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(W - R, Y(p)); g.stroke();
            g.fillText(p, L - 8, Y(p) + 6);
        }
        g.textAlign = 'center';
        for (let i = 0; i <= 5; i++) {
            const v = xMax * i / 5;
            g.fillText(v, X(v), H - B + 22);
        }
        g.fillText('ปริมาตรไทแทรนต์ (mL)', (L + W - R) / 2, H - 4);
        g.fillText('pH', L + 22, T + 14);

        const line = (points, color, width, dash) => {
            g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []);
            g.beginPath();
            points.forEach(([v, p], i) => i ? g.lineTo(X(v), Y(p)) : g.moveTo(X(v), Y(p)));
            g.stroke();
            g.setLineDash([]);
        };

        if (state.revealed) {
            const s = setup();
            const theory = [];
            for (let i = 0; i <= 600; i++) theory.push([xMax * i / 600, Chem.pHAt(s, xMax * i / 600)]);
            line(theory, '#94a3b8', 2, [6, 5]);
            line([[eq, 0], [eq, 14]], '#e11d48', 1.5, [3, 4]);
            g.fillStyle = '#e11d48';
            g.textAlign = 'left';
            g.fillText('จุดสมมูล ' + eq.toFixed(2), X(eq) + 6, T + 18);
        }
        line(state.points, '#2563eb', 3);
        const [v, p] = state.points[state.points.length - 1];
        g.fillStyle = '#2563eb';
        g.beginPath(); g.arc(X(v), Y(p), 5, 0, Math.PI * 2); g.fill();
    }

    /* ---------------- บันทึกผลและตรวจคำตอบ ---------------- */

    function record(initial, final) {
        state.trials.push({
            indicator: $('indicator').value,
            initial, final,
            used: final - initial,
            trueUsed: state.addedUL / 1000,
            trueInitial: state.initialUL / 1000,
            include: true
        });
        state.recorded = true;
        setStatus('บันทึกแล้ว กด “รอบใหม่” เพื่อทำซ้ำ');
        render();
        renderTrials();
    }

    function selectedAverage() {
        const used = state.trials.filter(t => t.include);
        if (!used.length) return null;
        const values = used.map(t => t.used);
        return {
            count: used.length,
            mean: values.reduce((a, b) => a + b, 0) / values.length,
            spread: Math.max(...values) - Math.min(...values)
        };
    }

    function renderTrials() {
        $('trialBody').innerHTML = state.trials.length ? state.trials.map((t, i) => `
            <tr>
                <td><input type="checkbox" data-i="${i}" ${t.include ? 'checked' : ''} aria-label="ใช้ครั้งที่ ${i + 1} ในการคำนวณ"></td>
                <td>${i + 1}</td>
                <td>${Chem.INDICATORS[t.indicator].name}</td>
                <td>${t.initial.toFixed(2)}</td>
                <td>${t.final.toFixed(2)}</td>
                <td><strong>${t.used.toFixed(2)}</strong></td>
            </tr>`).join('')
            : '<tr><td colspan="6" class="empty">ยังไม่มีข้อมูล ไทเทรตจนสีเปลี่ยนแล้วกด “บันทึกจุดยุติ”</td></tr>';

        const avg = selectedAverage();
        let text = '';
        if (avg) {
            text = state.mode === 'practice'
                ? `ปริมาตรเฉลี่ย (${avg.count} ครั้ง): <strong>${avg.mean.toFixed(2)} mL</strong>`
                : `เลือกไว้ ${avg.count} ครั้ง ให้คำนวณค่าเฉลี่ยเอง`;
            if (avg.count > 1 && avg.spread > 0.10001) text += ` <span class="warn">⚠ ค่าต่างกัน ${avg.spread.toFixed(2)} mL (ควรไม่เกิน 0.10 mL)</span>`;
            if (state.trials.length < 3) text += ` <span class="hint">· แนะนำให้ทำอย่างน้อย 3 ครั้ง</span>`;
        }
        $('average').innerHTML = text;
    }

    function solutionHTML() {
        const s = setup();
        const a = Chem.SUBSTANCES[s.analyte];
        const t = Chem.SUBSTANCES[s.titrant];
        const eq = Chem.equivalenceVolume(s);
        const ph = Chem.pHAt(s, eq);

        // จัดให้เป็นรูป a·Ca·Va (กรด) = b·Cb·Vb (เบส) โดยบอกว่าตัวไหนคือตัวที่ไม่ทราบ
        const acid = Chem.isAcid(s.analyte);
        const sa = acid ? 'a' : 'b';
        const st = acid ? 'b' : 'a';

        const indicatorRows = Object.keys(Chem.INDICATORS).map(id => {
            const err = Chem.indicatorError(s, id);
            const ok = Math.abs(err) <= 0.5;
            return `<li class="${ok ? 'good' : 'bad'}">${ok ? '✓ เหมาะ' : '✗ ไม่เหมาะ'} — ${Chem.INDICATORS[id].name}
                (จุดยุติคลาดจากจุดสมมูล ${Math.abs(err) < 0.005 ? '0.00' : (err > 0 ? '+' : '') + err.toFixed(Math.abs(err) < 10 ? 2 : 0)}%)</li>`;
        }).join('');

        return `
        <details open class="solution">
            <summary>เฉลยและวิธีคิด</summary>
            <p>ความเข้มข้นจริงของ ${a.formula} = <strong>${state.unknown.toFixed(4)} M</strong></p>
            <p>ปริมาตรที่จุดสมมูล = <strong>${eq.toFixed(2)} mL</strong> · pH ที่จุดสมมูล = <strong>${ph.toFixed(2)}</strong></p>
            <p class="formula">${st}C<sub>${st}</sub>V<sub>${st}</sub> = ${sa}C<sub>${sa}</sub>V<sub>${sa}</sub><br>
                C<sub>${sa}</sub> = (${t.n} × ${s.titrantConc.toFixed(4)} × ${eq.toFixed(2)}) / (${a.n} × ${s.analyteVol.toFixed(2)})
                = ${state.unknown.toFixed(4)} M</p>
            <p>อินดิเคเตอร์สำหรับคู่สารนี้ (เกณฑ์คลาดไม่เกิน 0.5%):</p>
            <ul>${indicatorRows}</ul>
            <p class="hint">เส้นประสีเทาในกราฟ (โหมดฝึกฝน) คือกราฟตามทฤษฎี</p>
        </details>`;
    }

    function reveal(headline) {
        state.revealed = true;
        renderUnknown();
        drawChart();
        $('feedback').innerHTML = headline + solutionHTML();
    }

    function checkAnswer(value) {
        const s = setup();
        const error = (value - state.unknown) / state.unknown;
        const percent = `${error >= 0 ? '+' : ''}${(error * 100).toFixed(2)}%`;
        const avg = selectedAverage();

        if (!avg) {
            popup({ icon: '📋', title: 'ยังไม่มีผลการไทเทรต', text: 'บันทึกผลอย่างน้อย 1 ครั้ง และเลือก “ใช้คิด” ก่อนตรวจคำตอบ' });
            return;
        }
        if (Math.abs(error) <= CONC_TOLERANCE) {
            reveal(`<p class="result good">✓ ถูกต้อง! คลาดเคลื่อน ${percent}</p>`);
            return;
        }

        // แยกว่าผิดที่การคำนวณ หรือผิดที่การทดลอง
        const fromData = Chem.analyteConcFromVolume(s, avg.mean);
        let reason;
        if (Math.abs(value - fromData) / fromData <= 0.005) {
            const eq = Chem.equivalenceVolume(s);
            const misread = state.trials.some(t => t.include &&
                (Math.abs(t.used - t.trueUsed) > 0.05));
            reason = misread
                ? 'คำนวณตรงกับข้อมูลที่บันทึก แต่มีการอ่านสเกลบิวเรตคลาดเกิน 0.05 mL'
                : `คำนวณตรงกับข้อมูลที่บันทึก แต่จุดยุติ${avg.mean > eq ? 'เลย' : 'มาก่อน'}จุดสมมูล ลองตรวจการหยดและอินดิเคเตอร์`;
        } else {
            reason = 'ค่าที่ตอบไม่ตรงกับข้อมูลในตาราง ลองตรวจค่าเฉลี่ย อัตราส่วนโมล (a, b) และหน่วย';
        }
        $('feedback').innerHTML = `<p class="result bad">✗ ยังไม่ถูก (คลาดเคลื่อน ${percent})<br>${reason}</p>`;
    }

    /* ---------------- ป๊อปอัป ---------------- */

    // แสดงป๊อปอัปของเว็บเอง คืนค่า true เมื่อกดปุ่มตกลง
    function popup({ icon, title, text, ok = 'ตกลง', cancel = false, danger = false }) {
        const box = $('popup');
        if (box.open) return Promise.resolve(false);
        $('popupIcon').textContent = icon;
        $('popupTitle').textContent = title;
        $('popupText').textContent = text;
        $('popupOk').textContent = ok;
        $('popupOk').classList.toggle('destroy', danger);
        $('popupCancel').hidden = !cancel;
        box.returnValue = '';
        box.showModal();
        $(danger ? 'popupCancel' : 'popupOk').focus();
        return new Promise(resolve => {
            box.addEventListener('close', () => resolve(box.returnValue === 'ok'), { once: true });
        });
    }

    /* ---------------- เหตุการณ์ ---------------- */

    function segmented(id, onChange) {
        $(id).addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-v]');
            if (!btn) return;
            for (const b of $(id).children) b.setAttribute('aria-pressed', String(b === btn));
            onChange(btn.dataset.v);
        });
    }

    function applyMode(mode) {
        state.mode = mode;
        document.body.classList.toggle('exam', mode === 'exam');
        $('modeNote').textContent = mode === 'exam'
            ? 'โหมดทดสอบ: ซ่อน pH ปริมาตร และกราฟ ต้องอ่านสเกลบิวเรตเอง'
            : '';
        renderTrials();
        drawChart();
    }

    $('popup').addEventListener('click', (e) => { if (e.target === $('popup')) $('popup').close(); });

    segmented('mode', applyMode);
    segmented('speed', (v) => { stopFlow(); state.speed = v; });

    const hold = $('holdBtn');
    hold.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        hold.setPointerCapture(e.pointerId);
        startFlow();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
        hold.addEventListener(type, stopFlow);
    }
    hold.addEventListener('keydown', (e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat) startFlow();
    });
    hold.addEventListener('keyup', stopFlow);
    hold.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', stopFlow);
    document.addEventListener('visibilitychange', stopFlow);

    $('dropBtn').addEventListener('click', () => addVolume(DROP_UL));
    $('halfBtn').addEventListener('click', () => addVolume(HALF_UL));
    $('newRunBtn').addEventListener('click', newRun);
    $('newSampleBtn').addEventListener('click', async () => {
        stopFlow();
        if (state.trials.length && !await popup({
            icon: '🧪', title: 'สุ่มสารตัวอย่างใหม่?',
            text: 'ตารางบันทึกผลทั้งหมดจะถูกล้าง',
            ok: 'สุ่มใหม่', cancel: true, danger: true
        })) return;
        newSample();
    });

    $('recordBtn').addEventListener('click', () => {
        stopFlow();
        if (state.mode === 'practice') {
            record(state.initialUL / 1000, readingUL() / 1000);
            return;
        }
        $('readForm').reset();
        drawMagnifier($('initialMagnifier'), state.initialUL);
        drawMagnifier($('finalMagnifier'), readingUL());
        $('readDialog').showModal();
    });
    $('readCancel').addEventListener('click', () => $('readDialog').close());
    $('readForm').addEventListener('submit', (e) => {
        const initial = $('readInitial').valueAsNumber;
        const final = $('readFinal').valueAsNumber;
        let problem = '';
        if (!Number.isFinite(initial) || !Number.isFinite(final)) problem = 'กรอกขีดเริ่มต้นและขีดสุดท้ายให้ครบทั้งสองช่อง';
        else if (initial < 0 || final > 50) problem = 'ขีดบนบิวเรตต้องอยู่ระหว่าง 0.00 ถึง 50.00 mL';
        else if (final <= initial) problem = 'ขีดสุดท้ายต้องมากกว่าขีดเริ่มต้น';
        if (problem) {
            e.preventDefault();
            popup({ icon: '⚠️', title: 'ตรวจค่าที่กรอกอีกครั้ง', text: problem });
            return;
        }
        record(initial, final);
    });

    $('trialBody').addEventListener('change', (e) => {
        if (e.target.dataset.i === undefined) return;
        state.trials[e.target.dataset.i].include = e.target.checked;
        renderTrials();
    });

    $('answerForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const value = $('answer').valueAsNumber;
        if (!(value > 0)) {
            popup({ icon: '✏️', title: 'ยังไม่ได้กรอกคำตอบ', text: 'กรอกความเข้มข้นเป็นตัวเลขที่มากกว่า 0 เช่น 0.0950' });
            return;
        }
        checkAnswer(value);
    });
    $('revealBtn').addEventListener('click', async () => {
        if (!state.revealed && !await popup({
            icon: '🔑', title: 'ดูเฉลยเลยไหม?',
            text: 'ระบบจะแสดงความเข้มข้นจริงของสารตัวอย่างและวิธีคิด',
            ok: 'ดูเฉลย', cancel: true
        })) return;
        reveal('');
    });

    $('analyte').addEventListener('change', newSample);
    for (const id of ['analyteVol', 'titrant', 'titrantConc']) $(id).addEventListener('change', newSample);
    $('indicator').addEventListener('change', () => { renderSwatches(); updateEndpoint(); render(); });

    $('indicator').value = lab.indicator;
    renderSwatches();
    newSample();
    if (document.fonts) document.fonts.ready.then(drawChart);
})();
