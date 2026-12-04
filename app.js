const el = {
  fileInput: document.getElementById('fileInput'),
  brandHomeBtn: document.getElementById('brandHomeBtn'),
  demoExifBtn: document.getElementById('demoExifBtn'),
  downloadBtn: document.getElementById('downloadBtn'),
  shareImageBtn: document.getElementById('shareImageBtn'),
  shareLinkBtn: document.getElementById('shareLinkBtn'),
  shareLinkText: document.getElementById('shareLinkText'),
  offlineModalBtn: document.getElementById('offlineModalBtn'),
  installBtnLabel: document.getElementById('installBtnLabel'),
  offlineModal: document.getElementById('offlineModal'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  iosInstallBlock: document.getElementById('iosInstallBlock'),
  pwaInstallBlock: document.getElementById('pwaInstallBlock'),
  pwaBlockTitle: document.getElementById('pwaBlockTitle'),
  pwaInstallTriggerBtn: document.getElementById('pwaInstallTriggerBtn'),
  pwaInstallHint: document.getElementById('pwaInstallHint'),
  zipDownloadBlock: document.getElementById('zipDownloadBlock'),
  toastContainer: document.getElementById('toastContainer'),
  landingView: document.getElementById('landingView'),
  workbenchView: document.getElementById('workbenchView'),
  dropZone: document.getElementById('dropZone'),
  workbenchDropZone: document.getElementById('workbenchDropZone'),
  canvasViewport: document.getElementById('canvasViewport'),
  canvasHolder: document.getElementById('canvasHolder'),
  editorCanvas: document.getElementById('editorCanvas'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomResetBtn: document.getElementById('zoomResetBtn'),
  undoBtn: document.getElementById('undoBtn'),
  clearRedactionsBtn: document.getElementById('clearRedactionsBtn'),
  fileMetaLine: document.getElementById('fileMetaLine'),
  scanStatusBanner: document.getElementById('scanStatusBanner'),
  scanStatusText: document.getElementById('scanStatusText'),
  metadataBox: document.getElementById('metadataBox'),
  toolShapeGroup: document.getElementById('toolShapeGroup'),
  effectTypeGroup: document.getElementById('effectTypeGroup'),
  strengthWrap: document.getElementById('strengthWrap'),
  strengthSlider: document.getElementById('strengthSlider'),
  strengthVal: document.getElementById('strengthVal'),
  brushSizeRow: document.getElementById('brushSizeRow'),
  brushSizeSlider: document.getElementById('brushSizeSlider'),
  brushSizeVal: document.getElementById('brushSizeVal'),
  anonNameToggle: document.getElementById('anonNameToggle'),
  exportFormatSelect: document.getElementById('exportFormatSelect'),
  webpOption: document.getElementById('webpOption'),
};

const env = (() => {
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  let supportsWebpEncode = false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    supportsWebpEncode = probe.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    supportsWebpEncode = false;
  }

  let canShareFiles = false;
  try {
    if (typeof navigator.canShare === 'function' && typeof File === 'function') {
      const testFile = new File([new Uint8Array([0])], 'probe.png', { type: 'image/png' });
      canShareFiles = navigator.canShare({ files: [testFile] });
    }
  } catch {
    canShareFiles = false;
  }

  return {
    isIOS,
    isAndroid,
    isMobile: isIOS || isAndroid,
    isStandalone,
    supportsWebpEncode,
    canShareFiles,
  };
})();

// Limite seguro de pixels por canvas para evitar estouro de memoria no WebKit/iOS em fotos de 24MP-48MP
const MAX_CANVAS_SIDE = 4096;
const MAX_CANVAS_PIXELS = 12582912;

const state = {
  img: null,
  originalName: 'documento',
  shape: 'rect',
  effect: 'pixelate',
  strength: 18,
  brushSize: 36,
  format: 'image/png',
  userPickedFormat: false,
  exporting: false,
  redactions: [],
  activeAction: null,
};

const view = {
  zoom: 1,
  panX: 0,
  panY: 0,
};

const baseCanvas = document.createElement('canvas');
const committedCanvas = document.createElement('canvas');
const effectCanvas = document.createElement('canvas');
const strokeMaskCanvas = document.createElement('canvas');
const strokeCompCanvas = document.createElement('canvas');
const scratchA = document.createElement('canvas');
const scratchB = document.createElement('canvas');

let rafId = 0;
let lastRenderedPointIdx = 0;

function releaseTempCanvases() {
  effectCanvas.width = 1;
  effectCanvas.height = 1;
  strokeMaskCanvas.width = 1;
  strokeMaskCanvas.height = 1;
  strokeCompCanvas.width = 1;
  strokeCompCanvas.height = 1;
  scratchA.width = 1;
  scratchA.height = 1;
  scratchB.width = 1;
  scratchB.height = 1;
}

function ensureStrokeCanvases(w, h) {
  if (strokeMaskCanvas.width !== w || strokeMaskCanvas.height !== h) {
    strokeMaskCanvas.width = w;
    strokeMaskCanvas.height = h;
  }
  if (strokeCompCanvas.width !== w || strokeCompCanvas.height !== h) {
    strokeCompCanvas.width = w;
    strokeCompCanvas.height = h;
  }
}

function showToast(msg, isError = false) {
  const div = document.createElement('div');
  div.className = `toast${isError ? ' error' : ''}`;
  div.textContent = msg;
  el.toastContainer.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    div.style.transition = 'opacity 0.2s';
    setTimeout(() => div.remove(), 220);
  }, 2600);
}

if (env.canShareFiles && el.shareImageBtn) {
  el.shareImageBtn.classList.remove('hidden');
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

function configureInstallExperience() {
  if (location.protocol === 'file:' || env.isStandalone) {
    el.offlineModalBtn?.classList.add('hidden');
    return;
  }

  if (env.isIOS) {
    el.iosInstallBlock?.classList.remove('hidden');
    el.pwaInstallBlock?.classList.add('hidden');
    el.zipDownloadBlock?.classList.add('hidden');
  } else if (env.isAndroid) {
    el.iosInstallBlock?.classList.add('hidden');
    el.pwaInstallBlock?.classList.remove('hidden');
    el.zipDownloadBlock?.classList.add('hidden');
    if (el.pwaBlockTitle) el.pwaBlockTitle.textContent = 'Instalar no Android';
    if (el.pwaInstallHint) {
      el.pwaInstallHint.textContent =
        'Adiciona o GhostClean na gaveta de aplicativos, funciona offline e permite receber fotos pelo menu Compartilhar da Galeria.';
    }
  }
}
configureInstallExperience();

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (el.installBtnLabel) el.installBtnLabel.textContent = 'Instalar app';
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  el.offlineModal?.classList.add('hidden');
  el.offlineModalBtn?.classList.add('hidden');
  showToast('Aplicativo instalado.');
});

el.offlineModalBtn?.addEventListener('click', () => el.offlineModal.classList.remove('hidden'));
el.closeModalBtn?.addEventListener('click', () => el.offlineModal.classList.add('hidden'));
el.offlineModal?.addEventListener('click', (e) => {
  if (e.target === el.offlineModal) el.offlineModal.classList.add('hidden');
});

el.pwaInstallTriggerBtn?.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    return;
  }
  if (env.isAndroid) {
    el.pwaInstallHint.innerHTML =
      'Toque no menu de <strong>3 pontos</strong> do navegador e selecione <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.';
  } else {
    el.pwaInstallHint.innerHTML =
      'Abra o menu do navegador no canto superior direito e clique em <strong>Instalar página como aplicativo</strong>, ou baixe o .ZIP abaixo.';
  }
});

function clampPan() {
  if (view.zoom <= 1.005) {
    view.zoom = 1;
    view.panX = 0;
    view.panY = 0;
    return;
  }
  const vpW = el.canvasViewport?.clientWidth || 320;
  const vpH = el.canvasViewport?.clientHeight || 320;
  const maxX = Math.max(80, (vpW * (view.zoom - 1)) * 0.65);
  const maxY = Math.max(80, (vpH * (view.zoom - 1)) * 0.65);
  view.panX = Math.max(-maxX, Math.min(maxX, view.panX));
  view.panY = Math.max(-maxY, Math.min(maxY, view.panY));
}

function applyViewportTransform() {
  clampPan();
  if (el.canvasHolder) {
    el.canvasHolder.style.transform =
      view.zoom === 1 && view.panX === 0 && view.panY === 0
        ? ''
        : `translate3d(${view.panX.toFixed(1)}px, ${view.panY.toFixed(1)}px, 0) scale(${view.zoom.toFixed(3)})`;
  }
  if (el.zoomResetBtn) {
    el.zoomResetBtn.textContent = `${Math.round(view.zoom * 100)}%`;
  }
}

