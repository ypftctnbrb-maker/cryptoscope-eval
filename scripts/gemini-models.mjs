import { pathToFileURL } from 'node:url';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';
const candidates = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'];
const statuses = new Set(['INVALID_ARGUMENT', 'UNAUTHENTICATED', 'PERMISSION_DENIED',
  'NOT_FOUND', 'RESOURCE_EXHAUSTED', 'INTERNAL', 'UNAVAILABLE', 'DEADLINE_EXCEEDED']);
const reasons = new Set(['API_KEY_INVALID', 'API_KEY_SERVICE_BLOCKED', 'SERVICE_DISABLED',
  'BILLING_DISABLED', 'RATE_LIMIT_EXCEEDED', 'QUOTA_EXCEEDED']);

async function httpError(response) {
  const payload = await response.json().catch(() => null);
  const error = payload?.error;
  const details = Array.isArray(error?.details) ? error.details : [];
  const info = details.find(item => item?.['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo');
  return { outcome: 'http-error', httpStatus: response.status,
    status: statuses.has(error?.status) ? error.status : null,
    reason: reasons.has(info?.reason) ? info.reason : null };
}

export async function listModels({ evidence, key, transport = fetch, now = Date.now() }) {
  const observed = Date.parse(evidence?.observedAt);
  if (evidence?.verified !== true || !evidence.project?.trim() || !key?.trim() ||
      !Number.isFinite(now) || !Number.isFinite(observed) || observed > now || now - observed > 900_000) {
    throw new Error('Fresh free and unbilled project evidence required');
  }
  const models = new Set();
  const seenTokens = new Set();
  const url = new URL(endpoint);
  url.searchParams.set('pageSize', '1000');
  for (let page = 1; page <= 20; page++) {
    let response;
    try {
      response = await transport(url, { method: 'GET', redirect: 'error',
        headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) });
    } catch {
      return { outcome: 'transport-error' };
    }
    if (response.status !== 200) return httpError(response);
    const data = await response.json().catch(() => null);
    const token = data?.nextPageToken ?? '';
    if (!data || !Array.isArray(data.models ?? []) || typeof token !== 'string') {
      return { outcome: 'schema-error', httpStatus: 200 };
    }
    for (const model of data.models ?? []) {
      if (typeof model?.name === 'string' && /^models\/[a-z0-9][a-z0-9._-]{0,99}$/.test(model.name) &&
          Array.isArray(model.supportedGenerationMethods) && model.supportedGenerationMethods.includes('generateContent')) {
        models.add(model.name.slice('models/'.length));
      }
    }
    if (!token) return { outcome: 'listed', httpStatus: 200, pageCount: page, models: [...models].sort(),
      candidates: Object.fromEntries(candidates.map(id => [id, models.has(id)])) };
    if (seenTokens.has(token)) break;
    seenTokens.add(token);
    url.searchParams.set('pageToken', token);
  }
  return { outcome: 'pagination-error' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { G0_VERIFIED, G0_PROJECT, G0_OBSERVED_AT, GEMINI_API_KEY } = process.env;
    const result = await listModels({ evidence: { verified: G0_VERIFIED === 'true',
      project: G0_PROJECT, observedAt: G0_OBSERVED_AT }, key: GEMINI_API_KEY });
    console.log(JSON.stringify(result));
    if (result.outcome !== 'listed') process.exitCode = 1;
  } catch {
    console.error('Model inventory blocked by project evidence or credential gate');
    process.exitCode = 1;
  }
}
