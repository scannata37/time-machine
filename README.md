# The Paper Time Machine

Pull the lever: a slot machine spins up a random day in American history, from 1776 to today, and lands on the wildest true story from that day (outlaws, murders, heists, riots, disasters, mysteries). It prints as a "Breaking News" receipt on a thermal receipt printer.

## How the spin works
Each spin picks a random day of the year and reads Wikipedia's free "On this day" list for it. It keeps events that happened in the United States from 1776 on, scores them for how wild they are, and picks one of the top few. The reels land on that event's real date and place. The story is the event plus the opening section of its Wikipedia article, in full. Days with nothing wild get rolled again. Under "Pick your own day instead" you can choose a month and day (and a year, to get the closest wild story).

## Run it on your computer
1. Install Node.js 18 or newer from nodejs.org.
2. Clone this repo and open a terminal in the folder.
3. Run `node bridge/server.js` and leave that window open.
4. Open http://localhost:8787 in your browser.

The page talks to Wikipedia directly, so spins work wherever it can reach the internet.

- `index.html` is the whole app.
- `bridge/` is the print helper. Print story always goes through it, straight to the receipt printer, with no print or save dialog. Keep it running while you print. It also serves the app to phones on your home Wi-Fi.

## Print to a Rongta on a Mac (USB)
1. Plug the Rongta into the Mac with USB and turn it on.
2. Add it in System Settings > Printers & Scanners (click "Add Printer, Scanner or Fax" and pick the Rongta). Use Rongta's Mac driver if it asks for one.
3. Run `node bridge/server.js`. It finds the Rongta by itself and prints "Receipt printer: <name>". If it doesn't, put the exact printer name from Printers & Scanners in `bridge/.env` as `PRINTER_NAME=`.
4. Open http://localhost:8787, spin, and press Print story. It goes straight to the Rongta: no print dialog, no pairing code.
5. If your model has an auto-cutter, put `CUT=1` in `bridge/.env` to cut the paper after each story.

The bridge sends ESC/POS, the receipt printers' own command language, so the Mac's page layout never touches the roll.

## Print from your phone
1. Run the bridge on the Mac next to the printer as above.
2. On your phone (same Wi-Fi) open the address the bridge prints, enter the pairing code under "Paper and printing", then Spin and Print story.

The bridge only answers devices on your home network and never confirms the paper came out, only that the job was sent. Auto-cut stays off unless you set CUT=1.
