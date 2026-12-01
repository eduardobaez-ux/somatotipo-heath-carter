# Somatotipo Heath–Carter

*English version: [README.en.md](README.en.md)*

Aplicación web de código abierto para **calcular, visualizar y comparar el somatotipo antropométrico Heath–Carter** en individuos y en muestras grandes. Está hecha con HTML, CSS y JavaScript sin dependencias. Todos los datos se procesan **localmente en el navegador**: nada se envía a un servidor.

**Demo en línea:** https://eduardobaez-ux.github.io/somatotipo-heath-carter/ (sin instalación; los datos se procesan en el navegador y no se envían a ningún servidor).

## Funciones
- **Ingreso de datos**
  - Formulario con unidades, validación y somatotipo calculado antes de guardar; «Guardar y agregar otro» conserva el grupo y la fecha.
  - Importación de la plantilla (medidas en bruto) y de la **salida de SOMATOTYPE** (`.xlsx`, `.csv`, `.txt` exportado o `.soma`; datos procesados con o sin medidas), con vista previa, errores por fila y cribado de duplicados en cuatro clases (nunca elimina nada automáticamente).
  - Proyectos locales `.somaproj` que guardan medidas originales, filtros, estilos e idiomas. Almacenamiento en IndexedDB.
- **Cálculo**
  - Ecuaciones decimales de Carter (2002) en doble precisión, con banderas de revisión.
  - Clasificación en las 13 categorías con reglas documentadas.
- **Datos del proyecto:** fecha de nacimiento con edad decimal por visita; campos propios del proyecto (lista, texto o número, por atleta o por evaluación) con ejemplos para fútbol y BJJ; filtros combinados, agrupación por campo y tabla cruzada; plantilla maestra de Excel configurable con diccionario y listas desplegables.
- **Somatocartas**
  - Estadísticos opcionales: somatotipo medio junto a cada media y SAM en la leyenda; SANOVA y χ² en un texto de leyenda aparte, listo para copiar.
  - 2D (triángulo de Reuleaux, plano métrico, límites exactos de las 13 zonas) y 3D (igual escala, rotación, ampliación y selección).
  - Filtros comunes a ambas vistas y rendimiento comprobado con 50 000 evaluaciones.
- **Estilo por grupo:** seis símbolos, relleno sólido o vacío, colores de relleno y contorno, tamaño, trazo, marcador de medias y vista previa en escala de grises.
- **Tabla maestra:** compara grupos, posiciones o ambos en una sola tabla para el artículo (media ± DE, * y letras para diferencias, F, p, η² y SANOVA y χ² al pie).
- **Comparación de grupos:** una evaluación por atleta con regla explícita; n, media ± DE, SAM, SAV, matriz SAD, SANOVA (gl de Carter o de Cressie), ANOVA, dispersión y pares con Holm.
- **Categorías:** tabla de 13 filas, barras al 100 %, somatocarta con las 13 zonas sombreadas según su frecuencia (muestra total, un grupo o un panel por grupo), χ² con V de Cramér y p por Monte Carlo con semilla, y selección de zona en la somatocarta.
- **Círculos de dispersión:** intersección sombreada y solapamiento con denominadores identificados.
- **Estadística descriptiva completa:** mediana, media, DE y rango de los componentes, la SAD, el HWR, la edad y las 10 medidas, para la muestra total o un grupo (como el informe «Describe» de SOMATOTYPE).
- **Atleta frente a su grupo:** valor de cada variable con la mediana, la media y la DE de su grupo (o de la muestra total, sin el atleta), puntaje z y percentil.
- **Seguimiento:** trayectorias 2D y 3D, talla, masa y HWR por visita, cambios por visita, distancia migratoria, SAD neta y matriz de transición.
- **Figura compuesta:** construye figuras de varios paneles (A, B, C…) con somatocartas de todos los datos, solo de medias y distribuciones de categorías por grupo (% y n fuera del contorno), con plantillas, leyenda común y texto de leyenda. En cada somatocarta se elige el rótulo de la media y si lleva círculos de dispersión e intersección; los grupos pueden renombrarse solo para la figura (por ejemplo, en inglés).
- **Manuscritos**
  - Tablas de tres líneas en DOCX, XLSX y CSV.
  - Figuras SVG, y PNG o TIFF a 300 o 600 ppp con el ancho en cm y la resolución incrustada.
  - «Exportar para manuscrito»: ZIP con nota de métodos y manifiesto reproducible.
