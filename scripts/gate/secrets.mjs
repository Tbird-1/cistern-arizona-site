// Secret scan: fails if a tracked or about-to-be-committed file looks like it
// holds a credential, if any .env file (other than .env.example) is tracked, if
// .env.example has a non-empty value, or if any line added on this branch
// (git log -p main..HEAD, so a key committed then deleted still counts) matches.
// In CI it also fails if there is no main to compare with.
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
  // Buttondown (and many others) issue UUID-shaped keys.
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'UUID-shaped key'],
  [/\bToken\s+[0-9A-Za-z-]{20,}/, 'Authorization token'],
  // NAME_KEY=value / NAME_TOKEN: value, quoted or not, with a non-empty value.
  [/\b[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)\b\s*[:=]\s*["']?[^\s"'#]{8,}/, 'credential-named variable with a value'],
];

// A line is exempt only if its value is read from the environment, or it carries an
// explicit, reviewable marker for an obviously fake test value.
const FAKE_MARKER = 'gate-secrets: fake-value';
const ENV_READ = /[:=]\s*(process\.env|import\.meta\.env)\b/;
function flag(line) {
  if (line.includes(FAKE_MARKER)) return null;
  for (const [re, what] of PATTERNS) {
    if (!re.test(line)) continue;
    if (what === 'credential-named variable with a value' && ENV_READ.test(line)) continue;
    return what;
  }
  return null;
}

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
  for (const [i, line] of text.split('\n').entries()) {
    const what = flag(line);
    if (what) problems.push(`${f}:${i + 1}: looks like a ${what}`);
  }
}

// .env.example documents names only.
try {
  for (const [i, line] of readFileSync('.env.example', 'utf8').split('\n').entries()) {
    if (/^\s*[A-Z0-9_]+\s*=\s*\S/.test(line)) problems.push(`.env.example:${i + 1}: has a value; it must list names only`);
  }
} catch {
  /* no .env.example */
}

// Every line added on this branch, including ones later deleted.
let base = null;
for (const ref of ['origin/main', 'main']) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', ref], { stdio: 'ignore' });
    base = ref;
    break;
  } catch {
    /* try next */
  }
}
let addedLines = 0;
if (base) {
  const log = execFileSync('git', ['log', '-p', '--no-color', '--format=commit %h', `${base}..HEAD`, '--', '.', ':!package-lock.json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  let commit = '';
  let file = '';
  for (const line of log.split('\n')) {
    if (line.startsWith('commit ')) commit = line.slice(7);
    else if (line.startsWith('+++ b/')) file = line.slice(6);
    else if (line.startsWith('+') && !line.startsWith('+++')) {
      addedLines++;
      const what = flag(line.slice(1));
      if (what) problems.push(`history ${commit} ${file}: looks like a ${what}`);
    }
  }
} else if (process.env.CI) {
  problems.push('no origin/main to compare with, so history was not scanned; check out with fetch-depth: 0');
}

if (problems.length) {
  console.error(`secrets: ${problems.length} finding(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`secrets: ${files.length} files and ${addedLines} lines added since ${base ?? '(no base)'} scanned, nothing found`);
