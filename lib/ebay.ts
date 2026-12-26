import type { ListingFormat } from './analysis';
import { money, profitFor, valueItem } from './pricing';
import type { ReadyScan } from './types';

/** Opens eBay's listing form with the title filled in and categories suggested from it. */
export const sellUrl = (title: string): string =>
  `https://www.ebay.com/sl/prelist/identify?${new URLSearchParams({ title })}`;

/** eBay shows sold listings only to signed-in visitors, so this opens in the user's browser. */
export function soldSearchUrl(query: string): string {
  const params = new URLSearchParams({ _nkw: query, LH_Sold: '1', LH_Complete: '1', _sop: '13' });
  return `https://www.ebay.com/sch/i.html?${params}`;
}

export const FORMAT_LABEL: Record<ListingFormat, string> = {
  auction: 'Auction',
  buy_it_now: 'Buy It Now',
  bin_with_offers: 'Buy It Now with offers',
};

export function valuationOf(scan: ReadyScan) {
  const comps = scan.prices?.status === 'done' ? scan.prices.result.comps : [];
  return valueItem(comps, scan.soldPrices, scan.state.result.analysis.estimate);
}

export function listingText(scan: ReadyScan): string {
  const { analysis } = scan.state.result;
  const { draft } = scan.state;
  const { listing } = analysis;
  return [
    draft.title,
    '',
    `Price: ${money(draft.price)} (${FORMAT_LABEL[listing.format.type]})`,
    `Condition: ${draft.condition}`,
    `Category: ${listing.categoryPath}`,
    '',
    'Item specifics',
    ...listing.itemSpecifics.map((s) => `${s.name}: ${s.value}`),
    '',
    draft.description,
    '',
    `Shipping: ${listing.shipping.service}, about ${money(listing.shipping.cost)}, ${listing.shipping.weightOz} oz`,
  ].join('\n');
}

const BASIS_LABEL = {
  'your-sales': 'Sold prices you entered',
  'web-sales': 'Sold prices found online',
  'web-prices': 'Asking or guide prices',
  estimate: 'Estimate',
} as const;

function csvCell(value: string | number): string {
  let s = String(value);
  // A cell that starts with one of these runs as a formula in Excel or Sheets.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(scans: ReadyScan[]): string {
  const header = [
    'Title', 'Item', 'Maker', 'Year', 'Category', 'Condition', 'List price', 'Price based on',
    'Paid or asking', 'eBay fees', 'Est. profit', 'Shipping cost', 'Weight oz', 'Status',
    'Scanned', 'Description',
  ];
  const rows = scans.map((scan) => {
    const { analysis } = scan.state.result;
    const { draft } = scan.state;
    const { identification: id, listing } = analysis;
    const cost = scan.request.askingPrice;
    const p = profitFor(draft.price, cost ?? 0, listing.shipping.cost, analysis.category);
    return [
      draft.title, id.name, id.maker, id.year, listing.categoryPath, draft.condition, draft.price,
      BASIS_LABEL[valuationOf(scan).basis], cost ?? '', p.fees, cost === null ? '' : p.profit,
      listing.shipping.cost, listing.shipping.weightOz, scan.listed ? 'Listed' : 'To list',
      new Date(scan.createdAt).toISOString().slice(0, 10), draft.description,
    ];
  });
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}
