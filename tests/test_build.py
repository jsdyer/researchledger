import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import ROOT, build, metadata
from funding import coverage, FUNDER
from xml.etree import ElementTree


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        shutil.copytree(ROOT / "web", self.root / "web")
        shutil.copyfile(ROOT / "tool.json", self.root / "tool.json")
        shutil.copyfile(ROOT / "README.md", self.root / "README.md")

    def edit(self, **changes):
        tool = json.loads((self.root / "tool.json").read_text())
        tool.update(changes)
        (self.root / "tool.json").write_text(json.dumps(tool))

    def test_build_is_scoped_to_web_and_escapes_metadata(self):
        (self.root / "private.txt").write_text("must not publish")
        self.edit(title='<img src=x onerror="bad()">')
        build(self.root)
        page = (self.root / "dist/index.html").read_text()
        self.assertIn('&lt;img', page)
        self.assertNotIn('<img', page)
        self.assertNotIn('{{', page)
        self.assertIn('href="./style.css"', page)
        self.assertFalse((self.root / "dist/private.txt").exists())
        self.assertTrue((self.root / "dist/.nojekyll").exists())

    def test_reporting_is_scoped_to_initialized_coolcode_tools(self):
        for owner, slug, enabled in [
            ("jsdyer", "coolcode-tool-template", False),
            ("another-owner", "my-tool", False),
            ("jsdyer", "my-tool", True),
        ]:
            with self.subTest(owner=owner, slug=slug):
                self.edit(id=slug, url=f"/{slug}/", source=f"https://github.com/{owner}/{slug}")
                build(self.root)
                page = (self.root / "dist/index.html").read_text()
                self.assertEqual('/assets/tool-metrics.js' in page, enabled)
                self.assertEqual(f'https://coolcode.ca/report/?tool={slug}' in page, enabled)
                self.assertNotIn("{{", page)

    def test_url_matches_tool_id(self):
        self.edit(url="/different/")
        with self.assertRaises(ValueError): metadata(self.root)

    def test_requires_a_source_sentence_and_a_guide_note(self):
        (self.root / "README.md").write_text("# A tool")
        with self.assertRaisesRegex(ValueError, "README note"):
            metadata(self.root)
        self.edit(data_info={"mode": "local", "detail": ""})
        with self.assertRaisesRegex(ValueError, "homepage card"):
            metadata(self.root)

    def test_funding_guide_and_probe_follow_captured_works(self):
        capture = {"capturedAt": "2026-01-05T03:04:05Z", "records": [
            {"work": {"DOI": "10.1234/one", "funder": [
                {"DOI": FUNDER, "award": ["A"]}, {"DOI": FUNDER, "award": ["B"]}]}},
            {"work": {"DOI": "10.1234/two", "funder": [
                {"DOI": FUNDER}, {"name": "Another funder", "award": ["C"]}]}},
            {"work": {"DOI": "10.1234/three"}},
            {"work": {"DOI": "10.1234/one", "funder": [{"name": "A name-only funder"}]}},
        ]}
        self.assertEqual(coverage(capture), {"capturedAt": capture["capturedAt"], "workCount": 3,
            "worksWithFunding": 2, "worksWithAwardText": 2,
            "exampleFunder": {"doi": FUNDER, "workCount": 2, "worksWithAwardText": 1}})
        build(self.root)
        output = self.root / "dist"
        stats = json.loads((output / "data/funding-coverage.json").read_text())
        latest = json.loads((output / "data/ledger.json").read_text())["captures"][0]
        self.assertEqual(stats["capturedAt"], latest["capturedAt"])
        self.assertEqual(stats["workCount"], len({r["work"]["DOI"].lower() for r in latest["records"]}))
        guide = (output / "funding-records/index.html").read_text()
        self.assertNotIn("{{", guide)
        self.assertIn(stats["capturedAt"], guide)
        self.assertIn(f'{stats["workCount"]} distinct works', guide)
        entries = ElementTree.parse(output / "sitemap.xml").findall(".//{*}loc")
        self.assertEqual([entry.text for entry in entries], [
            "https://coolcode.ca/researchledger/", "https://coolcode.ca/researchledger/funding-records/",
            "https://coolcode.ca/researchledger/open-copies/", "https://coolcode.ca/researchledger/browse/"])
        index=json.loads((output/"data/discovery.json").read_text())
        self.assertEqual(index["capturedAt"],latest["capturedAt"])
        directory=(output/"browse/index.html").read_text()
        self.assertIn('rel="canonical" href="https://coolcode.ca/researchledger/browse/"',directory)
        self.assertIn('../?paper=',directory)
        ids={r["work"]["DOI"].lower() for r in latest["records"]}
        self.assertTrue(index["groups"])
        for group in index["groups"]:
            self.assertTrue(group["ids"])
            self.assertTrue(set(group["ids"]) <= ids)
            self.assertIn('../#explore='+group["id"]+'"',directory)
        guide=(output/"open-copies/index.html").read_text()
        self.assertIn("Inspect this DOI in Research Ledger",guide)
        self.assertNotIn("{{",guide)

    def test_browser_access_is_explicit(self):
        self.edit(access="install")
        with self.assertRaisesRegex(ValueError, "immediately usable"):
            metadata(self.root)

    def test_failed_build_keeps_existing_output(self):
        build(self.root)
        existing = (self.root / "dist/index.html").read_bytes()
        self.edit(source="javascript:bad()")
        with self.assertRaises(ValueError): build(self.root)
        self.assertEqual((self.root / "dist/index.html").read_bytes(), existing)


if __name__ == "__main__": unittest.main()
