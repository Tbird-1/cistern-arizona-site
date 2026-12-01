// Lists the facts in src/config/site.ts that aren't filled in yet. Prints GitHub
// ::warning:: annotations and exits 0, or exits 1 with PLACEHOLDERS_STRICT=1 (before launch).
import { PLACEHOLDERS } from '../src/config/site.ts';

const todo = PLACEHOLDERS.filter((p) => !p.value);
for (const p of todo) console.log(`::warning title=Placeholder not filled in::${p.name} shows as [${p.marker}] (${p.usedIn}). Fill it in src/config/site.ts.`);
console.log(`placeholders: ${todo.length} of ${PLACEHOLDERS.length} not filled in yet`);
if (todo.length && process.env.PLACEHOLDERS_STRICT === '1') process.exit(1);
