import { hasFileSignature } from './file-signatures';

describe('hasFileSignature', () => {
  it('accepts real image and document headers', () => {
    expect(hasFileSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png')).toBe(true);
    expect(hasFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), '.jpg')).toBe(true);
    expect(hasFileSignature(Buffer.from('%PDF-1.4'), '.pdf')).toBe(true);
    expect(hasFileSignature(Buffer.from('GIF89a'), '.gif')).toBe(true);
    expect(hasFileSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04]), '.docx')).toBe(true);
  });

  it('rejects files whose bytes do not match the extension', () => {
    expect(hasFileSignature(Buffer.from('not-an-image'), '.png')).toBe(false);
    expect(hasFileSignature(Buffer.from('MZ executable'), '.pdf')).toBe(false);
    expect(hasFileSignature(Buffer.from([0x00, 0x01, 0x02]), '.txt')).toBe(false);
  });
});
