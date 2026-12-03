import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /postgresql:\/\/[^:\s]+:[^@\s]+@/,
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /sk_live_[A-Za-z0-9]{10,}/,
  /ghp_[A-Za-z0-9]{20,}/,
];

export function scanTextForSecrets(text) {
  const hits = [];
  for (const re of PATTERNS) {
    if (re.test(text)) hits.push(re.source);
  }
  return hits;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const files = execSync('git ls-files', { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const findings = [];
  for (const f of files) {
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) continue;
    if (f === 'src/lib/__tests__/secretScan.test.ts') continue;
    if (/\.(png|jpg|jpeg|pdf|woff2?|ico|svg)$/i.test(f)) continue;
    const content = fs.readFileSync(f, 'utf8');
    const hits = scanTextForSecrets(content);
    if (hits.length > 0) findings.push({ file: f, patterns: hits });
  }
  if (findings.length > 0) {
    console.error('Secret patterns detected in tracked files:', findings);
    process.exit(1);
  }
  console.log(`Secret scan clean across ${files.length} tracked files.`);
}
