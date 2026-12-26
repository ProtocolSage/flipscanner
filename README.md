# FlipScanner

Photograph a secondhand item and get three things: what it is, what it really sells for, and an eBay listing ready to paste. Built for an iPhone, for one or two people working through a pile.

## How a scan runs

A scan is two requests, and both report what Grok is doing while it works.

1. **What it is.** Grok looks at the photos and names the item in 2 to 3 seconds, then writes the listing. 6 to 9 seconds in total, half a cent.
2. **What it's worth.** As soon as the item has a name, a second request searches the web for prices. 6 to 9 seconds, about 5 cents. A slow or failed search never holds up the item, and can be run again on its own.

The two overlap, so real prices are in about 10 seconds after the photos arrive. "Look closer" repeats the first step with a stronger model that thinks first. That takes about 30 seconds.

These times come from real requests in December 2026, on a sculpture, a game console, a camera and a record. The quick model answers without thinking first: thinking made it 2 to 5 times slower and its answers no better. More rounds of searching took 40 to 57 seconds and found nothing better.

## How prices work

The model supplies evidence. The code does the math (`lib/pricing.ts`). Each price says where it came from, strongest first:

| Shown as | Source |
| --- | --- |
| Sold prices you entered | You read them on eBay |
| Sales found online | Completed sales on pages the search opened |
| Asking or guide prices | Live listings and price guides, never mixed with sales |
| A guess | The model's own range, when nothing was found |

Three rules keep wrong numbers out:

- A price found online counts only if its page is in the list of pages xAI says its search returned (`lib/evidence.ts`). That confirms the page, not the number on it, so each price links to its source.
- Only prices for the same item count. Grok says what rules a page's item out, such as gold when yours is black, and the code checks that against the maker, version, year, color and material the scan recorded. Lookalikes are listed apart, with the difference named.
- The app never says "Buy" on a guess, on asking prices, or when it is under 60% sure what the item is. Sold prices you typed in always count, because you matched them by eye.

**eBay hides sold listings from signed-out visitors** (since July 2026), so no AI search can read them. "See what sold on eBay" opens that search in your own browser, where you are signed in. Type in two or three prices and everything recalculates.

## Setup

```bash
pnpm install
cp .env.example .env.local   # then fill it in
pnpm dev
```

| Variable | Default | What it does |
| --- | --- | --- |
| `XAI_API_KEY` | required | From https://console.x.ai |
| `ACCESS_CODE` | required | The code people type once per phone. At least 8 characters |
| `XAI_QUICK_MODEL` | `grok-4.3` | First pass and price searches. Must accept reasoning effort `none` |
| `XAI_CAREFUL_MODEL` | `grok-4.7` | "Look closer" |
| `XAI_IMAGE_MODEL` | `grok-imagine-image-2.0` | Used for "Clean background" |
| `SCANS_PER_DAY`, `PHOTO_EDITS_PER_DAY` | `200`, `40` | For everyone together |

### Who can use it

There are no accounts. Whoever has the access code can scan, and a phone stays unlocked for 180 days. To shut someone out, change `ACCESS_CODE` and redeploy: every phone is locked until the new code is typed. Choose a code that is hard to guess.

The limits are counted in memory by each server instance, so they stop runaway loops, not a determined attacker. Set a spending limit in the xAI console as the hard stop.

Every result shows what xAI billed for that scan.

### Deploying to Vercel

Add the variables above to the project. Changes to them only reach new deployments, so redeploy afterwards. The routes allow up to 100 seconds, which needs [Fluid compute](https://vercel.com/docs/fluid-compute), the default for new projects.

Each request to Grok writes one line to the runtime log with its time, tokens and cost.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Where things are

```
app/api/            the routes that spend money, all behind requireSession(), and the code check
components/         one file per screen or panel
hooks/              camera, scan store binding, wake lock, hash routes
lib/analysis.ts     the one definition of what the model returns
lib/evidence.ts     which prices are allowed to count
lib/pricing.ts      fees, profit, price options, buy/maybe/pass
lib/scan-store.ts   the scan queue and the price search that follows each scan
lib/sse.ts          reads event streams, from xAI and from this server
lib/verdict.ts      the word and color each item gets
lib/storage.ts      IndexedDB, including the upgrade from version 1
lib/server/         xAI client, prompts, scan and price search, access checks, limits
```

## Good to know

- The camera needs HTTPS, or `localhost` in development.
- Items and photos live only in this browser on this device. Safari can clear them for sites you haven't visited in a while, so add the app to your Home Screen and export a CSV now and then.
- eBay fees are the US rates for sellers without a Store, as published in December 2026. eBay also charges its fee on the buyer's sales tax, which the app leaves out, so real profit is slightly lower.
- "Clean background" has AI redraw the photo, and it can get colors and parts wrong. In one test it turned a white base black. The picture is labeled, never shared along with the real photos, and can be deleted.
- If the phone cuts the connection because you switched apps, the scan starts again by itself when you come back.
