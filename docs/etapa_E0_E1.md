# Etapas E0–E1: motor de cálculo y flujo de ingreso, cálculo e inspección 2D/3D

Fecha: 2026-11-26 · Versión: 0.1.0

## Implementado

| Módulo | Archivo | Contenido |
|---|---|---|
| Motor Heath–Carter | `src/core/somatotype.js` | Ecuaciones decimales de Carter (2002); endomorfia corregida por talla por defecto (opción sin corrección, solo para auditoría); componentes ≤ 0 → 0,1 con bandera; precisión doble sin redondeo interno |
| Clasificación | `src/core/classify.js` | 13 categorías; reglas y precedencia documentadas en el encabezado; comparación en enteros de décimas (umbrales 0,5 y 1,0 exactos) |
| Geometría | `src/core/geometry.js` | X, Y; SAD; SDD = √(3ΔX² + ΔY²); plano métrico (√3·X, Y); intersección de círculos |
| Estadística | `src/core/stats.js` | media, DE (n−1), SAM, SAV (n), matriz SAD, SANOVA (gl Carter o Cressie), ANOVA, p de F y χ² |
| Zonas | `src/core/zones.js` | límites exactos de las 13 categorías en la somatocarta (12 rectas), etiquetas |
| Modelo y validador | `src/core/model.js` | columnas de intercambio, rangos duros (error) y blandos (advertencia), fechas, visitas, clave de duplicado (atleta + fecha + visita, sin grupo) |
| Lector `.soma` | `src/io/soma.js` | lectura del campo `cFileData` de SOMATOTYPE |
| CSV | `src/io/csv.js` | detección de separador, comillas RFC 4180, coma decimal |
| Interfaz | `index.html`, `src/ui/*` | formulario con unidades y vista previa, «Guardar y agregar otro», edición y borrado, importación CSV con vista previa de errores y duplicados, somatocarta 2D (Reuleaux, zonas, medias), espacio 3D (rotar, ampliar, restablecer, selección), filtros comunes, español/inglés |

## Pruebas ejecutadas

### Automatizadas (`npm test`): 18/18 superadas
- Ejemplos del manual: 573 → 1,6–5,4–3,2 y B-188 → 3,0–2,1–4,8 (medidas transcritas de las figuras 1–2; ver `referencias/NOTAS_fuentes.md`).
- HWR = 40,75 (rama superior), 38,25 (0,1), valores contiguos; masa que produce HWR = 40,75 exacto.
- Componentes ≤ 0 → 0,1 con bandera.
- 2–3–4 y 3–4–5: mismas coordenadas (2, 0), SAD = √3, SDD = 0.
- Las 13 categorías y bordes en 0,5 y 1,0.
- SAM, SAV, matriz SAD, SANOVA y ANOVA calculados a mano; F y χ² frente a valores tabulados.
- Círculos separados, tangentes, coincidentes, contenidos y secantes.

### Cotejo con el software oficial (SOMATOTYPE de Carter), datos BJJ locales
| Comprobación | Resultado |
|---|---|
| Lector `.soma`: filas y columnas | 105 filas, 35 campos en todas |
| Categoría almacenada vs `classify()` sobre componentes almacenados | **105/105 coincidencias** |
| Mesomorfia y ectomorfia recalculadas vs almacenadas | 105/105 a un decimal (error máx. 0,049) |
| Endomorfia corregida por talla vs almacenada | 63/105 a un decimal; las 42 restantes coinciden con la endomorfia **sin** corrección por talla. Pendiente de explicar en la auditoría (E8) |
| Medias y DE de guarderos (n = 15) | idénticas al informe PDF: 2,39-5,84-1,90 (0,43-0,52-0,38) |
| SANOVA guarderos vs pasadores | subconjuntos de pasadores identificados por media y DE: F = 10,92 (PDF 10,96) y 10,54 (PDF 10,58); p = 0,003 en ambos casos. Diferencia residual en estudio (E3) |

### En navegador
- Ingreso manual del sujeto 573 con coma decimal: vista previa 1,6–5,4–3,2; «Guardar y agregar otro» conserva grupo, fecha y visita y limpia el resto.
- Importación de `tests/fixtures/import_mixed_semicolon.csv`: 11 leídas, 6 válidas, 5 con errores (no numérico, fecha, visita, rango, faltante), 2 duplicados (mismo atleta-fecha-visita con otro grupo; duplicado exacto), 1 advertencia (HWR ≤ 38,25).
- Somatocarta 2D con zonas y medias; 3D con rotación por arrastre y selección de punto.
- Diseño móvil (375 px): sin desbordamiento horizontal.
- Rendimiento con 50 000 evaluaciones sintéticas: cálculo 0,45–1,1 s; dibujo 2D 0,15–0,34 s. Medido con el panel del navegador oculto (renderizado en segundo plano), por lo que los tiempos son pesimistas. Mientras se arrastra el 3D se dibuja una submuestra de ≤ 6000 puntos; al soltar, la muestra completa.

## Pendiente
- E2: XLSX, proyectos `.somaproj`, almacenamiento IndexedDB (localStorage no admite muestras grandes), exportación de errores, selección de una fila por atleta.
- E3–E9 según el plan.
- Leyenda de zonas en pantallas estrechas: las etiquetas se superponen; se resolverá con el panel de estilo (E5).
- git no está instalado en el equipo: no hay repositorio aún.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
Luego abrir http://127.0.0.1:8765/ . Las pruebas: `npm test` dentro de `somatotipo-app/`.