function setZoom(nextZoom) {
  const clamped = Math.max(1, Math.min(5, nextZoom));
  if (clamped === 1) {
    view.zoom = 1;
    view.panX = 0;
    view.panY = 0;
  } else {
    const ratio = clamped / view.zoom;
    view.panX *= ratio;
    view.panY *= ratio;
    view.zoom = clamped;
  }
  applyViewportTransform();
}

function resetZoom() {
  view.zoom = 1;
  view.panX = 0;
  view.panY = 0;
  applyViewportTransform();
}

el.zoomInBtn?.addEventListener('click', () => setZoom(view.zoom * 1.35));
el.zoomOutBtn?.addEventListener('click', () => setZoom(view.zoom / 1.35));
el.zoomResetBtn?.addEventListener('click', resetZoom);

el.canvasViewport?.addEventListener(
  'wheel',
  (e) => {
    if (!state.img) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom(view.zoom * factor);
  },
  { passive: false }
);

// Bloqueia zoom nativo de pagina inteira do Safari ao fazer pinca sobre a mesa de edicao
['gesturestart', 'gesturechange'].forEach((evt) => {
  el.canvasViewport?.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
});

el.brandHomeBtn?.addEventListener('click', () => {
  if (!state.img) return;
  state.img = null;
  state.redactions = [];
  state.activeAction = null;
  resetZoom();
  releaseTempCanvases();
  baseCanvas.width = 1;
  baseCanvas.height = 1;
  committedCanvas.width = 1;
  committedCanvas.height = 1;
  el.workbenchView.classList.add('hidden');
  el.landingView.classList.remove('hidden');
});

