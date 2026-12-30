# Desarrollo local del CRM en Windows

Usar PowerShell sin privilegios de administrador, Git, Node.js 24 con npm, `curl.exe` y `tar.exe`. Trabajar en la raíz del proyecto en `dev`, sin archivos `.env` activos ni variables de conexión heredadas. También se admite `feature/radar-comercial`.

```powershell
npm run dev
npm run dev:status
```

El primer arranque instala dependencias de los lockfiles, verifica el ZIP de PostgreSQL portátil de EDB por SHA-256, crea un clúster independiente y aplica las migraciones locales. Requiere conexión para las descargas. Los siguientes arranques conservan los datos y recompilan con los servicios detenidos.

Abrir `http://127.0.0.1:45430/login`. El panel «Acceso de prueba» permite copiar cada dato o rellenar el formulario. Cualquier persona con acceso al navegador de este equipo podrá entrar como administrador de ejemplo. No compartir pantalla con la clave visible, publicar el puerto, compartir `.crm-local` ni introducir datos personales. El acceso generado en `.crm-local\acceso.txt` solo se suministra al proceso del frontend local al arrancar. El backend usa 45431 y PostgreSQL 45432. Solo se escucha en loopback.

El comando vuelve a la consola y deja los servicios en segundo plano. `npm run dev:stop` los detiene. Para recompilar tras editar código usa `npm run dev:clean`: reinicia los servicios identificados y conserva los registros. El comando de desarrollo anterior queda como `npm run dev:watch`; requiere configuración manual, no prepara la base aislada ni recibe las credenciales de prueba.

Con los servicios activos:

- `.\scripts\crm-local.ps1 verify`: comprueba tipos, lint, Prisma, pruebas y un recorrido HTTP que añade datos sintéticos.
- `.\scripts\crm-local.ps1 recovery`: con las sesiones cerradas, prueba un respaldo local en una base temporal nueva y compara contenido y relaciones.
- `.\scripts\crm-local.ps1 reset`: **sustituye todos los registros de la base de desarrollo** por los ejemplos originales. Solo para una copia desechable sin información que conservar.

Cerrar sesión y ejecutar `.\scripts\crm-local.ps1 stop` antes de cambiar de rama. Si un puerto o el propietario del proceso no coinciden, revisar los archivos de registro privados; no cerrar procesos ajenos ni forzar la identificación. No invocar los módulos internos directamente.

## Regresión aislada

Con el clúster ya inicializado y los tres servicios detenidos, ejecutar `.\scripts\crm-local.ps1 qa`. Requiere `python` con Playwright para Python y Chromium ya disponibles (probado con Python 3.12 y Playwright 1.66). No usar el CRM en paralelo.

Cada pasada crea una base vacía con nombre aleatorio, aplica las migraciones y carga los ejemplos allí. Ejecuta el navegador y los servidores en UTC, mide la lista antes de las escrituras, prueba los flujos HTTP y restaura una copia en una segunda base. Comprueba también compilación, tipos, lint, Prisma y Jest. Al salir elimina las bases temporales propias y detiene los servicios. La base de revisión se conserva. La evidencia de navegador en `.crm-local/capturas-qa/` se reemplaza en cada pasada; los respaldos y registros privados se conservan en `.crm-local/`.
