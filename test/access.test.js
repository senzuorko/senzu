import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createApp } from '../server.js';

process.env.PSN_NPSSO = '';
process.env.XBL_API_KEY = 'test-only-credential';

let xboxCalls = 0;
const app = createApp({
  lookupXbox: async (id) => {
    xboxCalls += 1;
    return { found: true, id, online: true, playing: 'GTA VI', avatar: null };
  },
});
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => new Promise((resolve) => {
  server.close(resolve);
  server.closeAllConnections();
}));

test('anonymous visitors can open the storefront at both public URLs', async () => {
  for (const path of ['/', '/index.html']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const page = await response.text();
    assert.match(page, /Grand Theft Auto VI/);
    assert.match(page, /checkout/i);
    assert.match(page, /\/api\/lookup/);
    assert.doesNotMatch(page, /Enter your access key|api\/access|\/api\/me/);
    assert.doesNotMatch(page, /PSN_NPSSO|XBL_API_KEY|\bnpsso\b/i);
  }
});

test('anonymous Xbox lookup reaches the existing provider adapter', async () => {
  const response = await fetch(`${base}/api/lookup?platform=xbox&id=example`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), {
    found: true,
    id: 'example',
    online: true,
    playing: 'GTA VI',
    avatar: null,
  });
  assert.equal(xboxCalls, 1);
});

test('anonymous PlayStation lookup reaches provider configuration checks', async () => {
  const response = await fetch(`${base}/api/lookup?platform=psn&id=example`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), {
    found: false,
    error: 'Profile lookup is not configured.',
  });
});

test('retired access and account endpoints are no longer available', async () => {
  const cases = [
    ['GET', '/access.html'],
    ['GET', '/api/access/status'],
    ['POST', '/api/access/redeem'],
    ['POST', '/api/access/logout'],
    ['GET', '/api/me'],
  ];
  for (const [method, path] of cases) {
    const response = await fetch(`${base}${path}`, { method });
    assert.equal(response.status, 404, `${method} ${path}`);
  }
});