function readAscii(viewData, offset, length) {
  let out = '';
  const max = Math.min(viewData.byteLength, offset + length);
  for (let i = offset; i < max; i++) {
    const code = viewData.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function parseTiffSection(viewData, tiffStart) {
  const findings = [];
  if (tiffStart < 0 || tiffStart + 8 > viewData.byteLength) return findings;

  const byteOrder = viewData.getUint16(tiffStart, false);
  const little = byteOrder === 0x4949;
  if (!little && byteOrder !== 0x4D4D) return findings;

  const magic = viewData.getUint16(tiffStart + 2, little);
  if (magic !== 42) return findings;

  const getU16 = (off) => (off + 2 <= viewData.byteLength ? viewData.getUint16(off, little) : 0);
  const getU32 = (off) => (off + 4 <= viewData.byteLength ? viewData.getUint32(off, little) : 0);

  const readRational = (off) => {
    if (off + 8 > viewData.byteLength) return 0;
    const num = getU32(off);
    const den = getU32(off + 4);
    return den === 0 ? 0 : num / den;
  };

  const readStringEntry = (count, valueOffsetField) => {
    if (count <= 0 || count > 512) return '';
    const strOffset = count <= 4 ? valueOffsetField : tiffStart + getU32(valueOffsetField);
    if (strOffset < 0 || strOffset >= viewData.byteLength) return '';
    return readAscii(viewData, strOffset, count);
  };

  const meta = {};
  let exifIfdOffset = 0;
  let gpsIfdOffset = 0;

  const parseIfd = (ifdRelOffset, mode) => {
    const dirStart = tiffStart + ifdRelOffset;
    if (dirStart < 0 || dirStart + 2 > viewData.byteLength) return;
    const entries = Math.min(120, getU16(dirStart));

    for (let i = 0; i < entries; i++) {
      const entryOff = dirStart + 2 + i * 12;
      if (entryOff + 12 > viewData.byteLength) break;

      const tag = getU16(entryOff);
      const type = getU16(entryOff + 2);
      const count = getU32(entryOff + 4);
      const valField = entryOff + 8;

      if (mode === 'ifd0') {
        if (tag === 0x010F && type === 2) meta.make = readStringEntry(count, valField);
        if (tag === 0x0110 && type === 2) meta.model = readStringEntry(count, valField);
        if (tag === 0x0131 && type === 2) meta.software = readStringEntry(count, valField);
        if (tag === 0x0132 && type === 2) meta.dateTime = readStringEntry(count, valField);
        if (tag === 0x013B && type === 2) meta.artist = readStringEntry(count, valField);
        if (tag === 0x8298 && type === 2) meta.copyright = readStringEntry(count, valField);
        if (tag === 0x8769) exifIfdOffset = getU32(valField);
        if (tag === 0x8825) gpsIfdOffset = getU32(valField);
      } else if (mode === 'exif') {
        if (tag === 0x9003 && type === 2) meta.dateOriginal = readStringEntry(count, valField);
        if (tag === 0xA434 && type === 2) meta.lens = readStringEntry(count, valField);
        if (tag === 0xA420 && type === 2) meta.uniqueId = readStringEntry(count, valField);
      } else if (mode === 'gps') {
        if (tag === 0x0001 && type === 2) meta.latRef = readStringEntry(count, valField);
        if (tag === 0x0003 && type === 2) meta.lonRef = readStringEntry(count, valField);
        if (tag === 0x0002 && type === 5 && count === 3) {
          const rOff = tiffStart + getU32(valField);
          meta.latDMS = [readRational(rOff), readRational(rOff + 8), readRational(rOff + 16)];
        }
        if (tag === 0x0004 && type === 5 && count === 3) {
          const rOff = tiffStart + getU32(valField);
          meta.lonDMS = [readRational(rOff), readRational(rOff + 8), readRational(rOff + 16)];
        }
      }
    }
  };

  const firstIfd = getU32(tiffStart + 4);
  if (firstIfd > 0) parseIfd(firstIfd, 'ifd0');
  if (exifIfdOffset > 0) parseIfd(exifIfdOffset, 'exif');
  if (gpsIfdOffset > 0) parseIfd(gpsIfdOffset, 'gps');

  if (meta.latDMS && meta.lonDMS) {
    let lat = meta.latDMS[0] + meta.latDMS[1] / 60 + meta.latDMS[2] / 3600;
    let lon = meta.lonDMS[0] + meta.lonDMS[1] / 60 + meta.lonDMS[2] / 3600;
    if (meta.latRef === 'S') lat = -lat;
    if (meta.lonRef === 'W') lon = -lon;
    if (!Number.isNaN(lat) && !Number.isNaN(lon) && (lat !== 0 || lon !== 0)) {
      findings.push({
        key: 'COORDENADAS GPS',
        val: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
        risk: true,
        mapUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=16/${lat.toFixed(6)}/${lon.toFixed(6)}`,
      });
    }
  }

  const device = [meta.make, meta.model].filter(Boolean).join(' ').trim();
  if (device) findings.push({ key: 'APARELHO / CÂMERA', val: device, risk: true });
  if (meta.lens) findings.push({ key: 'LENTE', val: meta.lens, risk: true });
  if (meta.dateOriginal || meta.dateTime) {
    findings.push({ key: 'DATA E HORA', val: meta.dateOriginal || meta.dateTime, risk: true });
  }
  if (meta.software) findings.push({ key: 'SOFTWARE', val: meta.software, risk: false });
  if (meta.artist) findings.push({ key: 'AUTOR', val: meta.artist, risk: true });
  if (meta.uniqueId) findings.push({ key: 'ID DA IMAGEM', val: meta.uniqueId, risk: true });

  return findings;
}

function scanIsoBmffMetadata(buffer, viewData) {
  const findings = [];
  const bytes = new Uint8Array(buffer);
  const limit = bytes.length - 16;
  let foundExifBlock = false;
  let foundXmp = false;

  for (let i = 0; i < limit; i++) {
    // Procura assinatura "Exif\0\0" seguida de cabecalho TIFF ("II" ou "MM") em containers HEIC/HEIF/AVIF
    if (
      bytes[i] === 0x45 &&
      bytes[i + 1] === 0x78 &&
      bytes[i + 2] === 0x69 &&
      bytes[i + 3] === 0x66 &&
      bytes[i + 4] === 0x00 &&
      bytes[i + 5] === 0x00
    ) {
      const tiffPos = i + 6;
      const b0 = bytes[tiffPos];
      const b1 = bytes[tiffPos + 1];
      if ((b0 === 0x49 && b1 === 0x49) || (b0 === 0x4D && b1 === 0x4D)) {
        const parsed = parseTiffSection(viewData, tiffPos);
        findings.push(...parsed);
        foundExifBlock = true;
        i += 64;
      }
    } else if (
      !foundXmp &&
      bytes[i] === 0x68 && // 'h' -> "http://ns.adobe.com/xap"
      bytes[i + 7] === 0x6E &&
      readAscii(viewData, i, 24) === 'http://ns.adobe.com/xap/'
    ) {
      foundXmp = true;
    }
  }

  if (foundExifBlock && findings.length === 0) {
    findings.push({ key: 'BLOCO EXIF (HEIF/AVIF)', val: 'Metadados de câmera presentes', risk: true });
  }
  if (foundXmp) {
    findings.push({ key: 'DADOS XMP', val: 'Histórico de edição presente', risk: true });
  }

  return findings;
}

function deduplicateFindings(list) {
  const seen = new Set();
  const unique = [];
  for (const item of list) {
    const sig = `${item.key}::${item.val}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      unique.push(item);
    }
  }
  return unique;
}

function inspectBinaryMetadata(buffer, fileName) {
  const viewData = new DataView(buffer);
  const findings = [];

  if (/whatsapp|telegram|screenshot|captura|img_\d{3,}|dsc_\d{3,}|pxl_\d{6,}|\d{4}-\d{2}-\d{2}/i.test(fileName)) {
    findings.push({
      key: 'NOME DO ARQUIVO',
      val: `${fileName} (entrega origem/padrão do aparelho)`,
      risk: true,
    });
  }

  // JPEG
  if (viewData.byteLength > 4 && viewData.getUint16(0, false) === 0xFFD8) {
    let offset = 2;
    let hasXmp = false;
    let hasIptc = false;

    while (offset + 4 <= viewData.byteLength) {
      if (viewData.getUint8(offset) !== 0xFF) break;
      const marker = viewData.getUint8(offset + 1);
      if (marker === 0xDA || marker === 0xD9) break;

      const segLen = viewData.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > viewData.byteLength) break;

      if (marker === 0xE1) {
        const header = readAscii(viewData, offset + 4, 6);
        if (header === 'Exif') {
          const exifFindings = parseTiffSection(viewData, offset + 10);
          findings.push(...exifFindings);
          if (exifFindings.length === 0) {
            findings.push({ key: 'BLOCO EXIF', val: `${segLen} bytes gravados`, risk: true });
          }
        } else if (readAscii(viewData, offset + 4, 28).includes('ns.adobe.com/xap')) {
          hasXmp = true;
        }
      } else if (marker === 0xED) {
        hasIptc = true;
      } else if (marker === 0xFE) {
        const comment = readAscii(viewData, offset + 4, Math.min(80, segLen - 2));
        if (comment) findings.push({ key: 'COMENTÁRIO JPEG', val: comment, risk: true });
      }

      offset += 2 + segLen;
    }

    if (hasXmp) findings.push({ key: 'DADOS XMP', val: 'Histórico de edição presente', risk: true });
    if (hasIptc) findings.push({ key: 'DADOS IPTC', val: 'Cabeçalho editorial presente', risk: true });
  }

  // PNG
  if (viewData.byteLength > 8 && viewData.getUint32(0, false) === 0x89504E47) {
    let offset = 8;
    let textChunks = 0;
    while (offset + 8 <= viewData.byteLength) {
      const len = viewData.getUint32(offset, false);
      const type = readAscii(viewData, offset + 4, 4);
      if (type === 'eXIf' && offset + 8 + len <= viewData.byteLength) {
        findings.push(...parseTiffSection(viewData, offset + 8));
      } else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        textChunks++;
      } else if (type === 'tIME' && len >= 7) {
        const yr = viewData.getUint16(offset + 8, false);
        const mo = String(viewData.getUint8(offset + 10)).padStart(2, '0');
        const dy = String(viewData.getUint8(offset + 11)).padStart(2, '0');
        findings.push({ key: 'DATA PNG (tIME)', val: `${dy}/${mo}/${yr}`, risk: true });
      }
      if (type === 'IEND') break;
      offset += 12 + len;
    }
    if (textChunks > 0) {
      findings.push({ key: 'TEXTO EMBUTIDO PNG', val: `${textChunks} bloco(s) de metadados`, risk: true });
    }
  }

  // WebP
  if (viewData.byteLength > 12 && readAscii(viewData, 0, 4) === 'RIFF' && readAscii(viewData, 8, 4) === 'WEBP') {
    let offset = 12;
    while (offset + 8 <= viewData.byteLength) {
      const fourCC = readAscii(viewData, offset, 4);
      const chunkSize = viewData.getUint32(offset + 4, true);
      if (fourCC === 'EXIF' && offset + 8 + chunkSize <= viewData.byteLength) {
        const start = readAscii(viewData, offset + 8, 4) === 'Exif' ? offset + 14 : offset + 8;
        findings.push(...parseTiffSection(viewData, start));
      } else if (fourCC.trim() === 'XMP') {
        findings.push({ key: 'XMP WEBP', val: `${chunkSize} bytes`, risk: true });
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  // ISO-BMFF: HEIC, HEIF e AVIF (padrao de fotos nativas no iPhone/iPad e celulares recentes)
  if (viewData.byteLength > 16 && readAscii(viewData, 4, 4) === 'ftyp') {
    const brand = readAscii(viewData, 8, 4).toLowerCase();
    if (/^(heic|heix|hevc|hevx|mif1|msf1|avif|avis)$/.test(brand)) {
      findings.push(...scanIsoBmffMetadata(buffer, viewData));
    }
  }

  return deduplicateFindings(findings);
}

function renderMetadataReport(findings) {
  el.metadataBox.innerHTML = '';

  if (findings.length === 0) {
    el.scanStatusBanner.className = 'status-banner clean';
    el.scanStatusText.textContent = 'Nenhum rastro oculto detectado';
    const note = document.createElement('p');
    note.className = 'empty-ledger-note';
    note.textContent =
      'Não há coordenadas GPS nem dados EXIF neste arquivo. Você ainda pode usar as ferramentas acima para cobrir informações na imagem.';
    el.metadataBox.appendChild(note);
    return;
  }

  el.scanStatusBanner.className = 'status-banner risk';
  el.scanStatusText.textContent = `${findings.length} rastro(s) encontrado(s)`;

  for (const item of findings) {
    const row = document.createElement('div');
    row.className = 'meta-row';

    const k = document.createElement('span');
    k.className = 'meta-k';
    k.textContent = item.key;

    const v = document.createElement('span');
    v.className = `meta-v${item.risk ? ' risk' : ''}`;
    v.textContent = item.val;

    row.appendChild(k);
    row.appendChild(v);

    if (item.mapUrl) {
      const a = document.createElement('a');
      a.href = item.mapUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'meta-link';
      a.textContent = 'Abrir coordenada no mapa';
      row.appendChild(a);
    }

    el.metadataBox.appendChild(row);
  }
}

function syncPrimaryCanvases(w, h) {
  baseCanvas.width = w;
  baseCanvas.height = h;
  committedCanvas.width = w;
  committedCanvas.height = h;
  el.editorCanvas.width = w;
  el.editorCanvas.height = h;
  releaseTempCanvases();
}

function computeSafeDimensions(rawW, rawH) {
  const sideRatio = MAX_CANVAS_SIDE / Math.max(rawW, rawH);
  const areaRatio = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, rawW * rawH));
  const scale = Math.min(1, sideRatio, areaRatio);
  return {
    w: Math.max(1, Math.round(rawW * scale)),
    h: Math.max(1, Math.round(rawH * scale)),
    scaled: scale < 0.999,
  };
}

async function loadImageFile(file) {
  if (!file) return;
  const fileName = file.name || 'imagem.jpg';
  const isImageMime = Boolean(file.type && file.type.startsWith('image/'));
  const isImageExt = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?)$/i.test(fileName);

  if (!isImageMime && !isImageExt) {
    showToast('Formato inválido. Use JPG, PNG, WebP, HEIC ou AVIF.', true);
    return;
  }

  try {
    const buffer = await file.arrayBuffer();
    const findings = inspectBinaryMetadata(buffer, fileName);
    const sizeKB = Math.max(1, Math.round(file.size / 1024));
    const isHeicLike = /\.(heic|heif)$/i.test(fileName) || /image\/hei[cf]/i.test(file.type || '');

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const rawW = img.naturalWidth;
      const rawH = img.naturalHeight;
      const { w: W, h: H, scaled } = computeSafeDimensions(rawW, rawH);

      state.img = img;
      state.originalName = fileName.replace(/\.[^/.]+$/, '') || 'documento';
      state.redactions = [];
      state.activeAction = null;
      resetZoom();

      if (!state.userPickedFormat) {
        const mimeLower = (file.type || '').toLowerCase();
        if (/\.webp$/i.test(fileName) || mimeLower === 'image/webp') {
          state.format = 'image/webp';
        } else if (
          /\.(jpe?g|heic|heif|avif)$/i.test(fileName) ||
          /^image\/(jpeg|hei[cf]|avif)$/.test(mimeLower)
        ) {
          state.format = 'image/jpeg';
        } else {
          state.format = 'image/png';
        }
        el.exportFormatSelect.value = state.format;
      }

      syncPrimaryCanvases(W, H);

      const bctx = baseCanvas.getContext('2d');
      bctx.clearRect(0, 0, W, H);
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = 'high';
      bctx.drawImage(img, 0, 0, W, H);

      const cctx = committedCanvas.getContext('2d');
      cctx.clearRect(0, 0, W, H);
      cctx.drawImage(baseCanvas, 0, 0);

      const ectx = el.editorCanvas.getContext('2d');
      ectx.clearRect(0, 0, W, H);
      ectx.drawImage(committedCanvas, 0, 0);

      el.fileMetaLine.textContent = scaled
        ? `${W}x${H}px (orig. ${rawW}x${rawH}) / ${sizeKB} KB`
        : `${W}x${H}px / ${sizeKB} KB`;

      renderMetadataReport(findings);
      el.landingView.classList.add('hidden');
      el.workbenchView.classList.remove('hidden');
      el.downloadBtn.disabled = false;
      if (el.shareImageBtn) el.shareImageBtn.disabled = false;

      updateHistoryButtons();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (isHeicLike) {
        showToast('Este navegador não decodifica HEIC nativamente (suportado no Safari/iOS).', true);
      } else {
        showToast('Erro ao abrir a imagem.', true);
      }
    };
    img.src = url;
  } catch {
    showToast('Falha ao ler o arquivo.', true);
  }
}

el.fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadImageFile(file);
  el.fileInput.value = '';
});

