# Synthetic extraction fixtures

These files contain fictional names and a dummy PAN and are prominently marked SAMPLE. They are not valid proofs. Never replace them with personal documents.

Regenerate the three PDFs and scanned-style image with `pnpm --filter @proofready/extract samples`. PDF files are generated with pdf-lib; the raster fixture uses a local canvas. Golden tests read the actual PDFs with PDF.js; the browser integration suite performs real local OCR on the image.

`protected-sample.pdf` is an additional synthetic reading fixture, not an official AIS layout. It is the generated home-loan sample protected using the established pypdf library. Its intentionally public dummy password is `sample-password`. Regenerate it with `python packages/extract/scripts/encrypt-sample.py` (pypdf with AES support required). Never use that password for a real document.
