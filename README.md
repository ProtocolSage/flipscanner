# FlipScanner

Photograph a secondhand item and get three things: what it is, what it really sells for, and an eBay listing ready to paste. Built for an iPhone, for one or two people working through a pile.

## How prices work

The model supplies evidence. The code does the math (`lib/pricing.ts`). Each price says where it came from, strongest first:

| Shown as | Source |
| --- | --- |
| Sold prices you entered | You read them on eBay |
| Sales found online | Completed sales on pages the search opened |
| Asking or guide prices | Live listings and price guides, never mixed with sales |
| A guess | The model's own range, when nothing was found |

Two rules keep invented numbers out:

- A price found online counts only if its page is in the list of pages xAI says its search returned (`lib/evidence.ts`). That confirms the page, not the number on it, so each price links to its source.
- The app never says "Buy" on a guess, on asking prices, or when it is under 60% sure what the item is.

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
| `XAI_MODEL` | `grok-4.7` | `grok-4.3` costs less per token |
| `XAI_REASONING_EFFORT` | `medium` | `low`, `medium` or `high` |
| `XAI_IMAGE_MODEL` | `grok-imagine-image-2.0` | Used for "Clean background" |
| `SCANS_PER_DAY`, `PHOTO_EDITS_PER_DAY` | `200`, `40` | For everyone together |

### Who can use it

There are no accounts. Whoever has the access code can scan, and a phone stays unlocked for 180 days. To shut someone out, change `ACCESS_CODE` and redeploy: every phone is locked until the new code is typed. Choose a code that is hard to guess.

The limits are counted in memory by each server instance, so they stop runaway loops, not a determined attacker. Set a spending limit in the xAI console as the hard stop.

Every result shows what xAI billed for that scan.

### Deploying to Vercel

Add the variables above to the project. A scan can take up to three minutes, which needs [Fluid compute](https://vercel.com/docs/fluid-compute). Without it, a Hobby project is limited to 60 seconds: lower `maxDuration` in `app/api/analyze/route.ts` and the two timeouts in `lib/server/xai.ts`.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Where things are

```
app/api/            two routes that spend money, both behind requireSession(), and the code check
components/         one file per screen or panel
hooks/              camera, scan store binding, wake lock, hash routes
lib/analysis.ts     the one definition of what the model returns
lib/evidence.ts     which prices are allowed to count
lib/pricing.ts      fees, profit, price options, buy/maybe/pass
lib/scan-store.ts   the scan queue
lib/verdict.ts      the word and color each item gets
lib/storage.ts      IndexedDB, including the upgrade from version 1
lib/server/         xAI client, prompt, access checks, limits
```

## Good to know

- The camera needs HTTPS, or `localhost` in development.
- Items and photos live only in this browser on this device. Safari can clear them for sites you haven't visited in a while, so add the app to your Home Screen and export a CSV now and then.
- eBay fees are the US rates for sellers without a Store, as published in December 2026. eBay also charges its fee on the buyer's sales tax, which the app leaves out, so real profit is slightly lower.
- "Clean background" is an AI edit. The original photo is always kept, and the edited copy is labeled.
