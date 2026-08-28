import { detectImageExtension } from './uploads.controller';

describe('detectImageExtension', () => {
  it.each([
    [Buffer.from([0xff, 0xd8, 0xff, 0x00]), '.jpg'],
    [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'],
    [Buffer.from('GIF89a', 'ascii'), '.gif'],
    [Buffer.from('RIFF0000WEBP', 'ascii'), '.webp'],
  ])('reconhece a assinatura real de uma imagem permitida', (buffer, extension) => {
    expect(detectImageExtension(buffer)).toBe(extension);
  });

  it('rejeita conteúdo arbitrário que apenas alegaria ser imagem', () => {
    expect(detectImageExtension(Buffer.from('<script>alert(1)</script>'))).toBeUndefined();
  });
});
