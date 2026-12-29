import { inflateRawSync } from 'zlib';

const MAX_TEXT = 28_000;

export async function extractDocumentText(buffer: Buffer, mimeType: string): Promise<string> {
  const mime = mimeType.toLowerCase();
  let text = '';
  if (mime.includes('wordprocessingml') || buffer.subarray(0, 2).toString() === 'PK') {
    text = extractDocx(buffer);
  }
  if (!text.trim() && (mime.includes('pdf') || buffer.subarray(0, 4).toString() === '%PDF')) {
    const modern = await readPdfDocument(buffer);
    const legacy = extractPdf(buffer);
    text = textQuality(modern) >= textQuality(legacy) ? modern : legacy;
  }
  return normalizeText(repairLetterSpacing(repairPdfCaps(separateGluedWords(text)))).slice(0, MAX_TEXT);
}

/** Letter ratio, so a compressed PDF dump loses to real résumé text. */
function textQuality(text: string): number {
  const clean = text.trim();
  if (clean.length < 20) return 0;
  const letters = (clean.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  if (letters / clean.length < 0.5) return 0;
  return (clean.match(/[A-Za-zÀ-ÿ]{4,}/g) ?? []).length;
}

/** "BaliFULL" comes out of some PDF fonts as one token. "NestJS" and "FastAPI" stay intact. */
function separateGluedWords(text: string): string {
  return text.replace(/([a-zà-ÿ])([A-Z]{4,})/g, '$1 $2');
}

/** Some résumé fonts draw I as i inside an uppercase word: ENGiNEERiNG, JUNiOR. */
function repairPdfCaps(text: string): string {
  return text
    .replace(/([A-ZÀ-Ý])i(?=[A-ZÀ-Ý]|\b)/g, '$1I')
    .replace(/(^|[^A-Za-zÀ-ÿ])i(?=[A-ZÀ-Ý])/g, '$1I');
}

function ensurePdfRuntime() {
  const scope = globalThis as typeof globalThis & { Iterator?: new () => unknown };
  if (typeof scope.Iterator === 'undefined') {
    scope.Iterator = function Iterator() {} as unknown as new () => unknown;
  }
}

async function readPdfDocument(buffer: Buffer): Promise<string> {
  try {
    ensurePdfRuntime();
    // TypeScript compiles import() to require(), and unpdf is ESM-only.
    const load = new Function('specifier', 'return import(specifier)') as (
      specifier: string,
    ) => Promise<{
      getDocumentProxy: (data: Uint8Array) => Promise<{ destroy?: () => Promise<void> }>;
      extractText: (data: unknown, options: { mergePages: true }) => Promise<{ text: string | string[] }>;
    }>;
    const unpdf = await load('unpdf');
    const doc = await unpdf.getDocumentProxy(new Uint8Array(buffer));
    try {
      const result = await unpdf.extractText(doc, { mergePages: true });
      return Array.isArray(result.text) ? result.text.join('\n') : result.text || '';
    } finally {
      await doc.destroy?.();
    }
  } catch {
    return '';
  }
}

/**
 * Designed PDFs often draw headings and dates as spaced letters:
 * "F r e n c h", "P r e s e n t", "2 0 2 2".
 */
export function repairLetterSpacing(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      let next = line.replace(/\b(\d)\s+s\s+t\b/gi, '$1st');
      next = next.replace(/\b(\d)\s+(\d(?:st|nd|rd|th))\b/gi, '$1$2');
      next = next.replace(/\b(?:\d\s+){1,3}\d\b/g, (chunk) => chunk.replace(/\s+/g, ''));
      next = next.replace(
        /(^|[^A-Za-zÀ-ÿ])((?:[A-Za-zÀ-ÿ]\s+){2,}[A-Za-zÀ-ÿ])(?=$|[^A-Za-zÀ-ÿ])/g,
        (_all, prefix: string, body: string) => `${prefix}${body.replace(/\s+/g, '')}`,
      );
      return next;
    })
    .join('\n');
}

