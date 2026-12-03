import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped mjs helper
import { scanTextForSecrets } from '../../../scripts/secret-scan.mjs';

describe('Phase G5: pre-push secret scan', () => {
  it('flags secret patterns and passes clean code', () => {
    expect(scanTextForSecrets('const x = "hello";')).toEqual([]);
    expect(scanTextForSecrets('sb_secret_1234567890abcdef')).toHaveLength(1);
    expect(scanTextForSecrets('postgresql://postgres:mypass@db.example.co:5432/postgres')).toHaveLength(1);
    expect(scanTextForSecrets('-----BEGIN PRIVATE KEY-----')).toHaveLength(1);
  });
});
