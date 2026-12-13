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
})();