el.dropZone?.addEventListener('click', () => el.fileInput.click());
el.dropZone?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    el.fileInput.click();
  }
});

window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) loadImageFile(f);
      break;
    }
  }
});

[el.dropZone, el.workbenchDropZone].forEach((zone) => {
  if (!zone) return;
  ['dragenter', 'dragover'].forEach((evt) => {
    zone.addEventListener(evt, (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    zone.addEventListener(evt, (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
    });
  });
  zone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(file);
  });
});

// Consome foto enviada pelo menu Compartilhar do Android (Web Share Target)
(async function consumeSharedImageIfPresent() {
  if (!('caches' in window)) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('shared') !== '1') return;

  history.replaceState({}, '', window.location.pathname);

  try {
    const cache = await caches.open('ghostclean-share-temp');
    const res = await cache.match('./__shared_file__');
    if (!res) return;
    await cache.delete('./__shared_file__');

    const blob = await res.blob();
    const rawName = res.headers.get('X-File-Name') || 'compartilhada.jpg';
    const fileName = decodeURIComponent(rawName);
    const sharedFile = new File([blob], fileName, {
      type: res.headers.get('Content-Type') || blob.type || 'image/jpeg',
    });
    loadImageFile(sharedFile);
  } catch {
    showToast('Não foi possível abrir o arquivo compartilhado.', true);
  }
})();

function buildDemoExifSegment() {
  const makeStr = 'Apple\0';
  const modelStr = 'iPhone 15 Pro\0';
  const dateStr = '2026:12:02 18:45:12\0';

  const tiff = new Uint8Array(210);
  const dv = new DataView(tiff.buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'II');
  dv.setUint16(2, 42, true);
  dv.setUint32(4, 8, true);
  dv.setUint16(8, 4, true);

  const setEntry = (base, tag, type, count, valOrOff) => {
    dv.setUint16(base, tag, true);
    dv.setUint16(base + 2, type, true);
    dv.setUint32(base + 4, count, true);
    dv.setUint32(base + 8, valOrOff, true);
  };

  setEntry(10, 0x010F, 2, makeStr.length, 64);
  setEntry(22, 0x0110, 2, modelStr.length, 70);
  setEntry(34, 0x0132, 2, dateStr.length, 84);
  setEntry(46, 0x8825, 4, 1, 106);
  dv.setUint32(58, 0, true);

  writeStr(64, makeStr);
  writeStr(70, modelStr);
  writeStr(84, dateStr);

  dv.setUint16(106, 4, true);
  setEntry(108, 0x0001, 2, 2, 0x0053);
  setEntry(120, 0x0002, 5, 3, 160);
  setEntry(132, 0x0003, 2, 2, 0x0057);
  setEntry(144, 0x0004, 5, 3, 184);
  dv.setUint32(156, 0, true);

  const setRat = (off, num, den) => {
    dv.setUint32(off, num, true);
    dv.setUint32(off + 4, den, true);
  };
  setRat(160, 23, 1); setRat(168, 33, 1); setRat(176, 41, 1);
  setRat(184, 46, 1); setRat(192, 39, 1); setRat(200, 21, 1);

  const segPayloadLen = 2 + 6 + tiff.length;
  const seg = new Uint8Array(2 + segPayloadLen);
  seg[0] = 0xFF;
  seg[1] = 0xE1;
  seg[2] = (segPayloadLen >> 8) & 0xFF;
  seg[3] = segPayloadLen & 0xFF;
  seg[4] = 0x45; seg[5] = 0x78; seg[6] = 0x69; seg[7] = 0x66; seg[8] = 0; seg[9] = 0;
  seg.set(tiff, 10);
  return seg;
}

el.demoExifBtn?.addEventListener('click', () => {
  const c = document.createElement('canvas');
  c.width = 920;
  c.height = 580;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#dcdcd4';
  ctx.fillRect(0, 0, 920, 580);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(150, 50, 620, 480);
  ctx.strokeStyle = '#b8b8ae';
  ctx.lineWidth = 2;
  ctx.strokeRect(150, 50, 620, 480);

  ctx.fillStyle = '#111111';
  ctx.fillRect(150, 50, 620, 68);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px Inter, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('COMPROVANTE DE TRANSFERÊNCIA  /  EXEMPLO', 182, 90);

  ctx.fillStyle = '#555550';
  ctx.font = '500 14px Inter, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Arraste sobre os campos abaixo para testar mosaico, desfoque ou tarja:', 182, 158);

  const fields = [
    ['TITULAR', 'CARLOS EDUARDO MENDES'],
    ['CPF', '123.456.789-00'],
    ['CHAVE PIX', '+55 (11) 99876-5432'],
    ['ENDEREÇO', 'AV. PAULISTA, 1578 - SÃO PAULO / SP'],
    ['AUTENTICAÇÃO', 'E902.771A.44C0.991B.0082'],
  ];

  fields.forEach(([k, v], idx) => {
    const y = 210 + idx * 58;
    ctx.strokeStyle = '#e2e2da';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(182, y + 18);
    ctx.lineTo(738, y + 18);
    ctx.stroke();

    ctx.fillStyle = '#767670';
    ctx.font = '700 11px Menlo, Consolas, monospace';
    ctx.fillText(k, 182, y);

    ctx.fillStyle = '#111111';
    ctx.font = '600 15px Menlo, Consolas, monospace';
    ctx.fillText(v, 390, y);
  });

  c.toBlob(async (blob) => {
    c.width = 1;
    c.height = 1;
    if (!blob) return;
    const rawJpg = new Uint8Array(await blob.arrayBuffer());
    const exifSeg = buildDemoExifSegment();

    const combined = new Uint8Array(2 + exifSeg.length + (rawJpg.length - 2));
    combined[0] = 0xFF;
    combined[1] = 0xD8;
    combined.set(exifSeg, 2);
    combined.set(rawJpg.subarray(2), 2 + exifSeg.length);

    const demoFile = new File([combined], 'IMG_20261202_WhatsApp_Recibo.jpg', { type: 'image/jpeg' });
    loadImageFile(demoFile);
  }, 'image/jpeg', 0.95);
});

