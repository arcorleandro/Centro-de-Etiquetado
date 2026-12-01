/**
 * Centro de Etiquetado Zebra Unificado - Arcor San Juan
 * Integra: Rótulo DoyPack, Etiquetas Olimpic, Etiquetas SIG Combibloc y Supabase Auth
 */

// ============================================================================
// 0. CONFIGURACIÓN SUPABASE AUTH
// ============================================================================
const SUPABASE_URL = 'https://avsarvkkicvdxtuamubi.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF2c2FydmtraWN2ZHh0dWFtdWJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMDg4MDUsImV4cCI6MjExMTY4NDgwNX0.wuL3eKVBb75t05AYh3_fY91OjXZIjfkfb44BVM3zqUk';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let appInitialized = false;

// ============================================================================
// 1. ESTADO GLOBAL Y UTILIDADES COMPARTIDAS DE IMPRESIÓN ZEBRA
// ============================================================================
let activeModule = 'rotulo'; // 'rotulo' | 'olimpic' | 'sig'
let activeTab = 'visual';    // 'visual' | 'code'
let rotuloRenderEngine = 'vector'; // 'vector' | 'labelary'
let labelaryDebounce = null;
let labelaryObjectUrl = null;
let deferredInstallPrompt = null;

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');

  const styles = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    warning: 'bg-amber-500 text-white',
    info: 'bg-brand-600 text-white'
  };

  const icons = {
    success: 'fa-circle-check',
    error: 'fa-circle-exclamation',
    warning: 'fa-triangle-exclamation',
    info: 'fa-circle-info'
  };

  toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg font-medium text-xs transform transition-all duration-300 translate-y-2 opacity-0 ${styles[type] || styles.info}`;
  toast.innerHTML = `<i class="fa-solid ${icons[type]} text-sm"></i><span>${message}</span>`;

  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3800);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getSelectedPrinter() {
  const sel = document.getElementById('globalPrinterSelect');
  const ip = sel.value;
  const name = sel.options[sel.selectedIndex]?.text || ip;
  return { ip, name };
}

async function checkGlobalPrinterStatus() {
  const { ip } = getSelectedPrinter();
  const badge = document.getElementById('global-printer-badge');
  const dot = document.getElementById('global-printer-dot');
  const text = document.getElementById('global-printer-text');

  text.textContent = 'Verificando...';
  badge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200';
  dot.className = 'w-1.5 h-1.5 mr-1 bg-amber-500 rounded-full animate-pulse';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);

  try {
    await fetch(`http://${ip}/`, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    text.textContent = 'Disponible';
    badge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200';
    dot.className = 'w-1.5 h-1.5 mr-1 bg-emerald-500 rounded-full';
    return true;
  } catch {
    clearTimeout(timeoutId);
    text.textContent = 'Desconectada';
    badge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200';
    dot.className = 'w-1.5 h-1.5 mr-1 bg-rose-500 rounded-full';
    return false;
  }
}

async function printZplToZebra(zplPayloads, triggerBtn = null, defaultBtnHtml = '') {
  const payloads = Array.isArray(zplPayloads) ? zplPayloads : [zplPayloads];
  if (!payloads.length || !payloads[0].trim()) return;

  const { ip, name } = getSelectedPrinter();
  const total = payloads.length;

  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  if (total > 1) {
    showToast(`Iniciando impresión de ${total} etiquetas en ${name}...`, 'info');
  }

  try {
    for (let i = 0; i < total; i++) {
      if (triggerBtn) {
        triggerBtn.innerHTML = total > 1
          ? `<i class="fa-solid fa-spinner fa-spin"></i> IMPRIMIENDO ${i + 1} DE ${total}...`
          : `<i class="fa-solid fa-spinner fa-spin"></i> ENVIANDO A ZEBRA...`;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);

      await fetch(`http://${ip}/pstprnt`, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: payloads[i],
        signal: controller.signal
      });

      clearTimeout(timer);

      if (i < total - 1) {
        await sleep(180);
      }
    }

    showToast(
      total > 1
        ? `¡${total} etiquetas enviadas correctamente a ${name}!`
        : `¡Etiqueta enviada correctamente a ${name}!`,
      'success'
    );
  } catch (err) {
    console.error('Error de impresión Zebra:', err);
    showToast(`Error de conexión con ${name} (${ip}). Verifique red o impresora.`, 'error');
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.classList.remove('opacity-60', 'cursor-not-allowed');
      triggerBtn.innerHTML = defaultBtnHtml;
    }
  }
}

// ============================================================================
// 2. MÓDULO 1: RÓTULO DOYPACK
// ============================================================================
const ROTULO_PRODUCTS = [
  { id: "1", head: "COD. 1013001 - SALSA BOLOGNESA ARCOR", head2: "24x340g", code: "17 793360 130011", logo: "LOGO_1" },
  { id: "2", head: "COD. 1013313 SALSA POMAROLA ARCOR", head2: "24x340g", code: "17 790580 133136", logo: "LOGO_1" },
  { id: "3", head: "COD. 1013315 SALSA PIZZA ARCOR", head2: "24x340g", code: "17 790580 133150", logo: "LOGO_1" },
  { id: "4", head: "COD. 1013318 SALSA FILETTO ARCOR", head2: "24x340g", code: "17 790580 133181", logo: "LOGO_1" },
  { id: "5", head: "COD. 1013449 SALSA PORTUGUESA ARCOR", head2: "24x340g", code: "17 790580 134492", logo: "LOGO_1" },
  { id: "6", head: "COD. 1013450 SALSA ITALIANA ARCOR", head2: "24x340g", code: "17 790580 133754", logo: "LOGO_1" },
  { id: "7", head: "COD. 1013451 SALSA TUCO ARCOR", head2: "24x340g", code: "17 790580 134515", logo: "LOGO_1" },
  { id: "8", head: "COD. 5040840 - SALSA PIZZA ARCOR", head2: "24x200g", code: "17 790580 408340", logo: "LOGO_1" },
  { id: "9", head: "COD. 5042398 - SALSA POMAROLA ARCOR", head2: "24x340g", code: "17 790580 423985", logo: "LOGO_1" },
  { id: "10", head: "COD. 1013445 SALSA POMAROLA NOEL", head2: "24x340g", code: "17 790580 134454", logo: "LOGO_2" },
  { id: "11", head: "COD. 1013446 SALSA PIZZA NOEL", head2: "24x340g", code: "17 790580 134461", logo: "LOGO_2" },
  { id: "12", head: "COD. 1013447 SALSA FILETTO NOEL", head2: "24x340g", code: "17 790580 134478", logo: "LOGO_2" },
  { id: "13", head: "COD. 1013448 SALSA PORTUGUESA NOEL", head2: "24x340g", code: "17 790580 134485", logo: "LOGO_2" },
  { id: "14", head: "COD. 1010301 – KETCHUP LA CAMPAGNOLA", head2: "24x250g", code: "17 793360 103015", logo: "LOGO_3" },
  { id: "15", head: "COD. 1010302 – KETCHUP PICANTE LA CAMPAGNOLA", head2: "24x250g", code: "17 793360 103022", logo: "LOGO_3" },
  { id: "16", head: "COD. 1012347 – SALSA BARBACOA LA CAMPAGNOLA", head2: "24x250g", code: "17 793360 123471", logo: "LOGO_3" },
  { id: "17", head: "COD. 1013314 SALSA POMAROLA LA CAMPAGNOLA", head2: "24x340g", code: "17 790580 133143", logo: "LOGO_3" },
  { id: "18", head: "COD. 1013316 SALSA PIZZA LA CAMPAGNOLA", head2: "24x340g", code: "17 790580 133167", logo: "LOGO_3" },
  { id: "19", head: "COD. 1013317 SALSA FILETTO LA CAMPAGNOLA", head2: "24x340g", code: "17 790580 133174", logo: "LOGO_3" },
  { id: "20", head: "COD. 1013444 SALSA ITALIANA LA CAMPAGNOLA", head2: "24x340g", code: "17 790580 134447", logo: "LOGO_3" },
  { id: "21", head: "COD. 1015045 – KETCHUP AMERICANO", head2: "LA CAMPAGNOLA   24 x 250g", code: "17790580150454", logo: "LOGO_3" }
];

