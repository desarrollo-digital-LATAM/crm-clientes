"""Run only from crm-local.ps1 qa, against fresh synthetic fixtures."""
import re
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

base = 'http://127.0.0.1:45430'
if not __debug__:
    raise RuntimeError('QA requiere las aserciones de Python activas.')
shots = Path('.crm-local/capturas-qa')
shots.mkdir(exist_ok=True)
email, password = sys.stdin.read().splitlines()
errors = []


def visit(path, text):
    page.goto(base + '/' + path)
    page.locator('main').get_by_text(re.compile(text)).first.wait_for(state='attached')
    page.wait_for_load_state('networkidle')
    title = {'dashboard':'Inicio','leads':'Prospectos','recordatorios':'Recordatorios','clientes':'Clientes'}
    if path in title:
        assert page.title() == title[path] + ' | CRM Clientes'
    print(path.split('/')[0], page.title())


def capture(name, full=False):
    assert password not in page.locator('body').inner_text()
    page.screenshot(path=str(shots / (name + '.png')), full_page=full, animations='disabled')


def button(name):
    return page.get_by_role('button', name=name, exact=True).first


def size(w, h):
    page.set_viewport_size({'width': w, 'height': h})


def layout(w, h):
    size(w, h)
    rows = page.locator('article:visible' if w == 390 else 'tbody tr:visible')
    rows.first.wait_for()
    metrics = rows.evaluate_all("""rows => {
      const boxes = rows.map(r => r.getBoundingClientRect());
      const wrap = rows[0].closest('table')?.parentElement || rows[0].parentElement;
      const visible = boxes.filter(b => b.top >= 0 && b.bottom <= innerHeight);
      return {y:boxes[0].top, width:wrap.clientWidth, overflow:wrap.scrollWidth-wrap.clientWidth,
        pageOverflow:document.documentElement.scrollWidth-innerWidth, rows:visible.length,
        actions:rows.slice(0,visible.length).every(r=>{
          const a=r.querySelector('button[aria-label^="Acciones"]').getBoundingClientRect();
          return a.width>0 && a.right<=innerWidth && a.bottom<=innerHeight;
        })};
    }""")
    print(w, metrics)
    assert metrics['actions'] and not metrics['overflow'] and not metrics['pageOverflow']
    if w == 1366:
        assert metrics['rows'] >= 8


def dialogs():
    trigger = button('Nuevo prospecto')
    trigger.click()
    dialog = page.get_by_role('dialog')
    dialog.wait_for()
    assert page.locator('dialog input[name=name]:focus').count()
    assert button('Crear prospecto').evaluate('b=>b.getBoundingClientRect().bottom<=innerHeight')
    capture('06-formulario')
    for index,key in enumerate(['Tab'] * 22 + ['Shift+Tab'] * 22):
        page.keyboard.press(key)
        assert dialog.evaluate('d => d.contains(document.activeElement)'), (index,key,page.evaluate('document.activeElement.tagName'))
    page.keyboard.press('Escape')
    dialog.wait_for(state='hidden')
    assert trigger.evaluate('b => b === document.activeElement')
    trigger.click()
    dialog.locator('input[name=name]').fill('Conservar')
    page.once('dialog', lambda d: d.dismiss())
    page.keyboard.press('Escape')
    assert dialog.locator('input[name=name]').input_value() == 'Conservar'
    page.once('dialog', lambda d: d.accept())
    button('Cancelar').click()
    dialog.wait_for(state='hidden')
    print('Foco, ciclo, Escape y descarte OK')


