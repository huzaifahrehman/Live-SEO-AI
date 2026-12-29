# LiveSEO AI

Enter a website address to analyze its current HTML. The responsive PWA saves scan history in the current browser. No HTML pasting is required. Each scan creates a report with improvement suggestions. Repeat the same URL to compare scores and changed checks. Reports can be downloaded as text or saved as PDF using the browser print dialog.

## GitHub Pages

Upload the contents of this folder to the root of your repository. Keep index.html, manifest.webmanifest, sw.js and the static folder at the same level. In repository Settings → Pages, choose Deploy from a branch, select your branch and /(root), then save.

GitHub Pages runs the browser version. Browser requests work only when the target website allows cross-origin access. Many websites do not. Pages cannot run Python, SQLite or Gemini. The browser version measures total fetch time, including download and browser overhead. Robots.txt and PageSpeed are not checked.

## Python hosting and Gemini

For optional Gemini analysis, run the Python app on a Python hosting service. Install requirements with `python -m pip install -r requirements.txt`, then start with `python -m uvicorn main:app --host 0.0.0.0 --port 8000` (use the host's port variable on hosted services).

Set GEMINI_API_KEY and optionally GEMINI_MODEL in the server environment. For local use, copy .env.example to .env and fill in the key. Never put the key in JavaScript or commit .env.

When the server reports Gemini configured, the browser sends the fetched HTML to the Python service for Gemini analysis. Browser cross-origin limitations still apply. The existing Python snapshot API stores its own scan history in SQLite. The browser history is separate.

## Local use

Create a Python virtual environment, install requirements, then run `python -m uvicorn main:app --reload`. Open http://127.0.0.1:8000.

## Files

- index.html and static/live.js provide the URL form and browser analysis.
- manifest.webmanifest and sw.js provide the installable app shell.
- main.py, ai_analyzer.py, seo_checker.py and db.py provide the optional Python service.

Do not upload .env, venv, __pycache__ or database files.

## Website exports

Use Analyze website files to select HTML files or a folder. Files are analyzed locally. The website URL labels the export. Live response checks are unavailable for exports. The public Pages site has no Gemini backend configured.

## Report chatbot

After analyzing a page or opening a saved report, use **Ask Gemini about this report**.
Expand **Visualize report checks** for a chart of points per check. Suggested
questions can be edited before sending. Each open report has its own chat
during the current page session. Sending a question shares the report URL,
title, scores, check tips and recent conversation with Gemini.

The chatbot needs the Cloudflare Worker in `worker/` deployed alongside the
updated GitHub Pages files. GitHub Pages alone cannot answer chat requests.
The Worker uses the same GEMINI_API_KEY and optional GEMINI_MODEL environment
variables as the existing Gemini integration. The frontend displays an
offline message if the backend is unavailable.

The Worker source in `worker/index.js` serves the frontend from
`https://huzaifahrehman.github.io/Live-SEO-AI/`. If your Pages address differs,
update SITE before deploying. Use the Cloudflare dashboard or Wrangler to
deploy the Worker with `worker/index.js` as its entry point. The dashboard
editor may require bundling the imported `worker/chat.js` into the entry
point first. Deploy the frontend files to Pages and then deploy the Worker.
