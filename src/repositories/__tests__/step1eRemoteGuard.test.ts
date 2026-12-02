// @ts-nocheck
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('ALLOW_REMOTE_DB=yes guard on remote scripts', () => {
  const scripts = [
    'scripts/migrate.mjs',
    'scripts/create-owner.mjs',
    'scripts/reset-remote-test-data.mjs',
  ];

  for (const relPath of scripts) {
    it(`${relPath} refuses to run without ALLOW_REMOTE_DB=yes`, () => {
      const absPath = path.resolve(process.cwd(), relPath);
      const env = { ...process.env };
      delete env.ALLOW_REMOTE_DB;
      expect(() =>
        execFileSync(process.execPath, [absPath], { env, stdio: 'pipe' })
      ).toThrow(/Remote DB access blocked/);
    });
  }
});
