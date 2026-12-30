"""Consulta local de RSS y fechas y enlaces de convocatorias públicas."""
import json
import os
import re
from secrets import compare_digest
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener
from xml.etree import ElementTree
import businesses
import sqlite3

ADDRESS = ("127.0.0.1", 45438)
HOST = "%s:%s" % ADDRESS
ROOT = "https://jobs.wordpress.net"
FEEDS = {
    "/general": "/feed/",
    "/desarrollo": "/job_category/development/feed/",
    "/diseno": "/job_category/design/feed/",
}
KEY = os.environ.get("CRM_RADAR_KEY", "")
SOURCE = Path(__file__).with_name("fuente.json")
source_state = "missing"
if SOURCE.exists():
    try:
        config = json.loads(SOURCE.read_text(encoding="utf8"))
        domain, collection = config["dominio"], config["coleccion"]
        if not (re.fullmatch(r"[\w.-]+\.org\.pe", domain) and re.fullmatch(r"[a-z0-9-]+", collection)):
            raise ValueError("Revisar la fuente local")
        FEEDS["/privada"] = f"https://{domain}/wp-json/wp/v2/{collection}"
        source_state = "ready"
    except (ValueError, OSError, KeyError, TypeError):
        source_state = "error"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def classify(item):
    title = item.findtext("title", "").strip()
    body = item.findtext("{http://purl.org/rss/1.0/modules/content/}encoded") or item.findtext("description", "")
    text = unescape(re.sub("<[^>]*>", " ", title + " " + body)).lower()
    location = re.search(r"\b(per[uú]|peruan[oa]s?|lima|arequipa|trujillo|cusco|chiclayo|piura|miraflores|san isidro|huancayo|iquitos|tacna)\b", text)
    service = re.search(r"\b(wordpress|woo\s?commerce|website[s]?|web|landing page|tienda (virtual|online)|e-?commerce|cat[aá]logo digital)\b", text)
    project = re.search(r"\b(freelanc\w*|contrat\w*|contract\w*|proyect\w*|project\w*|proposals?|presupuesto|cotiza\w*|buscamos|necesito|redesign|rediseñ\w*)\b", text)
    reason = ""
    if re.search(r"\b(full[- ]time|permanent|indefinido|tiempo completo|position filled|applications closed)\b", text):
        reason = "Empleo o cierre"
    elif not service or not project:
        reason = "Sin señal de encargo web"
    elif not location:
        reason = "Sin indicio de Perú"
    return reason, location[0].title() if location else "", service[0] if service else ""


def download(url):
    with build_opener(NoRedirect).open(url, timeout=10) as response:
        data = response.read(2_000_001)
    if len(data) > 2_000_000 or b"<!DOCTYPE" in data.upper():
        raise ValueError
    return data


def notices():
    # Solo enlaces y fechas; la organización y sus condiciones se revisan previamente.
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=8)).date().isoformat()
    url = FEEDS["/privada"] + f"?per_page=50&_fields=link,date_gmt,status&after={start}T00:00:00"
    entries = json.loads(download(url))
    if not isinstance(entries, list):
        raise ValueError
    rows = []
    for entry in entries:
        link = entry["link"].rstrip("/")
        if entry["status"] != "publish" or not re.fullmatch(r"https://" + re.escape(domain) + r"/[\w%/-]+", link):
            rows.append({"reason": "Enlace no verificable"})
            continue
        row = {"url": link, "reason": "Sin fecha fiable"}
        rows.append(row)
        try:
            date = datetime.fromisoformat(entry["date_gmt"] + "+00:00")
        except (ValueError, TypeError):
            continue
        age = (now - date).total_seconds()
        if not 0 <= age <= 168 * 3600:
            row["reason"] = "Fuera de plazo"
            continue
        slug = link.split("/")[-1].replace("-", " ")
        match = re.search(r"\b(web|wordpress|landing|ecommerce|tienda virtual|tienda online|catalogo digital)\b", slug)
        row.update(date=date.isoformat(), age=age, hint=domain, title=slug.capitalize()[:180],
                   service=match[0] if match else "", reason="" if match else "Sin indicio web en el enlace")
    return rows


def read_feed(path):
    channel = ElementTree.fromstring(download(ROOT + FEEDS[path])).find("channel")
    if channel is None:
        raise ValueError
    rows = []
    now = datetime.now(timezone.utc)
    for item in channel.findall("item"):
        url = item.findtext("link", "").strip()
        if not re.fullmatch(r"https://jobs\.wordpress\.net/job/[\w%-]+/?", url):
            rows.append({"reason": "Enlace no verificable"})
            continue
        row = {"url": url.rstrip("/"), "reason": "Sin fecha fiable"}
        rows.append(row)
        try:
            date = parsedate_to_datetime(item.findtext("pubDate", ""))
            age = (now - date).total_seconds()
        except (ValueError, TypeError, OverflowError):
            continue
        if not 0 <= age <= 168 * 3600:
            row["reason"] = "Fuera de plazo"
            continue
        reason, hint, service = classify(item)
        row.update(date=date.isoformat(), reason=reason, age=age,
                   title=item.findtext("title", "")[:180], hint=hint, service=service)
    return rows


class Handler(BaseHTTPRequestHandler):
    def authorized(self):
        auth = self.headers.get("Authorization", "")
        return (bool(KEY) and self.headers.get("Host") == HOST and auth.isascii()
                and compare_digest(auth, "Bearer " + KEY))

    def log_message(self, *args):
        pass

    def respond(self, data, mime="application/json"):
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except ConnectionError:
            pass

    def do_GET(self):
        if not self.authorized() or self.path != "/estado":
            return self.send_error(404)
        self.respond(json.dumps({"ready": True, "privateSource": source_state}).encode())

    def do_POST(self):
        if not self.authorized() or self.path not in (*FEEDS, "/negocios"):
            return self.send_error(403)
        try:
            if self.path == "/negocios":
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 32768:
                    return self.send_error(400)
                result = businesses.execute(json.loads(self.rfile.read(size)))
            else:
                result = {"rows": notices() if self.path == "/privada" else read_feed(self.path)}
        except businesses.Invalid as error:
            result = {"error": str(error)}
        except sqlite3.Error:
            result = {"error": "No se pudo acceder al archivo local de negocios. Vuelve a intentarlo."}
        except HTTPError as error:
            result = {"error": "HTTP %d" % error.code}
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ElementTree.ParseError):
            result = {"error": "Canal inaccesible o datos inválidos"}
        self.respond(json.dumps(result).encode())


if __name__ == "__main__":
    if not re.fullmatch("[a-f0-9]{48}", KEY):
        raise SystemExit("Inicia el motor desde npm run dev.")
    with ThreadingHTTPServer(ADDRESS, Handler) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