// Pre-calcula o efeito usando downscale em etapas (compativel com Safari iOS onde ctx.filter nao funciona)
function prepareEffectFromSource(sourceCanvas, effectType, strength) {
  const W = sourceCanvas.width;
  const H = sourceCanvas.height;
  if (effectCanvas.width !== W || effectCanvas.height !== H) {
    effectCanvas.width = W;
    effectCanvas.height = H;
  }
  const ectx = effectCanvas.getContext('2d');
  ectx.clearRect(0, 0, W, H);

  if (effectType === 'solid') {
    ectx.fillStyle = '#111111';
    ectx.fillRect(0, 0, W, H);
    return;
  }

  if (effectType === 'pixelate') {
    const block = Math.max(6, Math.round(strength * (Math.max(W, H) / 900)));
    const sW = Math.max(1, Math.ceil(W / block));
    const sH = Math.max(1, Math.ceil(H / block));

    scratchA.width = sW;
    scratchA.height = sH;
    const actx = scratchA.getContext('2d');
    actx.imageSmoothingEnabled = true;
    actx.drawImage(sourceCanvas, 0, 0, sW, sH);

    ectx.imageSmoothingEnabled = false;
    ectx.drawImage(scratchA, 0, 0, sW, sH, 0, 0, W, H);
    scratchA.width = 1;
    scratchA.height = 1;
    return;
  }

  const factor = Math.max(5, Math.round(strength * 0.85 * (Math.max(W, H) / 900)));
  const midW = Math.max(4, Math.round(W / Math.max(2, factor * 0.4)));
  const midH = Math.max(4, Math.round(H / Math.max(2, factor * 0.4)));
  const tinyW = Math.max(2, Math.round(W / factor));
  const tinyH = Math.max(2, Math.round(H / factor));

  scratchA.width = midW;
  scratchA.height = midH;
  const actx = scratchA.getContext('2d');
  actx.imageSmoothingEnabled = true;
  actx.drawImage(sourceCanvas, 0, 0, midW, midH);

  scratchB.width = tinyW;
  scratchB.height = tinyH;
  const bctx = scratchB.getContext('2d');
  bctx.imageSmoothingEnabled = true;
  bctx.drawImage(scratchA, 0, 0, midW, midH, 0, 0, tinyW, tinyH);

  actx.clearRect(0, 0, midW, midH);
  actx.drawImage(scratchB, 0, 0, tinyW, tinyH, 0, 0, midW, midH);

  ectx.imageSmoothingEnabled = true;
  ectx.imageSmoothingQuality = 'high';
  ectx.drawImage(scratchA, 0, 0, midW, midH, 0, 0, W, H);

  scratchA.width = 1;
  scratchA.height = 1;
  scratchB.width = 1;
  scratchB.height = 1;
}

function drawActiveFrame() {
  rafId = 0;
  const act = state.activeAction;
  if (!act || !state.img) return;

  const W = el.editorCanvas.width;
  const H = el.editorCanvas.height;
  const ctx = el.editorCanvas.getContext('2d');

  if (act.shape === 'rect') {
    ctx.drawImage(committedCanvas, 0, 0);
    const x = Math.round(Math.min(act.x1, act.x2));
    const y = Math.round(Math.min(act.y1, act.y2));
    const w = Math.round(Math.abs(act.x2 - act.x1));
    const h = Math.round(Math.abs(act.y2 - act.y1));

    if (w >= 2 && h >= 2) {
      if (act.effect === 'solid') {
        ctx.fillStyle = '#111111';
        ctx.fillRect(x, y, w, h);
      } else {
        ctx.drawImage(effectCanvas, x, y, w, h, x, y, w, h);
      }

      ctx.save();
      ctx.strokeStyle = '#c81e1e';
      ctx.lineWidth = Math.max(1.5, Math.round(Math.max(W, H) / 550));
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
    return;
  }

  const pts = act.points;
  const mctx = strokeMaskCanvas.getContext('2d');
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  mctx.lineWidth = act.brushSize;
  mctx.strokeStyle = '#ffffff';
  mctx.fillStyle = '#ffffff';

  const r = act.brushSize / 2 + 3;
  let dirtyMinX = Infinity;
  let dirtyMinY = Infinity;
  let dirtyMaxX = -Infinity;
  let dirtyMaxY = -Infinity;

  if (lastRenderedPointIdx === 0 && pts.length >= 1) {
    const p0 = pts[0];
    mctx.beginPath();
    mctx.arc(p0.x, p0.y, act.brushSize / 2, 0, Math.PI * 2);
    mctx.fill();
    dirtyMinX = p0.x - r;
    dirtyMinY = p0.y - r;
    dirtyMaxX = p0.x + r;
    dirtyMaxY = p0.y + r;
  }

  if (pts.length > 1 && lastRenderedPointIdx < pts.length - 1) {
    const startIdx = Math.max(0, lastRenderedPointIdx);
    mctx.beginPath();
    mctx.moveTo(pts[startIdx].x, pts[startIdx].y);
    for (let i = startIdx; i < pts.length; i++) {
      const p = pts[i];
      if (i > startIdx) mctx.lineTo(p.x, p.y);
      if (p.x - r < dirtyMinX) dirtyMinX = p.x - r;
      if (p.y - r < dirtyMinY) dirtyMinY = p.y - r;
      if (p.x + r > dirtyMaxX) dirtyMaxX = p.x + r;
      if (p.y + r > dirtyMaxY) dirtyMaxY = p.y + r;
    }
    mctx.stroke();
    lastRenderedPointIdx = pts.length - 1;
  }

  if (dirtyMaxX < dirtyMinX) return;

  const bx = Math.max(0, Math.floor(dirtyMinX));
  const by = Math.max(0, Math.floor(dirtyMinY));
  const bw = Math.min(W - bx, Math.ceil(dirtyMaxX - bx));
  const bh = Math.min(H - by, Math.ceil(dirtyMaxY - by));
  if (bw <= 0 || bh <= 0) return;

  const sctx = strokeCompCanvas.getContext('2d');
  sctx.clearRect(bx, by, bw, bh);
  sctx.drawImage(strokeMaskCanvas, bx, by, bw, bh, bx, by, bw, bh);
  sctx.globalCompositeOperation = 'source-in';
  sctx.drawImage(effectCanvas, bx, by, bw, bh, bx, by, bw, bh);
  sctx.globalCompositeOperation = 'source-over';

  ctx.drawImage(committedCanvas, bx, by, bw, bh, bx, by, bw, bh);
  ctx.drawImage(strokeCompCanvas, bx, by, bw, bh, bx, by, bw, bh);
}

function bakeSingleActionToCommitted(act) {
  const W = committedCanvas.width;
  const H = committedCanvas.height;
  const cctx = committedCanvas.getContext('2d');

  if (act.shape === 'rect') {
    const x = Math.round(Math.min(act.x1, act.x2));
    const y = Math.round(Math.min(act.y1, act.y2));
    const w = Math.round(Math.abs(act.x2 - act.x1));
    const h = Math.round(Math.abs(act.y2 - act.y1));
    if (w < 2 || h < 2) return;

    if (act.effect === 'solid') {
      cctx.fillStyle = '#111111';
      cctx.fillRect(x, y, w, h);
    } else {
      prepareEffectFromSource(committedCanvas, act.effect, act.strength);
      cctx.drawImage(effectCanvas, x, y, w, h, x, y, w, h);
    }
    return;
  }

  if (act.shape === 'brush' && act.points.length > 0) {
    prepareEffectFromSource(committedCanvas, act.effect, act.strength);
    ensureStrokeCanvases(W, H);
    const mctx = strokeMaskCanvas.getContext('2d');
    mctx.clearRect(0, 0, W, H);
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';
    mctx.lineWidth = act.brushSize;
    mctx.strokeStyle = '#ffffff';
    mctx.fillStyle = '#ffffff';

    if (act.points.length === 1) {
      mctx.beginPath();
      mctx.arc(act.points[0].x, act.points[0].y, act.brushSize / 2, 0, Math.PI * 2);
      mctx.fill();
    } else {
      mctx.beginPath();
      mctx.moveTo(act.points[0].x, act.points[0].y);
      for (let i = 1; i < act.points.length; i++) {
        mctx.lineTo(act.points[i].x, act.points[i].y);
      }
      mctx.stroke();
    }

    mctx.globalCompositeOperation = 'source-in';
    mctx.drawImage(effectCanvas, 0, 0);
    mctx.globalCompositeOperation = 'source-over';
    cctx.drawImage(strokeMaskCanvas, 0, 0);
  }
}

function rebuildAllFromHistory() {
  const W = committedCanvas.width;
  const H = committedCanvas.height;
  const cctx = committedCanvas.getContext('2d');
  cctx.clearRect(0, 0, W, H);
  cctx.drawImage(baseCanvas, 0, 0);

  for (const act of state.redactions) {
    bakeSingleActionToCommitted(act);
  }

  releaseTempCanvases();

  const ectx = el.editorCanvas.getContext('2d');
  ectx.clearRect(0, 0, W, H);
  ectx.drawImage(committedCanvas, 0, 0);
}

function getCanvasCoords(e) {
  const rect = el.editorCanvas.getBoundingClientRect();
  const scaleX = el.editorCanvas.width / Math.max(1, rect.width);
  const scaleY = el.editorCanvas.height / Math.max(1, rect.height);
  return {
    x: Math.max(0, Math.min(el.editorCanvas.width, (e.clientX - rect.left) * scaleX)),
    y: Math.max(0, Math.min(el.editorCanvas.height, (e.clientY - rect.top) * scaleY)),
  };
}

// Controle unificado de ponteiros: suporta censura com 1 dedo, modo Mover e pinca de 2 dedos
const activePointers = new Map();
let pinchSession = null;
let panSession = null;

function cancelUncommittedAction() {
  if (!state.activeAction) return;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  state.activeAction = null;
  releaseTempCanvases();
  if (state.img) {
    el.editorCanvas.getContext('2d').drawImage(committedCanvas, 0, 0);
  }
}

function getTwoPointerMetrics() {
  const pts = Array.from(activePointers.values());
  const a = pts[0];
  const b = pts[1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    dist: Math.max(8, Math.hypot(dx, dy)),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}

el.canvasViewport?.addEventListener('pointerdown', (e) => {
  if (!state.img) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;

  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try {
    el.canvasViewport.setPointerCapture(e.pointerId);
  } catch {}

  if (activePointers.size >= 2) {
    // Segundo dedo tocou a tela: cancela traco inicial acidental e inicia pinca de zoom/movimento
    cancelUncommittedAction();
    panSession = null;
    const m = getTwoPointerMetrics();
    pinchSession = {
      startDist: m.dist,
      startMidX: m.midX,
      startMidY: m.midY,
      startZoom: view.zoom,
      startPanX: view.panX,
      startPanY: view.panY,
    };
    return;
  }

  if (state.shape === 'pan') {
    panSession = {
      startX: e.clientX,
      startY: e.clientY,
      startPanX: view.panX,
      startPanY: view.panY,
    };
    return;
  }

  if (e.target !== el.editorCanvas) return;

  const pt = getCanvasCoords(e);
  const W = el.editorCanvas.width;
  const H = el.editorCanvas.height;
  const scaleRef = Math.max(W, H) / 1000;

  if (state.effect !== 'solid') {
    prepareEffectFromSource(committedCanvas, state.effect, state.strength);
  }

  if (state.shape === 'rect') {
    state.activeAction = {
      shape: 'rect',
      effect: state.effect,
      strength: state.strength,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    };
  } else {
    ensureStrokeCanvases(W, H);
    strokeMaskCanvas.getContext('2d').clearRect(0, 0, W, H);
    strokeCompCanvas.getContext('2d').clearRect(0, 0, W, H);
    lastRenderedPointIdx = 0;

    state.activeAction = {
      shape: 'brush',
      effect: state.effect,
      strength: state.strength,
      brushSize: Math.max(8, Math.round(state.brushSize * scaleRef)),
      points: [pt],
    };
    if (!rafId) rafId = requestAnimationFrame(drawActiveFrame);
  }
});

el.canvasViewport?.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size >= 2 && pinchSession) {
    const m = getTwoPointerMetrics();
    const nextZoom = Math.max(1, Math.min(5, pinchSession.startZoom * (m.dist / pinchSession.startDist)));
    const ratio = nextZoom / pinchSession.startZoom;
    view.zoom = nextZoom;
    view.panX = pinchSession.startPanX * ratio + (m.midX - pinchSession.startMidX);
    view.panY = pinchSession.startPanY * ratio + (m.midY - pinchSession.startMidY);
    applyViewportTransform();
    return;
  }

  if (panSession && activePointers.size === 1) {
    if (view.zoom <= 1) return;
    view.panX = panSession.startPanX + (e.clientX - panSession.startX);
    view.panY = panSession.startPanY + (e.clientY - panSession.startY);
    applyViewportTransform();
    return;
  }

  if (!state.activeAction) return;
  const pt = getCanvasCoords(e);

  if (state.activeAction.shape === 'rect') {
    state.activeAction.x2 = pt.x;
    state.activeAction.y2 = pt.y;
  } else {
    const pts = state.activeAction.points;
    const prev = pts[pts.length - 1];
    const distSq = (pt.x - prev.x) * (pt.x - prev.x) + (pt.y - prev.y) * (pt.y - prev.y);
    if (distSq < 4) return;
    pts.push(pt);
  }

  if (!rafId) rafId = requestAnimationFrame(drawActiveFrame);
});

