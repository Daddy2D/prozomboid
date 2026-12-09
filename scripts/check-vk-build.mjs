import { promises as fs } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const LIMIT_BYTES = 300 * 1024 * 1024;
const MEDIA = /\.(ogg|mp3|wav|mp4|webm|m4a)$/i;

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
const warnings = [];
let total = 0;

for (const file of files) {
  const stat = await fs.stat(file);
  total += stat.size;
  const rel = relative(file);

  if (MEDIA.test(rel)) problems.push(`медиафайл в архиве: ${rel}`);
  if (/\s/.test(rel)) problems.push(`пробел в пути: ${rel}`);
  if (/[^\x00-\x7F]/.test(rel)) problems.push(`не-ASCII символ в пути: ${rel}`);
}

if (!files.some((file) => relative(file) === 'index.html')) {
  problems.push('в корне dist/ нет index.html');
}

if (total > LIMIT_BYTES) {
  problems.push(`размер dist/ ${(total / 1024 / 1024).toFixed(1)} МБ превышает лимит 300 МБ`);
}

const index = await fs.readFile(path.join(DIST, 'index.html'), 'utf8').catch(() => '');
if (/(?:src|href)="\//.test(index)) {
  problems.push('в index.html абсолютные пути (нужны относительные)');
}
if (!index.includes('id="stage"')) {
  problems.push('в index.html отсутствует #stage (проверка сборки)');
}

const config = await fs
  .readFile(path.resolve('vk-hosting-config.json'), 'utf8')
  .catch(() => '');
try {
  const parsed = JSON.parse(config);
  if (!Number.isFinite(parsed.app_id) || parsed.app_id <= 0) {
    warnings.push('vk-hosting-config.json: app_id = 0, замени перед деплоем');
  }
  for (const endpoint of ['mobile', 'web', 'mvk']) {
    if (!parsed.endpoints?.[endpoint]) {
      problems.push(`vk-hosting-config.json: нет endpoints.${endpoint}`);
    }
  }
} catch {
  problems.push('vk-hosting-config.json не читается');
}

console.log(`VK build: ${files.length} файлов, ${(total / 1024 / 1024).toFixed(2)} МБ`);

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exitCode = 1;
} else {
  console.log('✓ Проверка VK-сборки пройдена');
  if (warnings.length > 0) {
    for (const warning of warnings) console.warn(`! ${warning}`);
  }
}
