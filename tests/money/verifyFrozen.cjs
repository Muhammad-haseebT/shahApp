const crypto = require('node:crypto');
const fs = require('node:fs');

const expected = {
  'src/lib/money/partyLedger.ts': '6b704506dd12b859a9e868a80888ebda9b9574e86a9f59fe5abf28b2cbfc30cb',
  'src/lib/money/partyLedger.test.ts': '8bb8b890e3bc7e77670eca42e8af306b21d96383e3f9b384f605d135e70ebd98',
  'src/lib/money/partyLedgerPolicy.ts': '909ff5ddd21656e066f92adefa09f2c04dcb56a8d01838c6eb5404dcbb8b5591',
  'src/lib/money/partyLedgerPolicy.test.ts': '081410d16567b120fa8c27e7ac2acc8bad1bf28f27c0a8211503e71bb51cf83a',
};

function lf(buf) {
  return Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
}

let allOk = true;
for (const [file, want] of Object.entries(expected)) {
  const raw = fs.readFileSync(file);
  const got = crypto.createHash('sha256').update(lf(raw)).digest('hex');
  const rawGot = crypto.createHash('sha256').update(raw).digest('hex');
  const ok = got === want;
  if (!ok) allOk = false;
  console.log(`${ok ? 'MATCH   ' : 'MISMATCH'} ${file}`);
  console.log(`   LF-normalized: ${got}`);
  console.log(`   expected     : ${want}`);
  if (rawGot !== got) console.log(`   (raw bytes hash differs: ${rawGot} — file has CRLF)`);
}
console.log('');
console.log(allOk ? 'ALL FOUR FROZEN FILES VERIFIED' : 'VERIFICATION FAILED');