let rotuloQueue = [];
let rotuloUidCounter = 0;
let rotuloPreviewPage = 0;
let rotuloLabelPages = [];
let totalRotulosCount = 0;

function escapeZPL(str) {
  if (!str) return '';
  return String(str).replace(/\\/g, '\\\\').replace(/\^/g, '\\^').replace(/~/g, '\\~');
}

function getCleanBarcode(codeStr) {
  return String(codeStr || '').replace(/\s+/g, '');
}

function getRotuloZplFontConfig(headText) {
  if (headText && headText.length > 38) {
    return { h: 32, w: 24, x: 10, fb: 792 };
  }
  return { h: 40, w: 40, x: 30, fb: 752 };
}

function validateRotuloDate(dateStr) {
  if (!dateStr || dateStr.trim().length !== 10) return false;
  return /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[012])\/(19|20)\d\d$/.test(dateStr.trim());
}

function attachRotuloDateMask(inputEl, onUpdate) {
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === '/') e.preventDefault();
  });

  inputEl.addEventListener('input', (e) => {
    let val = e.target.value.replace(/\D/g, '').slice(0, 8);
    let formatted = '';
    if (val.length > 0) {
      formatted += val.substring(0, 2);
      if (val.length >= 2) {
        formatted += '/' + val.substring(2, 4);
        if (val.length >= 4) {
          formatted += '/' + val.substring(4, 8);
        }
      }
    }
    e.target.value = formatted;
    if (onUpdate) onUpdate(formatted);
  });
}

function addRotuloQueueItem(productId = "15", date = "", qty = 1) {
  rotuloUidCounter++;
  rotuloQueue.push({ uid: rotuloUidCounter, productId, date, qty });
  renderRotuloQueue();
  refreshActiveModuleOutput();
}

function removeRotuloQueueItem(uid) {
  if (rotuloQueue.length <= 1) {
    showToast('Debe haber al menos un producto en la cola de rótulos', 'warning');
    return;
  }
  rotuloQueue = rotuloQueue.filter(item => item.uid !== uid);
  renderRotuloQueue();
  refreshActiveModuleOutput();
}

