import { promises as fs } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const LIMIT_BYTES = 100 * 1024 * 1024;

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function relative(file) {
  return path.relative(DIST, file).split(path.sep).join('/');
}

const files = await walk(DIST);
const problems = [];
let total = 0;

for (const file of files) {
  const stat = await fs.stat(file);
  total += stat.size;

  const rel = relative(file);
  if (/\s/.test(rel)) problems.push(`Пробел в пути: ${rel}`);
  if (/[^\x00-\x7F]/.test(rel)) problems.push(`Не-ASCII символ в пути: ${rel}`);
}

if (!files.some((file) => relative(file) === 'index.html')) {
  problems.push('В корне dist/ нет index.html');
}

if (total > LIMIT_BYTES) {
  problems.push(
    `Размер dist/ ${(total / 1024 / 1024).toFixed(1)} МБ превышает лимит 100 МБ`,
  );
}

const index = await fs
  .readFile(path.join(DIST, 'index.html'), 'utf8')
  .catch(() => '');
if (index.includes('https://games.s3.yandex.net')) {
  problems.push('В index.html есть абсолютный URL games.s3.yandex.net');
}
if (!index.includes('id="stage"')) {
  problems.push('В index.html отсутствует #stage (проверьте сборку)');
}

console.log(`Yandex build: ${files.length} файлов, ${(total / 1024 / 1024).toFixed(2)} МБ`);
console.log('SDK path: /sdk.js (проверьте наличие в окружении Яндекс Игр)');

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exitCode = 1;
} else {
  console.log('✓ Проверка структуры архива пройдена');
}
