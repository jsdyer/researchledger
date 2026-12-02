"""Build funding coverage from the retained capture, without provider requests."""
from datetime import datetime
from html import escape
import json
from pathlib import Path
import re

FUNDER = "10.13039/501100008638"


def identifier(value):
    clean = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", str(value or "").strip().lower())
    return clean if re.fullmatch(r"10\.\d{4,9}/\S+", clean) else ""


def coverage(capture):
    works, funded, awards, agency, agency_awards = set(), set(), set(), set(), set()
    for record in capture["records"]:
        work = record["work"]
        work_id = identifier(work["DOI"])
        works.add(work_id)
        for entry in work.get("funder", []):
            ids = entry.get("id", [])
            funder = identifier(entry.get("DOI")) or next(
                (identifier(ref["id"]) for ref in ids if ref.get("id-type") == "DOI" and ref.get("id")), ""
            )
            award = any(str(value or "").strip() for value in entry.get("award", []))
            ror = any(ref.get("id-type") == "ROR" and re.fullmatch(r"https://ror\.org/0[a-z0-9]{8}/?", str(ref.get("id", "")).lower()) for ref in ids)
            if str(entry.get("name") or "").strip() or funder or award or ror:
                funded.add(work_id)
            if award:
                awards.add(work_id)
            if funder == FUNDER:
                agency.add(work_id)
                if award:
                    agency_awards.add(work_id)
    return {
        "capturedAt": capture["capturedAt"], "workCount": len(works),
        "worksWithFunding": len(funded), "worksWithAwardText": len(awards),
        "exampleFunder": {"doi": FUNDER, "workCount": len(agency), "worksWithAwardText": len(agency_awards)},
    }


def generate(stage: Path):
    capture = json.loads((stage / "data/ledger.json").read_text())["captures"][0]
    stats = coverage(capture)
    (stage / "data/funding-coverage.json").write_text(json.dumps(stats, indent=2) + "\n")
    example = stats["exampleFunder"]
    page = stage / "funding-records/index.html"
    captured = datetime.fromisoformat(stats["capturedAt"].replace("Z", "+00:00"))
    values = {
        "CAPTURED_AT": stats["capturedAt"], "CAPTURE_DATE": captured.strftime("%B %d, %Y").replace(" 0", " "),
        "WORKS": stats["workCount"], "WITH_FUNDING": stats["worksWithFunding"],
        "AGENCY_WORKS": example["workCount"], "AGENCY_AWARDS": example["worksWithAwardText"],
    }
    html = page.read_text()
    for key, value in values.items():
        html = html.replace("{{" + key + "}}", escape(str(value)))
    page.write_text(html)