function renderRotuloQueue() {
  const container = document.getElementById('rotulo-items-container');
  container.innerHTML = '';

  rotuloQueue.forEach((item, index) => {
    const card = document.createElement('div');
    card.dataset.uid = item.uid;
    card.className = 'rotulo-item-card p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-2.5';

    const optionsHtml = ROTULO_PRODUCTS.map(p =>
      `<option value="${p.id}" ${p.id === item.productId ? 'selected' : ''}>${p.head} (${p.head2})</option>`
    ).join('');

    card.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
          Producto ${index + 1}
        </span>
        ${rotuloQueue.length > 1 ? `
          <button type="button" class="btn-remove-rotulo text-xs text-slate-400 hover:text-rose-500 transition px-1" title="Eliminar producto">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        ` : ''}
      </div>

      <div>
        <select class="item-product-select w-full p-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none font-medium cursor-pointer">
          ${optionsHtml}
        </select>
      </div>

      <div class="grid grid-cols-12 gap-2.5">
        <div class="col-span-7">
          <label class="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
            <i class="fa-regular fa-calendar-check text-brand-500"></i> Fecha Vencimiento <span class="text-rose-500">*</span>
          </label>
          <input type="text" maxlength="10" placeholder="DD/MM/YYYY" value="${item.date}"
            class="item-date-input w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none tracking-wider" />
        </div>
        <div class="col-span-5">
          <label class="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
            <i class="fa-solid fa-hashtag text-emerald-500"></i> Cant. Rótulos
          </label>
          <input type="number" min="1" max="999" value="${item.qty}"
            class="item-qty-input w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none text-emerald-600 dark:text-emerald-400" />
        </div>
      </div>
    `;

    card.querySelector('.item-product-select').addEventListener('change', (e) => {
      item.productId = e.target.value;
      refreshActiveModuleOutput();
    });

    attachRotuloDateMask(card.querySelector('.item-date-input'), (newVal) => {
      item.date = newVal;
      refreshActiveModuleOutput();
    });

    const qtyEl = card.querySelector('.item-qty-input');
    qtyEl.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      item.qty = (!isNaN(val) && val >= 1) ? val : 1;
      refreshActiveModuleOutput();
    });

    qtyEl.addEventListener('blur', (e) => {
      const val = parseInt(e.target.value, 10);
      if (isNaN(val) || val < 1) {
        e.target.value = 1;
        item.qty = 1;
        refreshActiveModuleOutput();
      }
    });

    const removeBtn = card.querySelector('.btn-remove-rotulo');
    if (removeBtn) removeBtn.addEventListener('click', () => removeRotuloQueueItem(item.uid));

    container.appendChild(card);
  });
}

function buildRotuloPages() {
  const parsedItems = [];
  let total = 0;

  rotuloQueue.forEach(item => {
    const product = ROTULO_PRODUCTS.find(p => p.id === item.productId) || ROTULO_PRODUCTS[0];
    const date = (item.date || '').trim() || '--/--/----';
    const qty = Math.max(1, parseInt(item.qty, 10) || 1);
    parsedItems.push({ product, date, qty });
    total += qty;
  });

  const pages = [];
  if (total > 9) {
    parsedItems.forEach(({ product, date, qty }) => {
      const slots = Array.from({ length: qty }, () => ({ product, date }));
      for (let i = 0; i < slots.length; i += 3) pages.push(slots.slice(i, i + 3));
    });
  } else {
    const flat = [];
    parsedItems.forEach(({ product, date, qty }) => {
      for (let i = 0; i < qty; i++) flat.push({ product, date });
    });
    for (let i = 0; i < flat.length; i += 3) pages.push(flat.slice(i, i + 3));
  }

  return { total, pages };
}

function generateSingleRotuloPageZPL(slots) {
  const s1 = slots[0], s2 = slots[1], s3 = slots[2];
  const cfg1 = getRotuloZplFontConfig(s1.product.head);

  let zpl = `^XA
^PW812
^LL1218
^COMMENT ${s1.product.logo}^FS
^FO${cfg1.x},105^CI28^A0N,${cfg1.h},${cfg1.w}^FB${cfg1.fb},2,0,C,0^FD${escapeZPL(s1.product.head)}^FS
^FO30,150^A0N,32,32^FB752,1,0,C,0^FD${escapeZPL(s1.product.head2)}^FS
^BY6,3,130
^FO60,200^BB8,130,Y,N,N^FD${getCleanBarcode(s1.product.code)}^FS
^FO30,350^A0N,30,30^FB752,1,0,C,0^FD${s1.product.code}^FS
^FO30,380^A0N,36,36^FB692,1,0,R,0^FDL ${s1.date}^FS`;

  if (s2) {
    const cfg2 = getRotuloZplFontConfig(s2.product.head);
    zpl += `
^FO30,430^GB752,4,4^FS
^COMMENT ${s2.product.logo}^FS
^FO${cfg2.x},455^A0N,${cfg2.h},${cfg2.w}^FB${cfg2.fb},2,0,C,0^FD${escapeZPL(s2.product.head)}^FS
^FO30,500^A0N,32,32^FB752,1,0,C,0^FD${escapeZPL(s2.product.head2)}^FS
^BY6,3,130
^FO60,550^BB8,130,Y,N,N^FD${getCleanBarcode(s2.product.code)}^FS
^FO30,700^A0N,30,30^FB752,1,0,C,0^FD${s2.product.code}^FS
^FO30,730^A0N,36,36^FB692,1,0,R,0^FDL ${s2.date}^FS`;
  }

  if (s3) {
    const cfg3 = getRotuloZplFontConfig(s3.product.head);
    zpl += `
^FO30,780^GB752,4,4^FS
^COMMENT ${s3.product.logo}^FS
^FO${cfg3.x},805^A0N,${cfg3.h},${cfg3.w}^FB${cfg3.fb},2,0,C,0^FD${escapeZPL(s3.product.head)}^FS
^FO30,850^A0N,32,32^FB752,1,0,C,0^FD${escapeZPL(s3.product.head2)}^FS
^BY6,3,130
^FO60,900^BB8,130,Y,N,N^FD${getCleanBarcode(s3.product.code)}^FS
^FO30,1050^A0N,30,30^FB752,1,0,C,0^FD${s3.product.code}^FS
^FO30,1080^A0N,36,36^FB692,1,0,R,0^FDL ${s3.date}^FS`;
  }

  zpl += `\n^XZ`;
  return zpl;
}

function updateSimulatedRotuloVector() {
  if (!rotuloLabelPages.length) return;
  if (rotuloPreviewPage >= rotuloLabelPages.length) rotuloPreviewPage = rotuloLabelPages.length - 1;
  if (rotuloPreviewPage < 0) rotuloPreviewPage = 0;

  const slots = rotuloLabelPages[rotuloPreviewPage];
  document.getElementById('rotulo-page-indicator').textContent = `${rotuloPreviewPage + 1} / ${rotuloLabelPages.length}`;
  document.getElementById('btn-prev-rotulo-page').disabled = rotuloPreviewPage === 0;
  document.getElementById('btn-next-rotulo-page').disabled = rotuloPreviewPage >= rotuloLabelPages.length - 1;

  for (let i = 0; i < 3; i++) {
    const idx = i + 1;
    const slot = slots[i];
    const sec = document.getElementById(`sim-section-${idx}`);
    const div = idx > 1 ? document.getElementById(`sim-divider-${idx - 1}`) : null;

    if (slot) {
      if (sec) sec.classList.remove('invisible');
      if (div) div.classList.remove('invisible');

      const headEl = document.getElementById(`lbl-head-${idx}`);
      headEl.textContent = slot.product.head;
      headEl.className = slot.product.head.length > 38
        ? 'font-bold text-[9.5px] tracking-tight leading-tight text-black uppercase whitespace-nowrap overflow-hidden'
        : 'font-bold text-[10px] leading-tight text-black uppercase break-words max-h-6 overflow-hidden';

      document.getElementById(`lbl-head2-${idx}`).textContent = slot.product.head2;
      document.getElementById(`lbl-code-${idx}`).textContent = slot.product.code;
      document.getElementById(`lbl-lote-${idx}`).textContent = `L ${slot.date}`;

      const cleanCode = getCleanBarcode(slot.product.code);
      try {
        JsBarcode(`#barcode-svg-${idx}`, cleanCode, { format: 'ITF14', width: 1.8, height: 35, displayValue: false, margin: 0 });
      } catch {
        JsBarcode(`#barcode-svg-${idx}`, cleanCode, { format: 'CODE128', width: 1.5, height: 35, displayValue: false, margin: 0 });
      }
    } else {
      if (sec) sec.classList.add('invisible');
      if (div) div.classList.add('invisible');
    }
  }
}

function checkRotuloDatesValid() {
  for (let i = 0; i < rotuloQueue.length; i++) {
    if (!validateRotuloDate(rotuloQueue[i].date)) {
      showToast(`Ingrese una fecha válida (DD/MM/YYYY) para el Producto ${i + 1}`, 'error');
      return false;
    }
  }
  return true;
}

// ============================================================================
// 3. MÓDULO 2: ETIQUETAS OLIMPIC
// ============================================================================
function getOlimpicCustomerCode(productCode) {
  return ['50300407242', '50300709403', '50300708639'].includes(productCode) ? 'PAMPA BULK' : 'TAMBOR';
}

