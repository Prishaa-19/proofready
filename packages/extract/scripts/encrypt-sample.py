"""Only generates a protected synthetic fixture, using an established PDF library."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter

folder = Path(__file__).resolve().parents[3] / "samples" / "synthetic"
writer = PdfWriter()
writer.append(PdfReader(folder / "home-loan-certificate.pdf"))
writer.encrypt("sample-password", algorithm="AES-256")
writer.write(folder / "protected-sample.pdf")
