<p align="center"><img src="docs/images/logo.svg" width="112" alt="Insula PDF logo: a gold pen nib"></p>
<h1 align="center">Insula PDF</h1>
<p align="center">Read, mark up, edit, sign, protect and convert PDFs, and read e-books, on Windows, macOS, Linux and Android. Your files stay on your device.</p>
<p align="center"><a href="https://github.com/jemishmayani/Insula-PDF/actions/workflows/build.yml"><img src="https://github.com/jemishmayani/Insula-PDF/actions/workflows/build.yml/badge.svg" alt="Build and test"></a></p>

![Insula PDF with a document open, a highlighted sentence and a callout being edited](docs/images/editing.png)

## Download

Get the latest version from the [Releases page](https://github.com/jemishmayani/Insula-PDF/releases/latest).

| Your device | File | First time you open it |
|---|---|---|
| Windows 10 or 11 | `Insula-PDF-<version>-Setup-Windows.exe` | Windows may say the publisher is unknown. Choose **More info**, then **Run anyway** |
| Mac with Apple silicon (M1 or later) | `Insula-PDF-<version>-Mac-arm64.dmg` | macOS will block it once. Open **System Settings > Privacy & Security** and choose **Open Anyway** |
| Mac with an Intel processor | `Insula-PDF-<version>-Mac-x64.dmg` | Same as above |
| Linux | `.AppImage`, or `.deb` for Ubuntu and Debian | Make the AppImage executable first |
| Android 8 or later | `Insula-PDF-<version>-Android.apk` | Allow installs from your browser or file manager |

The warnings appear because the app is not signed with a paid certificate. iPhone and iPad need to be built with Xcode, see [below](#build-it-yourself).

## What it does

- **Read:** PDFs and e-books (EPUB, MOBI, AZW3, FB2 and CBZ), from your device or a web address, opening where you stopped, full screen, tabs with a picture of every open file, search, contents, bookmarks, two-page and single-page views, night and sepia pages, read aloud, reading view, presenting with a pointer, and comparing two versions
- **Mark up:** highlight, underline, strikethrough and wavy underline with your choice of thickness and pattern, notes with replies, text and callouts with 26 fonts and full formatting down to single words, pen with pressure, marker, eraser, shapes, arrows with your choice of ends, curve and dashes, stamps, and distance, perimeter and area with your own scale. Marks are standard PDF annotations, so other apps show them too. One list shows every annotation, another only the comments. Changes are saved by themselves
- **Favourite pens:** keep a tool with its colour and thickness, and pick it again with one tap
- **Colours with meanings:** call pink "Viva question" and green "Management", sort your annotations by them, and make a study sheet with page numbers as a PDF, Word or text file
- **Your own toolbar:** at the top, bottom, left or right, with the tools you use, in your order
- **Edit:** change existing text and pictures; add text, pictures, tables, QR codes and symbols; select part of a page in any shape to move, copy, delete or save it; find and replace, links, whiteout, crop, watermarks, headers, page numbers and Bates numbers
- **Contents:** make or change the table of contents of any PDF by hand, or let Insula find the headings; chapters fold
- **Pages:** reorder, rotate, delete, duplicate, extract, split, merge, insert, and remove blank pages
- **Fill and sign:** fill in forms, make form fields, and draw, type or photograph a signature. Sign with a certificate file, or on Windows with a certificate or USB token, and check the signatures in a file
- **Protect:** AES-256 passwords, redaction that deletes what is underneath, and Smart redact, which finds emails, phone numbers, Aadhaar, PAN and card numbers for you to check
- **Convert:** Word, Excel and PowerPoint to PDF; pictures and text to PDF; PDF to Word, pictures, text and CSV; compress; and make scans searchable in English, Hindi and Gujarati
- **Pens:** Surface Pen, S Pen, Apple Pencil and drawing tablets, with pressure, palm rejection, and the eraser end or side button to rub out
- **Scan with the camera:** a built-in document scanner that finds the page, takes the photo when you hold still, straightens it and cleans it up, with crop, looks for paper, whiteboards and X-ray films, and many pages in a row
- **Scan from a scanner (Windows, macOS and Linux):** USB scanners through their driver, and most network scanners without one, from the glass or the feeder
- **Comes back after a crash:** the same file, the same page and your marks, with a problem report you can read and copy
- **Photos to PDF:** put pages in order, turn and crop them, and choose the paper size, margins and quality
- **Share, print or save a copy** with your marks, without them, or with the marks fixed onto the page; all pages, some of them, or only the annotated ones
- **Print with page setup**: paper size, orientation, margins, up to 16 pages per sheet or a booklet, a tick on every page, and Save as PDF
- **Many files at once:** convert, merge, compress, watermark, number, turn, protect, unlock, clean or read scans in one go

| Home | Dark mode |
|---|---|
| ![Home screen with recent files](docs/images/home.png) | ![Dark mode with the tools panel open](docs/images/dark.png) |

![Three phone screens: home, highlighting, and the tools panel](docs/images/phone.png)

## Good to know

- A drawn signature is a picture. For one that shows whether the file was changed, use Sign with a certificate.
- Editing a digitally signed PDF breaks its signature, as in any editor. Insula warns you first.
- Signature checks do not look online for cancelled certificates, and the signing time comes from the signer's own clock.
- USB signing tokens work on Windows only.
- Changed text keeps its font if Insula has it, or a twin of the same width for Calibri and Cambria. Otherwise it is set in the closest one.
- Redacted pages become pictures with searchable text for the words that remain.
- Word export keeps text, headings, tables and pictures, but not the exact place of everything on the page.
- Books are laid out as pages when they open, so you can mark them up and save them as PDF. Changing the text size lays the book out again and removes the marks. Books with copy protection (DRM), and CBR and DjVu files, cannot be opened.
- If Microsoft Office (on Windows) or LibreOffice is installed, Insula uses it to turn Office files into PDFs, with the exact layout. Otherwise it draws them itself: text, tables, pictures and most shapes come out well, but charts are left out and complex layouts can shift. Old .doc, .xls and .ppt files need one of those programs.
- Scanning works through the scanner's own Windows (WIA), macOS or Linux (SANE) driver, or through AirScan (eSCL) on the network. A scanner that has only a TWAIN driver is not supported.
- Files that are signed, marked for redaction, read-only, or changed by another program are not saved by themselves. Insula tells you, and you save them yourself.

## Privacy

Everything happens on your device, with no accounts, ads or analytics. The app goes online only when you ask: to check for updates, and to open a PDF from a web address you type. Looking for a scanner asks only your own network. See the [privacy notes](docs/PRIVACY.md).

## Build it yourself

You need Node.js 22.

    npm install
    npm run libs        # copies the open source libraries into src/lib; do this first
    npx electron .      # run it on this computer
    npm run linux       # or: npm run mac, npm run win (needs makensis)
    npm run android     # needs a JDK and the Android build tools on your PATH

**iPhone and iPad:** on a Mac with Xcode, run the first two commands, open `ios/Insula.xcodeproj`, choose your team under Signing, connect the device and press Run.

| Folder | What is in it |
|---|---|
| `src/` | The app itself, shared by every version |
| `desktop/` | Windows, macOS and Linux window, menus, file access and installer (Electron) |
| `android/`, `ios/` | The Android and iPhone apps around it |
| `tests/` | Opens the packaged app, uses it, and checks the files it writes |

Every change is built and tested on Windows, macOS, Linux, a virtual Android phone and an iPhone simulator. To publish a new version, raise `version` in `package.json` and update `docs/RELEASE_NOTES.md`; a release appears once all tests pass.

## Licence

Copyright © 2026 Dr Jemish Mayani. The open source parts are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and their licence texts are in the app under **All tools > Open source licences**.
