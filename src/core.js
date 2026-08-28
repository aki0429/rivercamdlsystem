import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(SOURCE_DIRECTORY, '..');
const DEFAULT_CONFIG_FILE = path.join(ROOT, 'config.example.json');
const LOCAL_CONFIG_FILE = path.join(ROOT, 'config.json');
const MAX_JSON_BYTES = 25 * 1024 * 1024;

function integerInRange(value, name, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
}

function validateConfig(value) {
  const config = {...value};
  if (typeof config.host !== 'string' || !config.host || config.host.length > 253 || /\s/.test(config.host)) {
    throw new Error('host must be a non-empty address without whitespace');
  }
  integerInRange(config.port, 'port', 1, 65535);
  integerInRange(config.warningPollSeconds, 'warningPollSeconds', 60, 86400);
  integerInRange(config.captureConcurrency, 'captureConcurrency', 1, 10);
  integerInRange(config.minimumStartLevel, 'minimumStartLevel', 0, 5);
  integerInRange(config.stopBelowLevel, 'stopBelowLevel', 0, 5);
  integerInRange(config.cameraIndexRefreshHours, 'cameraIndexRefreshHours', 1, 720);

  if (typeof config.mainDirectory !== 'string' || !config.mainDirectory.trim()) {
    throw new Error('mainDirectory must be a non-empty path');
  }
  const main = path.resolve(ROOT, config.mainDirectory);
  const sourceDirectories = [path.join(ROOT, 'public'), path.join(ROOT, 'src'), path.join(ROOT, 'assets')];
  if (main === ROOT || sourceDirectories.some(directory => main === directory || main.startsWith(directory + path.sep) || directory.startsWith(main + path.sep))) {
    throw new Error('mainDirectory must not contain, or be inside, the application source directories');
  }

  let rivercamBaseUrl;
  try { rivercamBaseUrl = new URL(config.rivercamBaseUrl); }
  catch { throw new Error('rivercamBaseUrl must be a valid HTTPS URL'); }
  if (rivercamBaseUrl.protocol !== 'https:' || rivercamBaseUrl.username || rivercamBaseUrl.password) {
    throw new Error('rivercamBaseUrl must be an HTTPS URL without credentials');
  }
  config.rivercamBaseUrl = rivercamBaseUrl.href.replace(/\/$/, '');
  config.mainDirectory = config.mainDirectory.trim();
  return config;
}

export async function loadConfig() {
  const defaults = JSON.parse(await fs.readFile(DEFAULT_CONFIG_FILE, 'utf8'));
  const configuredFile = process.env.RECORDER_CONFIG ? path.resolve(process.env.RECORDER_CONFIG) : LOCAL_CONFIG_FILE;
  let overrides = {};
  try {
    overrides = JSON.parse(await fs.readFile(configuredFile, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT' || process.env.RECORDER_CONFIG) throw error;
  }
  return validateConfig({...defaults, ...overrides});
}

export const safeName = value => String(value || '名称不明')
  .normalize('NFKC')
  .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
  .replace(/[. ]+$/g, '')
  .slice(0, 100) || '名称不明';

export async function readResponseBuffer(response, maxBytes) {
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error(`Response is too large (${declaredLength} bytes)`);
  }
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`Response is too large (${buffer.length} bytes)`);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(`Response exceeds ${maxBytes} bytes`);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export async function fetchJson(url, timeout = 20000, maxBytes = MAX_JSON_BYTES) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: {
      'accept': 'application/json',
      'user-agent': 'rivercamdlsystem/1.0 (+https://github.com/aki0429/rivercamdlsystem)'
    }
  });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  if (new URL(response.url).protocol !== 'https:') throw new Error('Refusing a non-HTTPS response');
  const buffer = await readResponseBuffer(response, maxBytes);
  try { return JSON.parse(buffer.toString('utf8')); }
  catch { throw new Error(`${url} returned invalid JSON`); }
}

