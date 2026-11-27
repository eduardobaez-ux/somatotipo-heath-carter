# Etapa E2: XLSX, duplicados, proyectos y almacenamiento

Fecha: 2026-11-26 · Versión: 0.2.0

## Implementado
| Módulo | Archivo | Contenido |
|---|---|---|
| ZIP | `src/io/zip.js` | Lectura y escritura ZIP (deflate o sin compresión) con `CompressionStream` nativo; CRC-32; marca de tiempo fija para salidas reproducibles. Sin dependencias externas |
| XLSX | `src/io/xlsx.js` | Lectura de todas las hojas (cadenas compartidas, texto enriquecido, celdas con formato de fecha → ISO, sistema 1904) y escritura (texto en línea, números, encabezado en negrita y fijo, anchos) |
| Encabezados | `src/core/headers.js` | Alias en español e inglés (sin tildes ni mayúsculas) → claves de intercambio; columnas desconocidas, faltantes y repetidas |
| Duplicados | `src/core/duplicates.js` | `dup_exact`, `dup_same_key`, `dup_same_date`; contra datos guardados y dentro del archivo; solo marca para revisión |
| Una fila por atleta | `src/core/select.js` | Reglas `first`, `last`, `visit:N`; informe de empates, excluidos y atletas en varios grupos |
| Proyecto | `src/io/project.js` | `.somaproj` (JSON): medidas originales, marcas de revisión, ajustes (filtros, estilos, idiomas). Los componentes se recalculan al abrir. Importador unificado CSV/XLSX con el mismo validador que el formulario |
| Almacenamiento | `src/ui/storage.js` | IndexedDB con guardado diferido; migración automática desde el `localStorage` de la v0.1 |
| Interfaz | `index.html`, `src/ui/app.js` | Tarjeta de proyecto (guardar, abrir, nuevo, exportar datos CSV/XLSX); importación CSV/XLSX con hoja usada, columnas no reconocidas y tabla de problemas; exportación de problemas (CSV/XLSX) en el idioma de exportación; plantillas CSV y XLSX (con hoja «diccionario» bilingüe); filtro y marca de «revisado»; la somatocarta usa la regla de una evaluación por atleta al elegir «primera» o «última» |
| Documentación | `docs/diccionario_datos.md` | Columnas, unidades, rangos, derivadas, códigos de revisión y reglas de selección |

## Pruebas
`npm test`: **29/29** superadas (18 de E0–E1 y 11 nuevas):
- CRC-32 de referencia; ZIP de ida y vuelta (comprimido y sin comprimir).
- XLSX de ida y vuelta con tildes, `&`, `<`, comillas, booleanos y celdas vacías.
- **XLSX generado por LibreOffice** (`tests/fixtures/libreoffice_fixture.xlsx`): cadenas compartidas, fechas con formato, encabezados en español. Los sujetos 573 y B-188 del manual pasan por el importador normal y dan 1,6–5,4–3,2 y 3,0–2,1–4,8.
- CSV con `;` y coma decimal: 11 filas → 6 válidas, 5 con errores (no numérico, fecha, visita, rango, faltante), un duplicado con otro grupo, uno exacto y un seguimiento legítimo sin marca.
- La plantilla XLSX y la CSV producen el mismo registro.
- Clases de duplicado frente a datos guardados y dentro del lote.
- Una fila por atleta: primera, última, visita N, empates y varios grupos.
- Proyecto: conserva las medidas originales y no guarda los valores derivados; recalcula al abrir; rechaza formatos ajenos.
- Fechas: ISO, D/M/A, número de serie de Excel, fechas inexistentes y orden estadounidense rechazados.

En navegador (servidor local):
- Migración de los 7 registros de la v0.1 a IndexedDB; se elimina la clave antigua.
- Importación del XLSX de LibreOffice: hoja detectada y duplicado frente a un registro guardado de otro grupo.
- Exportación de problemas en inglés (CSV y XLSX, releído con el lector propio), exportación de datos XLSX (26 columnas).
- Marca «revisado», filtro «solo para revisión», guardar el proyecto y reabrirlo con la marca intacta.
- Somatocarta con «primera de cada atleta»: 4 evaluaciones, 1 empate y 1 atleta en dos grupos informados.

## Pendiente
- E3: tablas de comparación (descriptivos, SAM/SAV, matriz SAD, SANOVA/ANOVA) e investigación de la diferencia de F ≈ 0,04 frente a SOMATOTYPE.
- La regla de una evaluación por atleta se usará en E3/E4 para los contrastes; por ahora solo actúa en la somatocarta.
- git no está instalado.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
Abrir http://127.0.0.1:8765/ . Pruebas: `npm test` en `somatotipo-app/`.
