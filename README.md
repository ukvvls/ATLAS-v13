# ATLAS X+ v13 — Complete Direct-PDF Study Experience

## What changed
- Added an obvious book-link launcher directly on the home dashboard.
- Added a dedicated "حلّل كتاب" item to the floating dock.
- The analyzer is focused on direct official PDF links; legacy file/search/paste UI is hidden.
- Direct URL processing uses the existing PDF.js + Arabic/English OCR pipeline, then the existing lesson segmentation, AI lesson explanation, mind-map and question rendering pipeline.
- Added a React-Bits-inspired motion layer (ambient animated orbs, drifting grid, smooth view transitions, hover lift) while preserving the Liquid Glass panels and dock.
- Added an optional Cloudflare Worker PDF gateway restricted to the Ministry Azure Blob host. It is not an open proxy.

## Publish the website
Upload the contents of this folder (including `atlas-config.js`) to the root of the GitHub Pages repository. Do not upload the outer folder itself.

## Enable cross-origin PDF access (recommended)
1. Deploy `cloudflare-worker/worker.js` as a Cloudflare Worker using the included `wrangler.toml`.
2. Set the Worker environment variable `ALLOWED_ORIGIN` to the exact deployed site origin, e.g. `https://YOURNAME.github.io` (include a project path only if your site origin actually includes it; origins never include paths).
3. Deploy the Worker.
4. Edit `atlas-config.js` and set `API_BASE` to the Worker base URL, e.g. `https://atlas-xplus-pdf-gateway.YOUR-SUBDOMAIN.workers.dev`.
5. Commit and push the changed config file.

The Worker only permits HTTPS PDFs from `elearnningcontent.blob.core.windows.net`, verifies redirect destinations, limits files to 180 MB, and checks the request Origin. Add another host only after confirming it is an official Ministry file host and deliberately editing the allowlist.

## Book analysis flow
Paste a direct PDF URL on the dashboard or analyzer page. ATLAS downloads it, extracts embedded text, and falls back to OCR for image-only pages. Extracted text is passed to the current lesson pipeline, which segments the material and creates the lesson explanation, summary, mind map and question set using the configured AI provider when available.

## Important limitations (do not skip)
- GitHub Pages is static hosting. It cannot protect an AI key or enforce admin permissions on its own.
- This Worker is a restricted PDF relay only. It does NOT yet turn the existing client-side admin password into server-side authentication, and it does not proxy AI requests. Do not put a secret AI key in public client code or a public repository.
- OCR and AI quality depend on page image clarity, correct Arabic reading order, available memory, provider limits, and successful network access. Very large books may be slow on a phone; the browser may need to process them in batches.
- If the Ministry host blocks the Worker itself, the link cannot be fetched until the official host permits it.
- No claim is made that every book has already been analyzed. The user supplies the direct PDF link.

## Verification
Run `node --check app.js` and `node --check curriculum-data.js`. Then deploy and test with a short 3–5 page PDF from the official host before trying a full textbook. Confirm OCR output quality before relying on AI summaries.
