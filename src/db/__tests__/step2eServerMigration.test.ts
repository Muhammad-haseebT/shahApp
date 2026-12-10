// @ts-nocheck
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Step 2e (F2) — Supabase applied migrations include nullable initial_paid', () => {
  it('supabase/migrations adds nullable initial_paid (no default) to sales and purchases', () => {
    const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(files.length).toBeGreaterThan(0);

    const allSql = files.map((f) => fs.readFileSync(path.join(migDir, f), 'utf8')).join('\n');

    expect(allSql).toMatch(
      /alter\s+table\s+(?:public\.)?sales\s+add\s+column\s+if\s+not\s+exists\s+initial_paid\s+bigint\b/i,
    );
    expect(allSql).toMatch(
      /alter\s+table\s+(?:public\.)?purchases\s+add\s+column\s+if\s+not\s+exists\s+initial_paid\s+bigint\b/i,
    );

    // Must be nullable with NO DEFAULT (ignore SQL comments)
    const initialPaidLines = allSql
      .split(/\r?\n/)
      .map((line) => line.replace(/--.*$/, '').trim())
      .filter((line) => /initial_paid/i.test(line));
    for (const line of initialPaidLines) {
      expect(line).not.toMatch(/\bdefault\b/i);
      expect(line).not.toMatch(/\bnot\s+null\b/i);
    }
  });
});
