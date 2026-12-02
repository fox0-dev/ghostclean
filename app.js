const el = {
  fileInput: document.getElementById('fileInput'),
  brandHomeBtn: document.getElementById('brandHomeBtn'),
  demoExifBtn: document.getElementById('demoExifBtn'),
  downloadBtn: document.getElementById('downloadBtn'),
  shareLinkBtn: document.getElementById('shareLinkBtn'),
  shareLinkText: document.getElementById('shareLinkText'),
  offlineModalBtn: document.getElementById('offlineModalBtn'),
  installBtnLabel: document.getElementById('installBtnLabel'),
  offlineModal: document.getElementById('offlineModal'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  pwaInstallTriggerBtn: document.getElementById('pwaInstallTriggerBtn'),
  pwaInstallHint: document.getElementById('pwaInstallHint'),
  toastContainer: document.getElementById('toastContainer'),
  landingView: document.getElementById('landingView'),
  workbenchView: document.getElementById('workbenchView'),
  dropZone: document.getElementById('dropZone'),
  workbenchDropZone: document.getElementById('workbenchDropZone'),
  editorCanvas: document.getElementById('editorCanvas'),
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
};

const state = {
  img: null,
  originalName: 'documento',
  shape: 'rect',
  effect: 'pixelate',
  strength: 18,
  brushSize: 36,
  format: 'image/png',
  redactions: [],
  activeAction: null,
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

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (location.protocol === 'file:') {
  el.offlineModalBtn?.classList.add('hidden');
}

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (el.installBtnLabel) el.installBtnLabel.textContent = 'Instalar app';
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  el.offlineModal.classList.add('hidden');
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
  } else {
    el.pwaInstallHint.innerHTML =
      'Abra o menu do navegador no canto superior direito e clique em <strong>Instalar página como aplicativo</strong>, ou baixe o .ZIP abaixo.';
  }
});

el.brandHomeBtn?.addEventListener('click', () => {
  if (!state.img) return;
  state.img = null;
  state.redactions = [];
  state.activeAction = null;
  el.workbenchView.classList.add('hidden');
  el.landingView.classList.remove('hidden');
});