function calcOlimpicBestBefore(dateTimeStr) {
  const datePart = (dateTimeStr || '').trim().split(' ')[0];
  const parts = datePart.split('/');
  if (parts.length === 3 && !isNaN(parseInt(parts[2], 10))) {
    return `${parts[0]}/${parts[1]}/${parseInt(parts[2], 10) + 2}`;
  }
  return dateTimeStr;
}

function calcOlimpicYearAndDayCode(dateTimeStr) {
  try {
    const datePart = (dateTimeStr || '').trim().split(' ')[0];
    const parts = datePart.split('/');
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const year = parseInt(parts[2], 10);
      if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
        const yearCode = String(year).slice(-2);
        const startOfYear = new Date(year, 0, 1);
        const currentDate = new Date(year, month - 1, day);
        const dayCode = Math.floor((currentDate - startOfYear) / 86400000) + 1;
        return { yearCode, dayCode: String(dayCode) };
      }
    }
  } catch (e) {
    console.error(e);
  }
  return { yearCode: '26', dayCode: '81' };
}

function calcMod10(digitsStr) {
  let sum = 0, weight = 3;
  for (let i = digitsStr.length - 1; i >= 0; i--) {
    sum += parseInt(digitsStr.charAt(i), 10) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  const rem = sum % 10;
  return rem === 0 ? 0 : 10 - rem;
}

function calcOlimpicBarcode(dateTimeStr, productCodeStr, netWeightStr, bagNumberStr) {
  try {
    const dtParts = dateTimeStr.trim().split(' ');
    const dParts = dtParts[0] ? dtParts[0].split('/') : [];
    const yyMMdd = dParts.length === 3
      ? `${dParts[2].slice(-2)}${dParts[1].padStart(2, '0')}${dParts[0].padStart(2, '0')}`
      : '000000';

    const tParts = dtParts[1] ? dtParts[1].split(':') : [];
    const hhmm = tParts.length >= 2
      ? `${tParts[0].padStart(2, '0')}${tParts[1].padStart(2, '0')}`
      : '0000';

    const cleanProd = productCodeStr.trim();
    const last4 = cleanProd.length >= 4 ? cleanProd.slice(-4) : cleanProd.padStart(4, '0');
    const weight3 = netWeightStr.split('.')[0].trim().padStart(3, '0');

    const cleanBag = bagNumberStr.trim();
    const bagPrefix = cleanBag.charAt(0).toUpperCase() === 'B' ? '02' : '01';
    const bagNum = cleanBag.replace(/^[a-zA-Z]/, '');

    const displayBarcode = `${yyMMdd}${hhmm}${last4}${weight3}${bagPrefix}${bagNum}`;
    const padded25 = `0${displayBarcode}`;
    const checkDigit = calcMod10(padded25);
    return { fullBarcode: `${padded25}${checkDigit}`, displayBarcode };
  } catch {
    return { fullBarcode: '02603221601940224001169835', displayBarcode: '260322160194022400116983' };
  }
}

function generateOlimpicZPL() {
  const sel = document.getElementById('olimpicProductSelect');
  const opt = sel.options[sel.selectedIndex];
  const productCode = opt.value;
  const productName = opt.getAttribute('data-name');
  const dateTime = document.getElementById('olimpicDateTime').value;
  const bagNumber = document.getElementById('olimpicBagNumber').value.toUpperCase();
  const netWeight = document.getElementById('olimpicNetWeight').value;

  const customerCode = getOlimpicCustomerCode(productCode);
  const bestBefore = calcOlimpicBestBefore(dateTime);
  const { yearCode, dayCode } = calcOlimpicYearAndDayCode(dateTime);
  const { fullBarcode, displayBarcode } = calcOlimpicBarcode(dateTime, productCode, netWeight, bagNumber);

  return `^XA
^PW800
^LL1200
^CI28
^FO728,50^A0R,42,42^FDARCOR S.A.I.C.^FS
^FO690,50^A0R,30,28^FDAgustin Gomez 1189^FS
^FO655,50^A0R,30,28^FD5425 Villa Krause - Argentina^FS
^FO645,50^GB3,1100,3^FS
^FO615,50^A0R,20,18^FDProduct code^FS
^FO550,50^A0R,60,55^FD${productCode}^FS
^FO613,1080^A0R,22,20^FDCS^FS
^FO560,1085^A0R,45,40^FD+^FS
^FO545,50^GB3,1100,3^FS
^FO523,50^A0R,20,18^FDProduct Name^FS
^FO473,50^A0R,45,60^FD${productName}^FS
^FO515,833^A0R,26,24^FDRNE 18002012^FS
^FO491,833^A0R,26,24^FDRNPA 18012537^FS
^FO465,50^GB3,1100,3^FS
^FO435,50^A0R,25,18^FDDate Time^FS
^FO393,50^A0R,38,42^FD${dateTime}^FS
^FO390,50^GB3,440,3^FS
^FO430,680^A0R,20,18^FDHead / Bag number^FS
^FO255,680^A0R,150,150^FD${bagNumber}^FS
^FO362,50^A0R,18,16^FDYear code / Day code^FS
^FO328,50^A0R,30,28^FD${yearCode} / ${dayCode}^FS
^FO302,50^A0R,18,16^FDTare Kg^FS
^FO268,50^A0R,30,28^FD0^FS
^FO360,285^A0R,20,18^FDNet weight Kg^FS
^FO265,300^A0R,90,90^FD${netWeight}^FS
^FO260,50^GB3,1100,3^FS
^FO232,50^A0R,18,16^FDBest before end^FS
^FO200,50^A0R,28,26^FD${bestBefore}^FS
^FO232,350^A0R,18,16^FDCustomer code^FS
^FO200,350^A0R,28,26^FD${customerCode}^FS
^FO232,680^A0R,18,16^FDPlant^FS
^FO200,680^A0R,28,26^FDARCOR SAN JUAN^FS
^FO190,50^GB3,1100,3^FS
^FO152,370^FB540,1,0,C^A@R,24,24,E:TT0003M_.TTF^FD${displayBarcode}^FS
^FO20,158^BY3,3,100
^BCR,125,N,N,N
^FD${fullBarcode}^FS
^XZ`;
}

// ============================================================================
// 4. MÓDULO 3: ETIQUETAS SIG COMBIBLOC
// ============================================================================
const SIG_CATALOG = [
  { id: "pure_arcor_520", uiLabel: "Pure Arcor x520gr MI", zplDescription: "PC050500 ARCOR Pur# de Tomate 520g", ean: "04099903212906", customerMaterialNumber: "60101051529" },
  { id: "pure_lc_520", uiLabel: "Pure La Campagnola x520gr MI", zplDescription: "PC050500 LACAMPAGNOLA Pur#Tomate 530", ean: "04099903096384", customerMaterialNumber: "60101044076" },
  { id: "pure_salsati_520", uiLabel: "Puré de tomate Salsati 520g", zplDescription: "PC050500 SALSATI Pur# de Tomate 520g", ean: "04099903203331", customerMaterialNumber: "60101051289" },
  { id: "pure_arcor_exp_520", uiLabel: "Puré de tomate Arcor EXPO", zplDescription: "PC050500 ARCOR Pur# de Tomate Exp 520g", ean: "04099903205045", customerMaterialNumber: "60101051286" },
  { id: "pure_noel_520", uiLabel: "Puré de tomate Noel MI 520g", zplDescription: "PC050500 NOEL Pur# de Tomate 520g", ean: "04099903205052", customerMaterialNumber: "60101051287" },
  { id: "pulpa_arcor_520", uiLabel: "Pulpa de tomate Arcor MI 520g", zplDescription: "PC050500 ARCOR Pulpa de Tomate 520g", ean: "04099903064796", customerMaterialNumber: "60101036301" },
  { id: "pure_passata_520", uiLabel: "Pure LC Passata expo", zplDescription: "PC050500 LA CAMPAGNOLA PassataCAR 520", ean: "04099903295114", customerMaterialNumber: "60101053449" }
];

const SIG_FIXED = {
  logoZpl: `^FO460,61^GE122,72,5^FS\n^FO489,79^A0N,50,46^FDSIG^FS\n^FO590,79^A0N,50,46^FDCombibloc^FS`,
  countryOfOrigin: "Brazil",
  quantityFormatted: "38.720",
  quantityAi37: "038720",
  boxPerPallet: "121",
  sleevesPerBox: "320",
  boxLast: "0",
  ssccPrefix9: "340464233"
};

const SIG_DEFAULTS = {
  productId: SIG_CATALOG[0].id,
  material: "762217200",
  dateOfProduction: "15.08.2026",
  productionOrder: "24412830",
  boxFirst: "2357",
  techInfoCode: "10030/1",
  palletNo: "0341261218"
};

function sigFormatDateAutoDots(raw) {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

function sigNormalizeDateOnBlur(raw) {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 8);
  if (!digits) return SIG_DEFAULTS.dateOfProduction;
  const d = digits.slice(0, 2).padStart(2, "0");
  const m = digits.slice(2, 4).padStart(2, "0");
  let y = digits.slice(4, 8);
  if (!y.length) y = "2026";
  else if (y.length <= 2) y = `20${y.padStart(2, "0")}`;
  else y = y.padStart(4, "0");
  return `${d}.${m}.${y}`;
}

function sigFormatTechCode(raw) {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 6);
  return digits.length <= 5 ? digits : `${digits.slice(0, 5)}/${digits.slice(5)}`;
}