function handlePointerEnd(e) {
  activePointers.delete(e.pointerId);

  if (activePointers.size < 2) {
    pinchSession = null;
  }
  if (activePointers.size === 0) {
    panSession = null;
  }

  if (!state.activeAction || activePointers.size > 0) return;

  if (rafId) {
    cancelAnimationFrame(rafId);
    drawActiveFrame();
  }

  const act = state.activeAction;
  state.activeAction = null;

  if (act.shape === 'rect') {
    if (Math.abs(act.x2 - act.x1) >= 4 && Math.abs(act.y2 - act.y1) >= 4) {
      state.redactions.push(act);
      const x = Math.round(Math.min(act.x1, act.x2));
      const y = Math.round(Math.min(act.y1, act.y2));
      const w = Math.round(Math.abs(act.x2 - act.x1));
      const h = Math.round(Math.abs(act.y2 - act.y1));
      const cctx = committedCanvas.getContext('2d');
      if (act.effect === 'solid') {
        cctx.fillStyle = '#111111';
        cctx.fillRect(x, y, w, h);
      } else {
        cctx.drawImage(effectCanvas, x, y, w, h, x, y, w, h);
      }
    }
    el.editorCanvas.getContext('2d').drawImage(committedCanvas, 0, 0);
  } else if (act.points.length > 0) {
    state.redactions.push(act);
    committedCanvas.getContext('2d').drawImage(el.editorCanvas, 0, 0);
  }

  releaseTempCanvases();
  updateHistoryButtons();
}

['pointerup', 'pointercancel'].forEach((evt) => {
  el.canvasViewport?.addEventListener(evt, handlePointerEnd);
});

function updateHistoryButtons() {
  const has = state.redactions.length > 0;
  el.undoBtn.disabled = !has;
  el.clearRedactionsBtn.disabled = !has;
}

function undoLast() {
  if (state.redactions.length === 0) return;
  state.redactions.pop();
  updateHistoryButtons();
  rebuildAllFromHistory();
}

el.undoBtn.addEventListener('click', undoLast);

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoLast();
  }
});

el.clearRedactionsBtn.addEventListener('click', () => {
  state.redactions = [];
  updateHistoryButtons();
  rebuildAllFromHistory();
  showToast('Marcações removidas.');
});

el.toolShapeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.sw-btn');
  if (!btn) return;
  el.toolShapeGroup.querySelectorAll('.sw-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  state.shape = btn.dataset.shape;
  el.brushSizeRow.classList.toggle('hidden', state.shape !== 'brush');
  el.editorCanvas.classList.toggle('pan-mode', state.shape === 'pan');
});

el.effectTypeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.sw-btn');
  if (!btn) return;
  el.effectTypeGroup.querySelectorAll('.sw-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  state.effect = btn.dataset.effect;
  el.strengthWrap.classList.toggle('hidden', state.effect === 'solid');
});

el.strengthSlider.addEventListener('input', () => {
  state.strength = parseInt(el.strengthSlider.value, 10);
  el.strengthVal.textContent = String(state.strength);
});

el.brushSizeSlider.addEventListener('input', () => {
  state.brushSize = parseInt(el.brushSizeSlider.value, 10);
  el.brushSizeVal.textContent = String(state.brushSize);
});

el.exportFormatSelect.addEventListener('change', () => {
  state.format = el.exportFormatSelect.value;
  state.userPickedFormat = true;
});

el.shareLinkBtn?.addEventListener('click', async () => {
  const url = window.location.href.startsWith('http')
    ? window.location.origin + window.location.pathname
    : 'https://fox0-dev.github.io/ghostclean/';

  if (env.isMobile && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'GhostClean',
        text: 'Limpeza local de metadados EXIF, GPS e censura de imagens no navegador.',
        url,
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    el.shareLinkText.textContent = 'Copiado';
    showToast('Link copiado.');
    setTimeout(() => {
      el.shareLinkText.textContent = 'Compartilhar site';
    }, 2000);
  } catch {
    prompt('Copie o link abaixo:', url);
  }
});

