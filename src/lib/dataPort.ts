export type PortFormat = 'csv' | 'json';

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: Array<keyof T & string>,
  filename: string
): void {
  const header = columns.map((c) => escapeCsvCell(c)).join(',');
  const body = rows.map((row) => columns.map((col) => escapeCsvCell(row[col])).join(','));
  const csv = [header, ...body].join('\r\n');
  downloadBlob(
    csv,
    filename.endsWith('.csv') ? filename : `${filename}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportRowsToJson<T>(rows: T[], filename: string): void {
  const json = JSON.stringify(rows, null, 2);
  downloadBlob(
    json,
    filename.endsWith('.json') ? filename : `${filename}.json`,
    'application/json;charset=utf-8;'
  );
}

export function downloadCsvTemplate(columns: string[], filename: string): void {
  const csv = columns.map((c) => escapeCsvCell(c)).join(',') + '\r\n';
  downloadBlob(
    csv,
    filename.endsWith('.csv') ? filename : `${filename}.csv`,
    'text/csv;charset=utf-8;'
  );
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function parseImportedFile<T = Record<string, string>>(file: File): Promise<T[]> {
  const raw = await file.text();
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (
    file.name.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('{')
  ) {
    const parsed = JSON.parse(trimmed);
    return (Array.isArray(parsed) ? parsed : [parsed]) as T[];
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? '';
    });
    return obj as T;
  });
}
