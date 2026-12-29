const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

export function hasFileSignature(header: Buffer, extension: string): boolean {
  const ext = extension.toLowerCase();
  if (ext === '.png') {
    return header.length >= 8 && header.subarray(0, 8).equals(PNG_SIGNATURE);
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (ext === '.webp') {
    return (
      header.length >= 12 &&
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  if (ext === '.gif') {
    const tag = header.toString('ascii', 0, 6);
    return tag === 'GIF87a' || tag === 'GIF89a';
  }
  if (ext === '.pdf') {
    return header.length >= 4 && header.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.docx' || ext === '.pptx' || ext === '.xlsx') {
    return header.length >= 2 && header[0] === 0x50 && header[1] === 0x4b;
  }
  if (ext === '.doc' || ext === '.ppt' || ext === '.xls') {
    return header.length >= 4 && header.subarray(0, 4).equals(OLE_SIGNATURE);
  }
  if (ext === '.txt' || ext === '.md' || ext === '.csv') {
    return !header.includes(0);
  }
  return false;
}
