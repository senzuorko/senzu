const XBL_API_ROOT = 'https://api.xbl.io/v2';

export class OpenXblHttpError extends Error {
  constructor(status) {
    super(`OpenXBL request failed with HTTP ${status}.`);
    this.name = 'OpenXblHttpError';
    this.status = status;
  }
}

// Only fixed, public-safe messages leave the server; never return provider bodies.
export function xboxLookupFailure(error) {
  if (error instanceof OpenXblHttpError) {
    if (error.status === 401) {
      return { status: 503, code: 'XBOX_AUTH_REJECTED',
        message: 'Xbox lookup authorization was rejected. The site owner needs to check the published app’s OpenXBL credentials.' };
    }
    if (error.status === 403) {
      return { status: 503, code: 'XBOX_ACCESS_DENIED',
        message: 'The OpenXBL key does not have permission to perform this Xbox lookup.' };
    }
    if (error.status === 429) {
      return { status: 503, code: 'XBOX_RATE_LIMITED',
        message: 'Xbox lookup has reached the provider’s request limit. Please try again later.' };
    }
    if (error.status >= 500) {
      return { status: 502, code: 'XBOX_UNAVAILABLE',
        message: 'The Xbox lookup service is temporarily unavailable. Please try again later.' };
    }
    return { status: 502, code: 'XBOX_PROVIDER_ERROR',
      message: `The Xbox lookup provider returned HTTP ${error.status}. Please try again later.` };
  }
  if (['TimeoutError', 'AbortError'].includes(error?.name)) {
    return { status: 504, code: 'XBOX_TIMEOUT',
      message: 'The Xbox lookup provider took too long to respond. Please try again.' };
  }
  if (error instanceof SyntaxError) {
    return { status: 502, code: 'XBOX_INVALID_RESPONSE',
      message: 'The Xbox lookup provider returned an unreadable response. Please try again later.' };
  }
  return { status: 502, code: 'XBOX_CONNECTION_FAILED',
    message: 'The server could not complete its connection to the Xbox lookup provider. Please try again later.' };
}

async function readOpenXblResponse(response) {
  if (!response.ok) {
    throw new OpenXblHttpError(response.status);
  }

  const payload = await response.json();
  if (payload?.content && typeof payload.content === 'object') {
    return payload.content;
  }
  return payload;
}

export async function xboxLookup(
  gamertag,
  { apiKey = process.env.XBL_API_KEY, fetchImpl = globalThis.fetch } = {},
) {
  if (!apiKey) throw new Error('XBL_API_KEY is not configured.');

  const headers = { 'X-Authorization': apiKey, Accept: 'application/json' };
  const searchUrl = `${XBL_API_ROOT}/search/${encodeURIComponent(gamertag)}`;
  const searchResponse = await fetchImpl(searchUrl, {
    headers, signal: AbortSignal.timeout(8000),
  });
  const search = await readOpenXblResponse(searchResponse);
  const user = search?.people?.[0] || search?.profileUsers?.[0];
  if (!user) return { found: false };

  const settings = Object.create(null);
  for (const setting of user.settings || []) {
    if (setting?.id) settings[setting.id] = setting.value;
  }
  const xuid = user.xuid || user.id;

  let online = null;
  let playing = null;
  if (xuid) {
    try {
      const presenceUrl = `${XBL_API_ROOT}/${encodeURIComponent(xuid)}/presence`;
      const presenceResponse = await fetchImpl(presenceUrl, {
        headers, signal: AbortSignal.timeout(3000),
      });
      const presenceData = await readOpenXblResponse(presenceResponse);
      const presence = Array.isArray(presenceData) ? presenceData[0] : presenceData;
      if (typeof presence?.state === 'string') {
        online = presence.state.toLowerCase() === 'online';
      }
      const titles = presence?.devices?.flatMap((device) => device.titles || []) || [];
      playing = titles.find((title) => title.name && title.name !== 'Home')?.name || null;
    } catch {
      // Presence is best-effort; a profile result remains useful without it.
    }
  }

  return {
    found: true,
    id: user.gamertag || settings.Gamertag || settings.ModernGamertag || gamertag,
    online,
    playing,
    avatar: user.displayPicRaw || settings.GameDisplayPicRaw || settings.DisplayPicRaw || null,
  };
}
