# Etapa E9: documentación, licencia, CI y demo

Fecha: 2026-11-26 · Versión: 0.9.0

## Entregado
| Archivo | Contenido |
|---|---|
| `README.md`, `README.en.md` | Descripción, funciones, uso local, formato de datos, enlaces a métodos y validación, pruebas y herramientas, privacidad, estructura, cita y licencia |
| `LICENSE` | MIT. El titular figura como «Eduardo Báez-San Martín and contributors»; editable |
| `CITATION.cff` | Cita del software v0.9.0 y referencias a Carter (2002) y Heath y Carter (1967) |
| `docs/metodos.md` | Ecuaciones, precisión y redondeo, somatocarta, precedencia de categorías, distancias, SANOVA y gl, χ² y Monte Carlo, círculos y denominadores, seguimiento, validación, exportaciones. Las referencias se marcan como verificadas o pendientes de verificar (†) |
| `docs/informe_validacion.md` | Fuente, esperado, obtenido y tolerancia de cada prueba, por tipo: manual (M), a mano (H), R (R) o SOMATOTYPE (S) |
| `docs/diccionario_datos.md` | Columnas, unidades, rangos, derivadas y códigos de revisión (E2) |
| `templates/` | Plantilla CSV y XLSX (con hoja «diccionario») regeneradas por `tools/make_templates.mjs` y probadas con el importador |
| `.github/workflows/test.yml` | Pruebas en Node 20, 22 y 24; construcción de la demo con verificación de que no incluye `private/` ni `tests/`; regeneración de las referencias de R y comparación numérica (`tools/compare_json.mjs`) |
| `.github/workflows/pages.yml` | Publicación en GitHub Pages **solo por ejecución manual** (`workflow_dispatch`), después de las pruebas. La publicación queda pendiente de una instrucción posterior |
| `tools/build_site.mjs` | Arma la demo estática desde una lista de archivos permitidos; se niega a copiar `private/`, `tests/`, `tools/`, `.soma` y `.somaproj` |

## Verificación
- `npm test`: **55/55**.
- **R:** las referencias regeneradas coinciden con las versionadas.
- **Workflows:** YAML válido.
- **Demo construida:**
  - 52 archivos;
  - sin rutas locales, sin nombres reales ni datos de `private/`;
  - probada en el navegador desde un estado vacío (ejemplo sintético, todas las pestañas, exportación de figura y plantillas), sin errores de consola.

## No hecho
- **Repositorio:** git no está instalado, así que no hay commits. Tampoco se probó la ejecución de las Actions en GitHub: el YAML es válido y los pasos se ejecutaron localmente.
- **Publicación en Pages:** pendiente de una instrucción posterior.
- **Pruebas de navegador automatizadas** (por ejemplo, Playwright): no se agregaron porque requieren descargar navegadores. El flujo en navegador se verificó manualmente en cada etapa.
