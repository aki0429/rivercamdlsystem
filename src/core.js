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

export const WARNING_CLASSIFICATION_VERSION = 'jma-r8-levels-2026-05';

const isActiveWarning = warning => !/解除|発表警報・注意報はなし/.test(String(warning?.status || ''));
const R8_LEVEL_CODES = new Map([
  ['21', 2],
  ['31', 3],
  ['41', 4],
  ['51', 5]
]);
const R8_PROPERTY_HAZARDS = new Map([
  ['大雨浸水危険度', 'rain'],
  ['土砂災害危険度', 'landslide']
]);
const R8_LEVEL_LABELS = {
  rain: {
    2: 'レベル2大雨注意報',
    3: 'レベル3大雨警報',
    4: 'レベル4大雨危険警報',
    5: 'レベル5大雨特別警報'
  },
  landslide: {
    2: 'レベル2土砂災害注意報',
    3: 'レベル3土砂災害警報',
    4: 'レベル4土砂災害危険警報',
    5: 'レベル5土砂災害特別警報'
  }
};

function r8LevelFromLocal(local) {
  let level = R8_LEVEL_CODES.get(String(local?.code || '')) || 0;
  // sentenceにも「警戒レベル４相当」のように明記される場合がある。
  const sentence = String(local?.sentence || '').normalize('NFKC');
  const match = sentence.match(/(?:警戒)?レベル\s*([2-5])/);
  if (match) level = Math.max(level, Number(match[1]));
  return level;
}

function r8PartLevel(property, partName) {
  let level = 0;
  for (const local of property?.[partName]?.locals || []) {
    level = Math.max(level, r8LevelFromLocal(local));
  }
  return level;
}

export function warningDetails(warnings = []) {
  let rainCurrentLevel = 0;
  let rainForecastLevel = 0;
  let landslideCurrentLevel = 0;
  let landslideForecastLevel = 0;

  for (const warning of warnings.filter(isActiveWarning)) {
    for (const property of warning?.properties || []) {
      const hazard = R8_PROPERTY_HAZARDS.get(String(property?.type || ''));
      if (!hazard) continue;
      const currentLevel = r8PartLevel(property, 'significancyPart');
      const forecastLevel = r8PartLevel(property, 'criteriaPeriod');
      if (hazard === 'rain') {
        rainCurrentLevel = Math.max(rainCurrentLevel, currentLevel);
        rainForecastLevel = Math.max(rainForecastLevel, forecastLevel);
      } else {
        landslideCurrentLevel = Math.max(landslideCurrentLevel, currentLevel);
        landslideForecastLevel = Math.max(landslideForecastLevel, forecastLevel);
      }
    }
  }

  // 情報名称と現在レベルはsignificancyPartで決まる。criteriaPeriodは
  // 今後そのレベルに達する時間帯の予測なので、現在レベルへ混ぜない。
  const rainLevel = rainCurrentLevel;
  const landslideLevel = landslideCurrentLevel;
  const labels = [];
  if (rainLevel) labels.push(R8_LEVEL_LABELS.rain[rainLevel]);
  if (landslideLevel) labels.push(R8_LEVEL_LABELS.landslide[landslideLevel]);
  return {
    classificationVersion: WARNING_CLASSIFICATION_VERSION,
    level: Math.max(rainLevel, landslideLevel),
    label: labels.length ? labels.join('・') : '発表なし',
    rainLevel,
    landslideLevel,
    rainCurrentLevel,
    rainForecastLevel,
    landslideCurrentLevel,
    landslideForecastLevel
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
