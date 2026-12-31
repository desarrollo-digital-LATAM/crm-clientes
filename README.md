# CRM Clientes · Captación local para Windows

Cada persona usa su propia computadora. **Negocios locales** empieza vacío. Los negocios y revisiones se conservan en ese equipo. El resto del CRM abre con datos ficticios para pruebas. No hay sincronización entre equipos.

## Primera vez

1. Usa Windows 10 u 11 x64, conexión a Internet y una carpeta privada con varios GB libres. Instala [Node.js 24 LTS x64 con npm](https://nodejs.org/en/download) y [Python 3.12 x64](https://www.python.org/downloads/windows/) con **Add python.exe to PATH**. Cierra y vuelve a abrir la consola si estaba abierta.
2. Si recibiste el ZIP, elige **Extraer todo**. Usa una ruta local corta, por ejemplo `C:\CRM\CRM-Clientes`. No lo ejecutes desde dentro del ZIP, en una unidad compartida ni en una carpeta sincronizada. También funciona en un clon de Git que incluya esta versión. No copies `.env`, claves ni `.crm-local` de otra persona.
3. Haz doble clic en **Iniciar CRM.bat** y espera. Se descarga y verifica PostgreSQL portátil, se instalan dependencias y se prepara la base. Puede tardar varios minutos. No necesitas instalar PostgreSQL, Docker ni Git si usas el ZIP.
4. En el navegador, pulsa **Rellenar ambos campos → Iniciar sesión**. En [Captación de clientes → Negocios locales](http://127.0.0.1:45430/captacion) elige rubro, distrito y cantidad y pulsa **Buscar negocios**. Cada búsqueda añade sedes nuevas si las hay. También puedes usar **Añadir negocio**.
5. Al terminar, haz doble clic en **Detener CRM.bat**. Cerrar el navegador deja los servicios activos. El próximo día vuelve a usar **Iniciar CRM.bat**.

Para usar la terminal, desde esta carpeta ejecuta `npm run dev` y abre el enlace de Captación. Comprueba los cuatro servicios con `npm run dev:status` y detén todo con `npm run dev:stop`. En PowerShell puedes escribir `npm.cmd` en lugar de `npm`.

## Si algo falla

- **Falta un requisito:** comprueba `node -v`, `npm.cmd -v` y `python.exe --version` en una consola nueva. Si Python abre la tienda, revisa la instalación y el orden de PATH.
- **Windows bloquea los scripts:** los comandos de inicio, estado y cierre usan `RemoteSigned` solo en sus procesos de PowerShell. Los scripts sin firma marcados como descargados de Internet pueden seguir bloqueados. Comprueba el origen del código y usa un clon de confianza para desarrollo. Si el aviso persiste, ejecuta `powershell.exe -NoProfile -Command "Get-ExecutionPolicy -List"` y consulta con soporte si hay directivas de la organización. Mantén activas las protecciones de Windows.
- **Falla la descarga o preparación:** verifica Internet, espacio libre y permisos en la carpeta. Si falta una DLL de Windows, comprueba el [runtime de Visual C++ x64 de Microsoft](https://learn.microsoft.com/es-es/cpp/windows/latest-supported-vc-redist). Si hubo una interrupción, usa **Detener CRM.bat** y vuelve a iniciar. Los diagnósticos privados están en `.crm-local`. No compartas su contenido.
- **Puerto ocupado:** una sola copia activa por PC. Detén la anterior desde su carpeta. Se usan `127.0.0.1` y los puertos 45430, 45431, 45432 y 45438.

## Guardar el trabajo y actualizar

Los negocios están en `.crm-local\negocios.sqlite`. Una vez al día, al iniciar desde cero o detener, si ya existe la base se crea `negocios-AAAA-MM-DD.sqlite` en la misma carpeta. Conserva además una copia de `negocios.sqlite` con el CRM detenido en un medio privado independiente. No envíes tu carpeta de trabajo: comparte únicamente el ZIP limpio o el código de Git.

Para actualizar, detén el CRM, guarda una copia de seguridad y actualiza el código **en la misma carpeta** (`git pull --ff-only` en un clon o reemplaza solo los archivos del programa con el ZIP nuevo). Conserva `.crm-local` y vuelve a iniciar. No uses `reset` para actualizar. El inicio rápido permite a quien use este PC entrar como administrador local; no expongas estos puertos a Internet.

[Detalles técnicos, pruebas y fuentes](docs/radar/ENTORNO_WINDOWS.md)