function randomHex(len = 6) {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

// Codificador VP8L (RFC 9649) local para gerar WebP real no Safari/iOS onde canvas.toBlob nao suporta WebP
class Vp8lBitWriter {
  constructor(initialBytes = 65536) {
    this.buf = new Uint8Array(initialBytes);
    this.bytePos = 0;
    this.bitBuf = 0;
    this.bitCount = 0;
  }
  grow(minExtra) {
    let nextLen = this.buf.length * 2;
    while (nextLen < this.bytePos + minExtra + 8) nextLen *= 2;
    const next = new Uint8Array(nextLen);
    next.set(this.buf);
    this.buf = next;
  }
  writeBits(val, n) {
    if (n === 0) return;
    this.bitBuf |= (val & ((1 << n) - 1)) << this.bitCount;
    this.bitCount += n;
    while (this.bitCount >= 8) {
      if (this.bytePos >= this.buf.length) this.grow(4096);
      this.buf[this.bytePos++] = this.bitBuf & 0xff;
      this.bitBuf >>>= 8;
      this.bitCount -= 8;
    }
  }
  finish() {
    if (this.bitCount > 0) {
      if (this.bytePos >= this.buf.length) this.grow(16);
      this.buf[this.bytePos++] = this.bitBuf & 0xff;
      this.bitBuf = 0;
      this.bitCount = 0;
    }
    return this.buf.subarray(0, this.bytePos);
  }
}

function reverseBits(val, len) {
  let out = 0;
  for (let i = 0; i < len; i++) {
    out = (out << 1) | (val & 1);
    val >>>= 1;
  }
  return out;
}

function computeHuffmanLengths(freqs, maxBits) {
  const symbols = [];
  for (let i = 0; i < freqs.length; i++) {
    if (freqs[i] > 0) symbols.push({ sym: i, freq: freqs[i] });
  }
  const lengths = new Uint8Array(freqs.length);
  if (symbols.length === 0) {
    lengths[0] = 1;
    return { lengths, active: [0] };
  }
  if (symbols.length === 1) {
    lengths[symbols[0].sym] = 1;
    return { lengths, active: [symbols[0].sym] };
  }

  const nodes = symbols.map((s) => ({ sym: s.sym, freq: s.freq, left: null, right: null }));
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.freq - b.freq);
    const a = nodes.shift();
    const b = nodes.shift();
    nodes.push({ sym: -1, freq: a.freq + b.freq, left: a, right: b });
  }

  const rawLens = [];
  const walk = (node, depth) => {
    if (node.sym >= 0) {
      rawLens.push({ sym: node.sym, freq: node.freq, len: depth });
      return;
    }
    walk(node.left, depth + 1);
    walk(node.right, depth + 1);
  };
  walk(nodes[0], 0);

  rawLens.sort((a, b) => a.len - b.len || b.freq - a.freq);
  let clamped = false;
  for (const item of rawLens) {
    if (item.len > maxBits) {
      item.len = maxBits;
      clamped = true;
    }
  }

  if (clamped) {
    const target = 1 << maxBits;
    let kraft = 0;
    for (const item of rawLens) kraft += 1 << (maxBits - item.len);

    while (kraft > target) {
      for (let i = rawLens.length - 1; i >= 0; i--) {
        if (rawLens[i].len < maxBits) {
          kraft -= 1 << (maxBits - rawLens[i].len);
          rawLens[i].len++;
          kraft += 1 << (maxBits - rawLens[i].len);
          if (kraft <= target) break;
        }
      }
    }
    while (kraft < target) {
      for (let i = 0; i < rawLens.length; i++) {
        if (rawLens[i].len > 1) {
          const delta = 1 << (maxBits - rawLens[i].len);
          if (kraft + delta <= target) {
            rawLens[i].len--;
            kraft += delta;
            if (kraft === target) break;
          }
        }
      }
    }
  }

  const active = [];
  for (const item of rawLens) {
    lengths[item.sym] = item.len;
    active.push(item.sym);
  }
  active.sort((a, b) => a - b);
  return { lengths, active };
}

function buildCanonicalCodes(lengths) {
  let maxLen = 0;
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > maxLen) maxLen = lengths[i];
  }
  const codes = new Uint16Array(lengths.length);
  if (maxLen === 0) return codes;

  const blCount = new Uint16Array(maxLen + 1);
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 0) blCount[lengths[i]]++;
  }

  const nextCode = new Uint16Array(maxLen + 1);
  let code = 0;
  for (let bits = 1; bits <= maxLen; bits++) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }

  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len > 0) codes[sym] = reverseBits(nextCode[len]++, len);
  }
  return codes;
}

const VP8L_CL_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

function writeVp8lPrefixTree(bw, freqs) {
  const { lengths, active } = computeHuffmanLengths(freqs, 15);

  if (active.length <= 2 && active[active.length - 1] < 256) {
    bw.writeBits(1, 1);
    bw.writeBits(active.length - 1, 1);
    const s0 = active[0];
    if (s0 <= 1) {
      bw.writeBits(0, 1);
      bw.writeBits(s0, 1);
    } else {
      bw.writeBits(1, 1);
      bw.writeBits(s0, 8);
    }
    if (active.length === 2) {
      bw.writeBits(active[1], 8);
      const codes = new Uint16Array(freqs.length);
      const outLens = new Uint8Array(freqs.length);
      outLens[active[0]] = 1;
      outLens[active[1]] = 1;
      codes[active[0]] = 0;
      codes[active[1]] = 1;
      return { codes, lengths: outLens };
    }
    return { codes: new Uint16Array(freqs.length), lengths: new Uint8Array(freqs.length) };
  }

  bw.writeBits(0, 1);
  const clTokens = [];
  let i = 0;
  while (i < lengths.length) {
    const v = lengths[i];
    if (v === 0) {
      let run = 1;
      while (i + run < lengths.length && lengths[i + run] === 0 && run < 138) run++;
      if (run >= 11) {
        clTokens.push({ sym: 18, extra: run - 11, extraBits: 7 });
        i += run;
      } else if (run >= 3) {
        clTokens.push({ sym: 17, extra: run - 3, extraBits: 3 });
        i += run;
      } else {
        clTokens.push({ sym: 0, extra: 0, extraBits: 0 });
        i++;
      }
    } else {
      clTokens.push({ sym: v, extra: 0, extraBits: 0 });
      i++;
      let run = 0;
      while (i + run < lengths.length && lengths[i + run] === v && run < 6) run++;
      if (run >= 3) {
        clTokens.push({ sym: 16, extra: run - 3, extraBits: 2 });
        i += run;
      }
    }
  }

  const clFreqs = new Uint32Array(19);
  for (const t of clTokens) clFreqs[t.sym]++;
  let nonZeroCl = 0;
  for (let k = 0; k < 19; k++) if (clFreqs[k] > 0) nonZeroCl++;
  if (nonZeroCl === 1) {
    for (let k = 0; k < 19; k++) {
      if (clFreqs[k] === 0) {
        clFreqs[k] = 1;
        break;
      }
    }
  }

  const { lengths: clLengths } = computeHuffmanLengths(clFreqs, 7);
  const clCodes = buildCanonicalCodes(clLengths);

  let numCodeLengths = 19;
  while (numCodeLengths > 4 && clLengths[VP8L_CL_ORDER[numCodeLengths - 1]] === 0) {
    numCodeLengths--;
  }

  bw.writeBits(numCodeLengths - 4, 4);
  for (let k = 0; k < numCodeLengths; k++) {
    bw.writeBits(clLengths[VP8L_CL_ORDER[k]], 3);
  }
  bw.writeBits(0, 1);

  for (const t of clTokens) {
    bw.writeBits(clCodes[t.sym], clLengths[t.sym]);
    if (t.extraBits > 0) bw.writeBits(t.extra, t.extraBits);
  }

  return { codes: buildCanonicalCodes(lengths), lengths };
}

function encodeVp8lLength(len) {
  if (len <= 4) return { sym: 256 + (len - 1), extraBits: 0, extraVal: 0 };
  const l = len - 1;
  const msb = 31 - Math.clz32(l);
  const extraBits = msb - 1;
  const secondBit = (l >>> extraBits) & 1;
  return {
    sym: 256 + 2 * msb + secondBit,
    extraBits,
    extraVal: l & ((1 << extraBits) - 1),
  };
}

