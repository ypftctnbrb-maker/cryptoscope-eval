import test from 'node:test';
import assert from 'node:assert/strict';
import { listModels } from '../scripts/gemini-models.mjs';

const now = Date.parse('2026-11-29T05:00:00Z');
const evidence = { verified: true, secretVerified: true, project: 'fixture', observedAt: new Date(now).toISOString() };
const options = { evidence, key: 'fixture-key', clock: () => now };
const model = (name, method = 'generateContent') => ({
  name: 'models/' + name, supportedGenerationMethods: [method],
});

test('follows encoded pagination, filters methods and reports absent legacy model', async () => {
  let calls = 0;
  const result = await listModels({ ...options, transport: async (url, init) => {
    assert.equal(init.method, 'GET');
    assert.equal(init.headers['x-goog-api-key'], 'fixture-key');
    assert.equal(init.redirect, 'error');
    assert.equal(url.searchParams.get('pageToken'), calls ? 'opaque&token' : null);
    return Response.json(calls++ ? { models: [model('gemini-3.5-flash-lite')] } :
      { models: [model('embedding', 'embedContent')], nextPageToken: 'opaque&token' });
  } });
  assert.equal(calls, 2);
  assert.deepEqual(result.models, ['gemini-3.5-flash-lite']);
  assert.deepEqual(result.candidates, { 'gemini-2.5-flash-lite': false, 'gemini-3.5-flash-lite': true, 'gemini-3.8-flash': false });
});

test('reports absent replacement and rejects stale evidence before transport', async () => {
  const transport = async () => Response.json({ models: [model('gemini-2.5-flash-lite')] });
  assert.equal((await listModels({ ...options, transport })).candidates['gemini-3.5-flash-lite'], false);
  let calls = 0;
  await assert.rejects(listModels({ ...options, now: now + 901000, transport: () => calls++ }), /evidence/);
  assert.equal(calls, 0);
});

test('stops on errors and omits raw messages and reasons', async () => {
  let calls = 0;
  const result = await listModels({ ...options, transport: async () => {
    calls++;
    return Response.json({ error: { status: 'PERMISSION_DENIED', message: 'private',
      details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'unexpected-secret' }] } }, { status: 403 });
  } });
  assert.equal(calls, 1);
  assert.deepEqual(result, { outcome: 'http-error', httpStatus: 403, status: 'PERMISSION_DENIED', reason: null });
});

test('does not treat a repeated pagination token as a complete inventory', async () => {
  const transport = async () => Response.json({ models: [], nextPageToken: 'repeat' });
  assert.deepEqual(await listModels({ ...options, transport }), { outcome: 'pagination-error' });
});
