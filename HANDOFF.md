# Handoff: The Paper Time Machine

## What the app is
A single-page web app with a slot machine. Pull the lever and the reels land on a **month, day, year and US town**. Then it shows **one real newspaper story** from that town's paper on that day, and prints it on a **Rongta USB thermal receipt printer** attached to a Mac.

The owner wants it to feel like waking up in a random American town on a random day (1800–1963 is ideal) and reading that morning's big story. One story per spin, completely random, printed in full with no cutoff. Wild or funny stories (murders, moonshiners, outlaws, bears, scandals, oddities) are preferred, but any real "big story of the day" is fine. It must be **readable English**.

## The problem to fix
The current version (commit `40fc55c` on `main`) pulls articles from the **American Stories** dataset, which is OCR text from Library of Congress newspaper scans. **The OCR text is often garbled**: broken words, wrong letters, junk characters, misread headlines. The owner says the output "isn't even in actual English." The quality filter in `index.html` (`cleanness()`, `score()`) is not strict enough, and regex fixes can't repair bad OCR.

**Goal: every printed story must read as clean, normal English.**

Options, best first:
1. **Clean the text with an LLM before display.** Keep the current random pick, then send the headline and article to an LLM to fix OCR errors only: no rewriting, no invented facts, keep the original wording and period style. It needs an API key, so do it in the Node bridge (`bridge/server.js`), not the browser.
2. **Filter much harder.** Require `cleanness() >= 0.97` and a dictionary-word ratio check, prefer years 1880–1963 (better scans), and fetch more batches per spin so enough clean candidates remain. This is cheaper, but some noise will still get through.
3. **Use a pre-cleaned source**, or build an offline pool: download samples, clean them once (LLM or manual), and ship a JSON pool of a few thousand good stories.

## Files
- `index.html`: the whole app, one file.
  - `<script type="application/json" id="places">` maps each Library of Congress paper ID (LCCN, e.g. `sn84020558`) to "Town, State": 4,708 papers, built from loc.gov's Chronicling America title list.
  - `<script type="application/json" id="sizes">` holds rows per year config in the dataset.
  - `<script id="core">` is the `PTM` module, pure logic: `rowsUrl`, `randomYear` (sqrt-weighted, pre-1840 down-weighted), `cleanPara`/`fixOcr`/`cleanness`/`paras`, `heads` (headline decks to head + subhead), `paperName`, `WILD` scoring, `JUNK`/`SPORT` filters, `score`, `best`, `storyOf`, `receiptLines` (the printed text), `testLines`, `wrap`.
  - App script:
    - `rows()` fetches 100 rows.
    - `spinPick()` picks a random year, takes 6 random batches in parallel, then `PTM.best`, retrying up to 3 years.
    - Also: reel animation (`Reel`, `spin()`), `render()`, printing via the bridge (`findBridge`, `doPrint`), and a localStorage `ptm:seen` list so stories don't repeat.
- `bridge/server.js` is a Node 18+ server with no dependencies. It serves the page on port 8787 and prints.
  - `POST /api/print` takes `{job, lines}`.
  - It finds the printer with `lpstat -e`, preferring names matching `rongta` or `receipt`/`thermal`/`pos`/`80mm`. The owner's CUPS printer is named **`Receipt`**; there is also `EPSON_ET_4760_Series`, which must not be used.
  - It sends raw ESC/POS with `lp -d Receipt -o raw`. If raw is refused, it falls back to plain text through the driver.
  - Pages opened as `file://` get CORS for `Origin: null` and the Private Network Access header.
  - `GET /api/health` reports status.
  - Phones need a pairing token; the same computer doesn't.
- `bridge/.env.example` holds optional settings: `PRINTER_NAME`, `CUT=1`.
- `README.md` has setup and printing steps.

## Data source details
- Hugging Face dataset `biglam/AmericanStories-parquet`. The datasets-server API works live from the browser (CORS allowed) and answers in about 1 s:
  - `https://datasets-server.huggingface.co/rows?dataset=biglam/AmericanStories-parquet&config=<YEAR>&split=train&offset=<N>&length=100`
  - Configs are years 1774–1963. Columns: `article_id` (contains the LCCN as the 4th `_`-separated part), `newspaper_name`, `edition`, `date` (YYYY-MM-DD), `page` (`p1` = front page), `headline` (decks separated by blank lines), `byline`, `article`.
  - The `/search` and `/filter` endpoints time out on large years, so don't rely on them.
- The official `dell-research-harvard/AmericanStories` has no viewer or API (it uses a loading script).

## Receipt format (keep this)
```
THE PAPER TIME MACHINE
=====================
  * BREAKING NEWS *
=====================
   <Month D, YYYY>
   <Town, State>
  From the pages of
  <The Paper Name>
---------------------
<HEADLINE IN CAPS>

<subhead, if any>

<full article paragraphs>
---------------------
       ~ fin ~
```
No "read more" links or URLs on the receipt.

## Must keep
- The slot machine UI and animation: month, day, year and place reels, lever, bulbs, jackpot.
- Print story goes **straight to the Rongta through the bridge**. Never `window.print()`, a save or PDF dialog, or the Epson.
- One random story per spin, printed in full.

## How to run
```
cd time-machine
node bridge/server.js
# open http://localhost:8787
```
The startup log should say `Receipt printer: Receipt`.

## Owner preferences
Wants it simple and fast, with no over-engineering. Pushes straight to `main`. Test it with real spins and read the output: if it isn't clean English, it isn't done.
