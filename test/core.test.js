import assert from 'node:assert/strict';
import test from 'node:test';
import {loadConfig, readResponseBuffer, safeName, warningDetails} from '../src/core.js';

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

test('warningDetails classifies rain warning', () => {
  const result = warningDetails([{code: '03', name: '大雨警報', status: '発表'}]);
  assert.deepEqual(result, {
    level: 3,
    label: '大雨警報',
    rainLevel: 3,
    landslideLevel: 0
  });
});

test('warningDetails classifies landslide warning information', () => {
  const result = warningDetails([{code: '49', name: '土砂災害警戒情報', status: '発表'}]);
  assert.equal(result.level, 4);
  assert.equal(result.landslideLevel, 4);
  assert.match(result.label, /土砂災害危険警報/);
});

test('warningDetails ignores cancelled warnings', () => {
  const result = warningDetails([{code: '03', name: '大雨警報', status: '解除'}]);
  assert.deepEqual(result, {
    level: 0,
    label: '発表なし',
    rainLevel: 0,
    landslideLevel: 0
  });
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
