import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';

await build();
let notices = await readFile(new URL('../THIRD-PARTY-NOTICES.md', import.meta.url), 'utf8');
for (const dependency of ['three', 'ws', '@dimforge/rapier3d-compat']) {
  notices += `\n\n## Full ${dependency} licence\n\n`;
  notices += await readFile(new URL(`../node_modules/${dependency}/LICENSE`, import.meta.url), 'utf8');
}
await writeFile(new URL('../dist/THIRD-PARTY-NOTICES.txt', import.meta.url), notices);
console.log('Included water and dependency licence notices in dist/.');
