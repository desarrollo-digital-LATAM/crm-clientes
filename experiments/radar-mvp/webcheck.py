"""Consulta puntual, sin cookies, credenciales, proxy, scripts ni subrecursos."""
import http.client
import ipaddress
import json
import re
import socket
import ssl
import subprocess
import sys
import threading
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit

SITES = {"WEBSITE", "HOSTED_WEBSITE"}
DOMAINS = {
    "FACEBOOK": ("facebook.com", "fb.com", "fb.me"),
    "INSTAGRAM": ("instagram.com", "instagr.am"),
    "TIKTOK": ("tiktok.com",), "LINKEDIN": ("linkedin.com", "lnkd.in"),
    "WHATSAPP": ("wa.me", "whatsapp.com", "whatsapp.net"),
    "LINK_IN_BIO": ("linktr.ee", "beacons.ai", "bio.link", "lnk.bio"),
    "BOOKING_PLATFORM": ("doctoralia.pe", "doctoralia.com", "calendly.com", "fresha.com", "booksy.com"),
    "BUSINESS_DIRECTORY": ("cuidamisalud.com", "paginasamarillas.com.pe", "planetaperu.pe", "cylex.com.pe", "yelp.com"),
    "HOSTED_WEBSITE": ("sites.google.com", "wordpress.com", "wixsite.com", "webflow.io", "github.io", "carrd.co", "blogspot.com"),
    "MAPS": ("maps.app.goo.gl", "maps.google.com", "maps.google.com.pe", "openstreetmap.org"),
    "UNKNOWN": ("google.com", "google.com.pe", "goo.gl", "bit.ly", "t.co", "tinyurl.com", "youtube.com", "x.com", "twitter.com", "threads.net", "threads.com"),
}
SLOTS = threading.BoundedSemaphore(2)


def parse(value):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        raise ValueError
    if "://" not in value:
        value = "https://" + value
    u = urlsplit(value)
    if u.scheme not in ("https", "http") or not u.hostname or u.username is not None:
        raise ValueError
    host = u.hostname.encode("idna").decode("ascii").lower()
    if (u.port not in (None, 443 if u.scheme == "https" else 80) or len(host) > 253
            or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", host)
            or host.endswith((".local", ".localhost", ".internal", ".lan", ".home.arpa"))):
        raise ValueError
    return u._replace(netloc=host)


def classify(value):
    try:
        u = parse(value)
    except ValueError:
        return "UNKNOWN"
    if ((u.hostname.removeprefix("www.") in ("google.com", "google.com.pe") and u.path.startswith("/maps"))
            or (u.hostname == "goo.gl" and u.path.startswith("/maps/"))):
        return "MAPS"
    for kind, domains in DOMAINS.items():
        if any(u.hostname == d or u.hostname.endswith("." + d) for d in domains):
            return kind
    return "WEBSITE"


def resolve(host):
    # Solo IPv4: evitar túneles IPv6 y direcciones IPv4 encapsuladas. Rechazar respuestas mixtas.
    addresses = [ipaddress.ip_address(r[4][0]) for r in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)]
    if any(not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_link_local
           or str(ip) == "168.63.129.16" for ip in addresses):
        raise ValueError
    return next((str(ip) for ip in addresses if ip.version == 4), None)


