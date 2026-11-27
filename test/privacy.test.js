import assert from 'node:assert/strict';
import { after, test } from 'node:test';

process.env.PSN_NPSSO = '';
process.env.XBL_API_KEY = '';
const { default: app } = await import('../server.js');
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => new Promise((resolve) => server.close(resolve)));

test('private files and encoded secret paths are not publicly accessible', async () => {
  for (const path of ['/.env', '/%2eenv', '/.env.local', '/.git/config',
    '/server.js', '/package.json', '/zipFile.zip', '/node_modules/.package-lock.json',
    '/src/xbox-api.js']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('x-powered-by'), null);
  }
});

test('anonymous visitors receive the existing storefront, not backend source', async () => {
  assert.equal((await fetch(`${base}/favicon.ico`)).status, 204);
  const response = await fetch(base);
  assert.equal(response.status, 200);
  const page = await response.text();
  assert.match(page, /Grand Theft Auto VI/);
  assert.match(page, /checkout/i);
  assert.match(page, /function lookupError\(message\)/);
  assert.doesNotMatch(page, /lookup-code|result\.data\.code/);
  assert.doesNotMatch(page, /PSN_NPSSO|XBL_API_KEY|\bnpsso\b|access key/i);
});

test('malformed public lookup requests are rejected before provider access', async () => {
  for (const query of ['platform=invalid&id=example', 'platform=psn',
    'platform=psn&id=a', 'platform=psn&id[]=example']) {
    const response = await fetch(`${base}/api/lookup?${query}`);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { found: false });
  }
});

test('profile lookup remains public and reports missing server credentials safely', async () => {
  for (const platform of ['psn', 'xbox']) {
    const response = await fetch(`${base}/api/lookup?platform=${platform}&id=example`);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const expectedError = platform === 'xbox'
      ? 'Profile lookup is temporarily unavailable.'
      : 'Profile lookup is not configured.';
    assert.deepEqual(await response.json(), {
      found: false,
      error: expectedError,
    });
  }
});
