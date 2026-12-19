# The Paper Time Machine

Pull the lever: a slot machine spins up a random month, day, year and American town, then builds that day's front page from real Library of Congress archive pages, ready to print on a thermal receipt printer.

## How the spin works
Each spin rolls a random date between July 4, 1776 and 1963, the last year the archive holds (newer papers are still under copyright). It asks the archive how many pages it has from that day, from any town, and jumps to a random one. That page's town and date are where the reels land, and the page becomes the front-page story. Big cities and tiny towns both come up, in proportion to what the Library of Congress has scanned. If a day has nothing, the spin looks 20 days either side, then rolls a new date. You can still pick your own date and place under "Pick your own date and place instead".

## Run it on your computer
1. Install Node.js 18 or newer from nodejs.org.
2. Clone this repo and open a terminal in the folder.
3. Run `node bridge/server.js` and leave that window open.
4. Open http://localhost:8787 in your browser. Searching works here, and Print opens your browser's print dialog.

Opening index.html straight from the folder won't search, because the archive search runs through the bridge on your computer (or through your Firecrawl connector on claude.ai).

- `index.html` is the whole app. On claude.ai it searches the Library of Congress (Chronicling America) through your Firecrawl connector and saves a receipt-sized PDF to print.
- `bridge/` is the optional desktop helper for printing straight from your phone (Path B). It serves the same app on your home Wi-Fi, searches the archive itself (no keys needed), and sends jobs to the printer.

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
