import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadConfig,
  readResponseBuffer,
  safeName,
  WARNING_CLASSIFICATION_VERSION,
  warningDetails
} from '../src/core.js';

test('default configuration is safe for local use', async () => {
  const previous = process.env.RECORDER_CONFIG;
  delete process.env.RECORDER_CONFIG;
  try {
    const config = await loadConfig();
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.port, 8787);
    assert.equal(config.mainDirectory, './Main');
    assert.equal(new URL(config.rivercamBaseUrl).protocol, 'https:');
    assert.ok(config.warningPollSeconds >= 60);
  } finally {
    if (previous === undefined) delete process.env.RECORDER_CONFIG;
    else process.env.RECORDER_CONFIG = previous;
  }
});

test('safeName removes path and control characters', () => {
  assert.equal(safeName('camera/name:*?'), 'camera_name___');
  assert.equal(safeName('name. '), 'name');
  assert.equal(safeName(''), '名称不明');
});

const r8Warning = (type, currentCode, forecastCode, status = '発表') => ({
  status,
  properties: [{
    type,
    ...(currentCode ? {significancyPart: {locals: [{code: currentCode}]}} : {}),
    ...(forecastCode ? {
      criteriaPeriod: {
        locals: [{
          code: forecastCode,
          sentence: `警戒レベル${forecastCode[0]}相当`
        }]
      }
    } : {})
  }]
});

const emptyR8Result = {
  classificationVersion: WARNING_CLASSIFICATION_VERSION,
  level: 0,
  label: '発表なし',
  rainLevel: 0,
  landslideLevel: 0,
  rainCurrentLevel: 0,
  rainForecastLevel: 0,
  landslideCurrentLevel: 0,
  landslideForecastLevel: 0
};

for (const [code, level, suffix] of [
  ['21', 2, '注意報'],
  ['31', 3, '警報'],
  ['41', 4, '危険警報'],
  ['51', 5, '特別警報']
]) {
  test(`R8 rain code ${code} is level ${level}`, () => {
    const result = warningDetails([r8Warning('大雨浸水危険度', code)]);
    assert.equal(result.classificationVersion, 'jma-r8-levels-2026-05');
    assert.equal(result.level, level);
    assert.equal(result.rainLevel, level);
    assert.equal(result.rainCurrentLevel, level);
    assert.equal(result.rainForecastLevel, 0);
    assert.equal(result.landslideLevel, 0);
    assert.equal(result.label, `レベル${level}大雨${suffix}`);
  });

  test(`R8 landslide code ${code} is level ${level}`, () => {
    const result = warningDetails([r8Warning('土砂災害危険度', code)]);
    assert.equal(result.level, level);
    assert.equal(result.landslideLevel, level);
    assert.equal(result.landslideCurrentLevel, level);
    assert.equal(result.landslideForecastLevel, 0);
    assert.equal(result.rainLevel, 0);
    assert.equal(result.label, `レベル${level}土砂災害${suffix}`);
  });
}

test('R8 criteriaPeriod stays separate from the published current information level', () => {
  // 気象庁の現行電文・公式サンプルにある「現在31、今後41」の形。
  const result = warningDetails([r8Warning('土砂災害危険度', '31', '41')]);
  assert.equal(result.level, 3);
  assert.equal(result.landslideLevel, 3);
  assert.equal(result.landslideCurrentLevel, 3);
  assert.equal(result.landslideForecastLevel, 4);
  assert.equal(result.label, 'レベル3土砂災害警報');
});

test('R8 forecast sentence is accepted after NFKC normalization without changing the current label', () => {
  const result = warningDetails([{
    status: '発表',
    properties: [{
      type: '大雨浸水危険度',
      criteriaPeriod: {locals: [{sentence: '警戒レベル４相当'}]}
    }]
  }]);
  assert.equal(result.level, 0);
  assert.equal(result.rainLevel, 0);
  assert.equal(result.rainForecastLevel, 4);
  assert.equal(result.label, '発表なし');
});

test('rain and landslide levels are classified independently and combined', () => {
  const result = warningDetails([
    r8Warning('大雨浸水危険度', '31'),
    r8Warning('土砂災害危険度', '41')
  ]);
  assert.equal(result.level, 4);
  assert.equal(result.rainLevel, 3);
  assert.equal(result.landslideLevel, 4);
  assert.equal(result.label, 'レベル3大雨警報・レベル4土砂災害危険警報');
});

test('legacy warning codes and names are not used as R8 level fallbacks', () => {
  const result = warningDetails([
    {code: '10', name: '大雨注意報', status: '発表'},
    {code: '03', name: '大雨警報', status: '発表'},
    {code: '33', name: '大雨特別警報', status: '発表'},
    {code: '49', name: '土砂災害警戒情報', status: '発表'}
  ]);
  assert.deepEqual(result, emptyR8Result);
});

test('unrelated R8 danger properties do not become rain or landslide warnings', () => {
  const result = warningDetails([
    r8Warning('雷危険度', '51'),
    r8Warning('濃霧危険度', '41'),
    r8Warning('高潮危険度', '31')
  ]);
  assert.deepEqual(result, emptyR8Result);
});

test('cancelled R8 warnings are ignored even if a level remains in properties', () => {
  const result = warningDetails([
    r8Warning('大雨浸水危険度', '51', null, '解除'),
    r8Warning('土砂災害危険度', '41', null, '発表警報・注意報はなし')
  ]);
  assert.deepEqual(result, emptyR8Result);
});

test('readResponseBuffer enforces response size limit', async () => {
  const response = new Response('12345', {headers: {'content-type': 'text/plain'}});
  await assert.rejects(readResponseBuffer(response, 4), /exceeds|too large/i);
});

test('readResponseBuffer returns a bounded response', async () => {
  const response = new Response('12345', {headers: {'content-type': 'text/plain'}});
  const buffer = await readResponseBuffer(response, 5);
  assert.equal(buffer.toString(), '12345');
});
