"""Playwright: --live importa el piloto real, --check solo lee, --test usa SQLite descartable."""
from pathlib import Path
import json
import sys
import tempfile
import time
from urllib.parse import unquote
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "experiments/radar-mvp"))
import businesses
from test_businesses import SOURCE

base = "http://127.0.0.1:45430"
shots = Path("docs/radar/capturas-1c2")
shots.mkdir(exist_ok=True, parents=True)
if not __debug__ or sys.argv[1:] not in (["--test"], ["--live"], ["--check"]):
    raise SystemExit("Indica --test, --live o --check.")
mode = sys.argv[1]


def button(name):
    return page.get_by_role("button", name=name, exact=True)


def intercept(route):
    req = route.request
    if not req.url.startswith(base + "/"):
        return route.abort()
    if req.url == base + "/motor-local" and mode == "--test" and req.headers.get("x-canal") not in ("estado", "negocios"):
        return route.abort()
    if req.url == base + "/motor-local" and req.headers.get("x-canal") == "negocios":
        data = req.post_data_json
        actions.append(data["action"])
        if mode == "--test":
            try:
                result = businesses.execute(data, path=Path(folder) / "temporary.sqlite")
            except businesses.Invalid as err:
                result = {"error":str(err)}
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(result))
    route.continue_()


def login():
    page.goto(base + "/login")
    assert page.locator("main").evaluate("el=>getComputedStyle(el).colorScheme") == "dark"
    button("Rellenar ambos campos").click()
    button("Iniciar sesión").click()
    page.wait_for_url(base + "/captacion")
    expect(button("Negocios locales")).to_have_attribute("aria-pressed", "true")
    expect(button("Buscar negocios")).to_be_enabled(timeout=10000)


def run_search():
    start = time.monotonic()
    button("Buscar negocios").click()
    expect(button("Buscar negocios")).to_be_enabled(timeout=70000)
    if page.locator("main [role=alert]").count():
        raise RuntimeError(page.locator("main [role=alert]").first.inner_text())
    print("Búsqueda:", round(time.monotonic()-start, 2), page.locator("main [role=status]").first.inner_text())


def saved():
    button("Deshacer").wait_for()
    expect(first.get_by_role("button", name="Revisado")).to_be_enabled()


