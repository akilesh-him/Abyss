import test from 'node:test';
import assert from 'node:assert/strict';

test('Exa web search uses the recommended request and returns cited sources', async (t) => {
  const previousKey = process.env.EXA_API_KEY;
  delete process.env.EXA_API_KEY;
  const originalFetch = globalThis.fetch;
  let request = null;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return Response.json({
      results: [
        { title: 'Exa docs', url: 'https://exa.ai/docs', highlights: ['Semantic search', 'Neural index'] },
        { title: 'Missing URL' },
      ],
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.EXA_API_KEY;
    else process.env.EXA_API_KEY = previousKey;
  });

  const { research } = await import('../ai-service.mjs');
  // Workers pass their bindings explicitly, so the key comes from the env object.
  const results = await research('web_search', 'exa search api', 'Find the official documentation first.', { EXA_API_KEY: 'exa-test-key' });

  assert.equal(request.url, 'https://api.exa.ai/search');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['x-api-key'], 'exa-test-key');
  assert.deepEqual(JSON.parse(request.options.body), {
    query: 'exa search api',
    type: 'auto',
    contents: { highlights: true },
    objective: 'Find the official documentation first.',
  });
  assert.deepEqual(results, [
    { title: 'Exa docs', url: 'https://exa.ai/docs', snippet: 'Semantic search Neural index' },
  ]);
});