function sigNormalizeTechCodeOnBlur(raw) {
  const str = String(raw || "").trim();
  if (!str) return SIG_DEFAULTS.techInfoCode;
  if (str.includes("/")) {
    const [l, r] = str.split("/");
    return `${(l || "").replace(/\D/g, "").slice(0, 5).padStart(5, "0")}/${((r || "").replace(/\D/g, "").slice(0, 1) || "0")}`;
  }
  const digits = str.replace(/\D/g, "").slice(0, 6);
  return digits.length <= 5 ? `${digits.padStart(5, "0")}/0` : `${digits.slice(0, 5)}/${digits.slice(5, 6)}`;
}

function sigPadNumericLeft(raw, targetLen) {
  return String(raw || "").replace(/\D/g, "").slice(0, targetLen).padStart(targetLen, "0");
}

function sigBuildSSCC(palletNoRaw) {
  const serial8 = (palletNoRaw || "").replace(/\D/g, "").padStart(8, "0").slice(-8);
  const base17 = SIG_FIXED.ssccPrefix9 + serial8;
  return base17 + String(calcMod10(base17));
}

function generateSigZPL() {
  const sel = document.getElementById('sigProductSelect');
  const product = SIG_CATALOG.find(p => p.id === sel.value) || SIG_CATALOG[0];
  document.getElementById('sigCustomerMaterial').value = product.customerMaterialNumber;

  const material = sigPadNumericLeft(document.getElementById('sigMaterial').value, 9);
  const dateOfProd = document.getElementById('sigDateOfProduction').value.trim().replace(/\//g, ".");
  const prodOrder = sigPadNumericLeft(document.getElementById('sigProductionOrder').value, 8);
  const boxFirst = sigPadNumericLeft(document.getElementById('sigBoxFirst').value, 4);
  const techCode = sigNormalizeTechCodeOnBlur(document.getElementById('sigTechInfoCode').value);
  const palletNo = sigPadNumericLeft(document.getElementById('sigPalletNo').value, 10);

  const sscc = sigBuildSSCC(palletNo);
  const barcode1Human = `(02)${product.ean}(37)${SIG_FIXED.quantityAi37}(241)${product.customerMaterialNumber}`;
  const barcode1Payload = `>802${product.ean}37${SIG_FIXED.quantityAi37}241${product.customerMaterialNumber}`;
  const barcode2Human = `(00)${sscc}`;
  const barcode2Payload = `>800${sscc}`;

  return `^XA
^CI28
^PW812
^LL1218
^LH0,0

${SIG_FIXED.logoZpl}

^FO20,128^A0N,27,25^FDSender:^FS
^FO20,162^A0N,28,27^FDSIG Combibloc do Brasil Ltda.^FS
^FO20,191^A0N,27,25^FDRodovia BR277; KM 120,4;^FS
^FO20,215^A0N,27,25^FD83605-420 Campo Largo^FS

^FO370,128^A0N,27,25^FDCustomer:^FS
^FO370,162^A0N,28,27^FDARCOR S.A.I.C.^FS
^FO370,191^A0N,27,25^FDAv. Fulvio S. Pagani Nro.^FS
^FO370,215^A0N,27,25^FD2434 C#rdoba^FS

^FO15,246^GB780,4,4^FS

^FO20,264^A0N,27,25^FDSSCC:^FS
^FO20,298^A0N,48,43^FD${sscc}^FS

^FO435,264^A0N,27,25^FDCountry of origin:^FS
^FO435,300^A0N,44,40^FD${SIG_FIXED.countryOfOrigin}^FS

^FO20,350^A0N,24,23^FDEAN:^FS
^FO20,382^A0N,42,38^FD${product.ean}^FS

^FO350,350^A0N,24,23^FDMaterial:^FS
^FO350,382^A0N,42,38^FD${material}^FS

^FO610,350^A0N,24,23^FDBox/Pallet:^FS
^FO610,382^A0N,42,38^FD${SIG_FIXED.boxPerPallet}^FS

^FO20,432^A0N,24,23^FDDate of Production:^FS
^FO20,464^A0N,42,38^FD${dateOfProd}^FS

^FO350,432^A0N,24,23^FDQuantity:^FS
^FO350,464^A0N,42,38^FD${SIG_FIXED.quantityFormatted}^FS

^FO610,432^A0N,24,23^FDSleeves/Box:^FS
^FO610,464^A0N,42,38^FD${SIG_FIXED.sleevesPerBox}^FS

^FO20,514^A0N,24,23^FDCustomer material number:^FS
^FO20,546^A0N,42,38^FD${product.customerMaterialNumber}^FS

^FO350,514^A0N,24,23^FDProduction order:^FS
^FO350,546^A0N,42,38^FD${prodOrder}^FS

^FO610,514^A0N,24,23^FDBox (first):^FS
^FO610,546^A0N,42,38^FD${boxFirst}^FS

^FO20,596^A0N,24,23^FDTechnical information code:^FS
^FO20,628^A0N,42,38^FD${techCode}^FS

^FO350,596^A0N,24,23^FDPallet no:^FS
^FO350,628^A0N,42,38^FD${palletNo}^FS

^FO610,596^A0N,24,23^FDBox (last):^FS
^FO610,628^A0N,42,38^FD${SIG_FIXED.boxLast}^FS

^FO20,678^A0N,24,23^FDProduct description:^FS
^FO20,712^A0N,39,34^FD${product.zplDescription}^FS

^FO15,752^GB780,4,4^FS

^FO20,761^BY1,2,175^BCN,175,N,N,N,N^FD${barcode1Payload}^FS
^FO20,946^A0N,28,24^FD${barcode1Human}^FS

^FO25,988^BY2,2,152^BCN,152,N,N,N,N^FD${barcode2Payload}^FS
^FO25,1150^A0N,53,44^FD${barcode2Human}^FS

^XZ`;
}

// ============================================================================
// 5. MOTOR UNIFICADO DE PREVISUALIZACIÓN Y CÓDIGO ZPL
// ============================================================================
function getCurrentModuleZPL() {
  if (activeModule === 'rotulo') {
    const { total, pages } = buildRotuloPages();
    rotuloLabelPages = pages;
    totalRotulosCount = total;

    document.getElementById('total-rotulos-badge').textContent = `${total} Rótulo${total !== 1 ? 's' : ''}`;
    document.getElementById('rotulo-label-count-badge').textContent = `${pages.length} etiqueta${pages.length !== 1 ? 's' : ''}`;

    const fullZpl = pages.map(p => generateSingleRotuloPageZPL(p)).join('\n');
    const previewZpl = pages[rotuloPreviewPage] ? generateSingleRotuloPageZPL(pages[rotuloPreviewPage]) : fullZpl;
    return { fullZpl, previewZpl };
  }

  if (activeModule === 'olimpic') {
    const zpl = generateOlimpicZPL();
    return { fullZpl: zpl, previewZpl: zpl };
  }

  const zpl = generateSigZPL();
  return { fullZpl: zpl, previewZpl: zpl };
}

function renderLabelaryImage(zplString) {
  const loadingEl = document.getElementById('labelary-loading');
  const imgEl = document.getElementById('labelary-img');
  const errEl = document.getElementById('labelary-error');

  loadingEl.classList.remove('hidden');
  errEl.classList.add('hidden');
  imgEl.style.opacity = '0.45';

  fetch('https://api.labelary.com/v1/printers/8dpmm/labels/4x6/0/', {
    method: 'POST',
    headers: {
      'Accept': 'image/png',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: zplString
  })
    .then(res => {
      if (!res.ok) throw new Error('Error Labelary');
      return res.blob();
    })
    .then(blob => {
      if (labelaryObjectUrl) URL.revokeObjectURL(labelaryObjectUrl);
      labelaryObjectUrl = URL.createObjectURL(blob);
      imgEl.src = labelaryObjectUrl;
      imgEl.style.opacity = '1';
      imgEl.classList.remove('hidden');
      loadingEl.classList.add('hidden');
    })
    .catch(() => {
      loadingEl.classList.add('hidden');
      imgEl.classList.add('hidden');
      errEl.classList.remove('hidden');
    });
}

function refreshActiveModuleOutput(immediateLabelary = false) {
  const { fullZpl, previewZpl } = getCurrentModuleZPL();

  const zplBox = document.getElementById('zpl-output');
  zplBox.value = fullZpl;
  document.getElementById('zpl-char-count').textContent = `${fullZpl.length} caracteres`;

  const rotuloControls = document.getElementById('rotulo-preview-controls');
  const simRotulo = document.getElementById('simulated-rotulo-label');
  const labelaryCont = document.getElementById('labelary-container');

  if (activeModule === 'rotulo') {
    rotuloControls.classList.remove('hidden');
    updateSimulatedRotuloVector();

    if (rotuloRenderEngine === 'vector') {
      simRotulo.classList.remove('hidden');
      labelaryCont.classList.add('hidden');
      labelaryCont.classList.remove('flex');
      return;
    }
  } else {
    rotuloControls.classList.add('hidden');
  }

  simRotulo.classList.add('hidden');
  labelaryCont.classList.remove('hidden');
  labelaryCont.classList.add('flex');

  clearTimeout(labelaryDebounce);
  if (immediateLabelary) {
    renderLabelaryImage(previewZpl);
  } else {
    labelaryDebounce = setTimeout(() => renderLabelaryImage(previewZpl), 450);
  }
}

// ============================================================================
// 6. INICIALIZACIÓN Y EVENTOS DEL DOM
// ============================================================================
function startAppOnce() {
  if (appInitialized) return;
  appInitialized = true;

  const sigSelect = document.getElementById('sigProductSelect');
  if (sigSelect && sigSelect.options.length === 0) {
    SIG_CATALOG.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.uiLabel;
      sigSelect.appendChild(opt);
    });
  }

  addRotuloQueueItem("15", "", 1);
  checkGlobalPrinterStatus();
}

