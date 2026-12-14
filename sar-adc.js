(function () {
  // Language switcher (default: 'en')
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

  // Interactive SAR ADC Noise Budget, ENOB & FoM Calculator
  const els = {
    bits: document.getElementById('sar-bits'),
    vref: document.getElementById('sar-vref'),
    fs: document.getElementById('sar-fs'),
    fin: document.getElementById('sar-fin'),
    ctot: document.getElementById('sar-ctot'),
    vcmp: document.getElementById('sar-vcmp'),
    tj: document.getElementById('sar-tj'),
    mis: document.getElementById('sar-mis'),
    pwr: document.getElementById('sar-pwr')
  };

  function update() {
    const N = Math.max(6, Math.min(18, parseFloat(els.bits.value) || 12));
    const Vref = Math.max(0.3, parseFloat(els.vref.value) || 1.2); // Differential Vfs = 2 * Vref
    const fs = Math.max(0.01, parseFloat(els.fs.value) || 50) * 1e6; // Hz
    const fin = Math.max(0.001, parseFloat(els.fin.value) || 20) * 1e6; // Hz
    const Ctot = Math.max(0.05, parseFloat(els.ctot.value) || 2.0) * 1e-12; // F (single-ended)
    const vcmp = Math.max(1, parseFloat(els.vcmp.value) || 150) * 1e-6; // Vrms
    const tj = Math.max(1, parseFloat(els.tj.value) || 200) * 1e-15; // s
    const misPct = Math.max(0.01, parseFloat(els.mis.value) || 0.1) / 100; // unit cap sigma
    const Ptot = Math.max(0.001, parseFloat(els.pwr.value) || 1.5) * 1e-3; // W

    const Vfs = 2 * Vref; // Differential peak-to-peak full scale [V]
    const LSB = Vfs / Math.pow(2, N); // [V]
    const Psig = (Vfs * Vfs) / 8; // Full-scale sine wave power = (Vfs/2)^2 / 2 [V^2]

    // 1. Quantization noise variance [V^2]
    const vn2_q = (LSB * LSB) / 12;
    // 2. Differential kT/C sampling thermal noise: 2 * kT / Ctot [V^2] at T = 300 K
    const kT = 1.380649e-23 * 300;
    const vn2_ktc = (2 * kT) / Ctot;
    // 3. Comparator input-referred noise variance [V^2]
    const vn2_cmp = vcmp * vcmp;
    // 4. Aperture clock jitter equivalent noise variance: Psig * (2*pi*fin*tj)^2 [V^2]
    const vn2_jit = Psig * Math.pow(2 * Math.PI * fin * tj, 2);

    const vn2_tot = vn2_q + vn2_ktc + vn2_cmp + vn2_jit;
    const vn_tot_uV = Math.sqrt(vn2_tot) * 1e6;

    const sqnr = 6.02 * N + 1.76;
    const snr = 10 * Math.log10(Psig / vn2_tot);
    const enob = (snr - 1.76) / 6.02;

    // Figures of Merit
    const fomW = (Ptot / (fs * Math.pow(2, enob))) * 1e15; // fJ / conv-step
    const fomS = snr + 10 * Math.log10((fs / 2) / Ptot); // dB (Nyquist BW = fs/2)

    // Mid-code INL mismatch sigma (binary weighted): sigma_INL_max ≈ 0.5 * sqrt(2^N) * sigma_u
    const sigmaINL = 0.5 * Math.sqrt(Math.pow(2, N)) * misPct;

    // Identify dominant noise bottleneck
    const shares = [
      { name: 'Quantization / 量化噪声', val: vn2_q },
      { name: 'kT/C Thermal / 采样热噪声', val: vn2_ktc },
      { name: 'Comparator / 比较器噪声', val: vn2_cmp },
      { name: 'Clock Jitter / 时钟抖动', val: vn2_jit }
    ];
    shares.sort((a, b) => b.val - a.val);
    const dom = shares[0];

    // Update readouts
    document.getElementById('sar-enob').textContent = enob.toFixed(2) + ' bits';
    document.getElementById('sar-snr').textContent = `SNR = ${snr.toFixed(1)} dB (Ideal ${sqnr.toFixed(1)} dB)`;
    document.getElementById('sar-lsb').textContent = (LSB * 1e6).toFixed(1) + ' μV';
    document.getElementById('sar-vntot').textContent = `Total V_n = ${vn_tot_uV.toFixed(1)} μVrms`;
    document.getElementById('sar-fomw').textContent = fomW.toFixed(1) + ' fJ/step';
    document.getElementById('sar-foms').textContent = `FoM_S = ${fomS.toFixed(1)} dB`;
    document.getElementById('sar-inl').textContent = sigmaINL.toFixed(2) + ' LSB';
    document.getElementById('sar-dom').textContent = `Dominant: ${dom.name}`;

    // Noise power stacked bar
    const pct = v => ((v / vn2_tot) * 100).toFixed(1) + '%';
    document.getElementById('nbar-q').style.width = pct(vn2_q);
    document.getElementById('nbar-ktc').style.width = pct(vn2_ktc);
    document.getElementById('nbar-cmp').style.width = pct(vn2_cmp);
    document.getElementById('nbar-jit').style.width = pct(vn2_jit);
    document.getElementById('noise-legend').textContent =
      `Quant ${(Math.sqrt(vn2_q)*1e6).toFixed(1)}μV (${pct(vn2_q)}) · kT/C ${(Math.sqrt(vn2_ktc)*1e6).toFixed(1)}μV (${pct(vn2_ktc)}) · Comp ${(vcmp*1e6).toFixed(0)}μV (${pct(vn2_cmp)}) · Jitter ${(Math.sqrt(vn2_jit)*1e6).toFixed(1)}μV (${pct(vn2_jit)})`;

    // Alerts
    const warnBox = document.getElementById('sar-warn');
    let warns = [];
    if (fin > fs / 2) {
      warns.push(`Input f_in (${(fin/1e6).toFixed(1)} MHz) > Nyquist f_s/2 (${(fs/2e6).toFixed(1)} MHz) — sub-sampling / aliasing regime.`);
    }
    if (vn2_jit / vn2_tot > 0.35) {
      warns.push(`Clock jitter dominates (${pct(vn2_jit)} of total noise power) at f_in = ${(fin/1e6).toFixed(1)} MHz! Reduce t_j,rms or lower f_in.`);
    }
    if (sigmaINL > 0.5) {
      warns.push(`Capacitor mismatch σ_INL = ${sigmaINL.toFixed(2)} LSB > 0.5 LSB — risk of linearity degradation or missing codes; consider larger C_u or calibration.`);
    }
    if (warns.length > 0) {
      warnBox.style.display = 'block';
      warnBox.innerHTML = '<strong>⚠ Engineering Alert / 工程提醒:</strong><br>' + warns.join('<br>');
    } else {
      warnBox.style.display = 'none';
    }
  }

  Object.values(els).forEach(el => {
    if (el) el.addEventListener('input', update);
  });
  update();
})();
