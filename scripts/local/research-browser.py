"""Recorrido antes/después. Todos los datos comerciales viven en SQLite temporal."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from playwright.sync_api import sync_playwright, expect

engine = Path(__file__).resolve().parents[2] / "experiments/radar-mvp"
sys.path.insert(0, str(engine))
import businesses as api

base = "http://127.0.0.1:45430"
before = sys.argv[1:] == ["--before"]
shots = Path("docs/radar/capturas-1c22")
shots.mkdir(parents=True, exist_ok=True)
names = ["Faro · Web", "Bosque · Redes", "Cobre · Canales", "Río · Contraste", "Sur · Pendiente"]
bundle = ["faro.example.test", "facebook.com/farotest", "instagram.com/farotest"]


def seed(path):
    for i in reversed(range(5)):
        fields = dict(name=names[i], district="Los Olivos", address=f"Av. Prueba {100+i}")
        if i == 3:
            fields.update(matchAddress="Av. Prueba 999", matchDistrict="Los Olivos")
        api.execute(dict(action="add", changes=fields), path)


def serve(route):
    req = route.request
    if not req.url.startswith(base + "/"):
        return route.abort()
    if req.url != base + "/motor-local" or req.headers.get("x-canal") == "estado":
        return route.continue_()
    if req.headers.get("x-canal") != "negocios":
        return route.abort()
    data = req.post_data_json
    assert "IGNORAR" not in req.post_data
    assert data["action"] in ("list", "classify", "save")
    try:
        result = api.execute(data, db)
    except api.Invalid as exc:
        result = {"error": str(exc)}
    route.fulfill(status=200, content_type="application/json", body=json.dumps(result))


def button(label):
    return page.get_by_role("button", name=label, exact=True)


def snapshot(name):
    page.screenshot(path=str(shots / (name + ".png")))


def paste(text):
    page.evaluate("text=>navigator.clipboard.writeText(text)", text)
    box = dialog.get_by_placeholder("Pega una web", exact=False)
    box.click()
    page.keyboard.press("Control+v")


def compare():
    page.evaluate("window.clicks=0; document.addEventListener('click', e=>{if(e.detail)window.clicks++},true)")
    start = time.perf_counter()
    if before:
        for value in bundle:
            button(names[0]).click()
            paste(value)
            dialog.get_by_text("Se guardará en", exact=False).wait_for()
            button("Guardar cambios").click()
            expect(dialog).to_have_count(0)
    else:
        button(names[0]).click()
        paste("\n".join(bundle))
        button("Guardar cambios").click()
        expect(dialog).to_have_count(0)
    print("Tres enlaces", page.evaluate("window.clicks"), "clics", round(time.perf_counter()-start, 3), "s")
    stored = api.execute({"action":"list"}, db)["rows"]
    assert [l["kind"] for l in next(x for x in stored if x["name"] == names[0])["links"]] == ["WEBSITE","FACEBOOK","INSTAGRAM"]
    if before:
        snapshot("00-antes")


def check_flow():
    def measure(label):
        current_clicks = page.evaluate("window.clicks")
        stamp = time.perf_counter()
        if readings:
            print(label, current_clicks-readings[-1][0], "clics", round(stamp-readings[-1][1],3), "s")
        readings.append((current_clicks,stamp))

    def row(i):
        return rows.filter(has_text=names[i])

    def current(i):
        expect(dialog.locator("h2")).to_have_text(names[i])

    def stored(i):
        return next(x for x in api.execute({"action":"list"}, db)["rows"] if x["name"]==names[i])

    def confirm():
        dialog.get_by_text("Contrastar identidad").click()
        dialog.locator("[name=identityConfirmed]").check()

    def advance(i):
        button("Guardar y siguiente").click()
        current(i)

    def types(expected):
        actual = dialog.locator("select[aria-label^='Tipo ']").evaluate_all("els=>els.map(e=>e.value)")
        assert actual == expected, actual

    readings=[]
    page.get_by_label("Filtrar lista").fill("Los Olivos")
    button("Pendientes").click()
    page.set_viewport_size({"width":1366,"height":550})
    page.locator("main").evaluate("el=>el.scrollTop=90")
    before_scroll = page.locator("main").evaluate("el=>el.scrollTop")
    assert before_scroll>0
    measure("")
    button(names[0]).click()
    current(0)
    confirm()
    dialog.locator("[name=state]").select_option("HAS_WEBSITE")
    dialog.get_by_label("Enlace confirmado").first.check()
    dialog.locator("[name=favorite]").check()
    advance(1)
    measure("Web")
    assert page.locator("main").evaluate("el=>el.scrollTop")==before_scroll
    page.set_viewport_size({"width":1366,"height":768})
    expect(page.get_by_label("Filtrar lista")).to_have_value("Los Olivos")
    assert stored(0)["favorite"] and not stored(0)["reviewed"]
    button("Volver al anterior").click()
    current(0)
    paste("http://www.faro.example.test/\nHTTPS://FACEBOOK.COM/FAROTEST/")
    expect(dialog).to_contain_text("Duplicados omitidos: 2")
    advance(1)
    assert stored(0)["links"][0]["confirmed"]
    measure("Retroceso y repetición")
    paste("Paciente IGNORAR, DNI: 900000001")
    expect(dialog).to_contain_text("sin datos personales")
    types([])
    paste("instagram.com/bosque\ntiktok.com/@bosque\nlinkedin.com/company/bosque")
    types(["INSTAGRAM","TIKTOK","LINKEDIN"])
    confirm()
    dialog.get_by_label("Confirmar 1",exact=True).check()
    dialog.locator("[name=state]").select_option("WEBSITE_NOT_FOUND")
    dialog.locator("[name=evidence]").fill("Búsqueda sintética por marca y sede")
    dialog.get_by_text("Evaluación comercial", exact=True).click()
    for key in ("activeProfiles","recentActivity","visualIdentity"):
        dialog.locator(f"[name={key}]").select_option("YES")
    dialog.locator("[name=need]").fill("Reservas en línea")
    dialog.locator("[name=service]").fill("Agenda de reservas")
    dialog.locator("[name=notes]").fill("Solo ejemplo")
    dialog.locator("[name=service]").evaluate("el=>el.scrollIntoView({block:'center'})")
    snapshot("08-evaluacion")
    advance(2)
    measure("Redes")
    assert stored(1)["priority"]=="Muy alta" and stored(1)["permission"]=="UNKNOWN"
    assert stored(1)["purchaseIntent"]=="UNKNOWN" and not stored(1)["reviewed"]

    start = time.perf_counter()
    clicks = page.evaluate("window.clicks")
    paste("""Central: +51 900 000 000
