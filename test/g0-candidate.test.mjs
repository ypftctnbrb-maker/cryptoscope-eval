import test from 'node:test';
import assert from 'node:assert/strict';
import { listModels } from '../scripts/gemini-models.mjs';
import { runCandidate } from '../scripts/g0-candidate.mjs';

const now = Date.parse('2026-11-29T06:00:00Z');
const model = 'gemini-3.8-flash';
const evidence = { verified: true, secretVerified: true, project: 'fixture', credentialProject: 'fixture', model,
  observedAt: new Date(now).toISOString(), rpm: 1, tpm: 3072, rpd: 1 };
const options = { evidence, model, key: 'fixture', runAttempt: 1, sha: 'a'.repeat(40), clock: () => now };

test('inventory rejects missing models and rechecks freshness before next GET', async () => {
  const empty = await listModels({ ...options, transport: async () => Response.json({}) });
  assert.equal(empty.outcome, 'schema-error');
  let at = now;
  let calls = 0;
  const stale = await listModels({ ...options, clock: () => at, transport: async () => {
    calls++;
    at += 901000;
    return Response.json({ models: [], nextPageToken: 'next' });
  } });
  assert.equal(stale.outcome, 'evidence-expired');
  assert.equal(calls, 1);
});

test('inventory reports both candidate IDs', async () => {
  const models = [model, 'gemini-3.5-flash-lite'].map(id => ({
    name: 'models/' + id, supportedGenerationMethods: ['generateContent'],
  }));
  const result = await listModels({ ...options, transport: async () => Response.json({ models }) });
  assert.equal(result.candidates[model], true);
  assert.equal(result.candidates['gemini-3.5-flash-lite'], true);
});

test('invalid evidence, quota, model and rerun make zero requests', async () => {
  let calls = 0;
  const transport = () => calls++;
  for (const invalid of [{ evidence: { ...evidence, verified: false } },
    { evidence: { ...evidence, rpd: 0 } }, { model: 'gemini-2.5-flash-lite' }, { runAttempt: 2 }]) {
    await assert.rejects(runCandidate({ ...options, transport, ...invalid }), /gate/);
  }
  assert.equal(calls, 0);
});

test('candidate stops after one 429 and reports sanitized evidence', async () => {
  let calls = 0;
  const result = await runCandidate({ ...options, transport: async (url, init) => {
    calls++;
    assert.match(url, /gemini-3\.8-flash:generateContent$/);
    assert.equal(init.method, 'POST');
    assert.equal(JSON.parse(init.body).tools, undefined);
    return Response.json({ error: { message: 'private', status: 'RESOURCE_EXHAUSTED' } }, { status: 429 });
  } });
  assert.equal(calls, 1);
  assert.equal(result.httpStatus, 429);
  assert.equal(result.status, 'RESOURCE_EXHAUSTED');
  assert.ok(!JSON.stringify(result).includes('private'));
});

test('requires independent configured-secret attestation', async () => {
  let calls = 0;
  await assert.rejects(runCandidate({ ...options, evidence: { ...evidence, secretVerified: undefined }, transport: () => calls++ }), /gate/);
  assert.equal(calls, 0);
});

const metrics = { cvd: 12.5, oi: 50000, funding: -0.0001, liquidations: null };
const mockResult = (id, value = metrics) => ({ modelVersion: id,
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 12, totalTokenCount: 152 },
  candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
    direction: 'up', reasoning: 'positive-cvd', metrics: value,
  }) }] } }],
});

test('accepts both candidate IDs with positive recorded thinking usage', async () => {
  for (const id of [model, 'gemini-3.5-flash-lite']) {
    const result = await runCandidate({ ...options, model: id, evidence: { ...evidence, model: id },
      transport: async (_url, init) => {
        assert.equal(JSON.parse(init.body).generationConfig.thinkingConfig.thinkingLevel,
          id === model ? 'low' : 'minimal');
        return Response.json(mockResult(id));
      } });
    assert.equal(result.outcome, 'valid');
    assert.equal(result.tokens.thoughtsTokenCount, 12);
  }
});

test('rejects malformed or semantically altered responses and excessive thinking', async () => {
  const excessive = mockResult(model);
  excessive.usageMetadata.thoughtsTokenCount = 1024;
  for (const [response, expected] of [
    [{}, 'model-version'],
    [mockResult(model, { ...metrics, cvd: 42 }), 'invented-metric'],
    [excessive, 'token-budget'],
  ]) {
    const actual = await runCandidate({ ...options, transport: async () => Response.json(response) });
    assert.equal(actual.outcome, expected);
  }
});

test('all other gate failures are offline', async () => {
  const transport = () => assert.fail('unexpected provider call');
  for (const patch of [{ key: '' }, { sha: 'bad' }, { runAttempt: 0 },
    { clock: () => now + 900001 }, { clock: () => now - 1 },
    ...[{ project: '' }, { model: 'wrong' }, { observedAt: '' }, { rpm: 0 }, { tpm: 3071 }, { rpd: 0 }]
      .map(fields => ({ evidence: { ...evidence, ...fields } }))]) {
    await assert.rejects(runCandidate({ ...options, transport, ...patch }), /gate/);
  }
});
