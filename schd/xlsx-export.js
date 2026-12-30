/* Pure-JS OOXML (.xlsx) workbook generator with cell colors, fonts, borders, merges, and widths.
   Zero external dependencies; works offline in any modern browser. */
(function () {
  'use strict';

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      else if (code < 0xD800 || code >= 0xE000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      else {
        i++;
        code = 0x10000 + (((code & 0x3FF) << 10) | (str.charCodeAt(i) & 0x3FF));
        out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(out);
  }

  function writeU16(buf, off, v) { buf[off] = v & 0xFF; buf[off + 1] = (v >>> 8) & 0xFF; }
  function writeU32(buf, off, v) {
    buf[off] = v & 0xFF; buf[off + 1] = (v >>> 8) & 0xFF;
    buf[off + 2] = (v >>> 16) & 0xFF; buf[off + 3] = (v >>> 24) & 0xFF;
  }

  function buildZip(files) {
    var localParts = [];
    var centralParts = [];
    var offset = 0;
    var now = new Date();
    var dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
    var dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

    files.forEach(function (f) {
      var nameBytes = utf8(f.name);
      var dataBytes = typeof f.data === 'string' ? utf8(f.data) : f.data;
      var crc = crc32(dataBytes);
      var lhdr = new Uint8Array(30 + nameBytes.length);
      writeU32(lhdr, 0, 0x04034B50);
      writeU16(lhdr, 4, 20);
      writeU16(lhdr, 6, 0x0800); // UTF-8
      writeU16(lhdr, 8, 0); // Store
      writeU16(lhdr, 10, dosTime);
      writeU16(lhdr, 12, dosDate);
      writeU32(lhdr, 14, crc);
      writeU32(lhdr, 18, dataBytes.length);
      writeU32(lhdr, 22, dataBytes.length);
      writeU16(lhdr, 26, nameBytes.length);
      writeU16(lhdr, 28, 0);
      lhdr.set(nameBytes, 30);

      localParts.push(lhdr, dataBytes);

      var chdr = new Uint8Array(46 + nameBytes.length);
      writeU32(chdr, 0, 0x02014B50);
      writeU16(chdr, 4, 20);
      writeU16(chdr, 6, 20);
      writeU16(chdr, 8, 0x0800);
      writeU16(chdr, 10, 0);
      writeU16(chdr, 12, dosTime);
      writeU16(chdr, 14, dosDate);
      writeU32(chdr, 16, crc);
      writeU32(chdr, 20, dataBytes.length);
      writeU32(chdr, 24, dataBytes.length);
      writeU16(chdr, 28, nameBytes.length);
      writeU16(chdr, 30, 0);
      writeU16(chdr, 32, 0);
      writeU16(chdr, 34, 0);
      writeU16(chdr, 36, 0);
      writeU32(chdr, 38, 0);
      writeU32(chdr, 42, offset);
      chdr.set(nameBytes, 46);
      centralParts.push(chdr);

      offset += lhdr.length + dataBytes.length;
    });

    var centralLen = centralParts.reduce(function (s, p) { return s + p.length; }, 0);
    var eocd = new Uint8Array(22);
    writeU32(eocd, 0, 0x06054B50);
    writeU16(eocd, 4, 0);
    writeU16(eocd, 6, 0);
    writeU16(eocd, 8, files.length);
    writeU16(eocd, 10, files.length);
    writeU32(eocd, 12, centralLen);
    writeU32(eocd, 16, offset);
    writeU16(eocd, 20, 0);

    var totalLen = offset + centralLen + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    localParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    centralParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  function escXml(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colLetter(idx0) {
    var n = idx0 + 1;
    var s = '';
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function normHex(hex) {
    if (!hex) return '';
    var h = String(hex).trim().replace(/^#/, '').toUpperCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (/^[0-9A-F]{6}$/.test(h)) return 'FF' + h;
    if (/^[0-9A-F]{8}$/.test(h)) return h;
    return '';
  }

  /* Builds an .xlsx Blob from:
     {
       sheetName: 'Full Schedule',
       colWidthsPx: [110, 130, ...],
       rowHeightPt: 15,
       rows: [
         [ { value, num, fill, color, bold, italic, align, valign, borders: {t,b,l,r}, fontSize }, ... ],
         ...
       ],
       merges: [ { r1, c1, r2, c2 }, ... ] // 0-based inclusive
     }
  */
  function generateXlsxBlob(spec) {
    var sheetName = String((spec && spec.sheetName) || 'Schedule').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Schedule';
    var colWidthsWch = (spec && spec.colWidthsWch) || null;
    var colWidthsPx = (spec && spec.colWidthsPx) || [];
    var rowHeightPt = (spec && spec.rowHeightPt) || 15;
    var rows = (spec && spec.rows) || [];
    var merges = (spec && spec.merges) || [];

    // Style registries
    var fonts = [{ bold: false, italic: false, color: 'FF000000', size: 10 }];
    var fontMap = { '0|0|FF000000|10': 0 };
    function getFontId(bold, italic, color, size) {
      var c = normHex(color) || 'FF000000';
      var sz = size || 10;
      var k = (bold ? '1' : '0') + '|' + (italic ? '1' : '0') + '|' + c + '|' + sz;
      if (fontMap[k] !== undefined) return fontMap[k];
      var id = fonts.length;
      fonts.push({ bold: !!bold, italic: !!italic, color: c, size: sz });
      fontMap[k] = id;
      return id;
    }

    // Excel requires fills[0]=none and fills[1]=gray125
    var fills = ['none', 'gray125'];
    var fillMap = { '': 0 };
    function getFillId(hex) {
      var c = normHex(hex);
      if (!c) return 0;
      if (fillMap[c] !== undefined) return fillMap[c];
      var id = fills.length;
      fills.push(c);
      fillMap[c] = id;
      return id;
    }

    var borders = [{ t: false, b: false, l: false, r: false }];
    var borderMap = { '0000': 0 };
    function getBorderId(b) {
      b = b || {};
      var k = (b.t ? '1' : '0') + (b.b ? '1' : '0') + (b.l ? '1' : '0') + (b.r ? '1' : '0');
      if (borderMap[k] !== undefined) return borderMap[k];
      var id = borders.length;
      borders.push({ t: !!b.t, b: !!b.b, l: !!b.l, r: !!b.r });
      borderMap[k] = id;
      return id;
    }

    var numFmts = [];
    var numFmtMap = { '': 0 };
    function getNumFmtId(fmt) {
      if (!fmt) return 0;
      var s = String(fmt);
      if (numFmtMap[s] !== undefined) return numFmtMap[s];
      var id = 164 + numFmts.length;
      numFmts.push({ id: id, code: s });
      numFmtMap[s] = id;
      return id;
    }

    var xfs = [{ numFmtId: 0, fontId: 0, fillId: 0, borderId: 0, align: 'left', valign: 'center', indent: 0 }];
    var xfMap = { '0|0|0|0|left|center|0': 0 };
    function getStyleId(cell) {
      if (!cell) return 0;
      var nfId = getNumFmtId(cell.numFmt);
      var fId = getFontId(cell.bold, cell.italic, cell.color, cell.fontSize);
      var bgId = getFillId(cell.fill);
      var brId = getBorderId(cell.borders);
      var al = cell.align || 'left';
      var va = cell.valign || 'center';
      var ind = Number(cell.indent) || 0;
      var k = nfId + '|' + fId + '|' + bgId + '|' + brId + '|' + al + '|' + va + '|' + ind;
      if (xfMap[k] !== undefined) return xfMap[k];
      var id = xfs.length;
      xfs.push({ numFmtId: nfId, fontId: fId, fillId: bgId, borderId: brId, align: al, valign: va, indent: ind });
      xfMap[k] = id;
      return id;
    }

    // Build sheet XML rows first so all styles are registered
    var sheetRowsXml = [];
    for (var r = 0; r < rows.length; r++) {
      var rowArr = rows[r] || [];
      var rNum = r + 1;
      var cellsXml = [];
      for (var c = 0; c < rowArr.length; c++) {
        var cell = rowArr[c];
        if (!cell) continue;
        var hasFormula = !!(cell.formula && String(cell.formula).trim());
        var hasVal = cell.value !== undefined && cell.value !== null && cell.value !== '';
        var hasStyle = !!(cell.fill || cell.bold || cell.italic || cell.color || cell.numFmt || (cell.borders && (cell.borders.t || cell.borders.b || cell.borders.l || cell.borders.r)));
        if (!hasFormula && !hasVal && !hasStyle) continue;
        var ref = colLetter(c) + rNum;
        var sId = getStyleId(cell);
        if (hasFormula) {
          var fStr = String(cell.formula).replace(/^=/, '');
          var fXml = '<f>' + escXml(fStr) + '</f>';
          if (typeof cell.value === 'number' && isFinite(cell.value)) {
            cellsXml.push('<c r="' + ref + '" s="' + sId + '">' + fXml + '<v>' + cell.value + '</v></c>');
          } else if (hasVal && String(cell.value).charAt(0) === '#') {
            cellsXml.push('<c r="' + ref + '" s="' + sId + '" t="e">' + fXml + '<v>' + escXml(cell.value) + '</v></c>');
          } else if (hasVal) {
            cellsXml.push('<c r="' + ref + '" s="' + sId + '" t="str">' + fXml + '<v>' + escXml(cell.value) + '</v></c>');
          } else {
            cellsXml.push('<c r="' + ref + '" s="' + sId + '">' + fXml + '</c>');
          }
        } else if (cell.num && hasVal && typeof cell.value === 'number' && isFinite(cell.value)) {
          cellsXml.push('<c r="' + ref + '" s="' + sId + '"><v>' + cell.value + '</v></c>');
        } else if (hasVal) {
          cellsXml.push('<c r="' + ref + '" s="' + sId + '" t="inlineStr"><is><t xml:space="preserve">' + escXml(cell.value) + '</t></is></c>');
        } else {
          cellsXml.push('<c r="' + ref + '" s="' + sId + '"/>');
        }
      }
      sheetRowsXml.push('<row r="' + rNum + '" ht="' + rowHeightPt + '" customHeight="1">' + cellsXml.join('') + '</row>');
    }

    var colsXml = '';
    if (colWidthsWch && colWidthsWch.length) {
      colsXml = '<cols>' + colWidthsWch.map(function (wch, idx) {
        var n = idx + 1;
        return '<col min="' + n + '" max="' + n + '" width="' + wch + '" customWidth="1"/>';
      }).join('') + '</cols>';
    } else if (colWidthsPx.length) {
      colsXml = '<cols>' + colWidthsPx.map(function (px, idx) {
        var wch = Math.max(2.5, Math.round(((px - 5) / 7) * 100) / 100);
        var n = idx + 1;
        return '<col min="' + n + '" max="' + n + '" width="' + wch + '" customWidth="1"/>';
      }).join('') + '</cols>';
    }

    var mergesXml = '';
    if (merges.length) {
      mergesXml = '<mergeCells count="' + merges.length + '">' + merges.map(function (m) {
        return '<mergeCell ref="' + colLetter(m.c1) + (m.r1 + 1) + ':' + colLetter(m.c2) + (m.r2 + 1) + '"/>';
      }).join('') + '</mergeCells>';
    }

    var fontsXml = '<fonts count="' + fonts.length + '">' + fonts.map(function (f) {
      return '<font>' +
        (f.bold ? '<b/>' : '') +
        (f.italic ? '<i/>' : '') +
        '<sz val="' + f.size + '"/>' +
        '<color rgb="' + f.color + '"/>' +
        '<name val="Arial"/>' +
        '</font>';
    }).join('') + '</fonts>';

    var fillsXml = '<fills count="' + fills.length + '">' + fills.map(function (fl) {
      if (fl === 'none') return '<fill><patternFill patternType="none"/></fill>';
      if (fl === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
      return '<fill><patternFill patternType="solid"><fgColor rgb="' + fl + '"/><bgColor indexed="64"/></patternFill></fill>';
    }).join('') + '</fills>';

    var bordersXml = '<borders count="' + borders.length + '">' + borders.map(function (b) {
      function side(tag, on) {
        return on ? '<' + tag + ' style="thin"><color rgb="FF222222"/></' + tag + '>' : '<' + tag + '/>';
      }
      return '<border>' + side('left', b.l) + side('right', b.r) + side('top', b.t) + side('bottom', b.b) + '<diagonal/></border>';
    }).join('') + '</borders>';

    var numFmtsXml = numFmts.length
      ? '<numFmts count="' + numFmts.length + '">' + numFmts.map(function (nf) {
          return '<numFmt numFmtId="' + nf.id + '" formatCode="' + escXml(nf.code) + '"/>';
        }).join('') + '</numFmts>'
      : '';

    var xfsXml = '<cellXfs count="' + xfs.length + '">' + xfs.map(function (x) {
      return '<xf numFmtId="' + x.numFmtId + '" fontId="' + x.fontId + '" fillId="' + x.fillId + '" borderId="' + x.borderId + '" xfId="0"' +
        (x.numFmtId ? ' applyNumberFormat="1"' : '') +
        ' applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment horizontal="' + x.align + '" vertical="' + x.valign + '"' + (x.indent ? ' indent="' + x.indent + '"' : '') + '/>' +
        '</xf>';
    }).join('') + '</cellXfs>';

    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmtsXml + fontsXml + fillsXml + bordersXml +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      xfsXml +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';

    var maxColCount = (colWidthsWch && colWidthsWch.length) || colWidthsPx.length || rows.reduce(function (mx, r) { return Math.max(mx, r ? r.length : 0); }, 1);
    var lastColRef = colLetter(Math.max(0, maxColCount - 1));
    var lastRowNum = Math.max(1, rows.length);
    var printAreaRef = "'" + sheetName.replace(/'/g, "''") + "'!$A$1:$" + lastColRef + "$" + lastRowNum;

    var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="' + rowHeightPt + '"/>' +
      colsXml +
      '<sheetData>' + sheetRowsXml.join('') + '</sheetData>' +
      mergesXml +
      '<printOptions horizontalCentered="1" verticalCentered="0"/>' +
      '<pageMargins left="0.25" right="0.25" top="0.3" bottom="0.3" header="0.15" footer="0.15"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>' +
      '</worksheet>';

    var workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + escXml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">' + escXml(printAreaRef) + '</definedName></definedNames>' +
      '<calcPr calcId="191029" fullCalcOnLoad="1"/>' +
      '</workbook>';

    var contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    var rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    var wbRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    var zipBytes = buildZip([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRelsXml },
      { name: 'xl/styles.xml', data: stylesXml },
      { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
    ]);

    return new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  window.CrewXlsxExport = {
    generateBlob: generateXlsxBlob
  };
})();
