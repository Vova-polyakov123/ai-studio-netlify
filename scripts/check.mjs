import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const skipDirs = new Set(['node_modules', '.git', '.vercel', '.netlify']);
const extensions = new Set(['.js', '.mjs']);

function collect(directory, files = []) {
    for (const entry of readdirSync(directory)) {
        if (skipDirs.has(entry)) continue;
        const fullPath = join(directory, entry);
        const stats = statSync(fullPath);
        if (stats.isDirectory()) {
            collect(fullPath, files);
        } else if (extensions.has(entry.slice(entry.lastIndexOf('.')))) {
            files.push(fullPath);
        }
    }
    return files;
}

const files = collect(root);
let failed = 0;

for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) {
        failed += 1;
        console.error(`✗ ${relative(root, file)}`);
        console.error(result.stderr.trim());
    }
}

if (failed > 0) {
    console.error(`\nПроверка не пройдена: ${failed} файл(ов).`);
    process.exit(1);
}

console.log(`✓ Синтаксис в порядке: ${files.length} файл(ов).`);
