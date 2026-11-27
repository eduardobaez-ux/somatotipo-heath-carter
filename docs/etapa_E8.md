# Etapa E8: auditoría de la base real y validación del programa

Fecha: 2026-11-26 · Versión: 0.8.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Auditoría reproducible | `tools/audit.mjs` (`npm run audit -- <ruta>`) | Acepta una carpeta o un archivo `.soma`/`.txt`. Lee los originales sin modificarlos y registra su SHA-256. Cuenta filas leídas, rechazadas, utilizables y pendientes de revisión con motivos y totales reconciliados. Valida las 10 medidas con el mismo validador de la app. Revisa fechas, etiquetas de país, deporte y posición, y sexo. Clasifica duplicados exactos, misma evaluación con otra etiqueta, conflictos, copias con fecha cambiada y seguimientos legítimos. Calcula la concordancia por componente y por evaluación (n comparable, concordancia a 1 decimal, tolerancia ±0,05, error máximo, discrepancias y causa probable). Escribe `report.json` y `report.md` (agregados) y `discrepancies.csv`, `records_all_rows.csv`, `records_unique.csv` (locales, con seudónimo HMAC-SHA256 y sal local) |
| Verificación del lector | `tools/audit.mjs` | Compara el `.soma` con la exportación `.txt` del programa campo a campo |
| Nueva clase de duplicado | `src/core/duplicates.js` (`dup_same_measures`) | Mismo atleta, 10 medidas idénticas y otra fecha: sospecha de copia, va a revisión. Se encontró en la base real (24 casos) |
| Pruebas sin datos privados | `tests/unit/audit.test.js` | Documentos `.soma` sintéticos (nombres ficticios, con tildes) construidos en la prueba: lector, equivalencia con la exportación tabulada y la herramienta de auditoría completa, incluida la comprobación de que ningún archivo de salida contiene nombres |
| Informe público | `docs/auditoria_base_BJJ.md` | Solo agregados |

## Resultados principales
Detalle en `docs/auditoria_base_BJJ.md`.
- **Recuentos:** 105 filas = 4 rechazadas (sin fecha) + 101 utilizables. Hay 53 evaluaciones distintas de 53 atletas y ningún seguimiento real.
- **Copias:** 24 exactas entre documentos y 24 copias con fecha cambiada; el combinado fecha de nuevo los perfiles brasileños.
- **Concordancia con SOMATOTYPE (evaluaciones distintas):**
  - mesomorfia, ectomorfia, HWR y categoría: 53 de 53;
  - endomorfia: 31 de 53. Las 22 discrepancias se explican todas porque el valor guardado se calculó sin corrección por talla.
- **Navegador:** el importador marca las mismas 48 filas; Grupos, Categorías, somatocartas y la exportación para manuscrito funcionan con la base auditada.

## Pruebas
`npm test`: **55/55** superadas, todas con datos sintéticos.

## Pendiente
- Base de futbolistas: no está en el equipo. El procedimiento queda listo y la comprobación de 947/927 sigue pendiente.
- E9: README bilingüe, LICENSE, CITATION.cff, documentación de métodos, GitHub Actions y demo para Pages.
- git no está instalado.
