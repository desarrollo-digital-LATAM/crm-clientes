"""Directorio local del piloto. Nunca usa las conexiones ni los fixtures del CRM."""
import csv
import io
import json
import re
import sqlite3
import threading
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4
import presence
import webcheck
from presence import norm

DB = Path(__file__).resolve().parents[2] / ".crm-local" / "negocios.sqlite"
CSV = "https://www.datosabiertos.gob.pe/sites/default/files/RENIPRESS_30-11-2026.csv"
PLACES = ("department", "province", "district")
LINKS = presence.LEGACY
IDENTITY = ("name", "address", "category", *PLACES)
CONTACTS = (*LINKS, "phone", "whatsapp", "email", "notes", "evidence")
FLAGS = ("reviewed", "favorite", "discarded", "blocked", *presence.MARKS)
STATES = ("UNKNOWN", "HAS_WEBSITE", "WEBSITE_NOT_FOUND", "WEBSITE_NEEDS_IMPROVEMENT")
CATEGORIES = {"Clínicas dentales": "ODONTO", "Ópticas": "OPTICA", "Laboratorios clínicos": "LABORATORIO"}
_registry = {}
_lock = threading.Lock()
_last_request = -100


class Invalid(ValueError):
    pass


def now():
    return datetime.now(timezone.utc).isoformat()


def registry():
    """Una edición fija en memoria. No almacenar el padrón ni sus campos personales."""
    global _last_request
    with _lock:
        if _registry:
            return _registry
        if time.monotonic() - _last_request < 10:
            raise Invalid("Espera diez segundos antes de reintentar la descarga de SUSALUD.")
        _last_request = time.monotonic()
        req = Request(CSV, headers={"User-Agent": "CRMClientes-Local/0.2 (Peru; RENIPRESS open data)"})
        rows = {}
        with urlopen(req, timeout=45) as response:
            if response.geturl() != CSV:
                raise Invalid("Cambió el enlace de la edición de RENIPRESS.")
            raw = response.read(32_000_001)
            if len(raw) > 32_000_000:
                raise Invalid("El archivo de RENIPRESS supera el tamaño previsto.")
        for row in csv.DictReader(io.TextIOWrapper(io.BytesIO(raw), encoding="utf-8-sig"), delimiter=";"):
            if row["ESTADO"].strip() != "ACTIVO" or row["INSTITUCION"].strip() != "PRIVADO":
                continue
            name = row["NOMBRE"].strip()
            code = row["COD_IPRESS"].strip()
            if not name or not code.isdigit():
                continue
            rows[code] = dict(name=name, address=row["DIRECCION"].strip(),
                              district=row["DISTRITO"].strip().title(), province=row["PROVINCIA"].strip().title(),
                              department=row["DEPARTAMENTO"].strip().title(), classification=row["CLASIFICACION"].strip())
        if not rows:
            raise Invalid("No se pudo validar la edición del registro.")
        _registry.update(rows)
        return _registry


def search(query, source, saved=()):
    category, limit = query["category"], query["limit"]
    if category not in CATEGORIES or type(limit) is not int or not 1 <= limit <= 50:
        raise Invalid("Revisa rubro y cantidad (1 a 50).")
    places = {key: norm(query[key]) for key in PLACES}
    if not all(places.values()):
        raise Invalid("Completa departamento, provincia y distrito.")
    words = norm(query["text"]).split()
    matches = []
    for code, item in source.items():
        if any(norm(item[key]) != value for key, value in places.items()):
            continue
        name = norm(item["name"])
        if category == "Clínicas dentales":
            if not ("DENT" in name or "ODONTO" in name) or name in {"CLINICA DENTAL", "CENTRO ODONTOLOGICO", "CONSULTORIO DENTAL"}:
                continue
        elif CATEGORIES[category] not in name:
            continue
        if all(word in name + " " + norm(item["address"]) for word in words):
            matches.append((CATEGORIES[category] not in norm(item["classification"]), code))
    codes = []
    seen = {x["code"] for x in saved}
    manual = [x for x in saved if not x["code"]]
    for _, code in sorted(matches):
        candidate = dict(source[code], code=code)
        if code not in seen and not any(possible_duplicate(candidate, x) for x in manual):
            codes.append(code)
        if len(codes) == limit:
            break
    return {"codes": codes, "matches": len(matches)}


