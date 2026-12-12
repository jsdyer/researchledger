import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import trails


class TrailTests(unittest.TestCase):
    def test_years(self):
        data = {'response':{'numFound':15}, 'facet_counts':{'facet_fields':{'year':['2020',10,'2018',5]}}}
        self.assertEqual(trails.sci_years(data,[2018,2019,2020]), [5,0,10])
        data['response']['numFound'] = 16
        with self.assertRaises(ValueError):
            trails.sci_years(data,[2018,2019,2020])

    def test_selection_exposes_only_independent_dois(self):
        fixtures = [{'externalIds':{'DOI':'10.1111/a'},'referenceCount':18,'paperId':'private'},
                    {'externalIds':{'DOI':'10.1111/b'},'referenceCount':70},None]
        with patch.object(trails,'request',return_value=fixtures),patch.object(trails,'key',return_value='private'):
            selected = trails.useful_starts(['10.1111/a','10.1111/c','10.1111/d'])
            self.assertEqual(selected,['10.1111/a'])

    def test_snapshot(self):
        d=json.loads((trails.OUT/'trails.json').read_text())
        status=json.loads((trails.OUT/'trail-status.json').read_text())
        self.assertEqual(status['checked'],d['checked'])
        self.assertEqual(status['sources'],len(d['edges']))
        self.assertEqual(len(d['years']),10)
        for series in d['series'].values():
            self.assertEqual(set(series),set(trails.TOPICS))
            for row in series.values():
                self.assertEqual(len(row),10)
                self.assertTrue(all(type(x) is int and x>=0 for x in row))
        for ident,row in d['edges'].items():
            self.assertIn(ident,d['papers'])
            self.assertEqual(row,sorted(set(d for d in row if trails.doi(d) and d!=ident)))
        for paper in d['papers'].values():
            self.assertEqual(set(paper),{'title','year'})
