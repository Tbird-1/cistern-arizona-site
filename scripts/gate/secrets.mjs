// Secret scan: fails if a tracked or about-to-be-committed file looks like it
// holds a credential, or if any .env file (other than .env.example) is tracked.
// Usage: node scripts/gate/secrets.mjs   (exit 1 on any finding)
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.startsWith('node_modules/') && f !== 'package-lock.json');

const PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\b(sk|rk)_(live|test)_[0-9a-zA-Z]{16,}\b/, 'Stripe-style secret key'],
  [/\bgh[pousr]_[0-9A-Za-z]{30,}\b/, 'GitHub token'],
  [/\bxox[abpr]-[0-9A-Za-z-]{10,}\b/, 'Slack token'],
  [/\b[0-9a-f]{32}-us\d{1,2}\b/, 'Mailchimp API key'],
  [/\bvercel_[0-9A-Za-z]{20,}\b/i, 'Vercel token'],
  [/(api[_-]?key|secret|token|password)\s*[:=]\s*["'][^"'\s]{12,}["']/i, 'hard-coded credential assignment'],
];

const problems = [];
for (const f of files) {
  if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example')) problems.push(`${f}: .env file is tracked`);
  let st;
  try {
    st = statSync(f);
  } catch {
    continue; // deleted in working tree
  }
  if (!st.isFile() || st.size > 2_000_000) continue;
  const text = readFileSync(f, 'utf8');
  if (text.includes('\u0000')) continue; // binary
  for (const [re, what] of PATTERNS) if (re.test(text)) problems.push(`${f}: looks like a ${what}`);
}

if (problems.length) {
  console.error(`secrets: ${problems.length} finding(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`secrets: ${files.length} files scanned, nothing found`);