- **Idiomas:** la interfaz y la exportación se eligen por separado, en español o inglés (EE. UU.), con formato regional de números y fechas.

## Uso
La aplicación usa módulos ES, así que necesita un servidor estático. Por ejemplo:

```bash
python3 tools/serve.py 8765
```

Luego se abre http://127.0.0.1:8765/. Para instalarlo con icono en Linux: extraiga el ZIP y ejecute `bash tools/instalar_linux.sh` (solo requiere Python 3). También hay lanzadores que inician el servidor y abren el navegador: `tools/abrir_somatotipo.sh` en Linux (`--stop` lo detiene) y `tools/abrir_somatotipo.bat` en Windows; el icono está en `assets/` (PNG e ICO). También funciona en GitHub Pages u otro alojamiento estático, sin compilación.

Para empezar, la pestaña **Datos** tiene las **plantillas** (`templates/plantilla_somatotipo.csv` y `.xlsx`, con diccionario bilingüe) y un **ejemplo sintético**.

## Formato de datos
Una fila por evaluación: `athlete_id`, `group`, `date`, `visit`, `position` (opcional) y las 10 medidas.

| Medidas | Unidad |
|---|---|
| `height_cm` (talla) | cm |
| `mass_kg` (masa) | kg |
| `triceps_mm`, `subscapular_mm`, `supraspinale_mm`, `calf_skinfold_mm` (pliegues) | mm |
| `arm_girth_flexed_cm`, `calf_girth_cm` (perímetros) | cm |
| `humerus_breadth_cm`, `femur_breadth_cm` (diámetros) | cm |

Detalle completo en [docs/diccionario_datos.md](docs/diccionario_datos.md).

## Métodos y validación
- [docs/metodos.md](docs/metodos.md): ecuaciones, redondeo, reglas de categorías, SANOVA, χ², círculos y seguimiento, con sus fuentes.
- [docs/informe_validacion.md](docs/informe_validacion.md): esperado frente a obtenido y tolerancias. Distingue lo comprobado con el manual, los cálculos a mano, el cotejo con R y el cotejo con el programa clásico SOMATOTYPE.
- [docs/auditoria_base_BJJ.md](docs/auditoria_base_BJJ.md): auditoría de una base real (solo agregados).

## Pruebas y herramientas
```bash
npm test
```
Ejecuta 94 pruebas con `node:test` (Node ≥ 20), sin instalar nada.

```bash
npm run audit -- "<carpeta o archivo .soma/.txt>"
```
Hace la auditoría de una base SOMATOTYPE. Los resultados van a `private/`, una carpeta ignorada por git.

```bash
Rscript tools/crosscheck.R tests/fixtures/synthetic_three_groups.csv
```
Cotejo independiente con R. `tools/crosscheck_categories.R` hace lo mismo con las categorías.

```bash
node tools/make_templates.mjs
```
Regenera las plantillas.

## Privacidad
- Los datos se quedan en el navegador del usuario.
- El repositorio y la demo contienen **solo datos sintéticos**.
- La herramienta de auditoría seudonimiza los ID (HMAC-SHA256 con sal local) y escribe los datos individuales únicamente en `private/`.

## Estructura
```
index.html          interfaz
src/core/           cálculo, clasificación, estadística, geometría (sin DOM; probado en Node)
src/io/             CSV, XLSX, DOCX, ZIP, PNG/TIFF, .soma, proyectos
src/export/         tablas, figura SVG, nota de métodos y manifiesto
src/ui/             controlador, gráficos, estilos, idiomas
tests/              pruebas y datos sintéticos
tools/              servidor local, auditoría, cotejos con R y SOMATOTYPE, plantillas
docs/               métodos, validación, diccionario y etapas
```

## Código fuente y contacto
Repositorio: https://github.com/eduardobaez-ux/somatotipo-heath-carter. Los errores y sugerencias se reportan en https://github.com/eduardobaez-ux/somatotipo-heath-carter/issues.

## Cita y licencia
Si usa este software, cítelo según [CITATION.cff](CITATION.cff) y cite también a Carter (2002). Licencia [MIT](LICENSE).

**Limitaciones conocidas:** ver la sección «Pendiente» de [docs/informe_validacion.md](docs/informe_validacion.md).
