"""Directorio local del piloto. Nunca usa las conexiones ni los fixtures del CRM."""
import csv
import io
import json
import re
import sqlite3
import threading
import time
import unicodedata
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4

DB = Path(__file__).resolve().parents[2] / ".crm-local" / "negocios.sqlite"
CSV = "https://www.datosabiertos.gob.pe/sites/default/files/RENIPRESS_30-11-2026.csv"
PLACES = ("department", "province", "district")
LINKS = ("website", "facebook", "instagram", "tiktok", "linkedin", "maps")
IDENTITY = ("name", "address", "category", *PLACES)
CONTACTS = (*LINKS, "phone", "whatsapp", "email", "notes", "evidence")
FLAGS = ("reviewed", "favorite", "discarded", "blocked")
STATES = ("UNKNOWN", "HAS_WEBSITE", "WEBSITE_NOT_FOUND", "WEBSITE_NEEDS_IMPROVEMENT")
CATEGORIES = {"Clínicas dentales": "ODONTO", "Ópticas": "OPTICA", "Laboratorios clínicos": "LABORATORIO"}
_registry = {}
_lock = threading.Lock()
_last_request = -100


class Invalid(ValueError):
    pass


def norm(value):
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().upper()
    return " ".join(re.findall("[A-Z0-9]+", text))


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


def search(query, source):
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
    return {"codes": [code for _, code in sorted(matches)[:limit]], "matches": len(matches)}


def clean(values, creating=False):
    allowed = {*CONTACTS, *FLAGS, "state"}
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
        out[key] = value
    if creating and not all(norm(out.get(key, "")) for key in ("name", "category", *PLACES)):
        raise Invalid("Completa nombre, rubro y ubicación.")
    return out


def duplicate(a, b):
    # Dos códigos distintos son sedes distintas incluso si comparten central o dominio.
    if a["code"] and b["code"]:
        return a["code"] == b["code"]
    if any(norm(a[k]) != norm(b[k]) for k in (*PLACES, "name")):
        return False
    address, other = norm(a["address"]), norm(b["address"])
    if address or other:
        return bool(address and address == other)
    phones = [re.sub(r"\D", "", x["phone"])[-9:] for x in (a, b)]
    domains = [(urlsplit(x["website"]).hostname or "").removeprefix("www.") for x in (a, b)]
    return bool(domains[0] and domains[0] == domains[1] and len(phones[0]) == 9 and phones[0] == phones[1])


def record(values, code=""):
    fields = {k: "" for k in (*IDENTITY, *CONTACTS)}
    fields.update({k: False for k in FLAGS})
    return dict(fields, id=uuid4().hex, version=0, code=code, created=now(), verified="", reviewedAt="",
                state="UNKNOWN", classification="") | values


def write(db, item, changes):
    if any(k in changes and item[k] != changes[k] for k in ("website", "state", "evidence")):
        item["verified"] = now() if changes.get("state", item["state"]) != "UNKNOWN" else ""
        if not item["verified"] and "evidence" not in changes:
            item["evidence"] = ""
    if "reviewed" in changes and changes["reviewed"] != item["reviewed"]:
        item["reviewedAt"] = now() if changes["reviewed"] else ""
    item.update(changes)
    item["version"] += 1
    db.execute("INSERT INTO business(id, data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
               (item["id"], json.dumps(item)))


def execute(body, path=DB):
    action = body["action"]
    if action == "search":
        return search(body, registry())
    if action not in ("list", "add", "save", "import"):
        raise Invalid("Acción desconocida.")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS business(id TEXT PRIMARY KEY, data TEXT NOT NULL)")
        rows = [json.loads(r[0]) for r in db.execute("SELECT data FROM business ORDER BY rowid")]
        selected = []
        added = 0
        if action == "save":
            item = next((x for x in rows if x["id"] == body["id"]), None)
            if not item or item["version"] != body["version"]:
                raise Invalid("El negocio cambió en otra ventana. Recarga antes de editar.")
            write(db, item, clean(body["changes"]))
        elif action == "add":
            data = clean(body["changes"], True)
            item = record({k: data.pop(k, "") for k in IDENTITY})
            if any(duplicate(item | data, x) for x in rows):
                raise Invalid("Esta sede ya está guardada. Busca su nombre en Todos.")
            write(db, item, data)
            rows.append(item)
            selected.append(item["id"])
        elif action == "import":
            # La descarga no escribe: solo se confirma el lote si la búsqueda sigue activa.
            codes = body["codes"]
            if not isinstance(codes, list) or len(codes) > 50 or body["category"] not in CATEGORIES:
                raise Invalid("Lote incorrecto.")
            for code in codes:
                item = record(dict(_registry[code], category=body["category"]), code)
                match = next((x for x in rows if duplicate(item, x)), None)
                if match:
                    selected.append(match["id"])
                    continue
                write(db, item, {})
                rows.append(item)
                selected.append(item["id"])
                added += 1
        return {"rows": sorted(rows, key=lambda x: x["created"], reverse=True), "selected": selected, "added": added}
