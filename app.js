(function () {
  // Language switcher: 'bi' (bilingual), 'zh', 'en'
  const buttons = document.querySelectorAll('.lang-btn');
  function setLang(mode) {
    document.body.classList.remove('lang-bi', 'lang-zh', 'lang-en');
    document.body.classList.add('lang-' + mode);
    buttons.forEach(btn => {
      const active = btn.dataset.lang === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    try { localStorage.setItem('blog_site_lang', mode); } catch (_) {}
  }

  buttons.forEach(btn => {
    btn.addEventListener('click', () => setLang(btn.dataset.lang));
  });

  let initial = 'en';
  try {
    const saved = localStorage.getItem('blog_site_lang');
    if (saved === 'bi' || saved === 'zh' || saved === 'en') initial = saved;
  } catch (_) {}
  setLang(initial);

  // Interactive PLL Phase Margin & RMS Jitter Estimator
  const elFout = document.getElementById('in-fout');
  const elFbw = document.getElementById('in-fbw');
  const elLin = document.getElementById('in-lin');
  const elB = document.getElementById('in-b');

  function updateCalc() {
    if (!elFout) return;
    const foutGHz = parseFloat(elFout.value);        // GHz
    const fbwMHz = parseFloat(elFbw.value);          // MHz
    const linDb = parseFloat(elLin.value);           // dBc/Hz
    const b = parseFloat(elB.value);                 // C1 / C2

    document.getElementById('val-fout').textContent = foutGHz.toFixed(1) + ' GHz';
    document.getElementById('val-fbw').textContent = fbwMHz.toFixed(2) + ' MHz';
    document.getElementById('val-lin').textContent = linDb.toFixed(0) + ' dBc/Hz';
    document.getElementById('val-b').textContent = b.toFixed(0);

    // PM_max = arcsin(b / (b + 2)) in degrees
    const pmDeg = (Math.asin(b / (b + 2)) * 180) / Math.PI;

    // Piecewise integral: [10 kHz, fbw] flat at linDb + [fbw, 100 MHz] -20 dB/dec VCO roll-off
    const f1 = 1e4;
    const f2 = 1e8;
    const fbw = fbwMHz * 1e6;
    const L0 = Math.pow(10, linDb / 10); // rad^2/Hz (single-sideband)
    const I_in = L0 * Math.max(0, fbw - f1);
    const I_out = f2 > fbw ? L0 * fbw * (1 - fbw / f2) : 0;
    const sigmaPhi = Math.sqrt(2 * (I_in + I_out)); // rad
    const tjSec = sigmaPhi / (2 * Math.PI * foutGHz * 1e9);
    const tjFs = tjSec * 1e15;
    const uiM = tjSec * foutGHz * 1e9 * 1e3; // mUI

    document.getElementById('out-pm').textContent = pmDeg.toFixed(1) + '°';
    document.getElementById('out-phi').textContent = (sigmaPhi * 1e3).toFixed(2) + ' mrad';
    document.getElementById('out-tj').textContent = tjFs >= 1000
      ? (tjFs / 1000).toFixed(2) + ' ps'
      : tjFs.toFixed(0) + ' fs';
    document.getElementById('out-ui').textContent = uiM.toFixed(2) + ' mUI';
  }

  [elFout, elFbw, elLin, elB].forEach(el => {
    if (el) el.addEventListener('input', updateCalc);
  });
  updateCalc();

  // ==================== Custom Phase Noise Points -> RMS Jitter Integrator ====================
  const pnTbody = document.getElementById('pn-tbody');
  const pnFoutEl = document.getElementById('pn-fout');
  const pnFoutUnitEl = document.getElementById('pn-fout-unit');
  const pnAddBtn = document.getElementById('pn-add-btn');
  const pnSortBtn = document.getElementById('pn-sort-btn');
  const pnWarnEl = document.getElementById('pn-warn');
  const pnSvg = document.getElementById('pn-svg');

  if (pnTbody && pnFoutEl) {
    const PRESETS = {
      pll24: {
        fout: 2.4, unit: '1e9',
        pts: [
          { f: 1, u: 1e3, pn: -85 },
          { f: 10, u: 1e3, pn: -102 },
          { f: 100, u: 1e3, pn: -105 },
          { f: 1, u: 1e6, pn: -108 },
          { f: 10, u: 1e6, pn: -132 },
          { f: 100, u: 1e6, pn: -150 }
        ]
      },
      serdes156: {
        fout: 156.25, unit: '1e6',
        pts: [
          { f: 12, u: 1e3, pn: -128 },
          { f: 100, u: 1e3, pn: -138 },
          { f: 1, u: 1e6, pn: -148 },
          { f: 10, u: 1e6, pn: -156 },
          { f: 20, u: 1e6, pn: -158 }
        ]
      },
      xo100: {
        fout: 100, unit: '1e6',
        pts: [
          { f: 100, u: 1, pn: -115 },
          { f: 1, u: 1e3, pn: -142 },
          { f: 10, u: 1e3, pn: -158 },
          { f: 100, u: 1e3, pn: -164 },
          { f: 1, u: 1e6, pn: -166 },
          { f: 20, u: 1e6, pn: -166 }
        ]
      }
    };

    let rows = PRESETS.pll24.pts.map(p => ({ ...p }));

    function fmtFreq(hz) {
      if (hz >= 1e9) return (hz / 1e9).toPrecision(3) + ' GHz';
      if (hz >= 1e6) return (hz / 1e6).toPrecision(3) + ' MHz';
      if (hz >= 1e3) return (hz / 1e3).toPrecision(3) + ' kHz';
      return hz.toFixed(0) + ' Hz';
    }

    function renderRows() {
      pnTbody.innerHTML = '';
      rows.forEach((r, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="font-weight:600;color:#64748b;">${idx + 1}</td>
          <td><input type="number" step="any" min="0.001" value="${r.f}" data-idx="${idx}" data-field="f" aria-label="Offset frequency"></td>
          <td>
            <select data-idx="${idx}" data-field="u" aria-label="Frequency unit">
              <option value="1" ${r.u === 1 ? 'selected' : ''}>Hz</option>
              <option value="1000" ${r.u === 1e3 ? 'selected' : ''}>kHz</option>
              <option value="1000000" ${r.u === 1e6 ? 'selected' : ''}>MHz</option>
            </select>
          </td>
          <td><input type="number" step="0.5" value="${r.pn}" data-idx="${idx}" data-field="pn" aria-label="Phase noise dBc/Hz"></td>
          <td class="col-math" id="pn-seg-${idx}" style="color:#0f766e;">—</td>
          <td><button type="button" class="pn-btn-del" data-del="${idx}" title="Remove row">×</button></td>
        `;
        pnTbody.appendChild(tr);
      });
      computePnJitter();
    }

    function drawPnSvg(sortedPts) {
      if (!pnSvg) return;
      if (sortedPts.length < 2) { pnSvg.innerHTML = ''; return; }
      const x0 = 66, x1 = 674, y0 = 18, y1 = 166;
      const logMin = Math.log10(sortedPts[0].hz);
      const logMax = Math.log10(sortedPts[sortedPts.length - 1].hz);
      const spanLog = Math.max(0.1, logMax - logMin);

      const pns = sortedPts.map(p => p.pn);
      let yMaxDb = Math.ceil((Math.max(...pns) + 5) / 10) * 10;
      let yMinDb = Math.floor((Math.min(...pns) - 10) / 10) * 10;
      if (yMaxDb - yMinDb < 20) { yMaxDb += 10; yMinDb -= 10; }

      const mapX = hz => x0 + ((Math.log10(hz) - logMin) / spanLog) * (x1 - x0);
      const mapY = db => y0 + ((yMaxDb - db) / (yMaxDb - yMinDb)) * (y1 - y0);

      let grid = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>`;
      // Horizontal grid (4 steps)
      for (let i = 0; i <= 4; i++) {
        const db = yMaxDb - (i / 4) * (yMaxDb - yMinDb);
        const y = mapY(db);
        grid += `<line x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.8"/>`;
        grid += `<text x="${x0 - 6}" y="${(y + 3).toFixed(1)}" font-size="8" fill="#475569" text-anchor="end">${db.toFixed(0)}</text>`;
      }
      // Vertical decade grid
      const decStart = Math.ceil(logMin);
      const decEnd = Math.floor(logMax);
      for (let d = decStart; d <= decEnd; d++) {
        const hz = Math.pow(10, d);
        const x = mapX(hz);
        grid += `<line x1="${x.toFixed(1)}" y1="${y0}" x2="${x.toFixed(1)}" y2="${y1}" stroke="#e2e8f0" stroke-width="0.8"/>`;
        grid += `<text x="${x.toFixed(1)}" y="${y1 + 14}" font-size="8" fill="#475569" text-anchor="middle">${fmtFreq(hz)}</text>`;
      }

      const coords = sortedPts.map(p => [mapX(p.hz), mapY(p.pn)]);
      const polyPts = coords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
      const areaPts = `${coords[0][0].toFixed(1)},${y1} ${polyPts} ${coords[coords.length - 1][0].toFixed(1)},${y1}`;
      const dots = coords.map((c, i) =>
        `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3.6" fill="#2563eb" stroke="#fff" stroke-width="1.2"/>` +
        `<text x="${c[0].toFixed(1)}" y="${(c[1] - 7).toFixed(1)}" font-size="7.2" font-weight="700" fill="#1e3a8a" text-anchor="middle">${sortedPts[i].pn}</text>`
      ).join('');

      pnSvg.innerHTML = grid +
        `<polygon points="${areaPts}" fill="#bfdbfe" opacity="0.5"/>` +
        `<polyline fill="none" stroke="#1d4ed8" stroke-width="2.2" points="${polyPts}"/>` +
        dots +
        `<text x="16" y="${((y0 + y1) / 2).toFixed(1)}" font-size="8.2" font-weight="700" fill="#1e3a8a" text-anchor="middle" transform="rotate(-90 16 ${((y0 + y1) / 2).toFixed(1)})">L(f) [dBc/Hz]</text>` +
        `<text x="${((x0 + x1) / 2).toFixed(1)}" y="201" font-size="8.2" font-weight="700" fill="#334155" text-anchor="middle">Offset Frequency f_offset [Hz] (Log Scale)</text>`;
    }

    function computePnJitter() {
      const foutVal = parseFloat(pnFoutEl.value);
      const foutUnit = parseFloat(pnFoutUnitEl.value);
      const foutHz = foutVal * foutUnit;

      // Clear segment cells
      rows.forEach((_, i) => {
        const cell = document.getElementById('pn-seg-' + i);
        if (cell) cell.textContent = '—';
      });

      const valid = rows.map((r, origIdx) => ({
        origIdx,
        hz: parseFloat(r.f) * parseFloat(r.u),
        pn: parseFloat(r.pn)
      })).filter(p => Number.isFinite(p.hz) && p.hz > 0 && Number.isFinite(p.pn));

      if (!Number.isFinite(foutHz) || foutHz <= 0 || valid.length < 2) {
        pnWarnEl.style.display = 'block';
        pnWarnEl.textContent = 'Please enter a valid positive output frequency and at least 2 valid phase-noise points.';
        return;
      }

      valid.sort((a, b) => a.hz - b.hz);
      // Check duplicate frequencies
      for (let i = 0; i < valid.length - 1; i++) {
        if (valid[i + 1].hz <= valid[i].hz * 1.000001) {
          pnWarnEl.style.display = 'block';
          pnWarnEl.textContent = 'Duplicate offset frequency detected (' + fmtFreq(valid[i].hz) + '). Each point must have a distinct frequency.';
          return;
        }
      }
      pnWarnEl.style.display = 'none';

      // Exact piecewise log-log power-law integration
      let totalArea = 0;
      const segAreas = [];
      for (let i = 0; i < valid.length - 1; i++) {
        const f1 = valid[i].hz, f2 = valid[i + 1].hz;
        const L1 = valid[i].pn, L2 = valid[i + 1].pn;
        const S1 = Math.pow(10, L1 / 10);
        const m = (L2 - L1) / (10 * Math.log10(f2 / f1));
        let area;
        if (Math.abs(m + 1) < 1e-6) {
          area = S1 * f1 * Math.log(f2 / f1);
        } else {
          area = (S1 * f1 / (m + 1)) * (Math.pow(f2 / f1, m + 1) - 1);
        }
        segAreas.push({ origIdx: valid[i].origIdx, area });
        totalArea += area;
      }

      // Display per-segment contribution on start row of each interval
      segAreas.forEach(seg => {
        const cell = document.getElementById('pn-seg-' + seg.origIdx);
        if (cell && totalArea > 0) {
          cell.textContent = ((seg.area / totalArea) * 100).toFixed(1) + '%';
        }
      });
      const lastCell = document.getElementById('pn-seg-' + valid[valid.length - 1].origIdx);
      if (lastCell) lastCell.textContent = '(End)';

      const sigmaPhi = Math.sqrt(2 * totalArea); // rad
      const sigmaDeg = sigmaPhi * 180 / Math.PI;
      const intDbc = totalArea > 0 ? 10 * Math.log10(totalArea) : -999;
      const tjSec = sigmaPhi / (2 * Math.PI * foutHz);
      const tjFs = tjSec * 1e15;
      const uiM = tjSec * foutHz * 1e3;

      document.getElementById('pn-out-tj').textContent =
        tjFs >= 1e6 ? (tjFs / 1e6).toFixed(2) + ' ns' :
        tjFs >= 1e3 ? (tjFs / 1e3).toFixed(2) + ' ps' :
        tjFs.toFixed(1) + ' fs';
      document.getElementById('pn-out-band').textContent = `[${fmtFreq(valid[0].hz)}, ${fmtFreq(valid[valid.length - 1].hz)}]`;
      document.getElementById('pn-out-phi').textContent = (sigmaPhi * 1e3).toFixed(2) + ' mrad';
      document.getElementById('pn-out-deg').textContent = sigmaDeg.toFixed(3) + '°';
      document.getElementById('pn-out-dbc').textContent = intDbc.toFixed(2) + ' dBc';
      document.getElementById('pn-out-ui').textContent = uiM.toFixed(3) + ' mUI';

      drawPnSvg(valid);
    }

    pnTbody.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.idx !== undefined) {
        const idx = parseInt(t.dataset.idx, 10);
        const field = t.dataset.field;
        rows[idx][field] = parseFloat(t.value);
        computePnJitter();
      }
    });
    pnTbody.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.idx !== undefined && t.dataset.field === 'u') {
        rows[parseInt(t.dataset.idx, 10)].u = parseFloat(t.value);
        computePnJitter();
      }
    });
    pnTbody.addEventListener('click', e => {
      const btn = e.target.closest('[data-del]');
      if (!btn) return;
      if (rows.length <= 2) {
        pnWarnEl.style.display = 'block';
        pnWarnEl.textContent = 'At least 2 frequency points are required for integration.';
        return;
      }
      rows.splice(parseInt(btn.dataset.del, 10), 1);
      renderRows();
    });

    pnAddBtn.addEventListener('click', () => {
      const last = rows[rows.length - 1] || { f: 10, u: 1e6, pn: -140 };
      let nextHz = (parseFloat(last.f) || 1) * (parseFloat(last.u) || 1e3) * 2;
      let u = 1, f = nextHz;
      if (nextHz >= 1e6) { u = 1e6; f = +(nextHz / 1e6).toPrecision(3); }
      else if (nextHz >= 1e3) { u = 1e3; f = +(nextHz / 1e3).toPrecision(3); }
      rows.push({ f, u, pn: Math.max(-175, (parseFloat(last.pn) || -130) - 6) });
      renderRows();
    });

    pnSortBtn.addEventListener('click', () => {
      rows.sort((a, b) => (a.f * a.u) - (b.f * b.u));
      renderRows();
    });

    document.querySelectorAll('[data-pn-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = PRESETS[btn.dataset.pnPreset];
        if (!p) return;
        pnFoutEl.value = p.fout;
        pnFoutUnitEl.value = p.unit;
        rows = p.pts.map(x => ({ ...x }));
        renderRows();
      });
    });

    pnFoutEl.addEventListener('input', computePnJitter);
    pnFoutUnitEl.addEventListener('change', computePnJitter);

    renderRows();
  }
})();