export async function mapLimit(items, limit, worker) {
  let cursor = 0;
  const results = [];
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try { results[index] = await worker(items[index], index); }
      catch (error) { results[index] = {error: error.message}; }
    }
  }));
  return results;
}

const isActiveWarning = warning => !/解除|発表警報・注意報はなし/.test(String(warning?.status || ''));
const hasProperty = (warning, pattern) => (warning?.properties || []).some(property => pattern.test(String(property?.type || '')));
const propertyDangerLevel = warning => {
  let level = 0;
  for (const property of warning?.properties || []) {
    const locals = [
      ...(property?.significancyPart?.locals || []),
      ...(property?.criteriaPeriod?.locals || [])
    ];
    for (const local of locals) {
      const code = String(local?.code || '');
      // R8形式の危険度コードは、21/31/41/51の十の位が警戒レベルに対応する。
      if (/^[2-5]1$/.test(code)) level = Math.max(level, Number(code[0]));
      const match = String(local?.sentence || '').match(/警戒レベル\s*([2-5])/);
      if (match) level = Math.max(level, Number(match[1]));
    }
  }
  return level;
};

export function warningDetails(warnings = []) {
  const active = warnings.filter(isActiveWarning);
  let rainLevel = 0;
  let landslideLevel = 0;

  for (const warning of active) {
    const code = String(warning.code || '');
    const explicitLevel = Math.max(Number(warning.level) || 0, propertyDangerLevel(warning));
    const text = `${warning.name || ''} ${warning.status || ''}`;
    const landslide = hasProperty(warning, /土砂災害/) || /土砂災害/.test(text);
    const rain = hasProperty(warning, /大雨|浸水/) || (!landslide && ['10', '03', '33'].includes(code));

    // 気象庁防災情報XMLコード: 33=大雨特別警報、03=大雨警報、
    // 10=大雨注意報、49=土砂災害警戒情報（レベル4相当）。
    if (rain && (code === '33' || explicitLevel >= 5)) rainLevel = Math.max(rainLevel, 5);
    else if (rain && explicitLevel === 4) rainLevel = Math.max(rainLevel, 4);
    else if (rain && (code === '03' || explicitLevel === 3)) rainLevel = Math.max(rainLevel, 3);
    else if (rain && (code === '10' || explicitLevel === 2)) rainLevel = Math.max(rainLevel, 2);

    if ((code === '33' && landslide) || (landslide && explicitLevel >= 5) || /土砂災害特別警報/.test(text)) landslideLevel = Math.max(landslideLevel, 5);
    else if (code === '49' || (landslide && explicitLevel === 4) || /土砂災害警戒情報|土砂災害危険警報|大雨危険警報/.test(text)) landslideLevel = Math.max(landslideLevel, 4);
    else if (code === '03' && landslide) landslideLevel = Math.max(landslideLevel, 3);
    else if ((code === '10' || code === '29') && landslide) landslideLevel = Math.max(landslideLevel, 2);
  }

  const labels = [];
  if (rainLevel) labels.push(({2: '大雨注意報', 3: '大雨警報', 4: '大雨危険警報', 5: '大雨特別警報'})[rainLevel]);
  if (landslideLevel) labels.push(({2: '土砂災害注意報', 3: '土砂災害警報', 4: '土砂災害危険警報', 5: '土砂災害特別警報'})[landslideLevel]);
  return {
    level: Math.max(rainLevel, landslideLevel),
    label: labels.length ? labels.join('・') : '発表なし',
    rainLevel,
    landslideLevel
  };
}

export function warningLevel(warnings = []) { return warningDetails(warnings).level; }
export function warningLabel(_level, warnings = []) { return warningDetails(warnings).label; }

export async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), {recursive: true});
  const temporaryFile = `${file}.tmp-${process.pid}`;
  await fs.writeFile(temporaryFile, JSON.stringify(value, null, 2));
  await fs.rename(temporaryFile, file);
}
