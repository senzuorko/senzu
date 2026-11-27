// Minimal backend for the GTA VI gift page.
// Serves the public storefront and answers /api/lookup with Xbox / PSN data.
//
//   npm install          # install deps
//   cp .env.example .env # then fill in your keys
//   npm start            # http://localhost:3000
//
// Put your page at  public/index.html  (rename gta6.html -> index.html).

import 'dotenv/config';
import express from 'express';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  exchangeNpssoForAccessCode,
  exchangeAccessCodeForAuthTokens,
  makeUniversalSearch,
  getBasicPresence,
} from 'psn-api';
import { xboxLookup, xboxLookupFailure } from './src/xbox-api.js';

const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));

/* ------------------------------- PSN (psn-api) ----------------------------- */
// Get an NPSSO token: sign in at playstation.com, then open
// https://ca.account.sony.com/api/v1/ssocookie -> copy "npsso" -> .env PSN_NPSSO=...
let psnAuth = null, psnAuthExp = 0;
async function getPsnAuth() {
  if (psnAuth && Date.now() < psnAuthExp) return psnAuth;
  const accessCode = await exchangeNpssoForAccessCode(process.env.PSN_NPSSO);
  const tokens = await exchangeAccessCodeForAuthTokens(accessCode);
  psnAuth = tokens;
  psnAuthExp = Date.now() + (tokens.expiresIn - 60) * 1000;
  return psnAuth;
}

async function psnLookup(onlineId) {
  const auth = await getPsnAuth();
  const search = await makeUniversalSearch(auth, onlineId, 'SocialAllAccounts');
  const hit = search.domainResponses?.[0]?.results?.[0]?.socialMetadata;
  if (!hit) return { found: false };

  let online = null, playing = null;
  try {
    const { basicPresence } = await getBasicPresence(auth, hit.accountId);
    online = basicPresence.availability === 'availableToPlay';
    playing = basicPresence.gameTitleInfoList?.[0]?.titleName || null;
  } catch { online = null; }

  return { found: true, id: hit.onlineId, online, playing, avatar: hit.avatarUrl || null };
}

export function createApp({ lookupXbox = xboxLookup } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Never serve source files, dotfiles, credentials, or the imported ZIP archive.
  app.use((req, res, next) => {
    let pathname;
    try {
      pathname = decodeURIComponent(req.path);
    } catch {
      return res.sendStatus(400);
    }
    if (/(^|\/)\.[^/]+|(^|\/)(?:server\.js|package(?:-lock)?\.json|zipFile\.zip)(?:\/|$)/i.test(pathname)) {
      return res.sendStatus(404);
    }
    next();
  });
  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  app.get('/', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(`${PUBLIC_DIR}index.html`);
  });

  app.get('/index.html', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(`${PUBLIC_DIR}index.html`);
  });

  app.get('/api/lookup', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { platform, id } = req.query;
    if (!['xbox', 'psn'].includes(platform) || typeof id !== 'string' ||
        id.trim().length < 2 || id.length > 100) {
      return res.status(400).json({ found: false });
    }
    const configured = platform === 'xbox' ? process.env.XBL_API_KEY : process.env.PSN_NPSSO;
    if (!configured) {
      const message = platform === 'xbox'
        ? 'Profile lookup is temporarily unavailable.'
        : 'Profile lookup is not configured.';
      return res.status(503).json({ found: false, error: message });
    }
    try {
      const data = platform === 'xbox' ? await lookupXbox(id) : await psnLookup(id);
      res.json(data);
    } catch (error) {
      // Provider errors can contain request details. Do not log tokens or raw errors.
      if (platform === 'xbox') {
        const failure = xboxLookupFailure(error);
        const upstreamStatus = Number.isInteger(error?.status) ? `HTTP ${error.status}` : 'network';
        console.error(`Xbox profile lookup failed: ${failure.code} (${upstreamStatus}).`);
        return res.status(failure.status).json({
          found: false, error: 'Profile lookup is temporarily unavailable.',
        });
      }
      console.error('Profile lookup failed.');
      res.status(502).json({ found: false, error: 'Profile lookup is temporarily unavailable.' });
    }
  });

  return app;
}

const app = createApp();
export default app;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(process.env.PORT || 3000, () =>
    console.log(`Running on http://localhost:${process.env.PORT || 3000}`)
  );
}
