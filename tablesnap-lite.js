/*! TableSnap Lite v1.0.0 — MIT License — https://github.com/dongudungu/tablesnap-lite
 *
 * Turns an HTML table (or tab/comma separated text) into CSV, TSV or JSON.
 * No dependencies. Works in the browser, as a bookmarklet and in Node.
 *
 *   var T = TableSnapLite;
 *   var table = T.extractTable(html, { firstRowIsHeader: true, linkColumns: true });
 *   T.toCSV(table);  T.toTSV(table);  T.toJSON(table);
 *
 * In a browser, TableSnapLite.run() grabs the largest table on the current page and
 * downloads it as CSV.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TableSnapLite = factory();
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
    ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
    euro: '\u20ac', pound: '\u00a3', yen: '\u00a5', cent: '\u00a2', lsquo: '\u2018', rsquo: '\u2019',
    ldquo: '\u201c', rdquo: '\u201d', bull: '\u2022', middot: '\u00b7', times: '\u00d7', divide: '\u00f7',
    deg: '\u00b0', plusmn: '\u00b1', frac12: '\u00bd', frac14: '\u00bc', frac34: '\u00be',
    laquo: '\u00ab', raquo: '\u00bb', sect: '\u00a7', para: '\u00b6', permil: '\u2030',
    larr: '\u2190', rarr: '\u2192', uarr: '\u2191', darr: '\u2193', harr: '\u2194',
    ne: '\u2260', le: '\u2264', ge: '\u2265', minus: '\u2212', zwj: '', zwnj: ''
  };

  function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, function (m, code) {
      if (code.charAt(0) === '#') {
        var hex = code.charAt(1) === 'x' || code.charAt(1) === 'X';
        var n = parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
        if (!isFinite(n) || n <= 0 || n > 0x10ffff) return m;
        try { return String.fromCodePoint(n); } catch (e) { return m; }
      }
      var named = NAMED_ENTITIES[code];
      if (named === undefined) named = NAMED_ENTITIES[code.toLowerCase()];
      return named !== undefined ? named : m;
    });
  }

  function cleanText(s) {
    return String(s).replace(/[\s\u00a0\u2007\u202f]+/g, ' ').trim();
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // -------------------------------------------------------------------------
  // Attribute helpers (attributes string is what sits between the tag name and ">")
  // -------------------------------------------------------------------------

  function readIntAttr(attrs, name) {
    var m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'=<>`]+))', 'i').exec(attrs);
    if (!m) return 1;
    var raw = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
    var n = parseInt(raw, 10);
    if (!isFinite(n) || n < 1) return 1;
    return Math.min(n, 1000);
  }

  function readHref(attrs) {
    var m = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(attrs);
    if (!m) return '';
    var raw = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
    return decodeEntities(raw).trim();
  }

  // -------------------------------------------------------------------------
  // Finding <table> elements in a string of HTML
  // -------------------------------------------------------------------------

  function findTables(html) {
    var s = String(html || '');
    var out = [];
    var re = /<table\b[^>]*>|<\/table\s*>/gi;
    var depth = 0;
    var start = -1;
    var m;
    while ((m = re.exec(s))) {
      if (m[0].charAt(1) === '/') {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start >= 0) {
            out.push({ html: s.slice(start, re.lastIndex), start: start, end: re.lastIndex });
            start = -1;
          }
        }
      } else {
        if (depth === 0) start = m.index;
        depth++;
      }
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Tokenizer: <table> HTML -> rows of cells (handles colspan/rowspan attributes)
  // -------------------------------------------------------------------------

  var TAG_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  var SPACE_TAGS = { br: 1, p: 1, div: 1, li: 1, ul: 1, ol: 1, blockquote: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, hr: 1, dd: 1, dt: 1, pre: 1 };

  function stripOuterTable(html) {
    var s = String(html || '');
    // Use the balanced first table when there is one: a nested table's closing tag must
    // not be mistaken for the outer table's end.
    var found = findTables(s);
    if (found.length) {
      var balanced = found[0].html;
      balanced = balanced.replace(/^<table\b[^>]*>/i, '');
      balanced = balanced.replace(/<\/table\s*>$/i, '');
      return balanced;
    }
    var open = /<table\b[^>]*>/i.exec(s);
    if (!open) return s;
    return s.slice(open.index + open[0].length);
  }

  function parseRows(tableHtml) {
    var inner = stripOuterTable(tableHtml);
    var rows = [];
    var curRow = null;
    var curCell = null;
    var section = 'body';
    var lastIndex = 0;
    var m;

    function closeCell() {
      if (curCell) {
        curCell.text = cleanText(decodeEntities(curCell.raw));
        curCell.raw = '';
        curCell = null;
      }
    }
    function closeRow() {
      closeCell();
      if (curRow) {
        rows.push(curRow);
        curRow = null;
      }
    }

    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(inner))) {
      var chunk = inner.slice(lastIndex, m.index);
      if (curCell && chunk) curCell.raw += chunk;
      lastIndex = TAG_RE.lastIndex;

      if (m[0].slice(0, 4) === '<!--') continue;
      var closing = m[1] === '/';
      var tag = m[2].toLowerCase();
      var attrs = m[3] || '';

      if (tag === 'table') {
        // A nested table inside a cell: skip it entirely so its rows don't leak into this table.
        if (!closing) {
          var depth = 1;
          var mm;
          TAG_RE.lastIndex = lastIndex;
          while ((mm = TAG_RE.exec(inner))) {
            if (mm[2].toLowerCase() === 'table') {
              if (mm[1] === '/') {
                depth--;
                if (depth === 0) { lastIndex = TAG_RE.lastIndex; break; }
              } else {
                depth++;
              }
            }
          }
          if (depth !== 0) break;   // unclosed nested table: stop rather than restart from 0
        }
        continue;
      }

      if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
        if (closing) section = 'body';
        else section = tag;
        continue;
      }

      if (tag === 'tr') {
        closeRow();
        if (!closing) curRow = { cells: [], thead: section === 'thead' };
        continue;
      }

      if (tag === 'td' || tag === 'th') {
        if (closing) {
          closeCell();
          continue;
        }
        closeCell();
        if (!curRow) curRow = { cells: [], thead: section === 'thead' };
        curCell = {
          header: tag === 'th',
          colspan: readIntAttr(attrs, 'colspan'),
          rowspan: readIntAttr(attrs, 'rowspan'),
          raw: '',
          link: ''
        };
        curRow.cells.push(curCell);
        continue;
      }

      if (tag === 'a') {
        if (!closing && curCell && !curCell.link) {
          var href = readHref(attrs);
          if (href && !/^javascript:/i.test(href)) curCell.link = href;
        }
        continue;
      }

      if (SPACE_TAGS[tag] && curCell) {
        curCell.raw += ' ';
        continue;
      }
    }

    if (curCell) curCell.raw += inner.slice(lastIndex);
    closeRow();
    return rows;
  }

  // -------------------------------------------------------------------------
  // Grid: apply colspan / rowspan so every row has the same number of cells
  // -------------------------------------------------------------------------

  function buildGrid(rows) {
    var grid = [];
    var r, i, dr, dc;

    for (r = 0; r < rows.length; r++) {
      if (!grid[r]) grid[r] = [];
      var cells = rows[r].cells;
      var c = 0;
      for (i = 0; i < cells.length; i++) {
        var cell = cells[i];
        while (grid[r][c]) c++;
        var colspan = Math.min(cell.colspan, 100);
        var rowspan = Math.min(cell.rowspan, 500);
        for (dr = 0; dr < rowspan; dr++) {
          var rr = r + dr;
          if (!grid[rr]) grid[rr] = [];
          for (dc = 0; dc < colspan; dc++) {
            grid[rr][c + dc] = {
              text: cell.text,
              link: cell.link || '',
              header: cell.header,
              spanOrigin: dr === 0 && dc === 0
            };
          }
        }
        c += colspan;
      }
    }

    var width = 0;
    for (r = 0; r < grid.length; r++) if (grid[r].length > width) width = grid[r].length;
    for (r = 0; r < grid.length; r++) {
      for (i = 0; i < width; i++) {
        if (!grid[r][i]) grid[r][i] = { text: '', link: '', header: false, spanOrigin: false };
      }
      grid[r].length = width;
    }
    return { grid: grid, width: width, metas: rows };
  }

  function uniqueNames(names) {
    var seen = {};
    var out = [];
    for (var i = 0; i < names.length; i++) {
      var base = names[i] || ('Column ' + (i + 1));
      var name = base;
      var k = 2;
      while (seen[name]) { name = base + ' (' + k + ')'; k++; }
      seen[name] = true;
      out.push(name);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // extractTable: HTML (a fragment containing a <table>) -> { headers, rows }
  // -------------------------------------------------------------------------

  function extractTable(html, options) {
    options = options || {};
    var tables = findTables(html);
    var index = typeof options.tableIndex === 'number' ? options.tableIndex : 0;
    if (!tables.length) return null;
    if (index < 0 || index >= tables.length) index = 0;

    var rows = parseRows(tables[index].html);
    if (!rows.length) return null;
    var built = buildGrid(rows);
    var grid = built.grid;
    var width = built.width;
    if (!width) return null;

    // Leading rows made only of <th> (or sitting in <thead>) are headers.
    var headerEnd = 0;
    for (var r = 0; r < grid.length; r++) {
      var cells = rows[r] ? rows[r].cells : [];
      var allTh = cells.length > 0 && rows[r].cells.every(function (c) { return c.header; });
      if (allTh || (rows[r] && rows[r].thead)) headerEnd = r + 1;
      else break;
    }
    if (options.firstRowIsHeader === false) {
      headerEnd = 0;               // every row is data; columns are named Column 1..N
    } else {
      if (headerEnd === 0 && grid.length > 1) headerEnd = 1;
      if (headerEnd >= grid.length) headerEnd = Math.max(0, grid.length - 1) || 0;
    }

    // Header labels: join multi-row headers with " / ", skipping a value repeated by rowspan.
    var rawHeaders = [];
    for (var c = 0; c < width; c++) {
      var parts = [];
      for (var hr = 0; hr < headerEnd; hr++) {
        var t = grid[hr][c].text;
        if (t && parts[parts.length - 1] !== t) parts.push(t);
      }
      rawHeaders.push(parts.join(' / '));
    }
    var names = uniqueNames(rawHeaders);

    var dataRows = grid.slice(headerEnd);
    if (options.firstRowIsHeader === false) {
      // Treat everything as data and name the columns.
      names = uniqueNames(new Array(width).fill(''));
    }

    // Which columns carry a link somewhere in the data rows?
    var hasLink = [];
    for (c = 0; c < width; c++) hasLink.push(false);
    if (options.linkColumns !== false) {
      for (r = 0; r < dataRows.length; r++) {
        for (c = 0; c < width; c++) if (dataRows[r][c].link) hasLink[c] = true;
      }
    }

    var headers = [];
    var columns = [];
    for (c = 0; c < width; c++) {
      headers.push(names[c]);
      columns.push({ index: c, link: false });
      if (hasLink[c]) {
        headers.push(names[c] + ' (Link)');
        columns.push({ index: c, link: true });
      }
    }

    var out = [];
    for (r = 0; r < dataRows.length; r++) {
      var line = [];
      for (var k = 0; k < columns.length; k++) {
        var col = columns[k];
        line.push(col.link ? dataRows[r][col.index].link : dataRows[r][col.index].text);
      }
      out.push(line);
    }

    // Drop trailing columns that are completely empty (layout tables often have them).
    while (headers.length > 1) {
      var last = headers.length - 1;
      var any = headers[last] !== '' && !/^Column \d+$/.test(headers[last]);
      if (!any) {
        for (r = 0; r < out.length; r++) if (out[r][last] !== '') { any = true; break; }
      }
      if (any) break;
      headers.pop();
      for (r = 0; r < out.length; r++) out[r].pop();
    }
    headers = uniqueNames(headers);

    return {
      headers: headers,
      rows: out,
      rowCount: out.length,
      colCount: headers.length,
      headerRowCount: headerEnd,
      source: 'html'
    };
  }

  // -------------------------------------------------------------------------
  // Delimited text (tab / comma / semicolon) -> { headers, rows }
  // -------------------------------------------------------------------------

  function detectDelimiter(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim(); }).slice(0, 30);
    var best = '\t';
    var bestScore = 0;
    ['\t', ',', ';', '|'].forEach(function (d) {
      var score = 0;
      lines.forEach(function (l) {
        var q = false;
        for (var i = 0; i < l.length; i++) {
          var ch = l.charAt(i);
          if (ch === '"') { if (q && l.charAt(i + 1) === '"') i++; else q = !q; }
          else if (ch === d && !q) score++;
        }
      });
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return bestScore > 0 ? best : '\t';
  }

  function parseDelimitedRows(text, delimiter) {
    var s = String(text).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    var records = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (s.charAt(i + 1) === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += ch;
        }
        continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; continue; }
      if (ch === delimiter) { row.push(field); field = ''; continue; }
      if (ch === '\n') {
        row.push(field); field = '';
        records.push(row); row = [];
        continue;
      }
      field += ch;
    }
    if (field !== '' || row.length) { row.push(field); records.push(row); }

    // strip fully empty records
    var out = [];
    for (var r = 0; r < records.length; r++) {
      var has = false;
      for (var c = 0; c < records[r].length; c++) if (cleanText(records[r][c]) !== '') { has = true; break; }
      if (has) out.push(records[r].map(function (x) { return String(x).trim(); }));
    }
    return out;
  }

  function fromDelimited(text, options) {
    options = options || {};
    var delimiter = options.delimiter || detectDelimiter(text);
    var records = parseDelimitedRows(text, delimiter);
    if (!records.length) return null;

    var width = 0;
    records.forEach(function (r) { if (r.length > width) width = r.length; });
    records.forEach(function (r) { while (r.length < width) r.push(''); });

    var useFirst = options.firstRowIsHeader !== false;
    var headers;
    var rows;
    if (useFirst) {
      headers = uniqueNames(records[0]);
      rows = records.slice(1);
    } else {
      headers = [];
      for (var c = 1; c <= width; c++) headers.push('Column ' + c);
      rows = records.slice();
    }
    return {
      headers: headers,
      rows: rows,
      rowCount: rows.length,
      colCount: headers.length,
      headerRowCount: useFirst ? 1 : 0,
      delimiter: delimiter,
      source: 'text'
    };
  }

  // -------------------------------------------------------------------------
  // Export formats
  // -------------------------------------------------------------------------

  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(table, options) {
    options = options || {};
    var eol = options.eol || '\r\n';
    var lines = [];
    if (options.header !== false) lines.push(table.headers.map(csvCell).join(','));
    for (var r = 0; r < table.rows.length; r++) lines.push(table.rows[r].map(csvCell).join(','));
    var body = lines.join(eol);
    if (options.bom !== false) return '\ufeff' + body;   // BOM so Excel reads UTF-8
    return body;
  }

  function toTSV(table) {
    function cell(v) {
      return String(v === null || v === undefined ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
    }
    var lines = [];
    if (table.headers && table.headers.length) lines.push(table.headers.map(cell).join('\t'));
    for (var r = 0; r < table.rows.length; r++) lines.push(table.rows[r].map(cell).join('\t'));
    return lines.join('\n');
  }

  function toJSON(table, options) {
    options = options || {};
    var records = [];
    for (var r = 0; r < table.rows.length; r++) {
      var obj = {};
      for (var c = 0; c < table.headers.length; c++) obj[table.headers[c]] = table.rows[r][c];
      records.push(obj);
    }
    return options.pretty === false ? JSON.stringify(records) : JSON.stringify(records, null, 2);
  }

  // -------------------------------------------------------------------------
  // Browser: grab the largest table on the current page and download it as CSV
  // -------------------------------------------------------------------------

  function run(options) {
    options = options || {};
    if (typeof document === 'undefined' || !document) {
      throw new Error('TableSnapLite.run() needs a browser page');
    }
    var nodes = document.querySelectorAll('table');
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      // Skip tables nested inside another table (the outer one already contains them).
      var p = el.parentNode;
      var nested = false;
      while (p && p.tagName) {
        if (String(p.tagName).toLowerCase() === 'table') { nested = true; break; }
        p = p.parentNode;
      }
      if (nested) continue;
      var score = el.querySelectorAll('td,th').length;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (!best) {
      if (typeof alert === 'function') alert('TableSnap Lite: no table found on this page.');
      return null;
    }
    var table = extractTable(best.outerHTML, {
      firstRowIsHeader: options.firstRowIsHeader !== false,
      linkColumns: options.linkColumns !== false
    });
    if (!table) return null;
    var csv = toCSV(table);
    var name = (options.filename || 'tablesnap.csv');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
    return table;
  }

  return {
    version: '1.0.0',
    findTables: findTables,
    extractTable: extractTable,
    fromDelimited: fromDelimited,
    parseDelimited: function (text, delimiter) { return parseDelimitedRows(text, delimiter || detectDelimiter(text)); },
    detectDelimiter: detectDelimiter,
    toCSV: toCSV,
    toTSV: toTSV,
    toJSON: toJSON,
    run: run,
    _internals: { decodeEntities: decodeEntities, cleanText: cleanText, escapeHtml: escapeHtml, parseRows: parseRows, buildGrid: buildGrid }
  };
});
