import unittest
from unittest.mock import patch
import businesses as api
import presence
import webcheck as web
import test_businesses


class Review(test_businesses.Businesses):
    def test_multiple_contacts(self):
        x = self.load()
        links = [dict(url=v, kind=k, confirmed=True, origin="PEGADO") for k,v in (
            ("EMAIL","local@example.test"),("EMAIL","info@example.test"),("PHONE","900 000 000"),
            ("WHATSAPP","+51 900 000 000"),("CONTACT_FORM","example.test/contacto"),
            ("PROPOSALS","example.test/propuestas"),("INSTAGRAM","instagram.com/test"))]
        y = self.save(x, identityConfirmed=True, links=links, need="Reservas", service="Agenda",
                      recentActivity="YES", state="WEBSITE_NOT_FOUND", evidence="Dos consultas")
        self.assertEqual(y["priority"], "Muy alta")
        self.assertEqual(y["permission"], "UNKNOWN")
        self.assertEqual(y["purchaseIntent"], "UNKNOWN")
        self.assertTrue(all(l["at"] and l["origin"]=="PEGADO" for l in y["links"]))
        self.assertEqual(self.save(y, links=links, blocked=True)["priority"], "Excluido")
        self.assertEqual(self.load()["links"], y["links"])
        z = self.save(self.load(), blocked=False, recentActivity="NO")
        self.assertEqual(z["priority"], "Por verificar")
        self.assertEqual(self.save(z, recentActivity="UNKNOWN")["priority"], "Alta")

    def test_cannot_relabel_or_remove(self):
        x = self.save(self.load(), identityConfirmed=True, links=[
            dict(url="example.test", confirmed=True), dict(kind="EMAIL",url="a@example.test",confirmed=True)])
        for change in ([], [dict(url="example.test",kind="CONTACT_FORM",confirmed=True),x["links"][1]],
                       [*x["links"],dict(url="http://WWW.example.test/",confirmed=False)],
                       [*x["links"],dict(url="A@example.test",kind="EMAIL",confirmed=True)]):
            with self.assertRaises(api.Invalid):
                self.save(x, links=change)
        self.assertEqual(self.load(), x)

    def test_pending_and_invalid(self):
        x = self.save(self.load(), links=[dict(kind="PHONE", url="900 000 000", confirmed=False)])
        self.assertEqual((x["phone"],x["whatsapp"]), ("",""))
        for kind,value in (("WHATSAPP","example.test"),("CONTACT_FORM","instagram.com"),
                           ("EMAIL","texto libre"),("PHONE","123"),("PROPOSALS","javascript:alert(0)")):
            with self.assertRaises(api.Invalid):
                self.save(x, links=[dict(kind=kind,url=value,confirmed=False)])
        with self.assertRaises(api.Invalid):
            self.save(x, visualIdentity="MAYBE")
        with self.assertRaises(api.Invalid):
            self.save(x, links=[dict(x["links"][0], confirmed=True)])

    def test_paging(self):
        query = dict(test_businesses.DATA, text="", category=test_businesses.CATEGORY, limit=1)
        self.load()
        self.assertEqual(self.call("search", **query)["codes"], ["02"])
        self.call("import", category=query["category"], codes=["02"])
        self.assertEqual(self.call("search", **query)["codes"], [])

    def test_quick_add(self):
        values = dict(name="Prueba SAC", district="Los Olivos",
                      links=[dict(url="maps.app.goo.gl/example", confirmed=False)])
        row = self.call("add", changes=values)["rows"][0]
        self.assertEqual((row["origin"], row["links"][0]["kind"]), ("MANUAL", "MAPS"))
        with self.assertRaises(api.Invalid):
            self.call("add", changes=dict(values, name="Prueba"))

    def test_identity(self):
        x = self.load()
        for road, district, grade in [
                ("Av. Otra 2730", "Pueblo Libre", "Incompatible"), ("Calle Prueba 859", "Los Olivos", "Incompatible"),
                ("Av. Otra 101", "Los Olivos", "Incompatible"), ("Prueba 101", "Los Olivos", "Alta"),
                ("", "Los Olivos", "Baja")]:
            y = self.save(x, matchName=x["name"], matchDistrict=district, matchAddress=road)
            self.assertEqual(y["identity"], grade)
            x = y
        with self.assertRaises(api.Invalid):
            self.save(x, phone="000")

    def test_priority_protection(self):
        x = self.load()
        self.assertEqual(x["priority"], "Por verificar")
        x = self.save(x, website="https://instagram.com/example")
        self.assertFalse(x["website"])
        self.assertTrue(x["instagram"])
        link = dict(url=x["instagram"], confirmed=True)
        with self.assertRaises(api.Invalid):
            self.save(x, links=[link])
        x = self.save(x, links=[link], identityConfirmed=True, state="WEBSITE_NOT_FOUND", evidence="Contraste")
        self.assertEqual(x["priority"], "Alta")
        with self.assertRaises(api.Invalid):
            self.save(x, links=[])
        x = self.save(x, phone="000", socialActive=True, active=True)
        self.assertEqual(x["priority"], "Muy alta")
        for k in ("discarded", "closed", "blocked"):
            x = self.save(x, **{k: True})
            self.assertEqual(x["priority"], "Excluido")
            x = self.save(x, **{k: False})
        self.assertEqual(self.save(x, state="UNKNOWN")["priority"], "Por verificar")

    def test_controlled_check(self):
        url = "https://example.test"
        item = self.save(self.load(), links=[dict(url=url, confirmed=True)], identityConfirmed=True)
        for status, expected in [("RESTRICTED","Media"), ("TEMPORARY","Media"), ("OK","Baja")]:
            with patch.object(web, "check", return_value=dict(status=status)):
                item = self.call("check", id=item["id"], version=item["version"], url=url)["rows"][0]
                self.assertEqual(item["priority"], expected)
                self.assertEqual(item["state"], "UNKNOWN")
        self.assertEqual(item, self.load())