class Title(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside = False
        self.text = ""

    def handle_starttag(self, tag, attrs):
        self.inside = tag == "title"

    def handle_endtag(self, tag):
        self.inside = False

    def handle_data(self, data):
        if self.inside:
            self.text += data


def get(u):
    address = resolve(u.hostname)
    if not address:
        raise ValueError
    https = u.scheme == "https"
    port = 443 if https else 80
    # Fijar la IP validada. Host, SNI y certificado siguen usando el dominio original.
    conn = http.client.HTTPConnection(u.hostname, port, timeout=4)
    try:
        conn.sock = socket.create_connection((address, port), timeout=4)
        if https:
            conn.sock = ssl.create_default_context().wrap_socket(conn.sock, server_hostname=u.hostname)
        target = quote(u.path or "/", safe="/%:@!$&'()*+,;=-._~")
        if u.query:
            target += "?" + quote(u.query, safe="/%?:@!$&'()*+,;=-._~")
        conn.request("GET", target, headers={"User-Agent": "CRMClientes-Local/1.0 (business website check)",
                                            "Accept": "text/html", "Connection": "close"})
        with conn.getresponse() as res:
            title = Title()
            if res.status == 200 and res.headers.get_content_type() == "text/html" and not res.getheader("Content-Encoding"):
                title.feed(res.read(131072).decode("utf-8", errors="replace"))
            return res.status, res.getheader("Location"), " ".join(title.text.split())[:180]
    finally:
        conn.close()


def inspect(url):
    result = dict(status="UNKNOWN", reason="Resultado inconcluso", redirects=[], title="", http=None)
    try:
        initial = parse(url).hostname.removeprefix("www.")
        for hop in range(4):
            u = parse(url)
            kind = classify(url)
            if kind not in SITES:
                return result | dict(status="ISSUE", reason=f"Redirección a {kind}; no se consultó el destino.",
                                     final=u.hostname, https=u.scheme == "https", destination=kind)
            code, location, title = get(u)
            result.update(http=code, final=u.hostname, https=u.scheme == "https", title=title)
            if code in (301, 302, 303, 307, 308) and location:
                if hop == 3:
                    return result | dict(reason="Demasiadas redirecciones")
                target = parse(urljoin(url, location))
                if u.scheme == "https" and target.scheme != "https":
                    raise ValueError
                result["redirects"].append(f"{code} → {target.hostname}")
                url = target.geturl()
                continue
            if code in (401, 403, 407, 429, 451):
                return result | dict(status="RESTRICTED", reason="Acceso restringido")
            if code >= 500 or code == 408:
                return result | dict(status="TEMPORARY", reason="Temporalmente inaccesible")
            if code >= 400:
                return result | dict(status="ISSUE", reason="Error al abrir esta ruta")
            if re.search(r"domain (?:is )?for sale|buy this domain|dominio en venta|parked domain|domain parking|this domain is parked", title, re.I):
                return result | dict(status="ISSUE", reason="Posible dominio estacionado")
            if code != 200 or not title:
                return result | dict(reason="Sin título HTML comprobable")
            if u.scheme == "http":
                return result | dict(status="ISSUE", reason="La página se sirve sin HTTPS")
            if u.hostname.removeprefix("www.") != initial:
                return result | dict(reason="Dominio distinto: confirma la identidad del destino")
            return result | dict(status="OK", reason="Web accesible")
    except ValueError:
        return result | dict(reason="Destino no admitido o redirección insegura")
    except ssl.SSLError:
        return result | dict(reason="No se pudo validar la conexión segura")
    except (OSError, http.client.HTTPException):
        return result | dict(status="TEMPORARY", reason="No se pudo acceder en este intento")


def check(url):
    if classify(url) not in SITES or not SLOTS.acquire(blocking=False):
        raise ValueError
    try:
        # El plazo incluye DNS y servidores que envían el cuerpo muy lentamente.
        try:
            run = subprocess.run([sys.executable, "-I", str(Path(__file__).resolve())],
                                 input=json.dumps(url).encode(), capture_output=True, timeout=12, check=True)
            result = json.loads(run.stdout)
        except (subprocess.SubprocessError, OSError, ValueError):
            result = dict(status="UNKNOWN", reason="Consulta interrumpida o plazo agotado", redirects=[])
        return result | dict(at=datetime.now(timezone.utc).isoformat())
    finally:
        SLOTS.release()


if __name__ == "__main__":
    print(json.dumps(inspect(json.load(sys.stdin))))
