import { deflateRawSync } from 'zlib';
import { extractDocumentText } from './document-text';

describe('extractDocumentText', () => {
  it('reads a DOCX whose local header does not store the compressed size', async () => {
    const xml = '<w:document><w:p><w:r><w:t>TypeScript React engineer</w:t></w:r></w:p></w:document>';
    const zip = zipWithCentralDirectory('word/document.xml', xml);
    await expect(
      extractDocumentText(zip, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ).resolves.toContain('TypeScript React engineer');
  });

  it('keeps a paragraph break between DOCX sections', async () => {
    const xml =
      '<w:document><w:p><w:t>Ada Lovelace</w:t></w:p><w:p><w:t>Experience</w:t></w:p></w:document>';
    const zip = zipWithCentralDirectory('word/document.xml', xml);
    await expect(
      extractDocumentText(zip, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ).resolves.toContain('Ada Lovelace\nExperience');
  });

  it('reads text stored in a compressed PDF stream', async () => {
    const content = 'BT (Hello TypeScript engineer) Tj ET';
    const compressed = deflateRawSync(Buffer.from(content));
    const header = Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
    );
    const pdf = Buffer.concat([header, compressed, Buffer.from('\nendstream\nendobj\n%%EOF')]);
    await expect(extractDocumentText(pdf, 'application/pdf')).resolves.toContain('TypeScript');
  });
});

/** Builds a zip whose local header has compressed size 0, like many Word files. */
function zipWithCentralDirectory(name: string, text: string): Buffer {
  const data = deflateRawSync(Buffer.from(text));
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0008, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 26);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  const localHeader = Buffer.concat([local, nameBuf, data]);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(text.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const centralRecord = Buffer.concat([central, nameBuf]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralRecord.length, 12);
  eocd.writeUInt32LE(localHeader.length, 16);
  return Buffer.concat([localHeader, centralRecord, eocd]);
}
