"""Prueba manual con fuentes públicas reales. Requiere el CRM local encendido."""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


base = "http://127.0.0.1:45430"
shots = Path("docs/radar/capturas-1c21/solicitudes")
shots.mkdir(exist_ok=True, parents=True)
if not __debug__ or sys.argv[1:] not in (["--live"], ["--offline"]):
    raise SystemExit("Indica --live para consultar los canales o --offline para probar sin motor.")


def button(name):
    return page.get_by_role("button", name=name, exact=True)


def capture(name):
    assert page.url == base + "/captacion"
    assert page.locator("main").evaluate("e => e.scrollWidth <= e.clientWidth")
    assert page.locator("table:visible").evaluate("e => e.scrollWidth <= e.parentNode.clientWidth")
    page.screenshot(path=str(shots / f"{name}.png"))


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(locale="es-PE", timezone_id="America/Lima", color_scheme="light",
                              viewport={"width": 1366, "height": 768})
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") else r.abort())
    errors, channels = [], []
    page = ctx.new_page()
    page.on("pageerror", lambda err: errors.append(err))
    page.on("request", lambda req: channels.append(req.headers.get("x-canal")) if req.url == base + "/motor-local" else None)
    headers = {"Origin": base, "X-Canal": "estado"}
    assert ctx.request.post(base + "/motor-local", headers=headers).status == 401
    page.goto(base + "/captacion")
    page.wait_for_url(base + "/login")
    assert page.locator("main").evaluate("el => getComputedStyle(el).colorScheme") == "dark"
    button("Rellenar ambos campos").click()
    button("Iniciar sesión").click()
    page.wait_for_url(base + "/captacion")
    assert ctx.request.post(base + "/motor-local", headers={**headers, "Origin": "https://example.test"}).status == 403
    assert ctx.request.post(base + "/motor-local", headers={**headers, "X-Canal": "no-autorizado"}).status == 403
    button("Oscuro").click()
    page.locator("html.dark").wait_for(state="attached")
    button("Solicitudes").click()
    channels = [c for c in channels if c != "negocios"]
    if "--offline" in sys.argv:
        page.get_by_text("Error de conexión", exact=True).wait_for()
        assert button("Buscar clientes").is_disabled()
        print("Fallo aislado del motor: OK")
    else:
        page.get_by_text("En espera", exact=True).wait_for()
        assert channels == ["estado"]
        assert ctx.request.get("http://127.0.0.1:45438/estado").status == 404
        assert ctx.request.post("http://127.0.0.1:45438/general").status == 403
        capture("01-oscuro")
        with page.expect_request(lambda r: r.headers.get("x-canal") == "general"):
            button("Buscar clientes").click()
        button("Detener").click()
        page.get_by_text("Detenida", exact=True).wait_for()
        assert channels == ["estado", "general"]
        page.get_by_text("Sin oportunidades para mostrar", exact=False).wait_for()
        button("Buscar clientes").click()
        page.get_by_text("Finalizada", exact=True).wait_for(timeout=65000)
        assert channels[2:] == ["general", "desarrollo", "diseno", "privada"]
        assert page.get_by_text("Operativa", exact=True).count() == 2
        counts = list(map(int, page.locator("dl dd").all_text_contents()))
        print("Fuentes, publicaciones, únicas, duplicados, descartados, pendientes, verificadas:", counts)
        assert counts[0] == 2 and counts[1] > 0 and counts[1] == sum(counts[3:]) and counts[-1] == 0
        assert page.locator("table:visible tbody tr").count() == counts[-2]
        capture("02-resultados")
        page.locator("summary").click()
        page.locator("summary").scroll_into_view_if_needed()
        assert page.locator("details li").count() > 4
        capture("03-actividad")
        if counts[-2]:
            button("Pendiente").first.click()
            page.get_by_role("dialog").wait_for()
            page.keyboard.press("Escape")
            page.get_by_role("dialog").wait_for(state="hidden")
        page.locator("summary").click()
        button("Claro").click()
        page.wait_for_function("document.documentElement.style.colorScheme === 'light' && !document.documentElement.classList.contains('dark')")
        capture("04-claro")
        for _ in range(counts[-2]):
            button("Pendiente").first.click()
            button("Descartar").click()
        page.get_by_text("Sin oportunidades para mostrar", exact=False).wait_for()
        assert page.locator("table:visible tbody tr").count() == 0
        assert int(page.locator("dl dd").nth(4).inner_text()) == counts[4] + counts[-2]
    for route, selector in (("leads", "tbody tr"), ("clientes", "tbody tr"), ("recordatorios", "main h1")):
        page.locator(f"aside:visible a[href='/{route}']").click()
        page.wait_for_url(base + "/" + route)
        page.locator(selector).first.wait_for()
    assert not errors, len(errors)
    assert ctx.request.post(base + "/api/auth/logout").ok
    assert ctx.request.post(base + "/motor-local", headers=headers).status == 401
    print("Sesión, navegación y permisos: OK")
    browser.close()
