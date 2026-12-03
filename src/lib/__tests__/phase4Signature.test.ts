import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { settingsRepo } from '../../repositories';
import {
  DEFAULT_SIGNATURE_TOGGLES,
  getSignatureSettings,
  processSignaturePixels,
  renderSignatureBlock,
  saveSignatureSettings,
  validateSignatureFile,
} from '../signature';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'u1',
  name: 'Owner',
  role: 'owner',
  business_id: 'biz_default',
  business_name: 'Test Business',
};

describe('Phase 4: Signature validation, processing, persistence, and PDF toggle', () => {
  beforeEach(async () => {
    await db.app_settings.clear();
    await seedDatabaseIfEmpty();
  });

  it('validates real file type and size', () => {
    expect(validateSignatureFile({ type: 'image/png', size: 1024 })).toBeNull();
    expect(validateSignatureFile({ type: 'image/jpeg', size: 1024 })).toBeNull();
    expect(validateSignatureFile({ type: 'image/svg+xml', size: 1024 })).toMatch(/Only PNG or JPG/i);
    expect(validateSignatureFile({ type: 'image/png', size: 0 })).toMatch(/empty/i);
    expect(validateSignatureFile({ type: 'image/png', size: 6 * 1024 * 1024 })).toMatch(/5 MB/i);
  });

  it('removes white paper background and auto-crops to ink', () => {
    // 20x20 white image with a 2x2 dark ink block at (10,10)-(11,11)
    const w = 20;
    const h = 20;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 250;
      data[i * 4 + 1] = 250;
      data[i * 4 + 2] = 250;
      data[i * 4 + 3] = 255;
    }
    for (const [x, y] of [[10, 10], [11, 10], [10, 11], [11, 11]]) {
      const idx = (y * w + x) * 4;
      data[idx] = 20;
      data[idx + 1] = 30;
      data[idx + 2] = 80;
      data[idx + 3] = 255;
    }

    const res = processSignaturePixels(data, w, h, 2);
    // Cropped to 2x2 ink + 2px padding on each side = 6x6
    expect(res.width).toBe(6);
    expect(res.height).toBe(6);
    // Corner pixel (0,0) in cropped output was white paper -> alpha 0
    expect(res.data[3]).toBe(0);
    // Center ink pixel (2,2) keeps ink color and high alpha
    const inkIdx = (2 * 6 + 2) * 4;
    expect(res.data[inkIdx]).toBe(20);
    expect(res.data[inkIdx + 3]).toBeGreaterThan(200);
  });

  it('persists signature through exportJSON -> eraseAllLocalData -> importJSON and respects toggles', async () => {
    const fakePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await saveSignatureSettings(
      {
        dataUrl: fakePng,
        toggles: { ...DEFAULT_SIGNATURE_TOGGLES, invoice: true, purchase: false },
      },
      TEST_USER
    );

    expect(renderSignatureBlock('invoice')).toContain(fakePng);
    expect(renderSignatureBlock('purchase')).not.toContain(fakePng);

    const exported = await settingsRepo.exportJSON();
    await settingsRepo.eraseAllLocalData();
    await settingsRepo.importJSON(exported);

    const restored = getSignatureSettings();
    expect(restored.dataUrl).toBe(fakePng);
    expect(restored.toggles.invoice).toBe(true);
    expect(restored.toggles.purchase).toBe(false);
  });
});
