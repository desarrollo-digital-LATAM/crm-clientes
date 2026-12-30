# Skills de diseño · Fase 1A

**30/12/2026 · Alcance: este worktree.** OpenCode descubrió los cinco nombres y se comprobó la carga individual con la herramienta de skills. Las cinco devolvieron sus instrucciones y rutas locales. Dos conservan íntegra su guía original; tres son adaptaciones documentales de alcance reducido. La comprobación fue de lectura: sin ejecutar flujos de diseño, generar propuestas ni modificar la interfaz.

## Procedencia y compatibilidad

Cada enlace apunta al directorio de origen en la revisión consultada. Los identificadores son los que reconoce el agente.

| Skill y revisión de origen | Licencia | Estado local y uso futuro |
|---|---|---|
| [frontend-design](https://github.com/anthropics/skills/tree/719bc4d770751e89b8937629f83a2f87bcdef070/skills/frontend-design) · `719bc4d770751e89b8937629f83a2f87bcdef070` | Apache-2.0 | Guía original cargada. Identidad, jerarquía, tipografía y revisión contra el encargo. Usar cuando haya autorización visual. |
| [taste-skill](https://github.com/Leonxlnx/taste-skill/tree/033b4aa63209158a6a8dd90c8a20bc2e782efbca/skills/taste-skill) 2.6 · `033b4aa63209158a6a8dd90c8a20bc2e782efbca` | MIT | Cargada como `design-taste-frontend`, nombre declarado por el autor. Adaptada a paneles e interacción. Se omitieron el hook `Stop` para Claude, la generación de diseños y los scripts de comprobación. |
| [impeccable](https://github.com/pbakaus/impeccable/tree/98b3a9d307d5e2477bac5fba66b557c8728bf3ad/.opencode/skills/impeccable) 4.13.22 · `98b3a9d307d5e2477bac5fba66b557c8728bf3ad` | Apache-2.0 + avisos | Perfil manual cargado. Auditoría, crítica, densidad, adaptación y pulido en modo *Operate*. Sin permisos para Bash, lanzador, `npx`, servidor de decisiones, telemetría o actualización. |
| [emil-design-eng](https://github.com/emilkowalski/skills/tree/3ee2f065beba5b627beba0217d79d17b9c2a8423/skills/emil-design-eng) · `3ee2f065beba5b627beba0217d79d17b9c2a8423` | MIT | Guía original y referencias cargadas. Valora frecuencia, finalidad y reducción del movimiento antes de añadir transiciones. Sin bibliotecas adicionales. |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/c5bf3c9af7498dd38ffc0cf74b3c244208d42ea6/.claude/skills/ui-ux-pro-max) · `c5bf3c9af7498dd38ffc0cf74b3c244208d42ea6` | MIT | Perfil manual cargado. Reglas de accesibilidad y consulta de cuatro CSV locales. Se excluyeron el buscador Python, la generación automática y los catálogos ajenos al alcance. |

## Procedimiento e inventario exacto

Se revisaron las guías, declaraciones de permisos, referencias seleccionadas y licencias en los repositorios originales. Se descargaron archivos individuales desde `raw.githubusercontent.com` fijando cada commit. Se examinaron menciones a comandos, red, instalaciones y hooks antes de copiar. No se ejecutaron scripts de los autores ni se instalaron repositorios completos, plugins o herramientas globales.

Instalación manual según el [descubrimiento local de OpenCode](https://opencode.ai/docs/skills/): bajo `.agents/skills/`, una carpeta por identificador y un `SKILL.md` con `name` y `description`. Las licencias proceden de la raíz de cada repositorio salvo `frontend-design`, que usa su propio `LICENSE.txt`. `NOTICE.md` también procede de la raíz. Se conservaron los avisos originales. **33 archivos locales** (426 509 bytes):

| Directorio bajo `.agents/skills/` | Archivos en el directorio | Archivos en subdirectorios |
|---|---|---|
| `frontend-design/` | `SKILL.md`, `LICENSE.txt` | — |
| `design-taste-frontend/` | `SKILL.md`, `LICENSE` | `references/`: `craft.md`, `interactions.md`, `layouts.md`, `perf.md`, `system.md` |
| `impeccable/` | `SKILL.md`, `LICENSE`, `NOTICE.md` | `reference/`: `adapt.md`, `audit.md`, `critique-rubric.md`, `critique.md`, `harden.md`, `layout.md`, `mode-operate.md`, `polish.md`, `typeset.md` |
| `emil-design-eng/` | `SKILL.md`, `LICENSE`, `RECIPES.md`, `TECHNIQUES.md` | — |
| `ui-ux-pro-max/` | `SKILL.md`, `LICENSE` | `data/`: `charts.csv`, `colors.csv`, `typography.csv`, `ux-guidelines.csv`; `references/`: `pro-rules.md`, `quick-reference.md` |

Comparación por hash contra los archivos descargados: 30 idénticos. Difieren únicamente los tres `SKILL.md` marcados como adaptaciones con fecha. Estas versiones seleccionan instrucciones de consulta, enumeran las referencias disponibles y excluyen automatizaciones. Los comandos y enlaces presentes en las referencias se conservan como texto. No habilitan herramientas.

## Operación y límites

- Usar por nombre y objetivo concreto, respetando las decisiones aprobadas del proyecto. Ejemplo de comprobación sin diseño: pedir al agente que cargue `impeccable` y confirme la presencia de `reference/audit.md` sin ejecutar comandos de la guía.
- `.agents/` ya estaba ignorado. El conjunto solo está en esta copia; `skills-lock.json` y la configuración global permanecen intactos. Para trasladar las adaptaciones exactas a otro worktree autorizado, copiar únicamente las cinco carpetas anteriores tras comprobar que los destinos están libres. La descarga directa de los originales recuperaría también las instrucciones excluidas.
- Para actualizar, revisar otra vez origen, licencia, comandos y diferencias en una carpeta separada. Mantener atribución, licencia y avisos al distribuir. Ninguna guía concede permisos sobre el CRM, servicios de terceros o cuentas. Las automatizaciones excluidas requieren revisión y una decisión posterior.