def capture(width, height, name):
    page.set_viewport_size({"width":width, "height":height})
    dims = page.locator("table:visible").evaluate("""table => ({
      overflow: document.documentElement.scrollWidth-innerWidth,
      table: table.scrollWidth-table.parentElement.clientWidth,
      full: [...table.tBodies[0].rows].filter(r=>r.getBoundingClientRect().bottom<=innerHeight).length,
      width:table.clientWidth, y:table.tBodies[0].rows[0].getBoundingClientRect().top
    })""")
    print(width, dims)
    assert dims["overflow"] <= 0 and dims["table"] <= 0
    page.screenshot(path=str(shots / f"{name}.png"))


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    if mode == "--test":
        businesses._registry = SOURCE
    browser = p.chromium.launch()
    context = browser.new_context(locale="es-PE", timezone_id="America/Lima", viewport={"width":1366,"height":768})
    context.route("**/*", intercept)
    page = context.new_page()
    page.set_default_timeout(7000)
    errors, actions = [], []
    page.on("pageerror", lambda error: errors.append(error))
    login()
    assert actions == ["list"], actions
    button("Oscuro").click()
    page.locator("html.dark").wait_for(state="attached")
    button("Redes sociales").click()
    page.get_by_text("Próxima fase.", exact=False).wait_for()
    button("Solicitudes").click()
    button("Buscar clientes").wait_for()
    button("Negocios locales").click()
    rows = page.locator("table:visible tbody tr")
    first = rows.first
    if mode != "--check":
        run_search()
    if mode == "--test":
        expect(rows).to_have_count(2)
        # Pausar la respuesta de prueba y confirmar que Detener no incorpora el lote.
        held = []
        page.route("**/motor-local", lambda route: held.append(route))
        with page.expect_request("**/motor-local"):
            button("Buscar negocios").click()
        button("Detener").click()
        expect(page.get_by_text("Búsqueda detenida", exact=True)).to_be_visible()
        held[0].abort()
        page.unroute("**/motor-local")
        assert actions.count("import") == 1
        def mark(name):
            first.get_by_role("button", name=name, exact=True).click()
            saved()
        for flag in ["Revisado", "Favorito", "No volver a contactar"]:
            mark(flag)
            expect(first.get_by_role("button", name=flag)).to_have_attribute("aria-pressed", "true")
            if flag == "No volver a contactar":
                button("Nuevos").click()
                expect(rows).to_have_count(1)
                button("Todos").click()
            mark(flag)
        mark("Descartar")
        button("Nuevos").click()
        expect(rows).to_have_count(1)
        button("Descartados").click()
        first.get_by_role("button", name="Recuperar").click()
        expect(rows).to_have_count(0)
        button("Todos").click()
        mark("Favorito")
        button("Deshacer").click()
        expect(first.get_by_role("button", name="Favorito")).to_have_attribute("aria-pressed", "false")
        for state in ("WEBSITE_NOT_FOUND","UNKNOWN","WEBSITE_NEEDS_IMPROVEMENT","HAS_WEBSITE"):
            first.locator("select").select_option(state)
            expect(first.locator("select")).to_have_value(state)
        first.locator("td button").first.click()
        dialog = page.get_by_role("dialog")
        for url in ("https://example.test/antigua","https://example.test/nueva"):
            dialog.locator("[name=website]").fill(url)
            dialog.locator("[name=notes]").fill("Revisión sintética")
            dialog.locator("[name=evidence]").fill("Prueba local")
            button("Guardar cambios").click()
            expect(dialog).to_have_count(0)
            first.locator("td button").first.click()
        page.keyboard.press("Escape")
        run_search()
        expect(rows).to_have_count(2)
        expect(first.locator("select")).to_have_value("HAS_WEBSITE")
        page.get_by_label("Situación de página web", exact=True).select_option("hide")
        expect(rows).to_have_count(1)
        page.get_by_label("Situación de página web", exact=True).select_option("")
        page.locator("aside:visible a[href='/dashboard']").click()
        page.wait_for_url(base+"/dashboard")
        page.locator("aside:visible a[href='/captacion']").click()
        page.wait_for_url(base+"/captacion")
        expect(page.locator("a[href='https://example.test/nueva']")).to_have_count(1)
        page.reload()
        expect(rows).to_have_count(2)
        expect(page.locator("a[href='https://example.test/nueva']")).to_have_count(1)
        button("Añadir negocio manualmente").click()
        dialog.locator("[name=name]").fill("Prueba aislada")
        button("Guardar negocio").click()
        expect(rows).to_have_count(3)
        assert context.request.post(base+"/api/auth/logout").ok
        login()
        expect(rows).to_have_count(3)
        page.locator("a[href='https://example.test/nueva']").locator("xpath=ancestor::tr").locator("button").first.click()
        expect(dialog.locator("[name=notes]")).to_have_value("Revisión sintética")
        expect(dialog.locator("[name=evidence]")).to_have_value("Prueba local")
        page.keyboard.press("Escape")
        button("Limpiar filtros").click()
        page.get_by_label("Texto adicional").fill("ninguna coincidencia")
        run_search()
        expect(rows).to_have_count(0)
        print("Revisión, recuperación, duplicados, corrección, alta, sesión y vacío OK")
    else:
        expect(rows).to_have_count(5)
        print("Nombres:", rows.locator("td:first-child button").all_inner_texts())
        if mode == "--live":
            run_search()
            expect(rows).to_have_count(5)
            assert "5 ya guardados" in page.locator("main [role=status]").first.inner_text()
            button("Limpiar filtros").click()
        for row in rows.all():
            assert row.locator("a").count() >= 3
        capture(1366,768,"01-oscuro")
        first.locator("button").first.click()
        dialog = page.get_by_role("dialog")
        expect(dialog.get_by_role("link",name="Buscar",exact=False)).to_have_count(7)
        page.screenshot(path=str(shots / "02-panel.png"))
        link = dialog.get_by_role("link",name="Buscar en Google Maps")
        assert "Los Olivos" in unquote(link.get_attribute("href"))
        with page.expect_popup() as popup:
            link.click()
        popup.value.close()
        page.keyboard.press("Escape")
        capture(1920,1080,"03-escritorio")
        button("Claro").click()
        page.wait_for_function("document.documentElement.style.colorScheme==='light'")
        capture(1366,768,"04-claro")
        capture(688,900,"05-compacto")
    assert context.request.post(base+"/api/auth/logout").ok
    assert not errors, errors
    browser.close()
