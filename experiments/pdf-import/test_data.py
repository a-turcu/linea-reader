"""Generate a test PDF with known structure to validate extraction heuristics."""
from pypdf import PdfWriter
from io import BytesIO
import os

OUTPUT = os.path.join(os.path.dirname(__file__), "test-book.pdf")


def add_page(writer: PdfWriter, text_lines: list[str], page_num: int, is_cover: bool = False):
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import letter

    packet = BytesIO()
    c = canvas.Canvas(packet, pagesize=letter)
    width, height = letter

    if is_cover:
        c.setFont("Times-Bold", 28)
        c.drawCentredString(width / 2, height / 2 + 50, "The Adventures of Sherlock Holmes")
        c.setFont("Times-Roman", 16)
        c.drawCentredString(width / 2, height / 2, "by Arthur Conan Doyle")
        c.save()
        packet.seek(0)
        from pypdf import PdfReader
        overlay = PdfReader(packet).pages[0]
        writer.add_page(overlay)
        return

    # Header (simulates a running header we want to filter out)
    c.setFont("Times-Italic", 9)
    c.drawCentredString(width / 2, height - 20, "The Adventures of Sherlock Holmes")

    # Page number footer (we want to filter)
    c.setFont("Times-Roman", 9)
    c.drawCentredString(width / 2, 20, f"-- {page_num} --")

    # Main content
    y = height - 60
    for line in text_lines:
        if line.startswith("# "):
            c.setFont("Times-Bold", 18)
            c.drawString(72, y, line[2:])
            y -= 30
        elif line.startswith("## "):
            c.setFont("Times-Bold", 14)
            c.drawString(72, y, line[3:])
            y -= 25
        else:
            c.setFont("Times-Roman", 11)
            c.drawString(72, y, line[:90])
            y -= 16

    c.save()
    packet.seek(0)
    from pypdf import PdfReader
    overlay = PdfReader(packet).pages[0]
    writer.add_page(overlay)


if __name__ == "__main__":
    writer = PdfWriter()

    writer.add_metadata({
        "/Title": "The Adventures of Sherlock Holmes",
        "/Author": "Arthur Conan Doyle",
        "/Subject": "Test book for PDF extraction prototype",
    })

    add_page(writer, [], 0, is_cover=True)

    chapters = [
        ("A Scandal in Bohemia", [
            "To Sherlock Holmes she is always THE woman. I have seldom heard",
            "him mention her under any other name. In his eyes she eclipses and",
            "predominates the whole of her sex. It was not that he felt any emotion",
            "akin to love for Irene Adler. All emotions, and that one particularly,",
            "were abhorrent to his cold, precise but admirably balanced mind.",
        ]),
        ("The Red-Headed League", [
            "I had called upon my friend, Mr. Sherlock Holmes, one day in the",
            "autumn of last year and found him in deep conversation with a very",
            "stout, florid-faced, elderly gentleman with fiery red hair.",
        ]),
        ("A Case of Identity", [
            "My dear fellow, said Sherlock Holmes as we sat on either side of",
            "the fire in his lodgings at Baker Street, life is infinitely stranger",
            "than anything which the mind of man could invent.",
        ]),
    ]

    pg = 1
    for title, body in chapters:
        text = [f"# {title}"]
        text.extend(body)
        add_page(writer, text, pg)
        pg += 1
        add_page(writer, [
            "We might have gone beyond the truth in this estimate, but we were",
            "young and could not help it. It was a wonderful morning, and the",
            "air was crisp and cold. The sun shone brightly down on the streets",
            "of London, and the whole world seemed full of promise and adventure.",
            "",
            "Sherlock Holmes was a man of unusual habits and eccentric ways. His",
            "knowledge of crime and its detection was unparalleled in the history",
            "of the profession. He had a genius for deduction that left even the",
            "most seasoned detectives in awe of his abilities.",
        ], pg)
        pg += 1

    writer.add_outline_item("A Scandal in Bohemia", 1, parent=None)
    writer.add_outline_item("The Red-Headed League", 3, parent=None)
    writer.add_outline_item("A Case of Identity", 5, parent=None)

    with open(OUTPUT, "wb") as f:
        writer.write(f)

    print(f"Created {OUTPUT} with {len(writer.pages)} pages")
