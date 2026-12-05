import { inflateRawSync } from 'zlib';

const MAX_TEXT = 20_000;

export function extractDocumentText(buffer: Buffer, mimeType: string): string {
  const mime = mimeType.toLowerCase();
  let text = '';
  if (mime.includes('wordprocessingml') || buffer.subarray(0, 2).toString() === 'PK') {
    text = extractDocx(buffer);
  }
  if (!text.trim() && (mime.includes('pdf') || buffer.subarray(0, 4).toString() === '%PDF')) {
    text = extractPdf(buffer);
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

function extractDocx(buffer: Buffer): string {
  const xml = readZipEntry(buffer, 'word/document.xml');
  if (!xml) return '';
  return xml
    .replace(/<w:p[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
}

function readZipEntry(buffer: Buffer, wanted: string): string | null {
  let offset = 0;
  while (offset + 30 < buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buffer.readUInt16LE(offset + 8);
    const compressed = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString('utf8');
    const dataStart = nameStart + nameLength + extraLength;
    if (compressed === 0 || dataStart + compressed > buffer.length) break;
    const data = buffer.subarray(dataStart, dataStart + compressed);
    if (name === wanted) {
      if (method === 0) return data.toString('utf8');
      if (method === 8) return inflateRawSync(data).toString('utf8');
      return null;
    }
    offset = dataStart + compressed;
  }
  return null;
}

function extractPdf(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const parts: string[] = [];
  const pattern = /\((?:\\[()\\nrt]|[^\\)]){2,400}\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const inner = match[0].slice(1, -1);
    const text = inner
      .replace(/\\n/g, ' ')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    if (/[A-Za-z]{3}/.test(text)) parts.push(text);
    if (parts.join(' ').length > MAX_TEXT) break;
  }
  return parts.join(' ');
}
