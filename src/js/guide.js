// A short guide that is itself a PDF, already marked up, so there is something to try the tools on.
import { fromText } from './pdfio.js';
const TEXT = `# Welcome to Insula
This guide is an ordinary PDF. Try every tool on it: nothing you do here matters.

## Read
Drag over any text to copy, highlight or listen to it. Press Ctrl+F to search. Page tint makes pages dark or warm for night reading.

## Annotate
Press Edit to bring in the tools, and Done to go back to reading. Pick Highlight, then drag across words or single letters. The mark waits: pull its two ends, change its colour, then tap anywhere else and it stays. The sliders button sets the stroke, smoothness and style, and the star keeps a pen among your favourites. Pick Pen and draw. Turn on Shape recognition and a rough circle becomes a clean one. With a pen, the other end or the side button rubs out.
Arrows, lines and shapes have a Customise button for their ends, curve, dashes and fill.
Click anything you added to change it, move it, comment on it or delete it. Highlights made in Acrobat and most other apps can be changed here too.

## Edit
Every tool is in the sidebar: press All tools, or the three lines on a phone. Hold the toolbar to move it or change its tools. Changes to an open file are saved by themselves.
Choose Edit text in the PDF and click a line to retype it. The old words are really removed from the file.
While you type, select a few words to give only those another font, size or colour. The round plus button adds pictures, tables, QR codes, symbols and signatures.
Beside Edit PDF you can also select a part of the page with a box, an oval or a free line, to move it, copy it or save it as a picture. The Select tool at the start of the bar picks up only your own marks.
Choose Edit picture and click a photo to move, resize or delete it.

## Pages
Drag pages into a new order. Rotate, delete, split, or insert pages from another file. The button at the top left shows pages, contents and bookmarks. Contents can be added to any PDF.
`, TWO = `## Fill and sign
Forms can be filled in straight away. Draw your signature once and place it anywhere.
A drawn signature is a picture. Sign with a certificate also shows whether anyone changed the file later.

## Protect
Redact deletes what is underneath, not just covers it. Smart redact finds phone numbers, emails, PAN and Aadhaar numbers for you to check.

Sample to practise on:
Name: Asha Verma
Email: asha@example.com
Phone: 98765 43210
PAN: ABCDE1234F

## Convert
E-books open too: EPUB, MOBI, AZW3, FB2 and CBZ. Turn Word, Excel and PowerPoint files into PDFs. Turn a PDF into Word, pictures, text or a table file. Recognise text makes scans searchable in English, Hindi and Gujarati. Many files at once does one job for a whole pile of files.

## Scan
Scan with camera finds the page, straightens it and takes out the shadows. On a computer, Scan from a scanner works with USB and network scanners. Put the pages in order, choose the paper size, then make the PDF.

## Shortcuts
Press Ctrl+K and type what you want to do.`;
export async function guide() {
  const bytes = await fromText(TEXT + '\f\n' + TWO, 'Insula guide');
  return { bytes, annots: p => [
    { type: 'ink', page: p[0].id, color: '#e5261f', width: 2, opacity: 1, paths: [[[262, 772], [240, 780], [190, 786], [120, 786], [62, 778], [44, 764], [58, 752], [120, 746], [200, 748], [252, 756], [268, 768], [256, 778]]] },
    { type: 'callout', page: p[0].id, color: '#17161f', size: 11, font: 'sans', border: '#e5261f', fill: '#fffbe0', pad: 5, x: 380, y: 780, w: 160, h: 38, minh: 38, rot: 0, tip: [272, 768], text: 'Click me, then drag me somewhere else' },
    { type: 'stamp', page: p[0].id, text: 'PRACTICE', sub: 'Scribble freely', color: '#1f6feb', x: 410, y: 60, w: 130, h: 46, rot: 8 }
  ] };
}
