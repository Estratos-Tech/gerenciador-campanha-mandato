import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';

export type DossierExportData = {
  name: string;
  office: string;
  location: string;
  party: string;
  summary: { interactions: number; linkedAmendments: number; relatedEvents: number; lastContact: string };
  history: { title: string; detail: string; date: string }[];
  amendments: { number: string; exercise: string; title: string; status: string }[];
  photos: { title: string; detail: string; date: string; image?: string }[];
  events: { title: string; detail: string; date: string }[];
};

const safeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function sections(data: DossierExportData) {
  return [
    { title: 'Perfil', lines: [`${data.name} · ${data.office}`, `${data.location} · ${data.party === '—' ? 'Partido não informado' : data.party}`, `Resumo: ${data.summary.interactions} interações · ${data.summary.linkedAmendments} emendas relacionadas · ${data.summary.relatedEvents} eventos · último contato ${data.summary.lastContact}`] },
    { title: 'Histórico', lines: data.history.map(item => `${item.date} · ${item.title}: ${item.detail}`) },
    { title: 'Emendas', lines: data.amendments.map(item => `${item.exercise} · ${item.number} · ${item.title} · ${item.status}`) },
    { title: 'Fotos', lines: data.photos.map(item => `${item.date} · ${item.title}: ${item.detail}`) },
    { title: 'Eventos', lines: data.events.map(item => `${item.date} · ${item.title} · ${item.detail}`) },
  ];
}

