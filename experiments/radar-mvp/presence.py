"""Reglas de sede y prioridad. No consultan redes ni modifican el dictamen del propietario."""
import re
import unicodedata
from urllib.parse import parse_qs, urlsplit

from webcheck import SITES, classify, parse

LEGACY = ("website", "facebook", "instagram", "tiktok", "linkedin", "maps")
TEXT = ("brand", "matchName", "matchAddress", "matchDistrict", "matchPhone", "matchDomain")
MARKS = ("closed", "active", "socialActive", "identityConfirmed")
SOCIAL = {"FACEBOOK", "INSTAGRAM", "TIKTOK", "LINKEDIN"}
CONTACT = {"EMAIL", "PHONE", "WHATSAPP", "CONTACT_FORM", "PROPOSALS"}
SIGNALS = ("recentActivity", "activeProfiles", "visualIdentity", "purchaseIntent", "permission")


def norm(value):
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().upper()
    return " ".join(re.findall("[A-Z0-9]+", text))


def name(value):
    return re.sub(r" (?:S A C|S A|E I R L|S R L|S A A|SAC|SA|EIRL|SRL|SAA)$", "", norm(value))


def street(value):
    text = norm(value.replace("N°", " ").replace("Nº", " "))
    text = re.split(r"\b(?:URB|URBANIZACION|PISO|SEGUNDO PISO|ESQUINA|SECTOR|INTERIOR|INT)\b", text)[0]
    text = re.sub(r"^(?:AVENIDA|AV|JR|JIRON|CALLE|CL|AVDA)\s+", "", text)
    text = re.sub(r"\b(?:NRO|NUMERO|N)\s+(?=\d)", "", text)
    return text.strip()


def identity(b):
    other = b["matchDistrict"]
    if other and b["district"] and norm(other) != norm(b["district"]):
        return "Incompatible", "El distrito es distinto."
    a, c = street(b["address"]), street(b["matchAddress"])
    nums = [re.findall(r"\d+", v) for v in (a, c)]
    if all(nums) and nums[0] != nums[1]:
        return "Incompatible", "La numeración no coincide."
    if a and c and not ((set(a.split()) & set(c.split())) - set(nums[0]) - {"DE", "LA", "LOS", "LAS", "EL", "DEL"}):
        return "Incompatible", "Las vías no coinciden."
    same_name = bool(b["matchName"]) and name(b["matchName"]) in (name(b["name"]), name(b["brand"]))
    if b["matchName"] and not same_name:
        return "Baja", "Nombre diferente. Contrasta la marca y la razón social."
    if a and c and a != c and all(nums):
        return "Baja", "Difiere la vía o el detalle del domicilio."
    if b["identityConfirmed"]:
        return "Alta", "Sede confirmada expresamente en la ficha."
    phone = re.sub(r"\D", "", b["matchPhone"])[-9:]
    phone_ok = len(phone) == 9 and phone == re.sub(r"\D", "", b["phone"])[-9:]
    domain = b["matchDomain"].lower().removeprefix("www.")
    domain_ok = any(l["confirmed"] and l["kind"] in SITES and
                    urlsplit(l["url"]).hostname.removeprefix("www.") == domain for l in b["links"])
    if same_name and other and a == c and nums[0]:
        return "Alta", "Coinciden nombre, vía, número y distrito."
    if same_name and other and (phone_ok or domain_ok or (a and c and (a == c or c.startswith(a + " ")))):
        return "Media", "Hay indicios comunes. Falta corroborar la sede exacta."
    if any(b[k] for k in TEXT if k != "brand"):
        return "Baja", "La referencia no identifica la sede con precisión."
    return "Sin comprobar", "Contrasta el resultado con el domicilio registrado."


def link(value, origin="MANUAL", confirmed=False):
    url = parse(value.strip()).geturl()
    return dict(url=url, kind=classify(url), origin=origin, confirmed=confirmed)


def channel(value, kind):
    value = value.strip()
    if kind == "EMAIL":
        if len(value) > 254 or not re.fullmatch(r"[a-zA-Z0-9._%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-zA-Z]{2,63}", value):
            raise ValueError
        value = value.lower()
    elif kind in ("PHONE", "WHATSAPP") and re.fullmatch(r"\+?[\d ().-]+", value):
        digits = re.sub(r"\D", "", value)
        if not 7 <= len(digits) <= 15:
            raise ValueError
        value = ("+" if value.startswith("+") else "") + digits
    else:
        result = link(value)
        if kind in ("CONTACT_FORM", "PROPOSALS", "BOOKING_PLATFORM", "BUSINESS_DIRECTORY", "UNKNOWN") and result["kind"] in SITES | {"UNKNOWN"}:
            result["kind"] = kind
        elif kind and result["kind"] != kind:
            raise ValueError
        return result
    return dict(url=value, kind=kind, origin="MANUAL", confirmed=False)


