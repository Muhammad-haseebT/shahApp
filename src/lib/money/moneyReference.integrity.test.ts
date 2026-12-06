// @ts-nocheck
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EXPECTED_HASHES = {
  'partyLedger.ts': '6b704506dd12b859a9e868a80888ebda9b9574e86a9f59fe5abf28b2cbfc30cb',
  'partyLedger.test.ts': '8bb8b890e3bc7e77670eca42e8af306b21d96383e3f9b384f605d135e70ebd98',
} as const;

function sha256Normalized(filePath: string): string {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

describe('money reference integrity', () => {
  for (const [filename, expected] of Object.entries(EXPECTED_HASHES)) {
    it(`matches SHA-256 for ${filename}`, () => {
      const fullPath = path.resolve(__dirname, filename);
      expect(sha256Normalized(fullPath)).toBe(expected);
    });
  }
});