function readAscii(view, offset, length) {
  let out = '';
  const max = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < max; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function parseTiffSection(view, tiffStart) {
  const findings = [];
  if (tiffStart + 8 > view.byteLength) return findings;

  const byteOrder = view.getUint16(tiffStart, false);
  const little = byteOrder === 0x4949;
  if (!little && byteOrder !== 0x4D4D) return findings;

  const getU16 = (off) => (off + 2 <= view.byteLength ? view.getUint16(off, little) : 0);
  const getU32 = (off) => (off + 4 <= view.byteLength ? view.getUint32(off, little) : 0);

  const readRational = (off) => {
    if (off + 8 > view.byteLength) return 0;
    const num = getU32(off);
    const den = getU32(off + 4);
    return den === 0 ? 0 : num / den;
  };

  const readStringEntry = (count, valueOffsetField) => {
    if (count <= 0 || count > 512) return '';
    const strOffset = count <= 4 ? valueOffsetField : tiffStart + getU32(valueOffsetField);
    if (strOffset < 0 || strOffset >= view.byteLength) return '';
    return readAscii(view, strOffset, count);
  };

  const meta = {};
  let exifIfdOffset = 0;
  let gpsIfdOffset = 0;

  const parseIfd = (ifdRelOffset, mode) => {
    const dirStart = tiffStart + ifdRelOffset;
    if (dirStart + 2 > view.byteLength) return;
    const entries = Math.min(120, getU16(dirStart));

    for (let i = 0; i < entries; i++) {
      const entryOff = dirStart + 2 + i * 12;
      if (entryOff + 12 > view.byteLength) break;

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

function inspectBinaryMetadata(buffer, fileName) {
  const view = new DataView(buffer);
  const findings = [];

  if (/whatsapp|telegram|screenshot|captura|img_\d{6,}|pxl_\d{6,}|\d{4}-\d{2}-\d{2}/i.test(fileName)) {
    findings.push({
      key: 'NOME DO ARQUIVO',
      val: `${fileName} (entrega origem/data)`,
      risk: true,
    });
  }

  if (view.byteLength > 4 && view.getUint16(0, false) === 0xFFD8) {
    let offset = 2;
    let hasXmp = false;
    let hasIptc = false;

    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xFF) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xDA || marker === 0xD9) break;

      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

      if (marker === 0xE1) {
        const header = readAscii(view, offset + 4, 6);
        if (header === 'Exif') {
          const exifFindings = parseTiffSection(view, offset + 10);
          findings.push(...exifFindings);
          if (exifFindings.length === 0) {
            findings.push({ key: 'BLOCO EXIF', val: `${segLen} bytes gravados`, risk: true });
          }
        } else if (readAscii(view, offset + 4, 28).includes('ns.adobe.com/xap')) {
          hasXmp = true;
        }
      } else if (marker === 0xED) {
        hasIptc = true;
      } else if (marker === 0xFE) {
        const comment = readAscii(view, offset + 4, Math.min(80, segLen - 2));
        if (comment) findings.push({ key: 'COMENTÁRIO JPEG', val: comment, risk: true });
      }

      offset += 2 + segLen;
    }

    if (hasXmp) findings.push({ key: 'DADOS XMP', val: 'Histórico de edição presente', risk: true });
    if (hasIptc) findings.push({ key: 'DADOS IPTC', val: 'Cabeçalho editorial presente', risk: true });
  }

  if (view.byteLength > 8 && view.getUint32(0, false) === 0x89504E47) {
    let offset = 8;
    let textChunks = 0;
    while (offset + 8 <= view.byteLength) {
      const len = view.getUint32(offset, false);
      const type = readAscii(view, offset + 4, 4);
      if (type === 'eXIf' && offset + 8 + len <= view.byteLength) {
        findings.push(...parseTiffSection(view, offset + 8));
      } else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        textChunks++;
      } else if (type === 'tIME' && len >= 7) {
        const yr = view.getUint16(offset + 8, false);
        const mo = String(view.getUint8(offset + 10)).padStart(2, '0');
        const dy = String(view.getUint8(offset + 11)).padStart(2, '0');
        findings.push({ key: 'DATA PNG (tIME)', val: `${dy}/${mo}/${yr}`, risk: true });
      }
      if (type === 'IEND') break;
      offset += 12 + len;
    }
    if (textChunks > 0) {
      findings.push({ key: 'TEXTO EMBUTIDO PNG', val: `${textChunks} bloco(s) de metadados`, risk: true });
    }
  }

  if (view.byteLength > 12 && readAscii(view, 0, 4) === 'RIFF' && readAscii(view, 8, 4) === 'WEBP') {
    let offset = 12;
    while (offset + 8 <= view.byteLength) {
      const fourCC = readAscii(view, offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      if (fourCC === 'EXIF' && offset + 8 + chunkSize <= view.byteLength) {
        const start = readAscii(view, offset + 8, 4) === 'Exif' ? offset + 14 : offset + 8;
        findings.push(...parseTiffSection(view, start));
      } else if (fourCC.trim() === 'XMP') {
        findings.push({ key: 'XMP WEBP', val: `${chunkSize} bytes`, risk: true });
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  return findings;
}

function renderMetadataReport(findings) {
  el.metadataBox.innerHTML = '';

  if (findings.length === 0) {
    el.scanStatusBanner.className = 'status-banner clean';
    el.scanStatusText.textContent = 'Nenhum rastro oculto detectado';
    const note = document.createElement('p');
    note.className = 'empty-ledger-note';
    note.textContent = 'Não há coordenadas GPS nem dados EXIF neste arquivo. Você ainda pode usar as ferramentas acima para cobrir informações na imagem.';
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

function syncCanvasDimensions(w, h) {
  baseCanvas.width = w;
  baseCanvas.height = h;
  committedCanvas.width = w;
  committedCanvas.height = h;
  effectCanvas.width = w;
  effectCanvas.height = h;
  strokeMaskCanvas.width = w;
  strokeMaskCanvas.height = h;
  strokeCompCanvas.width = w;
  strokeCompCanvas.height = h;
  el.editorCanvas.width = w;
  el.editorCanvas.height = h;
}

async function loadImageFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Formato inválido. Use JPG, PNG, WebP, BMP ou GIF.', true);
    return;
  }

  try {
    const buffer = await file.arrayBuffer();
    const findings = inspectBinaryMetadata(buffer, file.name);
    const sizeKB = Math.max(1, Math.round(file.size / 1024));

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const W = img.naturalWidth;
      const H = img.naturalHeight;

      state.img = img;
      state.originalName = file.name.replace(/\.[^/.]+$/, '') || 'documento';
      state.redactions = [];
      state.activeAction = null;

      syncCanvasDimensions(W, H);

      const bctx = baseCanvas.getContext('2d');
      bctx.clearRect(0, 0, W, H);
      bctx.drawImage(img, 0, 0);

      const cctx = committedCanvas.getContext('2d');
      cctx.clearRect(0, 0, W, H);
      cctx.drawImage(baseCanvas, 0, 0);

      const ectx = el.editorCanvas.getContext('2d');
      ectx.clearRect(0, 0, W, H);
      ectx.drawImage(committedCanvas, 0, 0);

      el.fileMetaLine.textContent = `${W}x${H}px / ${sizeKB} KB`;

      renderMetadataReport(findings);
      el.landingView.classList.add('hidden');
      el.workbenchView.classList.remove('hidden');
      el.downloadBtn.disabled = false;

      updateHistoryButtons();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('Erro ao abrir a imagem.', true);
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
  ctx.font = '700 18px Inter, Segoe UI, sans-serif';
  ctx.fillText('COMPROVANTE DE TRANSFERÊNCIA  /  EXEMPLO', 182, 90);

  ctx.fillStyle = '#555550';
  ctx.font = '500 14px Inter, Segoe UI, sans-serif';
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
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(k, 182, y);

    ctx.fillStyle = '#111111';
    ctx.font = '600 15px Consolas, monospace';
    ctx.fillText(v, 390, y);
  });

  c.toBlob(async (blob) => {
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

// Pré-calcula o efeito na GPU usando downscale em etapas (sem CSS filter lento no pointermove)
function prepareEffectFromSource(sourceCanvas, effectType, strength) {
  const W = sourceCanvas.width;
  const H = sourceCanvas.height;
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
    return;
  }

  // Desfoque rápido em 2 estágios via interpolação de hardware (muito mais leve que CSS blur)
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

  // Traço incremental: desenha apenas o novo trecho e atualiza só a caixa suja (dirty rect)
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

el.editorCanvas.addEventListener('pointerdown', (e) => {
  if (!state.img) return;
  const pt = getCanvasCoords(e);
  const W = el.editorCanvas.width;
  const H = el.editorCanvas.height;
  const scaleRef = Math.max(W, H) / 1000;

  // Gera o mapa de mosaico/desfoque uma única vez no clique inicial
  prepareEffectFromSource(committedCanvas, state.effect, state.strength);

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
  try { el.editorCanvas.setPointerCapture(e.pointerId); } catch {}
});

el.editorCanvas.addEventListener('pointermove', (e) => {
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

['pointerup', 'pointercancel'].forEach((evt) => {
  el.editorCanvas.addEventListener(evt, () => {
    if (!state.activeAction) return;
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

    updateHistoryButtons();
  });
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
});

el.shareLinkBtn?.addEventListener('click', async () => {
  const url = window.location.href.startsWith('http')
    ? window.location.href
    : 'https://fox0-dev.github.io/ghostclean/';
  try {
    await navigator.clipboard.writeText(url);
    el.shareLinkText.textContent = 'Copiado';
    showToast('Link copiado.');
    setTimeout(() => { el.shareLinkText.textContent = 'Copiar link'; }, 2000);
  } catch {
    prompt('Copie o link abaixo:', url);
  }
});

function randomHex(len = 6) {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

el.downloadBtn.addEventListener('click', () => {
  if (!state.img) return;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = committedCanvas.width;
  outCanvas.height = committedCanvas.height;
  const octx = outCanvas.getContext('2d');
  if (state.format === 'image/jpeg') {
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  }
  octx.drawImage(committedCanvas, 0, 0);

  const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

  const triggerSave = (blob, mime) => {
    const ext = extMap[mime] || 'png';
    const baseName = el.anonNameToggle.checked
      ? `doc_${randomHex(6)}`
      : `${state.originalName}_limpo`;
    const fileName = `${baseName}.${ext}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast(`Salvo sem metadados: ${fileName}`);
  };

  outCanvas.toBlob(
    (blob) => {
      if (blob) {
        triggerSave(blob, state.format);
      } else {
        outCanvas.toBlob((pngBlob) => {
          if (pngBlob) triggerSave(pngBlob, 'image/png');
        }, 'image/png', 1.0);
      }
    },
    state.format,
    0.96
  );
});