export async function exportDossierPdf(data: DossierExportData) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28; const height = 841.89; const margin = 52; const lineGap = 17;
  let page = pdf.addPage([width, height]); let y = height - margin;
  const addPage = () => { page = pdf.addPage([width, height]); y = height - margin; };
  const write = (text: string, font = regular, size = 10, color = rgb(0.18, 0.23, 0.32)) => {
    const words = text.split(/\s+/); let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width - margin * 2 && line) {
        if (y < margin + lineGap) addPage();
        page.drawText(line, { x: margin, y, size, font, color }); y -= lineGap; line = word;
      } else line = next;
    }
    if (line) { if (y < margin + lineGap) addPage(); page.drawText(line, { x: margin, y, size, font, color }); y -= lineGap; }
  };
  page.drawRectangle({ x: 0, y: height - 190, width, height: 190, color: rgb(0.08, 0.2, 0.43) });
  page.drawText('DOSSIÊ DO RELACIONAMENTO', { x: margin, y: height - 70, size: 11, font: bold, color: rgb(0.75, 0.84, 1) });
  page.drawText(data.name, { x: margin, y: height - 112, size: 26, font: bold, color: rgb(1, 1, 1), maxWidth: width - margin * 2 });
  page.drawText(`${data.office} · ${data.location}`, { x: margin, y: height - 142, size: 12, font: regular, color: rgb(0.9, 0.93, 1), maxWidth: width - margin * 2 });
  y = height - 225;
  for (const section of sections(data)) {
    if (y < 100) addPage();
    write(section.title.toUpperCase(), bold, 12, rgb(0.1, 0.27, 0.56)); y -= 3;
    if (section.title === 'Fotos') {
      for (const photo of data.photos) {
        if (photo.image && (photo.image.startsWith('data:image/png') || photo.image.startsWith('data:image/jpeg'))) {
          try {
            const image = photo.image.startsWith('data:image/png') ? await pdf.embedPng(photo.image) : await pdf.embedJpg(photo.image);
            const scale = Math.min((width - margin * 2) / image.width, 260 / image.height);
            const imageWidth = image.width * scale; const imageHeight = image.height * scale;
            if (y < margin + imageHeight + 55) addPage();
            page.drawImage(image, { x: margin, y: y - imageHeight, width: imageWidth, height: imageHeight }); y -= imageHeight + 8;
          } catch { /* keep the photo caption even when an image format cannot be embedded */ }
        }
        write(`${photo.date} · ${photo.title}: ${photo.detail}`); y -= 3;
      }
      y -= 12; continue;
    }
    for (const line of section.lines.length ? section.lines : ['Nenhum registro.']) write(`• ${line}`);
    y -= 12;
  }
  const bytes = await pdf.save();
  download(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), `dossie-${safeName(data.name)}.pdf`);
}

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
function slideXml(title: string, lines: string[], index: number, imageRelation?: string) {
  const texts = [title, ...lines];
  const shapes = texts.map((text, i) => {
    const id = i + 2; const top = i === 0 ? 480000 : imageRelation ? 1380000 + (i - 1) * 850000 : 1330000 + (i - 1) * 680000;
    const size = i === 0 ? 2600 : 1500; const color = i === 0 ? 'FFFFFF' : '233149';
    const left = imageRelation && i > 0 ? 5850000 : 760000; const extent = imageRelation && i > 0 ? 5600000 : 10500000;
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${left}" y="${top}"/><a:ext cx="${extent}" cy="${i === 0 ? 560000 : 760000}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:pPr/><a:r><a:rPr lang="pt-BR" sz="${size}" b="${i === 0 ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Aptos"/></a:rPr><a:t>${esc(text)}</a:t></a:r><a:endParaRPr lang="pt-BR"/></a:p></p:txBody></p:sp>`;
  }).join('');
  const picture = imageRelation ? `<p:pic><p:nvPicPr><p:cNvPr id="99" name="Foto do evento"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="600000" y="1450000"/><a:ext cx="4900000" cy="4300000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>` : '';
  const titleBand = `<p:sp><p:nvSpPr><p:cNvPr id="98" name="Title band"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="1120000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="18376C"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="F5F7FB"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${titleBand}${picture}${shapes}<p:sp><p:nvSpPr><p:cNvPr id="${texts.length + 100}" name="Page number"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="11300000" y="6300000"/><a:ext cx="400000" cy="250000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR" sz="900"><a:solidFill><a:srgbClr val="6B7890"/></a:solidFill></a:rPr><a:t>${index}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

export async function exportDossierPowerPoint(data: DossierExportData) {
  const zip = new JSZip();
  const slides: { title: string; lines: string[]; image?: string }[] = [
    { title: data.name, lines: ['Dossiê do relacionamento', `${data.office} · ${data.location}`, `Partido: ${data.party}`, `${data.summary.interactions} interações · ${data.summary.linkedAmendments} emendas · ${data.summary.relatedEvents} eventos`, `Último contato: ${data.summary.lastContact}`] },
    { title: 'Histórico', lines: data.history.map(item => `${item.date} · ${item.title} — ${item.detail}`) },
    { title: 'Dashboard de emendas', lines: [`${data.amendments.filter(item => item.status === 'Vinculada').length} emenda(s) vinculada(s) · ${data.amendments.length} registro(s)`, ...data.amendments.map(item => `${item.exercise} · ${item.number} · ${item.title} · ${item.status}`)] },
    ...data.photos.map(photo => ({ title: photo.title, lines: [photo.date, photo.detail], image: photo.image })),
    { title: 'Eventos relacionados', lines: data.events.map(item => `${item.date} · ${item.title} — ${item.detail}`) },
  ];
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>`);
  zip.folder('_rels')!.file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`);
  const slideIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
  zip.folder('ppt')!.file('presentation.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="wide"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  zip.folder('ppt')!.folder('_rels')!.file('presentation.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}</Relationships>`);
  const master = zip.folder('ppt')!.folder('slideMasters')!;
  master.file('slideMaster1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="4F6FB5" accent2="8E9BB5" accent3="D0D7E5" accent4="B9C4D8" accent5="8797B4" accent6="536888" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
  master.folder('_rels')!.file('slideMaster1.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`);
  const layouts = zip.folder('ppt')!.folder('slideLayouts')!;
  layouts.file('slideLayout1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  layouts.folder('_rels')!.file('slideLayout1.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
  zip.folder('ppt')!.folder('theme')!.file('theme1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Mandato Prime"><a:themeElements><a:clrScheme name="MP"><a:dk1><a:srgbClr val="17243B"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="34445F"/></a:dk2><a:lt2><a:srgbClr val="F5F7FB"/></a:lt2><a:accent1><a:srgbClr val="3159A5"/></a:accent1><a:accent2><a:srgbClr val="7587A8"/></a:accent2><a:accent3><a:srgbClr val="94A2BC"/></a:accent3><a:accent4><a:srgbClr val="B7C2D3"/></a:accent4><a:accent5><a:srgbClr val="D3DCE9"/></a:accent5><a:accent6><a:srgbClr val="536888"/></a:accent6><a:hlink><a:srgbClr val="3159A5"/></a:hlink><a:folHlink><a:srgbClr val="536888"/></a:folHlink></a:clrScheme><a:fontScheme name="Aptos"><a:majorFont><a:latin typeface="Aptos Display"/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme><a:fmtScheme name="MP"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  const slideFolder = zip.folder('ppt')!.folder('slides')!;
  slides.forEach((slide, index) => {
    const extension = slide.image?.startsWith('data:image/png') ? 'png' : slide.image?.startsWith('data:image/jpeg') ? 'jpg' : undefined;
    const imageRelation = extension && slide.image ? 'rId2' : undefined;
    if (extension && slide.image) {
      const encoded = slide.image.split(',')[1] ?? '';
      zip.folder('ppt')!.folder('media')!.file(`photo-${index + 1}.${extension}`, Uint8Array.from(atob(encoded), character => character.charCodeAt(0)));
    }
    slideFolder.file(`slide${index + 1}.xml`, slideXml(slide.title, slide.lines, index + 1, imageRelation));
    slideFolder.folder('_rels')!.file(`slide${index + 1}.xml.rels`, `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${extension ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/photo-${index + 1}.${extension}"/>` : ''}</Relationships>`);
  });
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  download(blob, `dossie-${safeName(data.name)}.pptx`);
}
