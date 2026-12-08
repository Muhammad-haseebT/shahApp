import { db } from '../db/database';
import { getCachedSetting, persistAppSetting } from './appSettingsCache';
import type { CurrentUser } from '../types/models';

export interface SignatureToggles {
  invoice: boolean;
  reports: boolean;
  estimate: boolean;
  statements: boolean;
  purchase: boolean;
}

export interface SignatureSettings {
  dataUrl: string | null;
  toggles: SignatureToggles;
}

export const DEFAULT_SIGNATURE_TOGGLES: SignatureToggles = {
  invoice: true,
  reports: true,
  estimate: false,
  statements: false,
  purchase: false,
};

export const SIGNATURE_SETTING_KEY = 'signature_settings';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_SAVED_DATA_URL_CHARS = 280_000; // ~200 KB binary PNG

export function validateSignatureFile(file: { type: string; size: number; name?: string }): string | null {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg'];
  if (!allowed.includes(file.type.toLowerCase())) {
    return 'Only PNG or JPG images are allowed.';
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Signature image must be 5 MB or smaller.';
  }
  return null;
}

/**
 * Pure pixel processor: removes light paper background (alpha from darkness)
 * and auto-crops to the ink bounding box with padding.
 */
export function processSignaturePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  padding = 8
): { data: Uint8ClampedArray; width: number; height: number } {
  const out = new Uint8ClampedArray(data.length);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a === 0) continue;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Light paper (>215) becomes transparent; darker ink keeps colour and gets alpha
      const darkness = Math.max(0, Math.min(255, Math.round(((220 - lum) / 220) * 255 * 1.4)));
      const newAlpha = Math.min(a, darkness);

      if (newAlpha > 8) {
        out[idx] = r;
        out[idx + 1] = g;
        out[idx + 2] = b;
        out[idx + 3] = newAlpha;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { data: out, width, height };
  }

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

  const cropped = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y++) {
    const srcStart = ((cropY + y) * width + cropX) * 4;
    const dstStart = y * cropW * 4;
    cropped.set(out.subarray(srcStart, srcStart + cropW * 4), dstStart);
  }

  return { data: cropped, width: cropW, height: cropH };
}

export async function processSignatureFileToDataUrl(file: File): Promise<string> {
  const err = validateSignatureFile(file);
  if (err) throw new Error(err);

  const bitmap = await createImageBitmap(file);
  const maxW = 900;
  const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const processed = processSignaturePixels(imgData.data, targetW, targetH);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = processed.width;
  outCanvas.height = processed.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Canvas 2D context unavailable.');
  const outImg = outCtx.createImageData(processed.width, processed.height);
  outImg.data.set(processed.data);
  outCtx.putImageData(outImg, 0, 0);

  const dataUrl = outCanvas.toDataURL('image/png');
  if (dataUrl.length > MAX_SAVED_DATA_URL_CHARS) {
    throw new Error('Processed signature exceeds 200 KB limit. Please crop closer or use a smaller image.');
  }
  return dataUrl;
}

export function getSignatureSettings(): SignatureSettings {
  const raw = getCachedSetting<Partial<SignatureSettings> | null>(SIGNATURE_SETTING_KEY, null);
  return {
    dataUrl: typeof raw?.dataUrl === 'string' ? raw.dataUrl : null,
    toggles: {
      ...DEFAULT_SIGNATURE_TOGGLES,
      ...(raw?.toggles ?? {}),
    },
  };
}

export async function saveSignatureSettings(
  settings: SignatureSettings,
  user: CurrentUser
): Promise<void> {
  await persistAppSetting(SIGNATURE_SETTING_KEY, settings, user);
}

export async function loadSignatureSettingsFromDb(): Promise<SignatureSettings> {
  const rows = await db.app_settings
    .where('key')
    .equals(SIGNATURE_SETTING_KEY)
    .filter((r) => r.deleted_at === null)
    .toArray();
  const row = rows.sort(
    (a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id)
  )[0];
  if (!row || !row.value) return getSignatureSettings();
  const raw = row.value as Partial<SignatureSettings>;
  return {
    dataUrl: typeof raw.dataUrl === 'string' ? raw.dataUrl : null,
    toggles: {
      ...DEFAULT_SIGNATURE_TOGGLES,
      ...(raw.toggles ?? {}),
    },
  };
}

export function renderSignatureBlock(docType: keyof SignatureToggles): string {
  const sig = getSignatureSettings();
  if (sig.dataUrl && sig.toggles[docType]) {
    return `<div class="sig-block"><img src="${sig.dataUrl}" alt="Authorized Signature" style="max-height:48px;object-fit:contain;display:block;margin-bottom:4px;" /><div>Authorized Signature</div></div>`;
  }
  return '<div>Authorized Signature: ___________________________</div>';
}
