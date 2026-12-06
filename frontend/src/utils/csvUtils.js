/**
 * Sicheres CSV-Escaping (Schutz vor CSV/Formula Injection inkl. führender Leerzeichen & Newlines)
 */
export const escapeCsvCell = (value) => {
  let str = String(value ?? '');
  // Eingebettete Zeilenumbrüche normalisieren, damit Zeilenstruktur und Zellen nicht ausbrechen
  str = str.replace(/\r\n|\r|\n/g, ' ');
  // Schutz vor Excel/Calc Formula Injection auch nach führenden Leerzeichen / BOM / NBSP
  if (/^[\s\uFEFF\u00A0]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

export const buildCsv = (headers, rows, delimiter = ';') => {
  const allRows = [headers, ...rows];
  return '\uFEFF' + allRows.map((row) => row.map(escapeCsvCell).join(delimiter)).join('\n');
};
