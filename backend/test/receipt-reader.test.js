import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { readReceipt } from '../src/receipt-reader.js';
const originalFetch = globalThis.fetch;
const originalKey = process.env.OPENAI_API_KEY;
beforeEach(() => { process.env.OPENAI_API_KEY = 'test-placeholder'; });
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
});
it('uses image input and structured item prices without assigning roommates', async () => {
  const expected = { currency: 'EUR', totalMinor: 150, items: [{ name: 'Milk', amountMinor: 150 }] };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer test-placeholder');
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.type, 'json_schema');
    assert.equal(body.text.format.strict, true);
    assert.equal(body.input[0].content[0].type, 'input_image');
    assert.equal(body.input[0].content[0].image_url, 'data:image/jpeg;base64,YQ==');
    assert.deepEqual(body.text.format.schema.properties.items.items.required, ['name', 'amountMinor']);
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(expected) }] }] });
  };
  assert.deepEqual(await readReceipt('data:image/jpeg;base64,YQ==', 'EUR'), expected);
});
it('rejects provider errors without exposing the provider response', async () => {
  globalThis.fetch = async () => new Response('private provider error', { status: 429 });
  await assert.rejects(readReceipt('image', 'EUR'), /Receipt service unavailable/);
});
it('rejects truncated outputs and refusals instead of inventing receipt items', async () => {
  for (const response of [{ status: 'incomplete', output: [] }, { status: 'completed', output: [{ content: [{ type: 'refusal', refusal: 'cannot read' }] }] }]) {
    globalThis.fetch = async () => Response.json(response);
    await assert.rejects(readReceipt('image', 'EUR'), /could not be read/);
  }
});