def channel_key(entry):
    value = entry["url"]
    kind = entry["kind"]
    if kind == "EMAIL":
        return value.lower()
    if kind == "PHONE" or (kind == "WHATSAPP" and not value.startswith("http")):
        digits = re.sub(r"\D", "", value)
        return kind + ":" + (digits[2:] if digits.startswith("51") and len(digits) == 11 else digits)
    u = urlsplit(value)
    if u.hostname == "wa.me" and u.path.strip("/").isdigit():
        return channel_key(dict(kind="WHATSAPP", url=u.path.strip("/")))
    if kind == "WHATSAPP":
        number = parse_qs(u.query).get("phone", [""])[0]
        if re.fullmatch(r"[\d+() .-]+", number):
            return channel_key(dict(kind=kind, url=number))
    path = u.path.rstrip("/")
    if kind in SOCIAL:
        path = path.lower()
    return (u.hostname.removeprefix("www."), path, u.query, u.fragment)


def expand(row):
    b = {k: "" for k in TEXT} | {k: False for k in MARKS} | row
    b["origin"] = "RENIPRESS" if b["code"] else "MANUAL"
    for key in SIGNALS:
        b.setdefault(key, "UNKNOWN")
    if b["active"] and "recentActivity" not in row:
        b["recentActivity"] = "YES"
    if b["socialActive"] and "activeProfiles" not in row:
        b["activeProfiles"] = "YES"
    b.setdefault("need", "")
    b.setdefault("service", "")
    if "links" not in b:
        b["links"] = []
        for k in LEGACY:
            if b[k]:
                try:
                    b["links"].append(link(b[k], "ANTERIOR"))
                except ValueError:
                    pass  # Se conserva el valor original sin convertirlo en enlace navegable.
    # Los datos históricos se exponen en la colección sin reescribir la base al leer.
    if "channelsUpdated" not in b:
        b["links"] = list(b["links"])
        for key in ("phone", "email", "whatsapp"):
            if b[key]:
                try:
                    entry = channel(b[key], key.upper())
                    if all(channel_key(entry) != channel_key(x) for x in b["links"]):
                        b["links"].append(entry | {"origin": "ANTERIOR"})
                except ValueError:
                    pass
    return b


def priority(b):
    if b["discarded"] or b["blocked"] or b["closed"]:
        return "Excluido", "No contactar, descartado o cierre confirmado."
    if b["identity"] != "Alta":
        return "Por verificar", b["matchReason"]
    sites = [l for l in b["links"] if l["kind"] in SITES]
    confirmed = [l for l in b["links"] if l["confirmed"]]
    state = b["state"]
    if state == "WEBSITE_NOT_FOUND" and sites:
        return "Por verificar", "Hay una web candidata que contradice la revisión."
    if state == "WEBSITE_NEEDS_IMPROVEMENT":
        return "Media", "La revisión manual señala problemas."
    if sites or state == "HAS_WEBSITE":
        checks = [l.get("check", {}).get("status") for l in sites if l["confirmed"]]
        if not checks:
            return "Por verificar", "Falta confirmar la pertenencia de la web."
        if all(x == "OK" for x in checks) and len(sites) == len(checks):
            return "Baja", "Web confirmada y accesible. No se probaron sus funciones."
        return "Media", "Web confirmada con problemas o pendiente de evaluación."
    if state == "WEBSITE_NOT_FOUND" and b["evidence"]:
        if b["recentActivity"] == "NO" or not (b["active"] or b["code"]):
            return "Por verificar", "Comprueba que el negocio sigue activo."
        social = b["socialActive"] and any(l["kind"] in SOCIAL for l in confirmed)
        direct = any(l["kind"] in CONTACT for l in confirmed) or any(b[k] for k in ("phone", "email", "whatsapp"))
        signs = [text for text, ok in (("red activa", social), ("canal comercial", direct),
                                       ("necesidad concreta", b["need"])) if ok]
        rank = "Muy alta" if b["active"] and len(signs) >= 2 else "Alta"
        activity = "actividad reciente" if b["active"] else "activa al corte registral"
        return rank, "Sede identificada sin web localizada: " + ", ".join([activity, *signs]) + "."
    return "Por verificar", "Falta evidencia de la investigación web."


def present(row):
    b = expand(row)
    b["identity"], b["matchReason"] = identity(b)
    b["priority"], b["reason"] = priority(b)
    b["searchName"], b["searchStreet"] = name(b["brand"] or b["name"]), street(b["address"])
    return b