def review():
    visit('dashboard', r'\b120\b')
    capture('01-inicio')
    visit('leads', 'Nora Bruma')
    for w, h, name in [(1366,768,'02-prospectos'),(1920,1080,'03-escritorio'),
                       (1440,900,None),(1280,720,None),(390,844,'04-movil')]:
        layout(w,h)
        if name:
            capture(name)
    trigger = button('Acciones de Nora Bruma')
    trigger.click()
    page.get_by_role('menuitem',name='Editar').click()
    page.locator('dialog input:focus').wait_for()
    page.keyboard.press('Escape')
    page.locator('dialog').wait_for(state='hidden')
    assert trigger.evaluate('b=>b===document.activeElement')
    size(1366,768)
    page.evaluate('scrollTo(0,0)')
    button('Oscuro').click()
    page.locator('html.dark').wait_for()
    capture('05-oscuro')
    button('Claro').click()
    dialogs()
    button('Página siguiente').click()
    page.get_by_text(re.compile('Página 2 de')).wait_for()
    page.get_by_label('Buscar prospectos').fill('Nora Bruma')
    page.get_by_text('1 prospecto', exact=True).wait_for()
    button('Limpiar filtros').click()
    page.get_by_label('Filtrar por estado').select_option('WON')
    page.get_by_text('20 prospectos', exact=True).wait_for()
    button('Limpiar filtros').click()
    button('Tablero').click()
    page.locator('main').get_by_text('Nora Bruma',exact=True).first.wait_for()
    button('Tabla').click()
    page.locator('tbody tr').first.wait_for()
    visit('recordatorios', 'Revisar ')
    assert 'Recordatorios' in page.locator('header').first.inner_text()
    capture('08-recordatorios')
    size(390,844)
    title = page.get_by_label('Título del recordatorio')
    assert title.bounding_box()['width'] > 240
    title.fill('Verificar hora de Lima')
    page.get_by_label('Fecha y hora (Lima)').fill('2032-02-29T23:59')
    with page.expect_response(lambda r:r.url==base+'/api/reminders' and r.request.method=='POST') as response:
        button('Nuevo').click()
    assert response.value.json()['dueAt'] == '2032-03-01T04:59:00.000Z'
    size(1366,768)
    visit('clientes','Del Valle|Cauce')
    capture('09-clientes')


def conversion():
    page.goto(base+'/contacto')
    page.wait_for_load_state('networkidle')
    capture('10-contacto',True)
    detail = 'Recomendación encontrada en Facebook'
    for key, value in dict(name='Mara Demo', company='Taller Aurora', email='mara@example.test',
                           sourceDetail=detail, estimatedBudget='2450', message='Solicito una página para el taller.').items():
        page.locator('#lead-'+key).fill(value)
    page.locator('#lead-serviceInterest').select_option('Desarrollo web')
    with page.expect_response(base+'/api/public/leads') as response:
        button('Enviar solicitud').click()
    lead = response.value.json()['id']
    page.get_by_text('Gracias por contactarnos').wait_for()
    visit('leads/'+lead,detail)
    url = base+'/api/leads/'+lead
    for wall, instant in [('2032-12-31T10:00','2032-12-31T15:00'),(None,'2032-12-31T15:00'),
                          ('2032-12-31T23:59','2033-01-01T04:59'),('2033-01-01T00:00','2033-01-01T05:00')]:
        button('Editar').click()
        field = page.locator('dialog input[type=datetime-local]')
        if wall:
            field.fill(wall)
        else:
            assert field.input_value() == '2032-12-31T10:00'
        with page.expect_response(lambda r:r.url==url and r.request.method=='PATCH') as saved:
            button('Guardar cambios').click()
        assert saved.value.json()['nextFollowUpAt'] == instant+':00.000Z'
        page.locator('dialog').wait_for(state='hidden')
        page.reload()
        page.get_by_text(detail).first.wait_for()
        if not wall:
            page.get_by_text(re.compile('10:00')).first.wait_for()
            page.wait_for_load_state('networkidle')
            capture('07-detalle',True)
    page.get_by_label('Cambiar estado').select_option('WON')
    button('Convertir en cliente').click()
    # Another transaction changes the state while the confirmation is open.
    assert page.request.patch(url, data={'status':'LOST'}).status == 200
    page.locator('dialog').get_by_role('button',name='Convertir en cliente').click()
    assert 'Ganado' in page.locator('dialog [role=alert]').inner_text()
    button('Cancelar').click()
    page.reload()
    page.get_by_text(detail).first.wait_for()
    assert page.get_by_label('Cambiar estado').input_value() == 'LOST'
    page.get_by_label('Cambiar estado').select_option('WON')
    button('Convertir en cliente').click()
    page.locator('dialog').get_by_role('button',name='Convertir en cliente').click()
    page.wait_for_url(base+'/clientes/*')
    client = page.request.get(base+'/api/clients/'+page.url.split('/')[-1]).json()
    assert client['sourceLeadId']==lead and client['company']=='Taller Aurora'
    assert client['email']=='mara@example.test'
    row = page.request.get(url).json()
    assert row['source']=='WEBSITE' and row['sourceDetail']==detail and row['status']=='WON'
    assert row['nextFollowUpAt']=='2033-01-01T05:00:00.000Z' and float(row['estimatedBudget'])==2450
    assert row['serviceInterest']=='Desarrollo web'
    print('Formulario, Lima, cliente y relación OK')


