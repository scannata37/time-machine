# For Codex: The Paper Time Machine

## What we want
Pull the lever and the reels land on a random **day** and a random **US town**, anywhere from 1800 to 1963. The app then shows **one real newspaper story** from that town's paper on that day, the big story you'd have read that morning. It's random every spin and printed in full. Wild or funny stories (crimes, outlaws, moonshine, scandals, oddities) are a plus, but any real top story is fine.

**The story must read as clean, normal English.** That's the whole point.

Print story sends it straight to the **Rongta USB receipt printer** on a Mac (CUPS name `Receipt`). No print dialog, no PDF, never the Epson. Receipt layout:

```
THE PAPER TIME MACHINE
* BREAKING NEWS *
<date>
<Town, State>
From the pages of
<The Paper Name>
------------
HEADLINE
full story
------------
~ fin ~
```

## What works now (repo `main`)
- The slot machine UI: reels, lever and animation, in `index.html`.
- Printing to the Rongta through `bridge/server.js` (`node bridge/server.js`, then open http://localhost:8787). This was tested with a fake printer; it hasn't been confirmed on the real Rongta yet.
- Live article fetching from Hugging Face `biglam/AmericanStories-parquet` (Library of Congress newspaper scans, 1774–1963). The rows API takes about 1 s and works from the browser:
  `https://datasets-server.huggingface.co/rows?dataset=biglam/AmericanStories-parquet&config=<YEAR>&split=train&offset=<N>&length=100`
- A map of each paper to its town, embedded in `index.html` (`<script id="places">`, 4,708 papers).

## What Claude could not do
**Claude was not able to accomplish this.** Every version it built either printed Wikipedia summaries instead of real newspaper stories, or printed scanned text too garbled to read.

**Get clean English out of the scanned text.** The articles are machine-read (OCR) from old scans, and much of the text is garbled: broken words, wrong letters, junk headlines. Claude tried regex cleanup, a "looks like words" filter and an English dictionary check. Filtering alone still lets unreadable text through, and regex can't repair it. The owner's verdict: "this isn't even in actual English."

## What's needed
A way to make every printed story read cleanly. Likely options:
1. **AI cleanup.** After picking a story, send it to an LLM to fix the scan errors only: keep the original wording and don't invent anything. Do this in the Node bridge so the API key stays off the web page.
2. **A different source** whose newspaper text is already clean.
3. **A pre-cleaned pool.** Pull a few thousand good stories once, clean them, and ship them as a JSON file the app picks from at random.

More detail on the code layout is in `HANDOFF.md`.
