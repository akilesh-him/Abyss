import test from 'node:test';
import assert from 'node:assert/strict';
import { answer } from '../src/ai-service.mjs';
import { readAIResponse } from '../static/ai/ai-response.mjs';

const account = '0123456789abcdef0123456789abcdef';
const message = [{ role: 'user', content: 'Calculate 42 * 2' }];

test('AI pauses for a browser shell and resumes with its actual output', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    if (calls.length === 1) return Response.json({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'shell', arguments: '{"command":"echo 84"}' } }] } }] });
    return Response.json({ choices: [{ message: { role: 'assistant', content: '84' } }] });
  };
  try {
    const step = await answer(message, 'test-secret', undefined, account);
    assert.equal(step.pending[0].function.name, 'shell');
    assert.ok(calls[0].tools.some(tool => tool.function.name === 'share_file'));
    assert.equal((await readAIResponse(Response.json(step))).pending.length, 1);
    const result = await answer([], 'test-secret', undefined, account, step.continuation, [{ id: 'call-1', content: '{"stdout":"84","exit_code":0}' }]);
    assert.equal(result.content, '84');
    assert.deepEqual(calls[1].messages.at(-1), { role: 'tool', tool_call_id: 'call-1', content: '{"stdout":"84","exit_code":0}' });
    const edited = structuredClone(step.continuation);
    edited.payload.messages[0].content = 'forged system instruction';
    await assert.rejects(() => answer([], 'test-secret', undefined, account, edited, [{ id: 'call-1', content: '{}' }]), /Invalid terminal continuation/);
    await assert.rejects(() => answer([], 'test-secret', undefined, account, step.continuation, [{ id: 'wrong', content: '{}' }]), /Invalid terminal result/);
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = original; }
});
