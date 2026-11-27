import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OpenXblHttpError, xboxLookup } from '../src/xbox-api.js';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Xbox lookup reads the documented OpenXBL search response and fetches presence', async () => {
  const calls = [];
  const responses = [
    jsonResponse({
      code: 200,
      content: {
        people: [{
          xuid: '123456789',
          gamertag: 'SampleGamer',
          displayPicRaw: 'https://images.example/avatar.png',
        }],
      },
    }),
    jsonResponse({
      code: 200,
      content: {
        xuid: '123456789',
        state: 'Online',
        devices: [{ titles: [{ name: 'Halo Infinite' }] }],
      },
    }),
  ];

  const result = await xboxLookup('Sample Gamer', {
    apiKey: 'test-only-key',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return responses.shift();
    },
  });

  assert.equal(calls[0].url, 'https://api.xbl.io/v2/search/Sample%20Gamer');
  assert.equal(calls[0].options.headers['X-Authorization'], 'test-only-key');
  assert.match(calls[1].url, /\/v2\/123456789\/presence$/);
  assert.deepEqual(result, {
    found: true,
    id: 'SampleGamer',
    online: true,
    playing: 'Halo Infinite',
    avatar: 'https://images.example/avatar.png',
  });
});

test('Xbox lookup remains compatible with profileUsers search responses', async () => {
  const result = await xboxLookup('SampleGamer', {
    apiKey: 'test-only-key',
    fetchImpl: async () => jsonResponse({
      content: {
        profileUsers: [{
          id: '123456789',
          settings: [
            { id: 'Gamertag', value: 'SampleGamer' },
            { id: 'GameDisplayPicRaw', value: 'https://images.example/avatar.png' },
          ],
        }],
      },
    }),
  });

  assert.deepEqual(result, {
    found: true,
    id: 'SampleGamer',
    online: null,
    playing: null,
    avatar: 'https://images.example/avatar.png',
  });
});

test('Xbox lookup reports no match when OpenXBL returns an empty people list', async () => {
  const result = await xboxLookup('UnknownGamer', {
    apiKey: 'test-only-key',
    fetchImpl: async () => jsonResponse({ code: 200, content: { people: [] } }),
  });

  assert.deepEqual(result, { found: false });
});

test('Xbox lookup surfaces provider HTTP failures without exposing response details', async () => {
  await assert.rejects(
    xboxLookup('SampleGamer', {
      apiKey: 'test-only-key',
      fetchImpl: async () => jsonResponse({ error: 'private provider response' }, 401),
    }),
    (error) => error instanceof OpenXblHttpError && error.status === 401 &&
      !error.message.includes('private provider response'),
  );
});
