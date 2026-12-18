// Node checks for tablesnap-lite.js — no dependencies, no DOM.
// Run:  node test/tablesnap-lite.test.mjs   (from the repo root)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../tablesnap-lite.js');

let checks = 0, failures = 0;
function eq(label, actual, wanted) {
  checks++;
  const a = JSON.stringify(actual), w = JSON.stringify(wanted);
  if (a !== w) { failures++; console.log(`FAIL  ${label}: ${a}  (expected ${w})`); }
  else console.log(`PASS  ${label}`);
}
function ok(label, cond) {
  checks++;
  if (!cond) { failures++; console.log(`FAIL  ${label}`); } else console.log(`PASS  ${label}`);
}

// 1. thead + th, 3 data rows
const price = `<table class="price">
  <thead><tr><th>Item</th><th>SKU</th><th>Price</th></tr></thead>
  <tbody>
    <tr><td>Ethiopia Yirgacheffe</td><td>ETH-102</td><td>$24.50</td></tr>
    <tr><td>Colombia Huila</td><td>COL-210</td><td>$19.80</td></tr>
    <tr><td>Kenya AA</td><td>KEN-311</td><td>$27.25</td></tr>
  </tbody></table>`;
{
  const t = T.extractTable(price);
  eq('price headers', t.headers, ['Item', 'SKU', 'Price']);
  eq('price rowCount', t.rowCount, 3);
  eq('price first row', t.rows[0], ['Ethiopia Yirgacheffe', 'ETH-102', '$24.50']);
  eq('price headerRowCount', t.headerRowCount, 1);
}

// 2. No th/thead: first row becomes the header
{
  const t = T.extractTable(`<table><tr><td>Name</td><td>Qty</td></tr><tr><td>Bolts</td><td>12</td></tr></table>`);
  eq('no-th headers', t.headers, ['Name', 'Qty']);
  eq('no-th rows', t.rows, [['Bolts', '12']]);
}

// 3. colspan + rowspan, two header rows
const quarterly = `<table>
  <thead>
    <tr><th rowspan="2">Line item</th><th colspan="4">Quarter</th><th rowspan="2">FY 2025</th></tr>
    <tr><th>Q1</th><th>Q2</th><th>Q3</th><th>Q4</th></tr>
  </thead>
  <tbody>
    <tr><td>Revenue</td><td>$128,400</td><td>$133,900</td><td>$137,600</td><td>$142,000</td><td>$541,900</td></tr>
    <tr><td>Net income</td><td>$14,200</td><td>$15,100</td><td>$16,050</td><td>$17,400</td><td>$62,750</td></tr>
  </tbody></table>`;
{
  const t = T.extractTable(quarterly);
  eq('span headers', t.headers, ['Line item', 'Quarter / Q1', 'Quarter / Q2', 'Quarter / Q3', 'Quarter / Q4', 'FY 2025']);
  eq('span row', t.rows[0], ['Revenue', '$128,400', '$133,900', '$137,600', '$142,000', '$541,900']);
  eq('span headerRowCount', t.headerRowCount, 2);
  eq('span rowCount', t.rowCount, 2);
}

// 4. Body rowspan keeps the grid aligned
{
  const t = T.extractTable(`<table>
    <tr><th>Category</th><th>Product</th><th>Price</th></tr>
    <tr><td rowspan="2">Outdoor</td><td>Tent</td><td>$220</td></tr>
    <tr><td>Lantern</td><td>$35</td></tr>
    <tr><td>Kitchen</td><td>Kettle</td><td>$48</td></tr>
  </table>`);
  eq('rowspan rows', t.rows, [['Outdoor', 'Tent', '$220'], ['Outdoor', 'Lantern', '$35'], ['Kitchen', 'Kettle', '$48']]);
}

// 5. Link columns
{
  const t = T.extractTable(`<table>
    <tr><th>Product</th><th>Price</th><th>Spec</th></tr>
    <tr><td><a href="https://example.com/p/1">Tent</a></td><td>$220</td><td><a href="/specs/tent.pdf">PDF</a></td></tr>
    <tr><td>Lantern</td><td>$35</td><td></td></tr>
  </table>`);
  eq('link headers', t.headers, ['Product', 'Product (Link)', 'Price', 'Spec', 'Spec (Link)']);
  eq('link row 1', t.rows[0], ['Tent', 'https://example.com/p/1', '$220', 'PDF', '/specs/tent.pdf']);
  eq('link row 2', t.rows[1], ['Lantern', '', '$35', '', '']);
  // linkColumns:false turns them off
  const t2 = T.extractTable(`<table><tr><th>A</th></tr><tr><td><a href="https://x.test">x</a></td></tr></table>`, { linkColumns: false });
  eq('linkColumns off headers', t2.headers, ['A']);
}

