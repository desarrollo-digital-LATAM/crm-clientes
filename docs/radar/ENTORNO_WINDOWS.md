# Desarrollo local del CRM en Windows

Usar Windows x64 y PowerShell sin privilegios de administrador, Node.js 24 x64 con npm, Python 3.11 o superior (probado en 3.12), `curl.exe` y `tar.exe`. Trabajar en la raíz del ZIP extraído o de un clon con Git en `dev`, `main` o `feature/radar-comercial` que incluya estos scripts. Usar una consola sin archivos `.env` activos ni variables de conexión heredadas.

```powershell
npm run dev
npm run dev:status
```

El primer arranque instala dependencias de los lockfiles, verifica el ZIP de PostgreSQL portátil de EDB por SHA-256, crea un clúster independiente y aplica las migraciones locales. Requiere conexión para las descargas. Los siguientes arranques conservan los datos y recompilan con los servicios detenidos. Si cambia el hash de un lockfile se reinstalan las dependencias de ese servicio antes de compilar.

Abrir `http://127.0.0.1:45430/login`. El panel «Acceso de prueba» permite copiar cada dato o rellenar el formulario. Cualquier persona con acceso al navegador de este equipo podrá entrar como administrador de ejemplo. No compartir pantalla con la clave visible, publicar el puerto, compartir `.crm-local` ni introducir datos personales. El acceso generado en `.crm-local\acceso.txt` solo se suministra al proceso del frontend local al arrancar. El backend usa 45431 y PostgreSQL 45432. Solo se escucha en loopback.

El comando vuelve a la consola y deja los servicios en segundo plano. `npm run dev:stop` los detiene. Para recompilar tras editar código usa `npm run dev:clean`: reinicia los servicios identificados y conserva los registros. El comando de desarrollo anterior queda como `npm run dev:watch`; requiere configuración manual, no prepara la base aislada ni recibe las credenciales de prueba.

Con los servicios activos:

- `.\scripts\crm-local.ps1 verify`: comprueba tipos, lint, Prisma, pruebas y un recorrido HTTP que añade datos sintéticos.
- `.\scripts\crm-local.ps1 recovery`: con las sesiones cerradas, prueba un respaldo local en una base temporal nueva y compara contenido y relaciones.
- `.\scripts\crm-local.ps1 reset`: **sustituye todos los registros de la base de desarrollo** por los ejemplos originales. Solo para una copia desechable sin información que conservar.

Cerrar sesión y ejecutar `.\scripts\crm-local.ps1 stop` antes de cambiar de rama. Si un puerto o el propietario del proceso no coinciden, revisar los archivos de registro privados; no cerrar procesos ajenos ni forzar la identificación. No invocar los módulos internos directamente.

## Captación de clientes · MVP

`npm run dev` también arranca el motor en `127.0.0.1:45438` con `python.exe`. Se consulta desde el CRM, con el usuario administrador local y la misma sesión. No expongas estos puertos. El motor usa una clave interna en `.crm-local` y no recibe las cookies del CRM. El inicio comprueba Python y `npm run dev:status` avisa si falta el motor aunque el resto siga funcionando.

**Negocios locales** consulta RENIPRESS al pulsar Buscar negocios. Cada instalación mantiene sus propios datos en `.crm-local\negocios.sqlite`. Las copias diarias locales usan la API de respaldo de SQLite y verifican integridad antes de publicar el archivo. Se conserva la primera copia del día, sin purga automática; no cubre PostgreSQL ni la pérdida del disco. Las revisiones de negocios persisten aunque las de Solicitudes sean temporales.

### Solicitudes

1. Entra en **Captación de clientes → Solicitudes**. Abrir la vista comprueba el estado local sin consultar fuentes externas.
2. Pulsa **Buscar clientes**. WordPress Jobs aporta tres canales RSS. La segunda fuente consulta convocatorias públicas de una organización privada mediante una colección de WordPress configurada en `experiments/radar-mvp/fuente.json`. El archivo es local y opcional; después de modificarlo reinicia con `npm run dev:clean`. No compartas el archivo ni las capturas.
3. Despliega **Actividad del analizador** para revisar cada canal. Los duplicados se cuentan por enlace, aparte de los descartes. **Detener** interrumpe la espera del navegador y evita la siguiente consulta; el servidor puede terminar la lectura pública ya enviada.
4. Al terminar, usa **Abrir** para contrastar el original y **Pendiente** para confirmar o descartar. La ubicación y el servicio iniciales son indicios; en convocatorias el texto se obtiene del enlace. No se verifican automáticamente contactos, vigencia, identidad ni duplicados publicados bajo otros enlaces. Las revisiones se pierden al salir, recargar o iniciar otra búsqueda. No se crean prospectos ni se envían mensajes.

Prueba opcional y explícita: `python -X utf8 scripts/local/radar-browser.py --live` requiere ambas fuentes configuradas, Playwright y Chromium. Consulta fuentes reales y guarda capturas locales en `docs/radar/capturas-1c1/`. La variante `--offline` comprueba el resto del CRM cuando el motor está caído. Ninguna forma parte del arranque.

## Regresión aislada

Con el clúster ya inicializado y los servicios detenidos, ejecutar `.\scripts\crm-local.ps1 qa`. Requiere `python` con Playwright para Python y Chromium ya disponibles (probado con Python 3.12 y Playwright 1.66). No usar el CRM en paralelo. Esta prueba no habilita el radar.

Cada pasada crea una base vacía con nombre aleatorio, aplica las migraciones y carga los ejemplos allí. Ejecuta el navegador y los servidores en UTC, mide la lista antes de las escrituras, prueba los flujos HTTP y restaura una copia en una segunda base. Comprueba también compilación, tipos, lint, Prisma y Jest. Al salir elimina las bases temporales propias y detiene los servicios. La base de revisión se conserva. La evidencia de navegador en `.crm-local/capturas-qa/` se reemplaza en cada pasada; los respaldos y registros privados se conservan en `.crm-local/`.
