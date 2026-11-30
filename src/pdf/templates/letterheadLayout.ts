import { getBusinessProfile } from '../../lib/businessProfile';
import { formatDisplayDate, getTodayISODate } from '../../lib/formatters';

export interface PdfGenerationResult {
  blob: Blob;
  pageCount: number;
  filename: string;
}

export interface LetterheadBands {
  headerDataUrl: string;
  headerAspect: number;
  footerDataUrl: string;
  footerAspect: number;
}

let cachedBands: LetterheadBands | null = null;

async function loadImageAsDataUrl(src: string): Promise<{ dataUrl: string; aspect: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Image load timeout: ${src}`)), 2000);
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => {
      clearTimeout(timer);
      resolve(el);
    };
    el.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`Failed to load ${src}`));
    };
    el.src = src;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error(`Empty image: ${src}`);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/png'), aspect: h / w };
}

export async function loadLetterheadBands(): Promise<LetterheadBands | null> {
  if (cachedBands) return cachedBands;
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;

  const probeCanvas = document.createElement('canvas');
  if (!probeCanvas.getContext('2d')) return null;

  try {
    const [header, footer] = await Promise.all([
      loadImageAsDataUrl('/assets/letterhead-header.png'),
      loadImageAsDataUrl('/assets/letterhead-footer.png'),
    ]);
    cachedBands = {
      headerDataUrl: header.dataUrl,
      headerAspect: header.aspect,
      footerDataUrl: footer.dataUrl,
      footerAspect: footer.aspect,
    };
    return cachedBands;
  } catch {
    return null;
  }
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackHeaderHtml(): string {
  const p = getBusinessProfile();
  return `
    <div style="border-bottom:2px solid #0B193D;padding:14px 32px 10px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:16pt;font-weight:800;color:#8B1E24;">${escapeHtml(p.business_name)}</div>
        <div style="font-size:10.5pt;color:#0B193D;font-weight:600;">${escapeHtml(p.owner_name)}</div>
        <div style="font-size:9pt;color:#4B5563;">${escapeHtml(p.phone_1)} | ${escapeHtml(p.phone_2)}</div>
      </div>
      <div style="font-size:15pt;font-weight:700;color:#0B193D;" dir="rtl">${escapeHtml(p.name_urdu)}</div>
    </div>
  `;
}

function buildFallbackFooterHtml(): string {
  const p = getBusinessProfile();
  return `
    <div style="border-top:2px solid #8B1E24;padding:8px 32px;font-size:9pt;color:#0B193D;text-align:center;">
      ${escapeHtml(p.address)}
    </div>
  `;
}

export function buildPageShell(
  bands: LetterheadBands | null,
  bodyHtml: string,
  refNo?: string,
  dateStr?: string,
  refLabel = 'Ref #:',
  pageMeta?: { pageNumber: number; totalPages: number; generatedDate?: string }
): HTMLDivElement {
  const page = document.createElement('div');
  page.style.width = '794px';
  page.style.minHeight = '1123px';
  page.style.height = '1123px';
  page.style.background = '#FFFFFF';
  page.style.color = '#111827';
  page.style.fontFamily = 'Inter, system-ui, -apple-system, sans-serif';
  page.style.display = 'flex';
  page.style.flexDirection = 'column';
  page.style.justifyContent = 'space-between';
  page.style.boxSizing = 'border-box';
  page.style.position = 'relative';

  const headerImgHtml = bands
    ? `<div style="width:100%;">
        <img src="${bands.headerDataUrl}" style="width:100%;height:auto;display:block;" />
      </div>`
    : buildFallbackHeaderHtml();

  const refDateRowHtml =
    refNo || dateStr
      ? `<div style="padding:10px 32px 6px;display:flex;justify-content:space-between;align-items:flex-end;gap:24px;">
          <div style="display:flex;align-items:flex-end;gap:8px;">
            <span style="font-family:Georgia,'Times New Roman',serif;font-weight:700;font-style:italic;font-size:11pt;color:#0B193D;line-height:1.25;padding-bottom:3px;">${escapeHtml(refLabel)}</span>
            <div style="display:inline-flex;flex-direction:column;min-width:128px;">
              <span style="padding:0 4px 2px;font-size:11pt;font-weight:600;color:#111827;line-height:1.25;">${escapeHtml(refNo ?? '')}</span>
              <div style="height:1.2px;background:#0B193D;margin-top:2px;width:100%;"></div>
            </div>
          </div>
          <div style="display:flex;align-items:flex-end;gap:8px;">
            <span style="font-family:Georgia,'Times New Roman',serif;font-weight:700;font-style:italic;font-size:11pt;color:#0B193D;line-height:1.25;padding-bottom:3px;">Date:</span>
            <div style="display:inline-flex;flex-direction:column;min-width:116px;">
              <span style="padding:0 4px 2px;font-size:11pt;font-weight:600;color:#111827;line-height:1.25;text-align:right;">${escapeHtml(dateStr ?? '')}</span>
              <div style="height:1.2px;background:#0B193D;margin-top:2px;width:100%;"></div>
            </div>
          </div>
        </div>`
      : '';

  const genDate = pageMeta?.generatedDate || formatDisplayDate(getTodayISODate());
  const pageFooterMetaHtml = pageMeta
    ? `<div style="padding:4px 32px 4px;display:flex;justify-content:space-between;align-items:center;font-size:8.5pt;color:#6B7280;">
        <span>Generated on ${escapeHtml(genDate)}</span>
        <span>Page ${pageMeta.pageNumber} of ${pageMeta.totalPages}</span>
      </div>`
    : '';

  const footerHtml = bands
    ? `<div style="width:100%;background:#FFFFFF;">
        <img src="${bands.footerDataUrl}" style="width:100%;height:auto;display:block;" />
      </div>`
    : buildFallbackFooterHtml();

  page.innerHTML = `
    <div>${headerImgHtml}${refDateRowHtml}</div>
    <div style="flex:1;padding:12px 32px;overflow:hidden;">${bodyHtml}</div>
    <div>${pageFooterMetaHtml}${footerHtml}</div>
  `;
  return page;
}

export async function renderHtmlPagesToPdf(
  pageBodies: string[],
  filename: string,
  options?: { refNo?: string; dateStr?: string; refLabel?: string }
): Promise<PdfGenerationResult> {
  const [{ jsPDF }, html2canvasMod, bands] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
    loadLetterheadBands(),
  ]);
  const html2canvas = html2canvasMod.default;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.zIndex = '-1';
  document.body.appendChild(container);

  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
    for (let i = 0; i < pageBodies.length; i++) {
      if (i > 0) pdf.addPage();
      const pageEl = buildPageShell(
        bands,
        pageBodies[i],
        options?.refNo,
        options?.dateStr,
        options?.refLabel,
        { pageNumber: i + 1, totalPages: pageBodies.length }
      );
      container.appendChild(pageEl);

      try {
        const probe = document.createElement('canvas');
        if (!probe.getContext('2d')) throw new Error('Canvas 2D unavailable');
        const canvas = await html2canvas(pageEl, {
          scale: 3,
          useCORS: true,
          backgroundColor: '#FFFFFF',
          logging: false,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.9);
        if (imgData && imgData.startsWith('data:image/')) {
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
        } else {
          throw new Error('Empty canvas');
        }
      } catch {
        const profile = getBusinessProfile();
        pdf.setFontSize(14);
        pdf.text(profile.business_name, 15, 20);
        pdf.setFontSize(10);
        const plain = pageEl.textContent?.replace(/\s+/g, ' ').trim().slice(0, 600) ?? '';
        pdf.text(plain, 15, 32, { maxWidth: 180 });
      }
      container.removeChild(pageEl);
    }
  } finally {
    document.body.removeChild(container);
  }

  const blob = pdf.output('blob');
  return { blob, pageCount: pageBodies.length, filename };
}

export async function shareOrDownloadPdf(
  result: PdfGenerationResult,
  preferShare: boolean
): Promise<'shared' | 'downloaded'> {
  const file = new File([result.blob], result.filename, { type: 'application/pdf' });
  if (
    preferShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: result.filename });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