// 6. Entities, <br>, nested tags, nested tables, comments
{
  const t = T.extractTable(`<table>
    <!-- <tr><td>ignored comment</td></tr> -->
    <tr><th>Name</th><th>Note</th></tr>
    <tr><td><b>Tom&nbsp;&amp;</b> Jerry</td><td>line one<br>line two &#8217;quoted&#x2019;</td></tr>
    <tr><td>Outer <table><tr><td>inner</td></tr></table> cell</td><td>ok</td></tr>
  </table>`);
  eq('entity row', t.rows[0], ['Tom & Jerry', "line one line two ’quoted’"]);
  eq('nested table text is dropped', t.rows[1], ['Outer cell', 'ok']);
}

// 7. Uneven rows padded, empty cells, duplicates get unique names, missing header cells
{
  const t = T.extractTable(`<table>
    <tr><th>Name</th><th></th><th>Name</th></tr>
    <tr><td>A</td><td>B</td></tr>
    <tr><td>C</td><td>D</td><td>E</td><td>F</td></tr>
  </table>`);
  eq('unique header names', t.headers, ['Name', 'Column 2', 'Name (2)', 'Column 4']);
  eq('padded row', t.rows[0], ['A', 'B', '', '']);
  eq('extra cell kept', t.rows[1], ['C', 'D', 'E', 'F']);
}

// 8. firstRowIsHeader:false
{
  const t = T.extractTable(`<table><tr><th>Name</th><th>Qty</th></tr><tr><td>Bolt</td><td>4</td></tr></table>`, { firstRowIsHeader: false });
  eq('false headers', t.headers, ['Column 1', 'Column 2']);
  eq('false keeps first row', t.rows[0], ['Name', 'Qty']);
  eq('false rowCount', t.rowCount, 2);
}

// 9. Multiple tables: findTables + tableIndex
{
  const html = `<div><table id="a"><tr><th>x</th></tr><tr><td>1</td></tr></table></div>
                <div><table id="b"><tr><th>y</th><th>z</th></tr><tr><td>2</td><td>3</td></tr></table></div>`;
  eq('findTables count', T.findTables(html).length, 2);
  eq('tableIndex 1 headers', T.extractTable(html, { tableIndex: 1 }).headers, ['y', 'z']);
  eq('tableIndex 1 rows', T.extractTable(html, { tableIndex: 1 }).rows, [['2', '3']]);
  eq('no table returns null', T.extractTable('<p>nothing</p>'), null);
}

// 10. Exports: CSV quoting + BOM, TSV, JSON
{
  const t = { headers: ['Name', 'Note'], rows: [['Smith, J', 'said "hi"'], ['plain', 'two\nlines']] };
  eq('csv body', T.toCSV(t, { bom: false }), 'Name,Note\r\n"Smith, J","said ""hi"""\r\nplain,"two\nlines"');
  ok('csv has BOM by default', T.toCSV(t).charCodeAt(0) === 0xFEFF);
  eq('tsv flattens newlines', T.toTSV(t), 'Name\tNote\nSmith, J\tsaid "hi"\nplain\ttwo lines');
  eq('json', JSON.parse(T.toJSON(t)), [{ Name: 'Smith, J', Note: 'said "hi"' }, { Name: 'plain', Note: 'two\nlines' }]);
}

// 11. Delimited text: tabs from a spreadsheet
{
  const tsv = 'Product\tQ1\tQ2\nWidget\t120\t140\nGadget\t80\t95\n';
  const t = T.fromDelimited(tsv);
  eq('tsv delimiter', t.delimiter, '\t');
  eq('tsv headers', t.headers, ['Product', 'Q1', 'Q2']);
  eq('tsv rows', t.rows, [['Widget', '120', '140'], ['Gadget', '80', '95']]);
}

// 12. Delimited text: CSV with quotes
{
  const csv = 'Name,Note\n"Smith, J","said ""hi"""\nplain,"two\nlines"';
  const t = T.fromDelimited(csv);
  eq('csv delimiter', t.delimiter, ',');
  eq('csv quoted rows', t.rows, [['Smith, J', 'said "hi"'], ['plain', 'two\nlines']]);
}

// 13. Delimited text: semicolons, single row, firstRowIsHeader false
{
  const t = T.fromDelimited('a;b;c\n1;2;3');
  eq('semicolon delimiter', t.delimiter, ';');
  eq('semicolon rows', t.rows, [['1', '2', '3']]);
  const one = T.fromDelimited('only one row');
  eq('single row has no data rows', one.rows.length, 0);
  const asData = T.fromDelimited('a\tb\n1\t2', { firstRowIsHeader: false });
  eq('delimiter false headers', asData.headers, ['Column 1', 'Column 2']);
  eq('delimiter false rows', asData.rows, [['a', 'b'], ['1', '2']]);
}

// 14. BOM-prefixed paste and trailing blank lines
{
  const t = T.fromDelimited('\ufeffA,B\n1,2\n\n');
  eq('bom stripped header', t.headers, ['A', 'B']);
  eq('blank lines dropped', t.rows, [['1', '2']]);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
