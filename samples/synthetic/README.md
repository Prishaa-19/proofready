# Synthetic extraction fixtures

These files contain fictional names and a dummy PAN and are prominently marked SAMPLE. They are not valid proofs. Never replace them with personal documents.

Regenerate the three PDFs and scanned-style image with `pnpm --filter @proofready/extract samples`. PDF files are generated with pdf-lib; the raster fixture uses a local canvas. Golden tests read the actual PDFs with PDF.js; the browser integration suite performs real local OCR on the image.

`protected-sample.pdf` is an additional synthetic reading fixture, not an official AIS layout. It is the generated home-loan sample protected using the established pypdf library. Its intentionally public dummy password is `sample-password`. Regenerate it with `python packages/extract/scripts/encrypt-sample.py` (pypdf with AES support required). Never use that password for a real document.

PR #5 adds four SAMPLE demo PDFs: a ten-month rent ledger (February/March 2027 intentionally missing), a cash-premium receipt, a combined PPF/ELSS summary above the section 123 aggregate ceiling, and a sample rent agreement with no legal effect. They are generated with pdf-lib by `pnpm seed:demo`, which also uploads them and the original three PDF fixtures to the isolated shared demo account and creates confirmed synthetic fields. The original single-month receipt is intentionally unassociated so it is not counted twice. LTA and NPS are explicitly not claimed in the starting scenario. To regenerate just these PDFs without database access, run `pnpm --filter @proofready/web exec tsx scripts/demo-fixtures.ts --generate-fixtures`; render with `pnpm --filter @proofready/extract exec node scripts/render-samples.mjs`. All four pages have been visually checked.
