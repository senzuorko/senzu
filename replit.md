# Imported project

This project uses Node.js, Express, and Replit PostgreSQL.

- The **Start application** workflow runs `PORT=5000 npm start`.
- Run the automated checks with `npm test`.
- The storefront and `/api/lookup` are public; no access-key cookie or account session is required.
- Keep `PSN_NPSSO` and `XBL_API_KEY` in Replit Secrets; never add them to public browser code or chat.
- Browser-delivered HTML, CSS, and JavaScript remain inspectable in DevTools. Keep backend source and provider credentials server-side.

The original `zipFile.zip` contains a `.env` file. Do not share that archive; ignoring it does not erase previously tracked copies or history. Replace credentials if the archive was exposed.