def clean(values, creating=False):
    allowed = {*CONTACTS, *FLAGS, *presence.TEXT, *presence.SIGNALS, "state", "need", "service"}
    if creating:
        allowed.update(IDENTITY)
    if not isinstance(values, dict) or set(values) - allowed:
        raise Invalid("Campos de negocio no reconocidos.")
    out = {}
    for key, value in values.items():
        if key in FLAGS:
            if type(value) is not bool:
                raise Invalid("Marca incorrecta.")
        else:
            if not isinstance(value, str) or len(value) > (2000 if key == "notes" else 500):
                raise Invalid("Revisa la longitud de los datos.")
            value = value.strip()
            if key in LINKS and value:
                url = urlsplit(value)
                if url.scheme not in ("https", "http") or not url.hostname or url.username is not None or re.search(r"[\s\\]", value):
                    raise Invalid("Usa enlaces públicos completos con https:// o http://.")
            if key == "state" and value not in STATES:
                raise Invalid("Situación web no válida.")
            if key in presence.SIGNALS and value not in ("UNKNOWN", "YES", "NO"):
                raise Invalid("Indicador comercial incorrecto.")
        out[key] = value
    if creating and not all(norm(out.get(key, "")) for key in ("name", "district")):
        raise Invalid("Completa el nombre y el distrito o ubicación.")
    return out


def possible_duplicate(a, b):
    if norm(a["district"]) != norm(b["district"]):
        return False
    if a["province"] and b["province"] and norm(a["province"]) != norm(b["province"]):
        return False
    names = {presence.name(a[k]) for k in ("name", "brand") if a.get(k)}
    same = any(presence.name(b[k]) in names for k in ("name", "brand") if b.get(k))
    if a["address"] and b["address"]:
        return same and presence.street(a["address"]) == presence.street(b["address"])
    return same


def duplicate(a, b):
    # Dos códigos distintos son sedes distintas incluso si comparten central o dominio.
    if a["code"] and b["code"]:
        return a["code"] == b["code"]
    if not possible_duplicate(a, b):
        return False
    address, other = norm(a["address"]), norm(b["address"])
    if address or other:
        return bool(address and other)
    phones = [re.sub(r"\D", "", x["phone"])[-9:] for x in (a, b)]
    domains = [(urlsplit(x["website"]).hostname or "").removeprefix("www.") for x in (a, b)]
    return bool(domains[0] and domains[0] == domains[1] and len(phones[0]) == 9 and phones[0] == phones[1])


def record(values, code=""):
    fields = {k: "" for k in (*IDENTITY, *CONTACTS)}
    fields.update({k: False for k in FLAGS})
    return presence.expand(dict(fields, id=uuid4().hex, version=0, code=code, created=now(), verified="", reviewedAt="",
                                state="UNKNOWN", classification="") | values)


def write(db, item, changes):
    if any(k in changes and item[k] != changes[k] for k in ("website", "state", "evidence")):
        item["verified"] = now() if changes.get("state", item["state"]) != "UNKNOWN" else ""
    if "reviewed" in changes and changes["reviewed"] != item["reviewed"]:
        item["reviewedAt"] = now() if changes["reviewed"] else ""
    item.update(changes)
    view = presence.present(item)
    item.update(priority=view["priority"], reason=view["reason"])
    item["version"] += 1
    db.execute("INSERT INTO business(id, data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
               (item["id"], json.dumps(item)))


