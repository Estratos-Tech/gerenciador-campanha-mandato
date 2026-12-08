const { deflateSync } = require('node:zlib');

function syntheticScannedPdf(phrase = 'SAUDE SUS', pageCount = 1, rotation = 0) {
  const width = 1200, height = 220, scale = 12;
  const glyphs = {
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  };
  const pixels = Buffer.alloc(width * height * 3, 255);
  let x = 72;
  for (const character of phrase) {
    if (character === ' ') { x += scale * 4; continue; }
    glyphs[character].forEach((row, y) => [...row].forEach((bit, column) => {
      if (bit !== '1') return;
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const at = ((64 + y * scale + dy) * width + x + column * scale + dx) * 3;
        pixels[at] = pixels[at + 1] = pixels[at + 2] = 0;
      }
    }));
    x += scale * 7;
  }
  const compressed = deflateSync(pixels);
  const pageWidth = 612, pageHeight = 792;
  const count = Math.max(1, Math.min(32, Math.floor(pageCount)));
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from(`<< /Type /Pages /Kids [${Array.from({ length: count }, (_, index) => `${3 + index * 3} 0 R`).join(' ')}] /Count ${count} >>`),
  ];
  for (let index = 0; index < count; index++) {
    const imageNumber = 4 + index * 3, contentNumber = 5 + index * 3;
    const content = Buffer.from(rotation === 90 ? 'q 0 612 -112 0 360 72 cm /Im0 Do Q\n' : `q ${pageWidth} 0 0 112 0 340 cm /Im0 Do Q\n`);
    objects.push(Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 ${imageNumber} 0 R >> >> /Contents ${contentNumber} 0 R >>`));
    objects.push(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`), compressed, Buffer.from('\nendstream')]));
    objects.push(Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('endstream')]));
  }
  let document = Buffer.from('%PDF-1.4\n');
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(document.length);
    document = Buffer.concat([document, Buffer.from(`${index + 1} 0 obj\n`), objects[index], Buffer.from('\nendobj\n')]);
  }
  const xrefOffset = document.length;
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.concat([document, Buffer.from(xref)]);
}

function nativeTextAndBlankPagePdf(text = 'NATIVE TEXTO', secondPageStream = 'q Q\n') {
  const pageWidth = 612, pageHeight = 792;
  const textStream = Buffer.from(`BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`);
  const blankStream = Buffer.from(secondPageStream);
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>`),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>`),
    Buffer.concat([Buffer.from(`<< /Length ${textStream.length} >>\nstream\n`), textStream, Buffer.from('endstream')]),
    Buffer.concat([Buffer.from(`<< /Length ${blankStream.length} >>\nstream\n`), blankStream, Buffer.from('endstream')]),
  ];
  let document = Buffer.from('%PDF-1.4\n');
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(document.length);
    document = Buffer.concat([document, Buffer.from(`${index + 1} 0 obj\n`), objects[index], Buffer.from('\nendobj\n')]);
  }
  const xrefOffset = document.length;
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.concat([document, Buffer.from(xref)]);
}

module.exports = { syntheticScannedPdf, nativeTextAndBlankPagePdf };
