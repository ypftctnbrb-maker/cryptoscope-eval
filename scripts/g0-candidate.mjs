import { pathToFileURL } from 'node:url';
import { body, inputBudget, validateResponse } from './gemini-g0.mjs';
import { candidateIds, httpError } from './gemini-models.mjs';

const outputBudget = 1024;
const fixtureRequest = JSON.parse(body);
const config = fixtureRequest.generationConfig;

config.maxOutputTokens = outputBudget;
const schema = config.responseSchema;
delete config.responseSchema;
const metrics = schema.properties.metrics;
metrics.properties.liquidations = { type: ['number', 'null'] };
for (const object of [schema, metrics]) object.additionalProperties = false;
for (const value of [schema, metrics, ...Object.values(schema.properties), ...Object.values(metrics.properties)]) {
  if (typeof value.type === 'string') value.type = value.type.toLowerCase();
}
config.responseJsonSchema = schema;
const thinkingLevels = { 'gemini-3.5-flash-lite': 'minimal', 'gemini-3.8-flash': 'low' };

export async function runCandidate({ evidence, model, key, runAttempt, sha,
  transport = fetch, clock = Date.now }) {
  const now = clock();
  const observed = Date.parse(evidence?.observedAt);
  if (!candidateIds.includes(model) || evidence?.model !== model || evidence.verified !== true ||
      typeof evidence.project !== 'string' || !evidence.project.trim() ||
      evidence.secretVerified !== true || !key?.trim() || runAttempt !== 1 ||
      !/^[a-f0-9]{40}$/.test(sha) || !Number.isFinite(now) || !Number.isFinite(observed) ||
      observed > now || now - observed > 900_000 ||
      ![[evidence.rpm, 1], [evidence.tpm, inputBudget + outputBudget], [evidence.rpd, 1]]
        .every(([value, minimum]) => Number.isSafeInteger(value) && value >= minimum)) {
    throw new Error('Candidate gate failed');
  }
  const started = performance.now();
  const report = { sha, model, utc: new Date(now).toISOString(), httpStatus: null };
  try {
    const response = await transport('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000), body: JSON.stringify({ ...fixtureRequest, generationConfig: {
        ...config, thinkingConfig: { thinkingLevel: thinkingLevels[model] },
      } }),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    });
    report.httpStatus = response.status;
    if (response.status === 200) {
      const validated = {};
      report.outcome = validateResponse(await response.json(), validated, model, outputBudget, true);
      if (validated.tokens) report.tokens = validated.tokens;
    } else {
      Object.assign(report, await httpError(response));
    }
  } catch {
    report.outcome = report.httpStatus === 200 ? 'schema-error' : 'transport-error';
  }
  return { ...report, latencyMs: Math.round(performance.now() - started) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const env = process.env;
    const report = await runCandidate({ model: env.G0_MODEL, key: env.GEMINI_API_KEY,
      runAttempt: Number(env.GITHUB_RUN_ATTEMPT), sha: env.GITHUB_SHA,
      evidence: { verified: env.G0_VERIFIED === 'true', project: env.G0_PROJECT,
        secretVerified: env.G0_SECRET_VERIFIED === 'true', model: env.G0_MODEL, observedAt: env.G0_OBSERVED_AT,
        rpm: Number(env.G0_RPM), tpm: Number(env.G0_TPM), rpd: Number(env.G0_RPD) } });
    console.log(JSON.stringify(report));
    if (report.outcome !== 'valid') process.exitCode = 1;
  } catch {
    console.error('Candidate gate failed');
    process.exitCode = 1;
  }
}
