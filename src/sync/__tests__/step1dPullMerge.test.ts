// @ts-expect-error node:fs is available in vitest
import fs from 'node:fs';
// @ts-expect-error node:path is available in vitest
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { mergeAppSettingsPull } from '../syncEngine';

describe('Step 1d — pull merge & DRAFT SQL (T6, T8)', () => {
  it('T6: mergeAppSettingsPull handles local/server/pending/stale/duplicates', () => {
    const local = [
      { id: 'loc1', business_id: 'b1', key: 'K', value: 'L', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null },
    ];
    const server = [
      { id: 's1', business_id: 'b1', key: 'K', value: 'S1', updated_at: '2026-12-02T10:00:00.000Z', deleted_at: null },
      { id: 's2', business_id: 'b1', key: 'K', value: 'S2', updated_at: '2026-12-03T10:00:00.000Z', deleted_at: null },
    ];

    // (a) pendingKeys empty -> put into loc1
    const a = mergeAppSettingsPull(local, server, new Set());
    expect(a.toSoftDeleteLocalIds).toEqual([]);
    expect(a.toPut).toHaveLength(1);
    expect(a.toPut[0].id).toBe('loc1');
    expect(a.toPut[0].value).toBe('S2');

    // (b) key in pendingKeys -> no put
    const b = mergeAppSettingsPull(local, server, new Set(['b1\0K']));
    expect(b.toPut).toEqual([]);

    // (c) server older than local -> no put
    const c = mergeAppSettingsPull(
      local,
      [{ id: 's0', business_id: 'b1', key: 'K', value: 'OLD', updated_at: '2026-11-30T10:00:00.000Z', deleted_at: null }],
      new Set(),
    );
    expect(c.toPut).toEqual([]);

    // (d) & (e) no local row, 2 server duplicates -> 1 put (newest s2)
    const d = mergeAppSettingsPull([], server, new Set());
    expect(d.toPut).toHaveLength(1);
    expect(d.toPut[0].id).toBe('s2');
  });

  it('T8: DRAFT SQL exists, marked DRAFT, has initial_paid, and no uncommented CREATE UNIQUE INDEX', () => {
    const sql = fs.readFileSync(path.resolve('supabase/drafts/20261208_money_v2_DRAFT.sql'), 'utf8');
    expect(sql).toContain('DRAFT - DO NOT APPLY');
    expect(sql).toContain('initial_paid integer');
    const createIdxLines = sql.split(/\r?\n/).filter((l: string) => l.includes('CREATE UNIQUE INDEX'));
    expect(createIdxLines.length).toBeGreaterThan(0);
    for (const line of createIdxLines) {
      expect(line.trim().startsWith('--')).toBe(true);
    }
  });
});