/** Keeps paragraph breaks so section headings stay visible to the parser. */
function normalizeText(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractDocx(buffer: Buffer): string {
  const xml = ['word/document.xml', 'word/header1.xml', 'word/header2.xml', 'word/footer1.xml', 'word/footer2.xml']
    .map((name) => readZipEntry(buffer, name))
    .filter((part): part is string => Boolean(part))
    .join('\n');
  if (!xml) return '';
  return xml
    .replace(/<w:p[^>]*>/g, '\n')
    .replace(/<w:tab[^/]*\/>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
}

/**
 * Reads a zip entry from the central directory. Word often stores a zero
 * compressed size in the local header and the real size only in the directory,
 * which made DOCX CVs look empty.
 */
function readZipEntry(buffer: Buffer, wanted: string): string | null {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) return null;
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < count && offset + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    if (name === wanted) {
      if (localOffset + 30 > buffer.length) return null;
      const localNameLen = buffer.readUInt16LE(localOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      if (compressed === 0 || dataStart + compressed > buffer.length) return null;
      const data = buffer.subarray(dataStart, dataStart + compressed);
      if (method === 0) return data.toString('utf8');
      if (method === 8) {
        try {
          return inflateRawSync(data).toString('utf8');
        } catch {
          return null;
        }
      }
      return null;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function extractPdf(buffer: Buffer): string {
  const parts: string[] = [];
  const raw = buffer.toString('latin1');
  parts.push(pdfStrings(raw));

  let search = 0;
  while (search < raw.length) {
    const idx = raw.indexOf('stream', search);
    if (idx < 0) break;
    const dict = raw.slice(Math.max(0, idx - 400), idx);
    const lengthMatch = /\/Length\s+(\d+)\b/.exec(dict);
    const flate = /FlateDecode/.test(dict);
    let dataStart = idx + 'stream'.length;
    if (raw[dataStart] === '\r') dataStart += 1;
    if (raw[dataStart] === '\n') dataStart += 1;
    const length = lengthMatch ? Number(lengthMatch[1]) : 0;
    if (flate && length > 0 && dataStart + length <= buffer.length) {
      try {
        const inflated = inflateRawSync(buffer.subarray(dataStart, dataStart + length));
        parts.push(pdfStrings(inflated.toString('latin1')));
      } catch {
        // A broken stream should not hide text found elsewhere in the file.
      }
      search = dataStart + length;
    } else {
      search = dataStart + 1;
    }
    if (parts.join(' ').length > MAX_TEXT) break;
  }
  return parts.filter(Boolean).join('\n');
}

function pdfStrings(raw: string): string {
  const parts: string[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '(') {
      const decoded = readPdfLiteral(raw, i);
      if (decoded) {
        if (/[A-Za-z]{3}/.test(decoded.text)) parts.push(decoded.text);
        i = decoded.next;
        continue;
      }
    }
    if (raw[i] === '<') {
      const hex = readPdfHex(raw, i);
      if (hex) {
        if (/[A-Za-z]{3}/.test(hex.text)) parts.push(hex.text);
        i = hex.next;
        continue;
      }
    }
    i += 1;
  }
  return parts.join('\n');
}

function readPdfLiteral(raw: string, start: number): { text: string; next: number } | null {
  let text = '';
  let i = start + 1;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next == null) return null;
      if (/[0-7]/.test(next)) {
        let oct = next;
        let j = i + 2;
        while (j < i + 4 && /[0-7]/.test(raw[j] || '')) {
          oct += raw[j];
          j += 1;
        }
        text += String.fromCharCode(parseInt(oct, 8));
        i = j;
        continue;
      }
      const map: Record<string, string> = {
        n: '\n',
        r: '\r',
        t: '\t',
        b: '\b',
        f: '\f',
        '(': '(',
        ')': ')',
        '\\': '\\',
      };
      text += map[next] ?? next;
      i += 2;
      continue;
    }
    if (ch === ')') return { text, next: i + 1 };
    text += ch;
    if (text.length > 800) return null;
    i += 1;
  }
  return null;
}

function readPdfHex(raw: string, start: number): { text: string; next: number } | null {
  const end = raw.indexOf('>', start + 1);
  if (end < 0 || end - start > 400) return null;
  const hex = raw.slice(start + 1, end).replace(/\s+/g, '');
  if (hex.length < 4 || hex.length % 2 !== 0 || !/^[0-9A-Fa-f]+$/.test(hex)) return null;
  let text = '';
  for (let i = 0; i < hex.length; i += 2) {
    text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  }
  return { text, next: end + 1 };
}
