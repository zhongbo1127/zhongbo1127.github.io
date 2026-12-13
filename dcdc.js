(function () {
  // Language switcher shared with index.html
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
  buttons.forEach(btn => btn.addEventListener('click', () => setLang(btn.dataset.lang)));
  let initial = 'en';
  try {
    const saved = localStorage.getItem('blog_site_lang');
    if (saved === 'bi' || saved === 'zh' || saved === 'en') initial = saved;
  } catch (_) {}
  setLang(initial);

  // Complex arithmetic helpers
  const cAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const cMul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const cDiv = (a, b) => {
    const d = b[0] * b[0] + b[1] * b[1] || 1e-30;
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
  };
  const cMag = a => Math.hypot(a[0], a[1]);
  const cArgDeg = a => (Math.atan2(a[1], a[0]) * 180) / Math.PI;

  // Topology, Control & Light-Load Mode buttons
  let topo = 'buck';
  let ctrl = 'vm'; // 'vm' (Type-III) or 'pcm' (Type-II)
  let lightMode = 'auto'; // 'auto' (Auto PWM/PFM) or 'fpwm' (Forced PWM)

  const topoBtns = document.querySelectorAll('.topo-btn');
  const ctrlBtns = document.querySelectorAll('.ctrl-btn');
  const modeBtns = document.querySelectorAll('.mode-btn');

  const els = {
    vin: document.getElementById('dc-vin'),
    vout: document.getElementById('dc-vout'),
    iout: document.getElementById('dc-iout'),
    fsw: document.getElementById('dc-fsw'),
    L: document.getElementById('dc-L'),
    C: document.getElementById('dc-C'),
    esr: document.getElementById('dc-esr'),
    rdson: document.getElementById('dc-rdson'),
    dcr: document.getElementById('dc-dcr'),
    fc: document.getElementById('dc-fc')
  };

  function applyTopoDefaults(newTopo) {
    topo = newTopo;
    topoBtns.forEach(b => b.classList.toggle('active', b.dataset.topo === topo));
    if (topo === 'buck') {
      els.vin.value = 12;
      els.vout.value = 3.3;
      els.iout.value = 3.0;
      els.fsw.value = 500;
      els.L.value = 4.7;
      els.C.value = 47;
      els.esr.value = 10;
      els.fc.value = 50;
    } else {
      els.vin.value = 5.0;
      els.vout.value = 12.0;
      els.iout.value = 1.5;
      els.fsw.value = 500;
      els.L.value = 6.8;
      els.C.value = 47;
      els.esr.value = 15;
      els.fc.value = 18;
    }
    update();
  }

  topoBtns.forEach(b => b.addEventListener('click', () => applyTopoDefaults(b.dataset.topo)));
  ctrlBtns.forEach(b => b.addEventListener('click', () => {
    ctrl = b.dataset.ctrl;
    ctrlBtns.forEach(x => x.classList.toggle('active', x.dataset.ctrl === ctrl));
    update();
  }));
  modeBtns.forEach(b => b.addEventListener('click', () => {
    lightMode = b.dataset.mode;
    modeBtns.forEach(x => x.classList.toggle('active', x.dataset.mode === lightMode));
    update();
  }));

  function evalPlant(w, p) {
    // s = j*w
    const s = [0, w];
    const wzEsr = 1 / Math.max(p.esr * p.C, 1e-12);
    const numEsr = [1, w / wzEsr];

    if (ctrl === 'pcm') {
      // Peak Current Mode (1st-order dominant load pole + ESR zero + RHP zero for Boost + sampling double pole at fsw/2)
      const wpLoad = (topo === 'buck' ? 1 : 2) / (p.Rload * p.C);
      const wnSamp = Math.PI * p.fsw; // fsw/2 sampling double pole
      const Qsamp = 0.7; // with proper slope compensation
      let num = [p.G0, 0];
      num = cMul(num, numEsr);
      if (topo === 'boost') {
        num = cMul(num, [1, -w / p.wRhp]);
      }
      const den1 = [1, w / wpLoad];
      const denSamp = [1 - (w / wnSamp) * (w / wnSamp), (w / wnSamp) / Qsamp];
      return cDiv(num, cMul(den1, denSamp));
    } else {
      // Voltage Mode (2nd-order LC resonant plant + ESR zero + RHP zero for Boost)
      const ratio = w / p.w0;
      const den = [1 - ratio * ratio, ratio / p.Q];
      let num = [p.G0, 0];
      num = cMul(num, numEsr);
      if (topo === 'boost') {
        num = cMul(num, [1, -w / p.wRhp]);
      }
      return cDiv(num, den);
    }
  }

  function evalComp(w, p, kGain) {
    const s = [0, w];
    if (ctrl === 'pcm') {
      // Type-II: (k / s) * (1 + s/wz1) / (1 + s/wp1)
      const wz1 = p.wc / 4.0;
      const wp1 = Math.min(p.wzEsr, Math.PI * p.fsw * 0.7);
      const num = cMul([kGain, 0], [1, w / wz1]);
      const den = cMul(s, [1, w / Math.max(wp1, p.wc * 3)]);
      return cDiv(num, den);
    } else {
      // Type-III: (k / s) * (1 + s/wz1)(1 + s/wz2) / [(1 + s/wp1)(1 + s/wp2)]
      const wz1 = p.w0 * 0.75;
      const wz2 = p.w0 * 0.95;
      const wp1 = Math.max(p.wzEsr, p.wc * 3.5);
      const wp2 = Math.PI * p.fsw; // fsw/2
      let num = [kGain, 0];
      num = cMul(num, [1, w / wz1]);
      num = cMul(num, [1, w / wz2]);
      let den = cMul(s, [1, w / wp1]);
      den = cMul(den, [1, w / wp2]);
      return cDiv(num, den);
    }
  }

  function update() {
    const Vin = Math.max(0.5, parseFloat(els.vin.value) || 12);
    const Vout = Math.max(0.5, parseFloat(els.vout.value) || 3.3);
    const Iout = Math.max(0.05, parseFloat(els.iout.value) || 3.0);
    const fsw = Math.max(50, parseFloat(els.fsw.value) || 500) * 1e3; // Hz
    const L = Math.max(0.2, parseFloat(els.L.value) || 4.7) * 1e-6; // H
    const C = Math.max(1, parseFloat(els.C.value) || 47) * 1e-6; // F
    const esr = Math.max(0.5, parseFloat(els.esr.value) || 10) * 1e-3; // Ohm
    const rdson = Math.max(1, parseFloat(els.rdson.value) || 25) * 1e-3; // Ohm
    const dcr = Math.max(1, parseFloat(els.dcr.value) || 20) * 1e-3; // Ohm
    const fc = Math.max(1, parseFloat(els.fc.value) || 50) * 1e3; // Hz

    const warnBox = document.getElementById('dc-warn');
    let warnings = [];

    // Check valid Vin/Vout for topology
    let D = 0.5;
    if (topo === 'buck') {
      if (Vout >= Vin * 0.95) {
        warnings.push('Buck 要求 V_in > V_out（当前 V_out 过高，已按 D=0.95 限幅） / Buck requires V_in > V_out.');
        D = 0.95;
      } else {
        D = Vout / Vin;
      }
    } else {
      if (Vout <= Vin * 1.05) {
        warnings.push('Boost 要求 V_out > V_in（当前 V_out 过低，已按 D=0.10 限幅） / Boost requires V_out > V_in.');
        D = 0.10;
      } else {
        D = Math.min(0.90, 1 - Vin / Vout);
      }
    }

    const Dp = 1 - D;
    const Rload = Vout / Iout;
    const Pout = Vout * Iout;

    // Inductor current & ripple
    const IL_avg = topo === 'buck' ? Iout : Iout / Dp;
    const dIL = topo === 'buck'
      ? (Vout * Dp) / (L * fsw)
      : (Vin * D) / (L * fsw);
    const rippleRatio = (dIL / IL_avg) * 100;
    const IL_pk = IL_avg + dIL / 2;
    const Icrit = topo === 'buck' ? dIL / 2 : (dIL / 2) * Dp;
    const isCCM = Iout >= Icrit;

    // Output voltage ripple (capacitive + ESR)
    let dV_cap = 0, dV_esr = 0;
    if (topo === 'buck') {
      dV_cap = dIL / (8 * C * fsw);
      dV_esr = dIL * esr;
    } else {
      dV_cap = (Iout * D) / (C * fsw);
      dV_esr = IL_pk * esr;
    }
    const dV_tot = Math.hypot(dV_cap, dV_esr); // quadrature / RMS-like combined estimate (upper bound dV_cap + dV_esr)

    // Power losses & efficiency (with Auto PWM/PFM light-load frequency scaling)
    const inPFM = (lightMode === 'auto') && (!isCCM);
    const fswEff = inPFM ? Math.max(fsw * (Iout / Math.max(Icrit, 1e-6)), 5e3) : fsw;
    const IL_rms = inPFM
      ? Math.sqrt(IL_avg * (dIL * 0.65)) // triangular burst pulses with ZCD
      : Math.sqrt(IL_avg * IL_avg + (dIL * dIL) / 12);
    const P_cond = IL_rms * IL_rms * rdson;
    const P_dcr = IL_rms * IL_rms * dcr;
    const t_sw = 12e-9;
    const Vsw = topo === 'buck' ? Vin : Vout;
    const P_sw = 0.5 * Vsw * Math.max(IL_avg, inPFM ? dIL * 0.25 : IL_avg) * t_sw * fswEff;
    const Qg_tot = 18e-9;
    const Vdrv = 5.0;
    const P_gate = Qg_tot * Vdrv * fswEff;
    const Iq = inPFM ? 0.00015 : 0.002; // 150 uA sleep Iq in PFM vs 2 mA in FPWM
    const P_q = Vin * Iq;
    const P_loss = P_cond + P_dcr + P_sw + P_gate + P_q;
    const eff = (Pout / (Pout + P_loss)) * 100;
    // PFM adds modest hysteretic ripple at light load
    const dV_pfm = inPFM ? 0.025 : 0; // ~25 mV PFM hysteretic ripple
    const dV_display = inPFM ? Math.max(dV_tot, dV_pfm) : dV_tot;

    // Small-signal plant poles & zeros
    const Le = topo === 'buck' ? L : L / (Dp * Dp);
    const w0 = 1 / Math.sqrt(Le * C);
    const f0 = w0 / (2 * Math.PI);
    const wzEsr = 1 / (esr * C);
    const fEsr = wzEsr / (2 * Math.PI);
    const wRhp = topo === 'boost' ? (Rload * Dp * Dp) / L : Infinity;
    const fRhp = topo === 'boost' ? wRhp / (2 * Math.PI) : Infinity;

    // Effective damping Q of LC tank
    const Rseries = dcr + rdson;
    const Q = 1 / (Rseries * Math.sqrt(C / Le) + (1 / Rload) * Math.sqrt(Le / C));
    const G0 = topo === 'buck' ? Vin : Vout / Dp;
    const wc = 2 * Math.PI * fc;

    const plantParams = { G0, w0, Q, esr, C, wRhp, Rload, fsw, wc, wzEsr };

    // Normalize compensator gain kGain so |T(j*wc)| = 1 (0 dB crossover at fc)
    const Gp_wc = evalPlant(wc, plantParams);
    const Gc_unit = evalComp(wc, plantParams, 1.0);
    const T_unit = cMag(cMul(Gp_wc, Gc_unit));
    const kGain = 1.0 / Math.max(T_unit, 1e-18);

    // Exact phase margin at fc
    const T_wc = cMul(Gp_wc, evalComp(wc, plantParams, kGain));
    let phaseWc = cArgDeg(T_wc);
    // Unwrap phase near -180 to +180 -> bring into (-360, 0]
    if (phaseWc > 0) phaseWc -= 360;
    const PM = 180 + phaseWc;

    // Sweep high frequencies above fc to find phase crossover (-180 deg) for Gain Margin
    let GM = 25;
    let prevPhase = phaseWc;
    for (let i = 1; i <= 120; i++) {
      const fTest = fc * Math.pow(fsw / Math.max(fc, 1e3), i / 120);
      if (fTest > fsw * 1.5) break;
      const wTest = 2 * Math.PI * fTest;
      const Tt = cMul(evalPlant(wTest, plantParams), evalComp(wTest, plantParams, kGain));
      let ph = cArgDeg(Tt);
      if (ph > 0) ph -= 360;
      if (prevPhase > -180 && ph <= -180) {
        GM = -20 * Math.log10(Math.max(cMag(Tt), 1e-6));
        break;
      }
      prevPhase = ph;
    }

    // Engineering warnings
    if (fc > fsw / 10) {
      warnings.push(`穿越频率 f_c (${(fc/1e3).toFixed(0)} kHz) > f_sw/10 (${(fsw/1e4).toFixed(0)} kHz)，易受开关采样相移影响 / f_c exceeds f_sw/10.`);
    }
    if (topo === 'boost' && fc > fRhp / 3) {
      warnings.push(`Boost 穿越频率 f_c (${(fc/1e3).toFixed(1)} kHz) > f_RHP/3 (${(fRhp/3e3).toFixed(1)} kHz)，RHP 零点将严重吞噬相位裕度！/ f_c exceeds f_RHP/3.`);
    }
    if (PM < 45) {
      warnings.push(`当前相位裕度 PM = ${PM.toFixed(1)}° < 45°，存在振铃或振荡风险，建议降低 f_c 或增大电感/调整补偿 / Low PM (< 45°).`);
    }
    if (!isCCM) {
      warnings.push(`当前负载进入 DCM（断续模式，I_crit = ${Icrit.toFixed(2)} A），小信号模型退化为一阶 / Operating in DCM.`);
    }

    // Update KPI readouts
    document.getElementById('res-duty').textContent = (D * 100).toFixed(1) + '%';
    document.getElementById('res-mode').textContent = inPFM
      ? `PFM 省电 (f_eff ≈ ${(fswEff/1e3).toFixed(0)} kHz)`
      : (isCCM ? `PWM / CCM (I_crit = ${Icrit.toFixed(2)} A)` : `FPWM / DCM (I_crit = ${Icrit.toFixed(2)} A)`);
    document.getElementById('res-eff').textContent = eff.toFixed(2) + '%';
    document.getElementById('res-ploss').textContent = `P_loss = ${P_loss.toFixed(3)} W (P_out = ${Pout.toFixed(1)} W)`;
    document.getElementById('res-pm').textContent = PM.toFixed(1) + '°';
    document.getElementById('res-pm').style.color = PM >= 50 ? '#0f766e' : (PM >= 40 ? '#b45309' : '#dc2626');
    document.getElementById('res-gm').textContent = `GM ≈ ${Math.max(0, GM).toFixed(1)} dB · f_c = ${(fc/1e3).toFixed(0)} kHz`;
    document.getElementById('res-dil').textContent = `${dIL.toFixed(2)} A (${rippleRatio.toFixed(0)}%)`;
    document.getElementById('res-ilpk').textContent = `I_L,avg = ${IL_avg.toFixed(2)} A · I_pk = ${IL_pk.toFixed(2)} A`;
    document.getElementById('res-dv').textContent = (dV_display * 1e3).toFixed(1) + ' mV';
    document.getElementById('res-dvsub').textContent = inPFM
      ? `PFM 滞环纹波主导 (PWM Cap ${(dV_cap*1e3).toFixed(1)} mV)`
      : `Cap: ${(dV_cap*1e3).toFixed(1)} mV · ESR: ${(dV_esr*1e3).toFixed(1)} mV`;
    document.getElementById('res-f0').textContent = f0.toFixed(1) + ' kHz';
    document.getElementById('res-poles').textContent = topo === 'boost'
      ? `f_ESR = ${(fEsr/1e3).toFixed(0)} kHz · f_RHP = ${(fRhp/1e3).toFixed(1)} kHz`
      : `f_ESR = ${(fEsr/1e3).toFixed(0)} kHz · Q = ${Q.toFixed(2)}`;

    // Loss breakdown stacked bar
    const tot = Math.max(P_loss, 1e-6);
    const pct = v => ((v / tot) * 100).toFixed(1) + '%';
    document.getElementById('bar-cond').style.width = pct(P_cond);
    document.getElementById('bar-dcr').style.width = pct(P_dcr);
    document.getElementById('bar-sw').style.width = pct(P_sw);
    document.getElementById('bar-gate').style.width = pct(P_gate + P_q);
    document.getElementById('loss-legend').textContent =
      `MOS 导通 ${P_cond.toFixed(2)}W (${pct(P_cond)}) · 电感 DCR ${P_dcr.toFixed(2)}W (${pct(P_dcr)}) · 开关交叠 ${P_sw.toFixed(2)}W (${pct(P_sw)}) · 驱动+静态 ${(P_gate+P_q).toFixed(2)}W (${pct(P_gate+P_q)})`;

    if (warnings.length > 0) {
      warnBox.style.display = 'block';
      warnBox.innerHTML = '<strong>⚠ 工程提醒 / Engineering Alert:</strong><br>' + warnings.join('<br>');
    } else {
      warnBox.style.display = 'none';
    }
  }

  Object.values(els).forEach(el => {
    if (el) el.addEventListener('input', update);
  });
  update();
})();
