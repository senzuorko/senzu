import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../server.js';
import { OpenXblHttpError } from '../src/xbox-api.js';

process.env.XBL_API_KEY = 'test-only-credential';

const cases = [
  [new OpenXblHttpError(401), 503, 'XBOX_AUTH_REJECTED'],
  [new OpenXblHttpError(403), 503, 'XBOX_ACCESS_DENIED'],
  [new OpenXblHttpError(429), 503, 'XBOX_RATE_LIMITED'],
  [new OpenXblHttpError(404), 502, 'XBOX_PROVIDER_ERROR'],
  [new OpenXblHttpError(500), 502, 'XBOX_UNAVAILABLE'],
  [new OpenXblHttpError(503), 502, 'XBOX_UNAVAILABLE'],
  [new DOMException('private-provider-details', 'TimeoutError'), 504, 'XBOX_TIMEOUT'],
  [new SyntaxError('private-provider-details'), 502, 'XBOX_INVALID_RESPONSE'],
  [new TypeError('private-provider-details'), 502, 'XBOX_CONNECTION_FAILED'],
];

for (const [failure, expectedStatus, expectedCode] of cases) {
  test(`public Xbox lookup safely reports ${expectedCode} (${failure.status || failure.name})`, async (t) => {
    let calls = 0;
    const app = createApp({
      lookupXbox: async () => { calls++; throw failure; },
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;

    const response = await fetch(`${base}/api/lookup?platform=xbox&id=senzu`);
    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const body = await response.json();
    assert.equal(body.found, false);
    assert.equal(body.error, 'Profile lookup is temporarily unavailable.');
    assert.equal(Object.hasOwn(body, 'code'), false);
    assert.doesNotMatch(JSON.stringify(body), /private-provider-details|test-only-credential/);
    assert.equal(calls, 1);
  });
}