function encodeWebpLosslessInPlace(rgba, width, height) {
  const numPixels = width * height;
  let hasAlpha = false;

  for (let o = 0; o < rgba.length; o += 4) {
    const g = rgba[o + 1];
    rgba[o] = (rgba[o] - g) & 0xff;
    rgba[o + 2] = (rgba[o + 2] - g) & 0xff;
    if (rgba[o + 3] !== 255) hasAlpha = true;
  }

  const rowStride = width * 4;
  for (let y = height - 1; y >= 0; y--) {
    const rowBase = y * rowStride;
    for (let x = width - 1; x >= 0; x--) {
      const o = rowBase + x * 4;
      let pR = 0;
      let pG = 0;
      let pB = 0;
      let pA = 255;
      if (x > 0) {
        pR = rgba[o - 4];
        pG = rgba[o - 3];
        pB = rgba[o - 2];
        pA = rgba[o - 1];
      } else if (y > 0) {
        const u = o - rowStride;
        pR = rgba[u];
        pG = rgba[u + 1];
        pB = rgba[u + 2];
        pA = rgba[u + 3];
      }
      rgba[o] = (rgba[o] - pR) & 0xff;
      rgba[o + 1] = (rgba[o + 1] - pG) & 0xff;
      rgba[o + 2] = (rgba[o + 2] - pB) & 0xff;
      rgba[o + 3] = (rgba[o + 3] - pA) & 0xff;
    }
  }

  const px32 = new Uint32Array(rgba.buffer, rgba.byteOffset, numPixels);
  const freqG = new Uint32Array(280);
  const freqR = new Uint32Array(256);
  const freqB = new Uint32Array(256);
  const freqA = new Uint32Array(256);
  const freqD = new Uint32Array(40);

  let p = 0;
  while (p < numPixels) {
    if (p > 0 && px32[p] === px32[p - 1]) {
      const target = px32[p - 1];
      let run = 1;
      while (p + run < numPixels && run < 4096 && px32[p + run] === target) run++;
      if (run >= 3) {
        freqG[encodeVp8lLength(run).sym]++;
        freqD[1]++;
        p += run;
        continue;
      }
    }
    const o = p * 4;
    freqR[rgba[o]]++;
    freqG[rgba[o + 1]]++;
    freqB[rgba[o + 2]]++;
    freqA[rgba[o + 3]]++;
    p++;
  }

  const bw = new Vp8lBitWriter(Math.max(8192, numPixels >> 1));
  bw.writeBits(0x2f, 8);
  bw.writeBits(width - 1, 14);
  bw.writeBits(height - 1, 14);
  bw.writeBits(hasAlpha ? 1 : 0, 1);
  bw.writeBits(0, 3);

  bw.writeBits(1, 1);
  bw.writeBits(2, 2);
  bw.writeBits(1, 1);
  bw.writeBits(0, 2);
  bw.writeBits(8 - 2, 3);
  bw.writeBits(0, 1);

  const subG = new Uint32Array(280);
  subG[1] = 1;
  const subZ = new Uint32Array(256);
  subZ[0] = 1;
  const subA = new Uint32Array(256);
  subA[255] = 1;
  const subD = new Uint32Array(40);
  subD[0] = 1;
  writeVp8lPrefixTree(bw, subG);
  writeVp8lPrefixTree(bw, subZ);
  writeVp8lPrefixTree(bw, subZ);
  writeVp8lPrefixTree(bw, subA);
  writeVp8lPrefixTree(bw, subD);
  bw.writeBits(0, 1);

  bw.writeBits(0, 1);
  bw.writeBits(0, 1);

  const treeG = writeVp8lPrefixTree(bw, freqG);
  const treeR = writeVp8lPrefixTree(bw, freqR);
  const treeB = writeVp8lPrefixTree(bw, freqB);
  const treeA = writeVp8lPrefixTree(bw, freqA);
  const treeD = writeVp8lPrefixTree(bw, freqD);

  p = 0;
  while (p < numPixels) {
    if (p > 0 && px32[p] === px32[p - 1]) {
      const target = px32[p - 1];
      let run = 1;
      while (p + run < numPixels && run < 4096 && px32[p + run] === target) run++;
      if (run >= 3) {
        const ls = encodeVp8lLength(run);
        bw.writeBits(treeG.codes[ls.sym], treeG.lengths[ls.sym]);
        if (ls.extraBits > 0) bw.writeBits(ls.extraVal, ls.extraBits);
        bw.writeBits(treeD.codes[1], treeD.lengths[1]);
        p += run;
        continue;
      }
    }
    const o = p * 4;
    bw.writeBits(treeG.codes[rgba[o + 1]], treeG.lengths[rgba[o + 1]]);
    bw.writeBits(treeR.codes[rgba[o]], treeR.lengths[rgba[o]]);
    bw.writeBits(treeB.codes[rgba[o + 2]], treeB.lengths[rgba[o + 2]]);
    bw.writeBits(treeA.codes[rgba[o + 3]], treeA.lengths[rgba[o + 3]]);
    p++;
  }

  const vp8l = bw.finish();
  const pad = vp8l.length & 1;
  const riffPayloadLen = 4 + 8 + vp8l.length + pad;
  const out = new Uint8Array(8 + riffPayloadLen);
  const dv = new DataView(out.buffer);
  out.set([0x52, 0x49, 0x46, 0x46], 0);
  dv.setUint32(4, riffPayloadLen, true);
  out.set([0x57, 0x45, 0x42, 0x50], 8);
  out.set([0x56, 0x50, 0x38, 0x4c], 12);
  dv.setUint32(16, vp8l.length, true);
  out.set(vp8l, 20);
  return out;
}

// Empacota JPEG limpo em um documento PDF 1.4 sem dicionarios /Info ou /Metadata
function buildCleanPdfFromJpeg(jpegBytes, imgW, imgH) {
  const pageW = 595.28;
  const pageH = Number(((imgH / Math.max(1, imgW)) * pageW).toFixed(2));
  const contentStr = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;

  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let cursor = 0;

  const pushStr = (s) => {
    const b = enc.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = cursor;
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets[3] = cursor;
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets[4] = cursor;
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentBytes = enc.encode(contentStr);
  offsets[5] = cursor;
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('\nendstream\nendobj\n');

  const xrefPos = cursor;
  pushStr('xref\n0 6\n0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function buildCleanExport() {
  return new Promise((resolve) => {
    const W = committedCanvas.width;
    const H = committedCanvas.height;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = W;
    outCanvas.height = H;
    const octx = outCanvas.getContext('2d');

    if (state.format === 'image/jpeg' || state.format === 'application/pdf') {
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, W, H);
    }
    octx.drawImage(committedCanvas, 0, 0);

    const extMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };

    const finalize = (blob, mime) => {
      outCanvas.width = 1;
      outCanvas.height = 1;
      if (!blob) {
        resolve(null);
        return;
      }
      const ext = extMap[mime] || 'png';
      const baseName = el.anonNameToggle.checked
        ? `doc_${randomHex(6)}`
        : `${state.originalName}_limpo`;
      resolve({
        blob,
        mime,
        fileName: `${baseName}.${ext}`,
      });
    };

    if (state.format === 'application/pdf') {
      outCanvas.toBlob(
        async (jpgBlob) => {
          if (!jpgBlob) {
            finalize(null, 'application/pdf');
            return;
          }
          try {
            const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
            const pdfBytes = buildCleanPdfFromJpeg(jpgBytes, W, H);
            finalize(new Blob([pdfBytes], { type: 'application/pdf' }), 'application/pdf');
          } catch {
            finalize(null, 'application/pdf');
          }
        },
        'image/jpeg',
        0.94
      );
      return;
    }

    if (state.format === 'image/webp') {
      const encodeSoftwareWebp = () => {
        try {
          const imgData = octx.getImageData(0, 0, W, H);
          const webpBytes = encodeWebpLosslessInPlace(imgData.data, W, H);
          finalize(new Blob([webpBytes], { type: 'image/webp' }), 'image/webp');
        } catch {
          finalize(null, 'image/webp');
        }
      };

      if (!env.supportsWebpEncode) {
        encodeSoftwareWebp();
        return;
      }

      outCanvas.toBlob(
        (blob) => {
          if (blob && blob.type === 'image/webp') {
            finalize(blob, 'image/webp');
          } else {
            encodeSoftwareWebp();
          }
        },
        'image/webp',
        0.92
      );
      return;
    }

    outCanvas.toBlob(
      (blob) => {
        if (blob) {
          finalize(blob, blob.type || state.format);
        } else {
          outCanvas.toBlob((pngBlob) => finalize(pngBlob, 'image/png'), 'image/png', 1.0);
        }
      },
      state.format,
      0.94
    );
  });
}

el.downloadBtn.addEventListener('click', async () => {
  if (!state.img || state.exporting) return;
  state.exporting = true;
  el.downloadBtn.disabled = true;
  try {
    const result = await buildCleanExport();
    if (!result) {
      showToast('Falha ao gerar arquivo limpo.', true);
      return;
    }

    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(
      env.isIOS
        ? `Salvo em Arquivos: ${result.fileName}`
        : `Salvo sem metadados: ${result.fileName}`
    );
  } finally {
    state.exporting = false;
    if (state.img) el.downloadBtn.disabled = false;
  }
});

el.shareImageBtn?.addEventListener('click', async () => {
  if (!state.img || state.exporting) return;
  state.exporting = true;
  el.shareImageBtn.disabled = true;
  try {
    const result = await buildCleanExport();
    if (!result) {
      showToast('Falha ao preparar arquivo.', true);
      return;
    }

    const cleanFile = new File([result.blob], result.fileName, { type: result.mime });
    if (navigator.canShare && navigator.canShare({ files: [cleanFile] })) {
      await navigator.share({
        files: [cleanFile],
        title: result.fileName,
      });
    } else {
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(`Salvo sem metadados: ${result.fileName}`);
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    showToast('Não foi possível abrir o compartilhamento.', true);
  } finally {
    state.exporting = false;
    if (state.img && el.shareImageBtn) el.shareImageBtn.disabled = false;
  }
});
