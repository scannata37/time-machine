# The Paper Time Machine

Pull the lever: a slot machine spins up a random day in American history, from 1776 to today, and lands on the wildest true story from that day (outlaws, murders, heists, riots, disasters, mysteries). It prints as a "Breaking News" receipt on a thermal receipt printer.

## How the spin works
Each spin picks a random day of the year and reads Wikipedia's free "On this day" list for it. It keeps events that happened in the United States from 1776 on, scores them for how wild they are, and picks one of the top few. The reels land on that event's real date and place. The story is the event plus the opening section of its Wikipedia article, in full. Days with nothing wild get rolled again. Under "Pick your own day instead" you can choose a month and day (and a year, to get the closest wild story).

## Run it on your computer
1. Install Node.js 18 or newer from nodejs.org.
2. Clone this repo and open a terminal in the folder.
3. Run `node bridge/server.js` and leave that window open.
4. Open http://localhost:8787 in your browser. Searching works here, and Print opens your browser's print dialog.

The page talks to Wikipedia directly, so spins work wherever it can reach the internet.

- `index.html` is the whole app. On claude.ai it saves a receipt-sized PDF to print.
- `bridge/` is the optional desktop helper for printing straight from your phone (Path B). It serves the same app on your home Wi-Fi and sends jobs to the printer.

## Print from a desktop (Path A)
1. Install the Rongta driver from Rongta's site and print a self-test page from your computer's printer settings.
2. In the app, open "Paper and printing", pick 58 or 80 mm, press Test print and open the PDF it saves.
3. In the print dialog choose the Rongta, paper size 80 mm (or 58 mm) roll, scale 100% / actual size, margins none.
4. If text is cut off, lower "Printable width" by 2 mm and test again.

## Print from your phone (Path B, needs Node 18+ on the computer next to the printer)
1. Run the bridge on that computer as above.
2. In `bridge/`, copy `.env.example` to `.env`, set PAIR_TOKEN, and set PRINTER_NAME to the queue name from your printer settings.
3. Run `node bridge/server.js` and leave the window open.
4. On your phone (same Wi-Fi) open the address it prints, enter the pairing code under "Paper and printing", then Spin and Print edition.

The bridge only answers devices on your home network and never confirms the paper came out, only that the job was queued. Auto-cut stays off unless you set CUT=1 for a model that has a cutter.
