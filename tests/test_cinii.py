from datetime import datetime, timedelta, timezone
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import cinii

NOW = datetime(2026, 12, 20, tzinfo=timezone.utc)
TOKEN = 'fake-app-id'
CONFIG = dict(terms=['Canada', 'カナダ'], limit=2, topics={'Education': ['school', '学校']})


def sample(token, term, limit):
    first = 1 if term == CONFIG['terms'][0] else 2
    return {'opensearch:totalResults': '151', 'opensearch:startIndex': '1',
            'items': [{'@id': 'https://cir.nii.ac.jp/crid/' + str(1000000000000+i),
                       'prism:publicationDate': '2021-04' if i == 1 else 'unknown',
                       'title': 'The SCHOOL environment' if i == 1 else '学校図書館',
                       'description': token, 'dc:creator': ['Anonymous']}
                      for i in range(first, first+limit)]}


class CiniiTests(unittest.TestCase):
    def setUp(self):
        self.good = cinii.collect(TOKEN, CONFIG, NOW, get=sample, pause=lambda _: None)
        cinii.verify(self.good)

    def test_identity_dates_and_topics_without_titles_or_credentials(self):
        record = self.good
        self.assertEqual(record['status'], 'ok')
        a, b = record['sample']['groups']
        self.assertEqual(a['rows'][0], {'id': '1000000000001', 'year': 2021, 'topics': ['Education']})
        self.assertEqual(a['rows'][1], b['rows'][0])
        self.assertIsNone(b['rows'][0]['year'])
        self.assertTrue(all(x not in json.dumps(record) for x in [TOKEN, 'SCHOOL', 'Anonymous']))
        extra = dict(CONFIG, topics={'Libraries': ['図書館']}, limit=3)
        newer = cinii.collect(TOKEN, extra, NOW+timedelta(days=1), record, sample, lambda _: None)
        self.assertEqual(newer['sample']['groups'][1]['rows'][2]['topics'], ['Libraries'])
        cinii.verify(record)

    def test_no_redirect_and_sanitized_url_and_errors(self):
        self.assertIsNone(cinii.NoRedirect().redirect_request())
        for status, kind in [(401, 'rejected'), (403,'rejected'), (429,'quota'), (503,'upstream')]:
            with patch('cinii.build_opener') as opener:
                opener.return_value.open.side_effect = HTTPError('https://example.invalid/?appid='+TOKEN,
                                                               status, TOKEN, {}, BytesIO())
                failed = cinii.collect(TOKEN, CONFIG, NOW, pause=lambda _: None)
                url = urlsplit(opener.return_value.open.call_args.args[0].full_url)
                self.assertEqual(url.netloc, 'cir.nii.ac.jp')
                self.assertEqual(parse_qs(url.query)['title'], ['Canada'])
                self.assertEqual(failed['status'], kind)
                self.assertIsNone(failed['sample'])
                self.assertNotIn(TOKEN, json.dumps(failed))

    def test_reject_partial_or_inconsistent_pages_keep_complete_pair(self):
        def changed(change):
            def get(token, term, limit):
                doc = sample(token, term, limit)
                if term == 'カナダ':
                    change(doc)
                return doc
            return get
        for change in (lambda d: d['items'].pop(),
                       lambda d: d['items'][0].update({'@id':'https://wrong.invalid/crid/1000000000000'}),
                       lambda d: d['items'][0].update(d['items'][1]),
                       lambda d: d.update({'opensearch:startIndex': '2'}),
                       lambda d: d['items'][0].update({'@id':'https://cir.nii.ac.jp/crid/1234567890123?appid='+TOKEN})):
            doc = cinii.collect(TOKEN, CONFIG, NOW+timedelta(days=1), self.good, changed(change),lambda _: None)
            self.assertEqual(doc['status'], 'invalid')
            self.assertEqual(doc['sample'], self.good['sample'])
            self.assertEqual(doc['lastSuccessAt'], self.good['checkedAt'])
            cinii.verify(doc)

    def test_status_only_and_offline_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'data').mkdir()
            cinii.build_health(root)
            self.assertEqual(json.loads((root/'api-health.json').read_text())[0]['status'],'pending')
            missing = cinii.collect('', CONFIG, NOW + timedelta(days=1), self.good)
            (root/'data/cinii.json').write_text(json.dumps(missing))
            cinii.build_health(root)
            [status] = json.loads((root/'api-health.json').read_text())
            self.assertEqual(status, dict(key='CINII_APP_ID', status='missing', checkedAt=missing['checkedAt'],
                                          lastSuccessAt=self.good['checkedAt']))
            missing['raw_url'] = TOKEN
            with self.assertRaises(ValueError):
                cinii.verify(missing)
