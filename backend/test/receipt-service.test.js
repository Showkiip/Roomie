import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { readHouseholdReceipt, receiptProvider } from '../src/receipt-service.js';

const originalFetch = globalThis.fetch;
const variables = ['RECEIPT_PROVIDER', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'GEMINI_RECEIPT_MODEL'];
let saved;
const image = 'data:image/png;base64,YQ==';
const receipt = { store: 'Market', currency: 'EUR', totalMinor: 401, items: [{ name: 'Milk ×2', amountMinor: 300 }, { name: 'Bread', amountMinor: 101 }] };
beforeEach(() => {
  saved = Object.fromEntries(variables.map(key => [key, process.env[key]]));
  variables.forEach(key => delete process.env[key]);
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  variables.forEach(key => { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; });
});
it('selects a configured receipt provider without affecting existing OpenAI configuration', () => {
  assert.equal(receiptProvider(), null);
  process.env.OPENAI_API_KEY = 'openai-placeholder';
  assert.equal(receiptProvider(), 'openai');
  process.env.GEMINI_API_KEY = 'gemini-placeholder';
  assert.equal(receiptProvider(), 'gemini');
  process.env.RECEIPT_PROVIDER = 'openai';
  assert.equal(receiptProvider(), 'openai');
  delete process.env.OPENAI_API_KEY;
  assert.equal(receiptProvider(), null);
  process.env.RECEIPT_PROVIDER = 'unknown';
  assert.equal(receiptProvider(), null);
});
it('adapts the teammate Gemini workflow to structured household prices and disables storage', async () => {
  process.env.GEMINI_API_KEY = 'gemini-placeholder';
  process.env.GEMINI_RECEIPT_MODEL = 'configured-model';
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(options.headers['x-goog-api-key'], 'gemini-placeholder');
    assert(!url.includes('gemini-placeholder'));
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'configured-model');
    assert.equal(body.store, false);
    assert.deepEqual(body.input[0], { type: 'image', mime_type: 'image/png', data: 'YQ==' });
    assert.match(body.input[1].text, /integer minor units/);
    assert.equal(body.response_format.mime_type, 'application/json');
    return Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(receipt) }] }] });
  };
  assert.deepEqual(await readHouseholdReceipt(image, 'EUR'), receipt);
});
it('keeps the existing OpenAI reader working when selected', async () => {
  process.env.OPENAI_API_KEY = 'openai-placeholder';
  globalThis.fetch = async (url) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(receipt) }] }] });
  };
  assert.deepEqual(await readHouseholdReceipt(image, 'EUR'), receipt);
});
it('rejects missing keys, invalid images and provider failures without leaking raw errors', async () => {
  await assert.rejects(readHouseholdReceipt(image, 'EUR'), /not configured/);
  process.env.GEMINI_API_KEY = 'gemini-placeholder';
  globalThis.fetch = async () => { throw Error('Image validation should prevent this call'); };
  await assert.rejects(readHouseholdReceipt('https://example.com/photo', 'EUR'), /Invalid receipt image/);
  globalThis.fetch = async () => new Response('private provider details', { status: 429 });
  await assert.rejects(readHouseholdReceipt(image, 'EUR'), /Receipt service unavailable/);
});
it('rejects incomplete, refused, malformed and empty Gemini output', async () => {
  process.env.GEMINI_API_KEY = 'gemini-placeholder';
  for (const response of [
    { status: 'incomplete', steps: [] },
    { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'refusal' }] }] },
    { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'invalid JSON' }] }] },
    { status: 'completed', steps: [] },
  ]) {
    globalThis.fetch = async () => Response.json(response);
    await assert.rejects(readHouseholdReceipt(image, 'EUR'));
  }
});
