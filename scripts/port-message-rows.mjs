/** Four required columns, one optional Spanish column until ES3. */
export function parsePortMessageRows(sources) {
  const rows = sources.flatMap(source => source.trimEnd().split(/\r?\n/).slice(1)).map((line, i) => {
    const cells = line.split('\t');
    if (![4, 5].includes(cells.length) || cells.slice(0, 4).some(x => !x.trim()))
      throw new Error(`Incomplete three-language message on row ${i + 2}`);
    if (cells.length === 5 && !cells[4].trim()) cells[4] = '';
    return cells;
  });
  if (new Set(rows.map(row => row[0])).size !== rows.length) throw new Error('Duplicate port message key');
  if (rows.some(row => row[0].startsWith('port.'))) throw new Error('TSV keys omit the automatic port. namespace prefix');
  const previous = new Map();
  for (const [key, ko, en, ja, es] of rows) {
    const old = previous.get(ko), signature = JSON.stringify([en, ja]);
    if (old && (old.signature !== signature || old.es && es && old.es !== es))
      throw new Error(`Conflicting translations for identical Korean text: ${old.key} / ${key}`);
    previous.set(ko, { key, signature, es: es || old?.es });
  }
  return rows;
}
