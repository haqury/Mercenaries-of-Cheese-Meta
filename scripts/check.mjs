import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function collectJsFiles(dir) {
  const results = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectJsFiles(full)));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      results.push(full);
    }
  }
  return results;
}

const files = await collectJsFiles(rootDir);
let errors = 0;

for (const file of files) {
  try {
    await execFileAsync(process.execPath, ['--check', file]);
  } catch (err) {
    errors++;
    console.error(`Syntax error in ${path.relative(rootDir, file)}:\n${err.stderr || err.message}`);
  }
}

if (errors > 0) {
  console.error(`Check failed with ${errors} error(s).`);
  process.exit(1);
}

console.log(`Syntax check passed for ${files.length} JS/MJS module(s).`);