function setAuthenticatedState(session) {
  const authGate = document.getElementById('auth-gate');
  const appShell = document.getElementById('app-shell');

  if (session) {
    authGate.classList.add('hidden');
    appShell.classList.remove('hidden');
    appShell.classList.add('flex');
    startAppOnce();
  } else {
    appShell.classList.add('hidden');
    appShell.classList.remove('flex');
    authGate.classList.remove('hidden');
  }
}

async function initAuthGate() {
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const btnSubmit = document.getElementById('btnLoginSubmit');
  const passInput = document.getElementById('loginPassword');
  const togglePass = document.getElementById('togglePasswordBtn');
  const logoutBtn = document.getElementById('btn-logout');

  togglePass.addEventListener('click', () => {
    const isPass = passInput.type === 'password';
    passInput.type = isPass ? 'text' : 'password';
    togglePass.innerHTML = isPass
      ? '<i class="fa-regular fa-eye-slash"></i>'
      : '<i class="fa-regular fa-eye"></i>';
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.classList.add('hidden');
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> VALIDANDO...';

    const email = document.getElementById('loginEmail').value.trim();
    const password = passInput.value;

    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

    btnSubmit.disabled = false;
    btnSubmit.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> INGRESAR';

    if (error) {
      loginError.textContent = 'Usuario o contraseña incorrectos.';
      loginError.classList.remove('hidden');
      return;
    }

    document.getElementById('loginPassword').value = '';
    setAuthenticatedState(data.session);
    showToast('Sesión iniciada correctamente', 'success');
  });

  logoutBtn.addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    setAuthenticatedState(null);
    showToast('Sesión cerrada', 'info');
  });

  const { data: { session } } = await supabaseClient.auth.getSession();
  setAuthenticatedState(session);

  supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
    setAuthenticatedState(nextSession);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const moduleButtons = document.querySelectorAll('.module-tab-btn');
  const modulePanels = document.querySelectorAll('.module-panel');

  moduleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      activeModule = btn.dataset.module;

      moduleButtons.forEach(b => {
        b.className = 'module-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800';
      });
      btn.className = 'module-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition bg-brand-600 text-white shadow-2xs';

      modulePanels.forEach(p => p.classList.add('hidden'));
      document.getElementById(`form-module-${activeModule}`).classList.remove('hidden');

      refreshActiveModuleOutput(true);
    });
  });

  const tabVisual = document.getElementById('tab-visual');
  const tabCode = document.getElementById('tab-code');
  const viewVisual = document.getElementById('view-visual');
  const viewCode = document.getElementById('view-code');

  tabVisual.addEventListener('click', () => {
    activeTab = 'visual';
    tabVisual.className = 'px-3 py-1.5 text-xs font-bold rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300 border border-brand-200 dark:border-brand-800 flex items-center gap-1.5 transition';
    tabCode.className = 'px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition';
    viewVisual.classList.remove('hidden');
    viewCode.classList.add('hidden');
  });

  tabCode.addEventListener('click', () => {
    activeTab = 'code';
    tabCode.className = 'px-3 py-1.5 text-xs font-bold rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300 border border-brand-200 dark:border-brand-800 flex items-center gap-1.5 transition';
    tabVisual.className = 'px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition';
    viewCode.classList.remove('hidden');
    viewVisual.classList.add('hidden');
  });

  document.getElementById('globalPrinterSelect').addEventListener('change', checkGlobalPrinterStatus);
  document.getElementById('btn-ping-printer').addEventListener('click', checkGlobalPrinterStatus);

  document.getElementById('btn-refresh-preview').addEventListener('click', () => {
    refreshActiveModuleOutput(true);
    showToast('Vista previa actualizada', 'info');
  });

  document.getElementById('btn-copy-zpl').addEventListener('click', async () => {
    const zplText = document.getElementById('zpl-output').value;
    try {
      await navigator.clipboard.writeText(zplText);
      showToast('Código ZPL copiado al portapapeles', 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = zplText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Código ZPL copiado al portapapeles', 'success');
    }
  });

  // --- Eventos Módulo RÓTULO ---
  document.getElementById('btn-add-rotulo-item').addEventListener('click', () => {
    addRotuloQueueItem("10", "", 1);
    const cont = document.getElementById('rotulo-items-container');
    cont.scrollTop = cont.scrollHeight;
  });

  document.getElementById('btn-prev-rotulo-page').addEventListener('click', () => {
    if (rotuloPreviewPage > 0) {
      rotuloPreviewPage--;
      refreshActiveModuleOutput(true);
    }
  });

  document.getElementById('btn-next-rotulo-page').addEventListener('click', () => {
    if (rotuloPreviewPage < rotuloLabelPages.length - 1) {
      rotuloPreviewPage++;
      refreshActiveModuleOutput(true);
    }
  });

  document.getElementById('render-mode-vector').addEventListener('click', (e) => {
    rotuloRenderEngine = 'vector';
    e.target.className = 'px-2 py-0.5 rounded-lg bg-brand-600 text-white font-medium transition';
    document.getElementById('render-mode-labelary').className = 'px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-300 transition';
    refreshActiveModuleOutput(false);
  });

  document.getElementById('render-mode-labelary').addEventListener('click', (e) => {
    rotuloRenderEngine = 'labelary';
    e.target.className = 'px-2 py-0.5 rounded-lg bg-brand-600 text-white font-medium transition';
    document.getElementById('render-mode-vector').className = 'px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-300 transition';
    refreshActiveModuleOutput(true);
  });

  const rotuloModal = document.getElementById('rotulo-confirm-modal');
  document.getElementById('btn-print-rotulo').addEventListener('click', () => {
    refreshActiveModuleOutput(false);
    if (!checkRotuloDatesValid()) return;

    const { name } = getSelectedPrinter();
    document.getElementById('modal-total-rotulos').textContent = `${totalRotulosCount} Rótulo${totalRotulosCount !== 1 ? 's' : ''}`;
    document.getElementById('modal-total-labels').textContent = `${rotuloLabelPages.length} etiqueta${rotuloLabelPages.length !== 1 ? 's' : ''}`;
    document.getElementById('modal-printer-name').textContent = name;

    rotuloModal.classList.remove('hidden');
    rotuloModal.classList.add('flex');
  });

  document.getElementById('btn-cancel-rotulo-print').addEventListener('click', () => {
    rotuloModal.classList.add('hidden');
    rotuloModal.classList.remove('flex');
  });

  document.getElementById('btn-confirm-rotulo-print').addEventListener('click', () => {
    rotuloModal.classList.add('hidden');
    rotuloModal.classList.remove('flex');

    const btn = document.getElementById('btn-print-rotulo');
    const pagesZpl = rotuloLabelPages.map(slots => generateSingleRotuloPageZPL(slots));
    printZplToZebra(pagesZpl, btn, `<i class="fa-solid fa-print"></i> IMPRIMIR RÓTULOS EN ZEBRA`);
  });

  // --- Eventos Módulo OLIMPIC ---
  const olimpicDateInput = document.getElementById('olimpicDateTime');
  olimpicDateInput.addEventListener('keydown', function (e) {
    if (['Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    let val = this.value.length === 19 ? this.value : "__/__/____ __:__:__";
    let pos = this.selectionStart;

    if (e.key === 'Backspace') {
      e.preventDefault();
      let target = pos - 1;
      if ([2, 5, 10, 13, 16].includes(target)) target--;
      if (target >= 0) {
        const arr = val.split('');
        arr[target] = '_';
        this.value = arr.join('');
        this.setSelectionRange(target, target);
        refreshActiveModuleOutput(false);
      }
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      if ([2, 5, 10, 13, 16].includes(pos)) pos++;
      if (pos >= 19) return;
      const arr = val.split('');
      arr[pos] = e.key;
      const newVal = arr.join('');

      if (pos <= 1 && parseInt(newVal.substring(0, 2).replace(/_/g, '0')) > 31) return;
      if (pos >= 3 && pos <= 4 && parseInt(newVal.substring(3, 5).replace(/_/g, '0')) > 12) return;
      if (pos >= 11 && pos <= 12 && parseInt(newVal.substring(11, 13).replace(/_/g, '0')) > 23) return;
      if (pos >= 14 && pos <= 15 && parseInt(newVal.substring(14, 16).replace(/_/g, '0')) > 59) return;
      if (pos >= 17 && pos <= 18 && parseInt(newVal.substring(17, 19).replace(/_/g, '0')) > 59) return;

      this.value = newVal;
      let nextPos = pos + 1;
      if ([2, 5, 10, 13, 16].includes(nextPos)) nextPos++;
      this.setSelectionRange(Math.min(nextPos, 19), Math.min(nextPos, 19));
      refreshActiveModuleOutput(false);
    } else {
      e.preventDefault();
    }
  });

  document.getElementById('olimpicNetWeight').addEventListener('keydown', function (e) {
    if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End'].includes(e.key)) return;
    if (/^[0-9]$/.test(e.key)) return;
    if (e.key === '.' && !this.value.includes('.')) return;
    e.preventDefault();
  });

  document.getElementById('olimpicForm').addEventListener('input', () => refreshActiveModuleOutput(false));
  document.getElementById('olimpicProductSelect').addEventListener('change', () => refreshActiveModuleOutput(true));

  document.getElementById('btn-print-olimpic').addEventListener('click', () => {
    const btn = document.getElementById('btn-print-olimpic');
    printZplToZebra(generateOlimpicZPL(), btn, `<i class="fa-solid fa-print"></i> IMPRIMIR ETIQUETA OLIMPIC`);
  });

  // --- Eventos Módulo SIG ---
  const sigSelect = document.getElementById('sigProductSelect');

  ['sigMaterial', 'sigProductionOrder', 'sigBoxFirst', 'sigPalletNo'].forEach(id => {
    const el = document.getElementById(id);
    const len = parseInt(el.dataset.padLen, 10);
    el.addEventListener('input', () => {
      el.value = el.value.replace(/\D/g, '').slice(0, len);
      refreshActiveModuleOutput(false);
    });
    el.addEventListener('blur', () => {
      el.value = sigPadNumericLeft(el.value, len);
      refreshActiveModuleOutput(true);
    });
  });

  const sigDateEl = document.getElementById('sigDateOfProduction');
  sigDateEl.addEventListener('input', () => {
    sigDateEl.value = sigFormatDateAutoDots(sigDateEl.value);
    refreshActiveModuleOutput(false);
  });
  sigDateEl.addEventListener('blur', () => {
    sigDateEl.value = sigNormalizeDateOnBlur(sigDateEl.value);
    refreshActiveModuleOutput(true);
  });

  const sigTechEl = document.getElementById('sigTechInfoCode');
  sigTechEl.addEventListener('input', () => {
    sigTechEl.value = sigFormatTechCode(sigTechEl.value);
    refreshActiveModuleOutput(false);
  });
  sigTechEl.addEventListener('blur', () => {
    sigTechEl.value = sigNormalizeTechCodeOnBlur(sigTechEl.value);
    refreshActiveModuleOutput(true);
  });

  sigSelect.addEventListener('change', () => refreshActiveModuleOutput(true));

  document.getElementById('sigResetBtn').addEventListener('click', () => {
    sigSelect.value = SIG_DEFAULTS.productId;
    document.getElementById('sigMaterial').value = SIG_DEFAULTS.material;
    sigDateEl.value = SIG_DEFAULTS.dateOfProduction;
    document.getElementById('sigProductionOrder').value = SIG_DEFAULTS.productionOrder;
    document.getElementById('sigBoxFirst').value = SIG_DEFAULTS.boxFirst;
    sigTechEl.value = SIG_DEFAULTS.techInfoCode;
    document.getElementById('sigPalletNo').value = SIG_DEFAULTS.palletNo;
    refreshActiveModuleOutput(true);
    showToast('Valores SIG restaurados', 'info');
  });

  document.getElementById('btn-print-sig').addEventListener('click', () => {
    ['sigMaterial', 'sigProductionOrder', 'sigBoxFirst', 'sigPalletNo'].forEach(id => {
      const el = document.getElementById(id);
      el.value = sigPadNumericLeft(el.value, parseInt(el.dataset.padLen, 10));
    });
    sigDateEl.value = sigNormalizeDateOnBlur(sigDateEl.value);
    sigTechEl.value = sigNormalizeTechCodeOnBlur(sigTechEl.value);
    refreshActiveModuleOutput(true);

    const btn = document.getElementById('btn-print-sig');
    printZplToZebra(generateSigZPL(), btn, `<i class="fa-solid fa-print"></i> IMPRIMIR ETIQUETA SIG`);
  });

  // --- Dark Mode Toggle ---
  const themeBtn = document.getElementById('theme-toggle');
  const darkIcon = document.getElementById('theme-toggle-dark-icon');
  const lightIcon = document.getElementById('theme-toggle-light-icon');

  if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.classList.add('dark');
    lightIcon.classList.remove('hidden');
  } else {
    darkIcon.classList.remove('hidden');
  }

  themeBtn.addEventListener('click', () => {
    darkIcon.classList.toggle('hidden');
    lightIcon.classList.toggle('hidden');
    document.documentElement.classList.toggle('dark');
  });

  // --- PWA Install Prompt Handler ---
  const installBtn = document.getElementById('btn-install-pwa');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn.classList.remove('hidden');
    installBtn.classList.add('flex');
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      installBtn.classList.add('hidden');
      installBtn.classList.remove('flex');
    }
    deferredInstallPrompt = null;
  });

  // --- Arranque Protegido por Sesión Supabase ---
  initAuthGate();
});