WhatsApp: +51 900 000 001
info@cobre.example.test
cobre.example.test/contacto
Propuestas: cobre.example.test/empresas
calendly.com/cobre
linktr.ee/cobre
maps.app.goo.gl/cobre
wa.me/51900000001
info@cobre.example.test
doctoralia.pe/cobre
www.planetaperu.pe/test
excluir.test""")
    types(["PHONE","WHATSAPP","EMAIL","CONTACT_FORM","PROPOSALS","BOOKING_PLATFORM",
           "LINK_IN_BIO","MAPS","BOOKING_PLATFORM","BUSINESS_DIRECTORY","WEBSITE"])
    expect(dialog).to_contain_text("Duplicados omitidos: 2")
    dialog.get_by_label("Valor 3",exact=True).fill("ventas@cobre.example.test")
    button("Excluir 11").click()
    dialog.get_by_label("Procedencia de estos valores").fill("Directorio de prueba")
    confirm()
    for i in [1,2,3,8]:
        dialog.get_by_label(f"Confirmar {i}",exact=True).check()
    dialog.get_by_text("Contrastar identidad").click()
    dialog.get_by_placeholder("Pega una web",exact=False).evaluate("el=>el.scrollIntoView({block:'start'})")
    snapshot("09-pegado")
    advance(3)
    measure("Canales")
    print("Multicanal (incluye pruebas y captura)",page.evaluate("window.clicks")-clicks,"clics",round(time.perf_counter()-start,3),"s")
    assert stored(2)["email"]=="ventas@cobre.example.test" and len(stored(2)["links"])==10
    assert all(l["source"]=="Directorio de prueba" for l in stored(2)["links"])
    assert stored(2)["whatsapp"]=="+51900000001" and stored(2)["phone"]=="+51900000000"
    paste("wa.me/51900000002")
    dialog.get_by_label("Confirmar 1",exact=True).check()
    button("Guardar y siguiente").click()
    expect(dialog.get_by_role("alert")).to_contain_text("Verifica la sede")
    current(3)
    assert not stored(3)["links"]
    dialog.get_by_label("Confirmar 1",exact=True).uncheck()
    dialog.locator("[name=blocked]").check()
    advance(4)
    measure("Contraste")
    assert stored(3)["priority"]=="Excluido" and not stored(3)["whatsapp"]
    dialog.locator("[name=notes]").fill("En espera")
    page.once("dialog",lambda d:d.dismiss())
    button("Volver al anterior").click()
    current(4)
    button("Guardar y siguiente").click()
    expect(dialog).to_have_count(0)
    measure("Pendiente")
    expect(button("Pendientes")).to_have_attribute("aria-pressed","true")
    expect(rows).to_have_count(4)
    assert not stored(4)["reviewed"] and stored(4)["recentActivity"]=="UNKNOWN"
    button("Todos").click()
    page.reload()
    expect(rows).to_have_count(5)
    assert not page.locator("a[href^='mailto:'],a[href^='tel:'],a[href*='wa.me']").count()
    expect(row(2).locator('a[href="https://maps.app.goo.gl/cobre"]')).to_have_count(1)
    assert page.locator("table").evaluate("t=>t.scrollWidth<=t.parentElement.clientWidth")
    snapshot("10-canales")
    button(names[1]).click()
    expect(dialog.get_by_role("link",name="Instagram",exact=True)).to_have_attribute("href","https://instagram.com/bosque")
    page.keyboard.press("Escape")
    button(names[2]).click()
    expect(dialog).to_contain_text("ventas@cobre.example.test")
    expect(dialog).to_contain_text("Directorio de prueba")
    dialog.get_by_text("Contactos comerciales",exact=True).evaluate("e=>e.scrollIntoView({block:'start'})")
    snapshot("11-contactos")
    page.keyboard.press("Escape")
    # Nueva instancia del intérprete: relee todas las filas con el motor de producción.
    reloaded = subprocess.check_output([sys.executable, "-c",
        "import json,sys,businesses;from pathlib import Path;print(json.dumps(businesses.execute({'action':'list'},Path(sys.argv[1]))['rows']))",
        str(db)], cwd=engine)
    assert json.loads(reloaded)==api.execute({"action":"list"},db)["rows"]
    print("5 sedes, clasificación, duplicados, corrección, retroceso, conflicto, bloqueo y reinicio OK")


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    db = Path(tmp) / "synthetic.sqlite"
    seed(db)
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width":1366,"height":768}, locale="es-PE", timezone_id="America/Lima")
    ctx.grant_permissions(["clipboard-write"], origin=base)
    ctx.route("**/*", serve)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    page.set_default_timeout(6500)
    dialog = page.get_by_role("dialog")
    page.goto(base+"/login")
    button("Rellenar ambos campos").click()
    button("Iniciar sesión").click()
    page.wait_for_url(base+"/captacion")
    button("Oscuro").click()
    rows = page.locator("table:visible tbody tr")
    expect(rows).to_have_count(5)
    compare()
    if not before:
        check_flow()
    assert not errors, errors
    assert ctx.request.post(base+"/api/auth/logout").ok
    browser.close()