class Safety(unittest.TestCase):
    def test_urls(self):
        for host, kind in {"m.facebook.com":"FACEBOOK", "instagram.com":"INSTAGRAM", "tiktok.com":"TIKTOK",
                           "linkedin.com":"LINKEDIN", "wa.me":"WHATSAPP", "api.whatsapp.com":"WHATSAPP",
                           "linktr.ee":"LINK_IN_BIO", "doctoralia.pe":"BOOKING_PLATFORM",
                           "sites.google.com":"HOSTED_WEBSITE", "example.test":"WEBSITE",
                           "planetaperu.pe":"BUSINESS_DIRECTORY", "bit.ly":"UNKNOWN"}.items():
            self.assertEqual(web.classify(host + "/test"), kind)
        self.assertEqual(web.classify("facebook.com.example.test"), "WEBSITE")
        for url in ("javascript:alert(1)", "http://localhost", "http://127.0.0.1", "https://[::1]",
                    "https://login@example.org", "file:///a", "http://example.org:22"):
            with self.assertRaises(ValueError):
                presence.link(url)

    def test_dns(self):
        for ip in ("127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1", "::1", "fd00::1", "100.64.0.1"):
            with patch.object(web.socket, "getaddrinfo", return_value=[(0,0,0,0,(v,0)) for v in ("1.1.1.1",ip)]):
                with self.assertRaises(ValueError):
                    web.resolve("example.test")

    def test_redirects(self):
        for target, status in [("http://localhost","UNKNOWN"), ("http://example.org","UNKNOWN"),
                               ("https://instagram.com/foo","ISSUE")]:
            with patch.object(web,"get",return_value=(302,target,"")) as get:
                self.assertEqual(web.inspect("https://example.test")["status"], status)
                get.assert_called_once()
        for code, title, status in [(200,"Parked domain","ISSUE"),(200,"Sitio","OK"),(403,"","RESTRICTED"),
                                    (503,"","TEMPORARY"),(200,"","UNKNOWN")]:
            with patch.object(web,"get",return_value=(code,None,title)):
                self.assertEqual(web.inspect("https://example.test")["status"], status)


if __name__ == "__main__":
    unittest.main()