def extremes():
    name = 'Nombre '+ 'x'*90
    data = dict(name=name,company='y'*149,serviceInterest='z'*119,email='a'*60+'@example.test')
    assert page.request.post(base+'/api/leads',data=data).status == 201
    visit('leads',name)
    page.get_by_label('Buscar prospectos').fill('Nombre xxxxx')
    page.get_by_text('1 prospecto',exact=True).wait_for()
    for w,h in [(1366,768),(390,844)]:
        size(w,h)
        assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
        assert button('Acciones de '+name).bounding_box()['x'] < w-36
    size(1366,768)
    button('Nuevo prospecto').click()
    form = page.locator('dialog')
    for key,value in [('name','Alta Lima'),('email','alta@example.test'),('nextFollowUpAt','2032-02-29T10:00')]:
        form.locator(f'input[name={key}]').fill(value)
    with page.expect_response(base+'/api/leads') as response:
        button('Crear prospecto').click()
    assert response.value.json()['nextFollowUpAt']=='2032-02-29T15:00:00.000Z'
    form.wait_for(state='hidden')


with sync_playwright() as pl:
    browser = pl.chromium.launch(headless=True)
    ctx = browser.new_context(locale='es-PE',timezone_id='UTC',viewport={'width':1366,'height':768},
                              service_workers='block',color_scheme='light')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page = ctx.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror',lambda err:errors.append(type(err).__name__))
    page.goto(base+'/usuarios')
    page.wait_for_url(base+'/login')
    panel = page.get_by_role('complementary', name='Acceso de prueba')
    panel.wait_for()
    assert page.locator('main').evaluate("e => getComputedStyle(e).colorScheme") == 'dark'
    assert panel.bounding_box()['x'] > page.locator('form').bounding_box()['x']
    size(390,844)
    assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
    assert panel.bounding_box()['y'] > page.locator('form').bounding_box()['y']
    size(1366,768)
    # Intercept copy operations so QA never modifies the owner's clipboard.
    page.evaluate("() => { navigator.clipboard.writeText = async value => { window.copied = value } }")
    for label,expected in [('correo electrónico', email), ('contraseña', password)]:
        button('Copiar '+label).click()
        assert page.evaluate('window.copied') == expected
    for headers in [{'Sec-Fetch-Site':'cross-site'}, {'X-Forwarded-Host':'example.test'}]:
        response = page.request.get(base+'/login',headers=headers)
        assert password not in response.text()
    button('Rellenar ambos campos').click()
    assert page.locator('input[type=email]').input_value() == email
    assert page.locator('#login-password').input_value() == password
    page.locator('button[type=submit]').click()
    page.wait_for_url(base+'/dashboard')
    review()
    conversion()
    extremes()
    button('Cerrar sesión').click()
    page.wait_for_url(base+'/login')
    page.goto(base+'/leads')
    page.wait_for_url(base+'/login')
    assert not errors, errors
    browser.close()
