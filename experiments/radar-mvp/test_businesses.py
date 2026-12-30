import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import businesses as api


DATA = dict(name="Dental Prueba", address="Calle Prueba 101", district="Los Olivos", department="Lima",
            province="Lima", classification="Centro odontológico")
CATEGORY = "Clínicas dentales"
SOURCE = {"01": DATA, "02": dict(DATA, address="Calle Prueba 102"), "03": dict(DATA, district="Otro")}


class Businesses(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "test.sqlite"
        stub = patch.object(api, "_registry", SOURCE)
        stub.start()
        self.addCleanup(stub.stop)

    def call(self, action, **values):
        return api.execute(dict(action=action, **values), self.db)

    def load(self):
        return self.call("import", category=CATEGORY, codes=["01"])["rows"][0]

    def save(self, item, **values):
        self.call("save", id=item["id"], version=item["version"], changes=values)
        return self.call("list")["rows"][0]

    def test_search_does_not_save(self):
        query = dict(DATA, text="prúeba", category=CATEGORY, limit=1)
        self.assertEqual(self.call("search", **query), {"codes":["01"], "matches":2})
        self.assertFalse(self.db.exists())
        self.assertEqual(self.call("search", **dict(query, text="ausente"))["matches"], 0)
        with self.assertRaises(api.Invalid):
            self.call("search", **dict(query, limit=51))

    def test_separate_branches(self):
        out = self.call("import", category=CATEGORY, codes=["01","02","01"])
        self.assertEqual(out["added"], 2)
        self.assertEqual(len(out["rows"]), 2)

    def test_new_search_preserves_corrections(self):
        item = self.load()
        self.assertEqual(item["state"], "UNKNOWN")
        self.assertEqual(item["whatsapp"], "")
        item = self.save(item, website="https://example.test", state="HAS_WEBSITE",
                         evidence="Fuente de prueba", reviewed=True, favorite=True, blocked=True, discarded=True)
        self.assertTrue(item["verified"] and item["reviewedAt"])
        self.assertEqual(item, self.load())
        item = self.save(item, state="UNKNOWN", reviewed=False)
        self.assertFalse(item["verified"] or item["reviewedAt"])
        self.assertEqual(item["evidence"], "Fuente de prueba")
        self.assertTrue(item["blocked"] and item["discarded"] and item["favorite"])

    def test_concurrent_edit(self):
        old = self.load()
        self.save(old, notes="Prueba")
        with self.assertRaises(api.Invalid):
            self.save(old, notes="Otra ventana")
        self.assertEqual(self.load()["notes"], "Prueba")

    def test_quick_verification_keeps_evidence_and_row_order(self):
        rows = self.call("import", category=CATEGORY, codes=["01","02"])["rows"]
        item = self.save(rows[0], website="https://example.test", evidence="Sitio oficial")
        self.assertFalse(item["verified"])
        item = self.save(item, state="HAS_WEBSITE")
        self.assertEqual(item["id"], rows[0]["id"])
        self.assertEqual(item["evidence"], "Sitio oficial")
        self.assertTrue(item["verified"])

    def test_invalid(self):
        for change in (dict(website="javascript:void(0)"), dict(tiktok="file:///foo"), dict(state="BAD"),
                       dict(reviewed="true"), dict(code="02"), dict(notes="a"*2001)):
            with self.assertRaises(api.Invalid):
                self.save(self.load(), **change)

    def test_manual_duplicate(self):
        self.load()
        manual = {k: DATA[k] for k in DATA if k != "classification"}
        manual.update(category=CATEGORY, name="DENTAL PRUÉBA")
        with self.assertRaises(api.Invalid):
            self.call("add", changes=manual)
        self.assertEqual(len(self.call("add", changes=dict(manual, address="Otra sede"))["rows"]), 2)

    def test_manual_no_address(self):
        x = api.record(dict(DATA, address="", website="https://www.example.test", phone="+51 000 000 000"))
        y = dict(x, phone="000000000", website="https://example.test/sedes")
        self.assertTrue(api.duplicate(x,y))
        self.assertFalse(api.duplicate(x,dict(y,phone="")))


if __name__ == "__main__":
    unittest.main()
