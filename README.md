# TableSnap Lite

A small, dependency-free script that turns an HTML table into CSV, TSV or JSON.

It reads the page's markup rather than the visible text, so merged cells (`colspan` / `rowspan`) come out expanded, two-row headers come out joined (`Quarter / Q1`), and links inside cells survive as their own column.

Free to copy and use under the MIT licence. Nothing to install.

**No console?** The [Table to CSV & JSON converter](https://dongudungu.github.io/truckrollai/table-extractor/?utm_source=github&utm_medium=readme&utm_campaign=tablesnap_lite) does the same thing with a paste box: copy a table from any web page (or its HTML), pick CSV / TSV / JSON, download.

## Quick start

### Option 1 — on a page you are looking at (bookmarklet)

Create a bookmark in your browser and paste this as its URL, then click it on any page that has a table:

```
javascript:(function(){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/dongudungu/tablesnap-lite@main/tablesnap-lite.js';s.onload=function(){TableSnapLite.run();};s.onerror=function(){alert('TableSnap Lite could not load.');};document.head.appendChild(s);})();
```

`TableSnapLite.run()` picks the largest table on the page (by `td` + `th` count), expands its cells and downloads it as `tablesnap.csv` — UTF-8 with a BOM and CRLF line endings, so Excel opens it without a charset dialog.

Prefer the DevTools console? Paste the contents of `tablesnap-lite.js` into the console and call `TableSnapLite.run()`.

### Option 2 — as a library

```js
const T = require('./tablesnap-lite.js');          // Node (CommonJS)

const table = T.extractTable(html, {
  firstRowIsHeader: true,   // default true; used when the table has no <th>/<thead>
  linkColumns: true,        // default true: add a "(Link)" column after columns that hold URLs
  tableIndex: 0             // which <table> in the fragment to read, when there are several
});

table.headers;   // ['Item', 'SKU', 'Price', ...]
table.rows;      // [['Ethiopia Yirgacheffe, washed', 'ETH-102', '$24.50'], ...]

T.toCSV(table);  // CSV with UTF-8 BOM + CRLF  (T.toCSV(table, { bom: false }) for plain)
T.toTSV(table);  // tab-separated — paste straight into Sheets or Excel
T.toJSON(table); // JSON array of objects keyed by the header row

// Cells copied from a spreadsheet arrive tab-separated. This reads those too:
const t2 = T.fromDelimited('Product\tQ1\tQ2\nWidget\t120\t140\nGadget\t80\t95');
```

In a browser the same file exposes `window.TableSnapLite`.

## What it does with the messy parts

- `colspan` and `rowspan` are expanded into a full grid, so every row has the same number of cells. A category that spans three product rows is filled in on all three.
- Two-row headers are joined with ` / `: `Quarter / Q1`. A value repeated by a `rowspan` is only used once.
- Any column whose cells contain an `<a href>` gets a second column with the URL, right after the original. Switch it off with `linkColumns: false`.
- Whitespace and entities are cleaned up: `&nbsp;`, named (`&amp;`, `&mdash;`) and numeric (`&#8217;`) entities are decoded, and `<br>` becomes a space.
- Nested tables and HTML comments are skipped; trailing empty columns are dropped.
- Empty or duplicate header names become `Column 2`, `Name (2)` — never an empty key in JSON.
- CSV quotes any cell containing a comma, a quote or a line break, and doubles the quotes inside.

## What it does not do

- **One table per run.** It takes the first table in the fragment — or the largest, with `run()`.
- **No card grids or lists.** A product grid made of `<div>`s, or a `<ul>` directory, is not a `<table>` and is not detected.
- **No pagination.** If the table continues on page 2…14 behind a Next button, you export page 1.
- **No column picker.** Everything in the table is exported; there is no preview to untick columns in.

Those four things are what the paid version is for.

## Lite vs Pro

| | **TableSnap Lite** (this repo) | **TableSnap Pro** — $15 once |
|---|---|---|
| Price | Free, MIT licence | $15 one-time, 14-day refund |
| How it runs | Bookmarklet / console on the page you are on, or the free web converter | Chrome extension (Manifest V3) with its own popup |
| Real `<table>` on the page | ✓ the largest one | ✓ every one it finds |
| Card grids & lists without `<table>` | — | ✓ repeating cards, product grids, `<ul>` lists |
| `colspan` / `rowspan`, multi-row headers | ✓ | ✓ |
| Link URL column | ✓ | ✓ |
| Column picker + preview | — | ✓ tick/untick columns before export |
| Duplicate rows removed | — | ✓ |
| Auto-pagination | — | ✓ auto-detect or pick the Next button, up to 50 pages, merged into one file |
| Formats | CSV download; TSV and JSON through the library | CSV (UTF-8 BOM, CRLF), TSV to clipboard, JSON |
| Works offline | ✓ | ✓ |
| Where | This repo | [TableSnap Pro on Gumroad →](https://truckrollai.gumroad.com/l/tablesnap-pro-chrome-extension?utm_source=github&utm_medium=readme&utm_campaign=tablesnap_lite) |

If Lite covers the table you need, use it — it is not a trial build, it is the parser, and it will stay MIT. Pro is for the pages where copying one table at a time is still ten minutes of clicking.

## Tests

```
node test/tablesnap-lite.test.mjs
```

Static-HTML checks: `colspan`/`rowspan` grids, multi-row headers, link columns, entities, nested tables, uneven rows, duplicate headers, CSV quoting and BOM, TSV, JSON, and tab/comma/semicolon-separated pastes. No browser or DOM needed.

## Licence

MIT — see [LICENSE](LICENSE).
