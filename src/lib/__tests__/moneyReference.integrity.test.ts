import { describe, expect, it } from 'vitest';
// The four frozen money reference files, loaded as raw source (never executed from here).
import partyLedgerSrc from '../money/partyLedger.ts?raw';
import partyLedgerTestSrc from '../money/partyLedger.test.ts?raw';
import partyLedgerPolicySrc from '../money/partyLedgerPolicy.ts?raw';
import partyLedgerPolicyTestSrc from '../money/partyLedgerPolicy.test.ts?raw';

/**
 * SHA-256 over the LF-normalized source (CRLF -> LF before hashing) so the
 * expected digests are stable across Windows/Unix checkouts.
 */
async function sha256Lf(src: string): Promise<string> {
  const lf = src.replace(/\r\n/g, '\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(lf));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('money reference integrity (frozen files, SHA-256 of LF-normalized source)', () => {
  it('partyLedger.ts matches frozen SHA-256', async () => {
    expect(await sha256Lf(partyLedgerSrc)).toBe(
      '6b704506dd12b859a9e868a80888ebda9b9574e86a9f59fe5abf28b2cbfc30cb'
    );
  });

  it('partyLedger.test.ts matches frozen SHA-256', async () => {
    expect(await sha256Lf(partyLedgerTestSrc)).toBe(
      '8bb8b890e3bc7e77670eca42e8af306b21d96383e3f9b384f605d135e70ebd98'
    );
  });

  it('partyLedgerPolicy.ts matches frozen SHA-256', async () => {
    expect(await sha256Lf(partyLedgerPolicySrc)).toBe(
      '909ff5ddd21656e066f92adefa09f2c04dcb56a8d01838c6eb5404dcbb8b5591'
    );
  });

  it('partyLedgerPolicy.test.ts matches frozen SHA-256', async () => {
    expect(await sha256Lf(partyLedgerPolicyTestSrc)).toBe(
      '081410d16567b120fa8c27e7ac2acc8bad1bf28f27c0a8211503e71bb51cf83a'
    );
  });
});
