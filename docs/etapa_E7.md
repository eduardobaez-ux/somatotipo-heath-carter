# Etapa E7: tablas y figuras para manuscritos

Fecha: 2026-11-26 · Versión: 0.7.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Modelos de tabla | `src/export/tables.js` | Un modelo por tabla alimenta DOCX, XLSX y CSV: descriptiva, matriz SAD, SANOVA, ANOVA, pares, categorías n (%), χ², seguimiento, transición y solapamiento. Numeración «Tabla n.»/«Table n.», n, abreviaturas en la nota y decimales de la pestaña Grupos. Título y nota editables (se guardan en el proyecto). Fechas y números en el formato del idioma de exportación |
| DOCX | `src/io/docx.js` | WordprocessingML propio: títulos, párrafos y tablas de tres líneas (filete superior de 1,5 pt, inferior del encabezado de 0,75 pt, filete final de 1,5 pt), fila de encabezado repetida, rótulo en negrita con título en cursiva, nota al pie; orientación horizontal automática con más de 7 columnas |
| XLSX | `src/io/xlsx.js` | Estilos con nombre para celdas: título, encabezado con bordes, última fila con filete, fila en negrita, nota en cursiva |
| CSV | `src/export/tables.js` | Rótulo, encabezado, filas y nota de cada tabla; separador «;» en español (coma decimal) y «,» en inglés |
| Figura 2D vectorial | `src/export/svg2d.js` | SVG en puntos tipográficos con ancho físico en cm: los tamaños de letra son reales (8 pt por defecto). Misma geometría (contorno de Reuleaux, plano métrico), zonas, etiquetas, círculos e intersecciones con `clipPath`, símbolos, medias y leyenda que en pantalla |
| Raster con resolución | `src/io/raster.js` | Píxeles = cm / 2,54 × ppp. PNG con fragmento `pHYs` (píxeles por metro); TIFF RGB sin compresión con XResolution/YResolution en ppp y ResolutionUnit = pulgada. Transparencia compuesta sobre blanco |
| Figura 3D | `src/ui/chart3d.js` (`paint`, `renderExport`) | Exporta el encuadre actual (rotación y ampliación) en PNG o TIFF, con leyenda. Escala: 1 px de pantalla = 0,75 pt en el tamaño final, la misma convención que la 2D |
| Barras de categorías | `src/ui/app.js` (`barsSVG`) | SVG con ancho físico y leyenda, además de PNG o TIFF |
| Pestaña **Exportar** | `index.html`, `src/ui/app.js` | Ancho final en cm, 300 o 600 ppp con tamaño en píxeles anunciado; figuras por formato; tablas con inclusión, título y nota editables; DOCX, XLSX o CSV de las tablas elegidas |
| **Exportar para manuscrito** | `src/ui/app.js`, `src/export/methods.js` | ZIP con `tablas.docx`, `tablas.xlsx`, `tablas.csv`, figuras (2D en SVG, PNG y TIFF; 3D en PNG y TIFF; barras en SVG y PNG), `metodos.docx`, `metodos.txt` y `manifest.json`. El manifiesto registra versión, fecha, idioma, ecuaciones y reglas de precisión y clasificación, gl de la SANOVA, parámetros de Monte Carlo, filtros, regla por atleta (empates, multigrupo, excluidos), número de evaluaciones y una huella SHA-256 de las medidas (independiente del orden). Todo sale del mismo conjunto filtrado que se ve en pantalla |

## Pruebas
`npm test`: **53/53** superadas. Nuevas:
- Píxeles para 8,5 cm a 300 y 600 ppp: 1004 y 2008; 17 cm a 600 ppp: 4016.
- PNG construido desde cero: `pHYs` insertado tras `IHDR` y reemplazado sin duplicarse; ppp leídos de vuelta.
- TIFF: dimensiones, RGB sin compresión, 600 ppp, composición sobre blanco verificada píxel a píxel.
- DOCX: tabla, encabezado repetido, filetes de tres líneas (número exacto de bordes de 1,5 pt), escape XML y orientación.
- Modelos de tabla: orden, numeración, coma decimal en español y punto en inglés, decimales configurables, ediciones de título y nota, fila total en negrita en XLSX, CSV con rótulo y nota.
- Manifiesto: n, huella SHA-256 reproducible e independiente del orden, parámetros de Monte Carlo y nota de métodos.
- SVG: ancho físico, un marcador por punto, tres intersecciones por pares y leyenda, sin `NaN` ni `undefined`.

### Verificación con herramientas externas (archivos generados por el código de la app)
- **Pillow:** PNG 40 × 20 a 299,9994 ppp, el valor exacto representable con píxeles enteros por metro (11 811); TIFF 40 × 20 RGB a 600 ppp.
- **ElementTree (Python):** el SVG es XML válido, 8,5 cm × 9,81 cm.
- **LibreOffice:** abre el DOCX y lo convierte a PDF (revisión visual: tablas de tres líneas, fila total en negrita, rótulos «Tabla n.» y notas) y abre el XLSX (exportado a CSV).
- **LibreOffice:** renderiza el SVG (revisión visual: símbolos, círculos, intersecciones y leyenda).

### En navegador
- Figuras 2D, 3D y barras a 300 y 600 ppp: anchos 1004 y 2008 px, resolución leída de vuelta de 300,00 y 600,00 en PNG y TIFF.
- Paquete para manuscrito con 13 archivos, manifiesto completo y 41 evaluaciones usadas de 43, por la regla «primera evaluación por atleta».
- Revisión visual de la 2D y la 3D exportadas. Corregido: el texto del 3D era ilegible en tamaño final (≈ 3 pt); ahora es ≈ 9 pt.

## Limitaciones
- Las figuras raster de la 2D se obtienen rasterizando el SVG con el motor del navegador. Las fuentes dependen del sistema (Arial/Helvetica o equivalente).
- El PNG guarda 299,9994 ppp, por la definición del formato en píxeles por metro enteros. El TIFF guarda exactamente 300 o 600.
- No hay un cotejo con salidas de SOMATOTYPE para estas exportaciones: el programa clásico no genera estos formatos.

## Pendiente
- E8: auditoría reproducible de la base real con informe agregado.
- E9: README bilingüe, LICENSE, CITATION.cff, GitHub Actions y demo para Pages.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