def update(db, item, body, creating=False):
    values = dict(body["changes"])
    submitted = values.pop("links", None)
    changes = clean(values, creating)
    for flag, signal in (("active", "recentActivity"), ("socialActive", "activeProfiles")):
        if signal in changes:
            changes[flag] = changes[signal] == "YES"
        elif flag in changes:
            changes[signal] = "YES" if changes[flag] else "UNKNOWN"
    if submitted is None and any(k in changes for k in LINKS):
        submitted = [{"url": changes[k], "confirmed": False} for k in LINKS if changes.get(k)]
        submitted += [l for l in item["links"] if l["url"] not in [item[k] for k in LINKS if k in changes]]
    if submitted is not None:
        if not isinstance(submitted, list) or len(submitted) > 30:
            raise Invalid("Se admiten hasta 30 enlaces por sede.")
        old = {(l["url"], l["kind"]): l for l in item["links"]}
        links = {}
        seen = set()
        for entry in submitted:
            try:
                new = presence.channel(entry["url"], entry.get("kind"))
            except (ValueError, AttributeError, KeyError, TypeError):
                raise Invalid("Revisa el tipo y el valor del canal comercial.")
            url = new["url"]
            key = presence.channel_key(new)
            if key in seen or type(entry.get("confirmed")) is not bool:
                raise Invalid("Canal duplicado o confirmación incorrecta.")
            seen.add(key)
            ident = (url, new["kind"])
            previous = old.get(ident)
            if previous is None or previous["confirmed"] != entry["confirmed"]:
                source = "PEGADO" if entry.get("origin") == "PEGADO" else "MANUAL"
                new = (previous or (new | {"origin": source})) | {"confirmed":entry["confirmed"], "at":now()}
                if not previous and entry.get("source"):
                    if not isinstance(entry["source"], str) or len(entry["source"]) > 160:
                        raise Invalid("Revisa la procedencia del canal.")
                    new["source"] = entry["source"].strip()
            else:
                new = previous
            links[ident] = new
        if any(l["confirmed"] and not links.get(key, {}).get("confirmed") for key, l in old.items()):
            if body.get("replaceConfirmed") is not True:
                raise Invalid("Confirma antes de retirar un enlace verificado.")
        changes["links"] = list(links.values())
        changes["channelsUpdated"] = True
        for k in ("phone", "email", "whatsapp"):
            if any(l["kind"] == k.upper() for l in item["links"] + changes["links"]):
                changes[k] = next((l["url"] for l in links.values() if l["kind"] == k.upper() and l["confirmed"]
                                   and not l["url"].startswith(("http://", "https://"))), "")
        for k in LINKS:
            changes[k] = next((l["url"] for l in links.values() if l["kind"] == k.upper()), "")
    candidate = item | changes
    level = presence.identity(candidate)[0]
    if level != "Alta" and any(l["confirmed"] for l in candidate["links"]) and (
            submitted is not None or any(k in changes for k in (*presence.TEXT, "identityConfirmed"))):
        raise Invalid("Verifica la sede antes de confirmar enlaces. Revisa nombre, vía, número y distrito.")
    if any(changes.get(k) and changes[k] != item[k] for k in ("phone", "email", "whatsapp")) and level != "Alta":
        raise Invalid("Confirma la sede antes de asignar canales comerciales.")
    write(db, item, changes)


def current(rows, body):
    item = next((x for x in rows if x["id"] == body["id"]), None)
    if not item or item["version"] != body["version"]:
        raise Invalid("El negocio cambió en otra ventana. Recarga antes de editar.")
    return item


def read_rows(db):
    return [presence.expand(json.loads(r[0])) for r in db.execute("SELECT data FROM business ORDER BY rowid")]


def execute(body, path=DB):
    action = body["action"]
    if action == "classify":
        try:
            return presence.link(body["url"])
        except ValueError:
            raise Invalid("Usa un enlace HTTP o HTTPS con dominio válido.")
    if action == "search":
        saved = []
        if path.exists():
            with closing(sqlite3.connect(path)) as db:
                saved = read_rows(db)
        return search(body, registry(), saved)
    if action == "check":
        # Nunca sostener una transacción durante la consulta a Internet.
        with closing(sqlite3.connect(path)) as db:
            item = current(read_rows(db), body)
        if item["blocked"] or item["closed"] or item["discarded"] or not any(
                l["url"] == body["url"] and l["kind"] in webcheck.SITES for l in item["links"]):
            raise Invalid("Selecciona una web guardada en una ficha activa.")
        try:
            check = webcheck.check(body["url"])
        except ValueError:
            raise Invalid("Destino no admitido o dos consultas en curso.")
    if action not in ("list", "add", "save", "import", "check"):
        raise Invalid("Acción desconocida.")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS business(id TEXT PRIMARY KEY, data TEXT NOT NULL)")
        rows = read_rows(db)
        selected = []
        added = 0
        if action == "save":
            update(db, current(rows, body), body)
        elif action == "check":
            item = current(rows, body)
            for l in item["links"]:
                if l["url"] == body["url"]:
                    l["check"] = check
            write(db, item, {})
        elif action == "add":
            item = record({})
            update(db, item, body, True)
            if any(possible_duplicate(item, x) for x in rows):
                raise Invalid("Posible duplicado en este distrito. Busca en Todos o indica la dirección de la otra sede.")
            rows.append(item)
            selected.append(item["id"])
        elif action == "import":
            # La descarga no escribe: solo se confirma el lote si la búsqueda sigue activa.
            codes = body["codes"]
            if not isinstance(codes, list) or len(codes) > 50 or body["category"] not in CATEGORIES:
                raise Invalid("Lote incorrecto.")
            for code in codes:
                item = record(dict(_registry[code], category=body["category"]), code)
                match = next((x for x in rows if duplicate(item, x) or (not x["code"] and possible_duplicate(item,x))), None)
                if match:
                    selected.append(match["id"])
                    continue
                write(db, item, {})
                rows.append(item)
                selected.append(item["id"])
                added += 1
        return {"rows": [presence.present(row) for row in sorted(rows, key=lambda x: x["created"], reverse=True)],
                "selected": selected, "added": added, "domains": webcheck.DOMAINS}
