# Diccionario de datos / Data dictionary

Convención estable de intercambio (CSV, XLSX, `.somaproj`): encabezados en inglés `snake_case`, punto decimal, fechas ISO 8601 (`AAAA-MM-DD`), UTF-8. Al importar también se aceptan coma decimal, separador `;` o tabulación, fechas `DD/MM/AAAA`, fechas nativas de Excel y encabezados en español (ver `src/core/headers.js`). Una fila = una evaluación.

| Columna | Descripción (es) | Description (en) | Unidad | Obligatoria | Rango que rechaza | Rango que advierte |
|---|---|---|---|---|---|---|
| `athlete_id` | ID estable del atleta (seudónimo) | Stable athlete ID (pseudonym) | — | sí | — | — |
| `group` | Grupo o equipo | Group or team | — | sí | — | — |
| `date` | Fecha de la evaluación | Assessment date | AAAA-MM-DD | sí | fecha inexistente | — |
| `visit` | Número de visita (entero ≥ 1) | Visit number (integer ≥ 1) | — | sí | < 1 o no entero | — |
| `position` | Posición deportiva | Playing position | — | no | — | — |
| `birth_date` | Fecha de nacimiento (dato del atleta) | Date of birth (athlete data) | AAAA-MM-DD, DD/MM/AAAA o fecha de Excel | no | posterior a la evaluación | — |
| `age_reported` | Edad informada (años), si no hay fechas | Reported age (years), when dates are missing | años | no | < 0 o > 100 | discrepancia > 0,1 año con la calculada |
| `[id]` de un campo del proyecto | Campos definidos en «Campos del proyecto»; la plantilla maestra escribe «Nombre [id]» | Project fields; the master template writes “Name [id]” | según el tipo | no | número no numérico | opción fuera de la lista |
| `height_cm` | Talla | Stature | cm | sí | < 100 o > 230 | < 140 o > 210 |
| `mass_kg` | Masa corporal | Body mass | kg | sí | < 20 o > 250 | < 35 o > 160 |
| `triceps_mm` | Pliegue tricipital | Triceps skinfold | mm | sí | < 1 o > 70 | < 2,5 o > 45 |
| `subscapular_mm` | Pliegue subescapular | Subscapular skinfold | mm | sí | < 1 o > 80 | < 4 o > 50 |
| `supraspinale_mm` | Pliegue supraespinal | Supraspinale skinfold | mm | sí | < 1 o > 70 | < 2,5 o > 45 |
| `calf_skinfold_mm` | Pliegue de pantorrilla medial | Medial calf skinfold | mm | sí | < 1 o > 70 | < 2,5 o > 45 |
| `arm_girth_flexed_cm` | Perímetro de brazo flexionado y contraído | Arm girth, flexed and tensed | cm | sí | < 12 o > 70 | < 20 o > 55 |
| `calf_girth_cm` | Perímetro de pantorrilla máxima | Maximal calf girth | cm | sí | < 15 o > 70 | < 25 o > 55 |
| `humerus_breadth_cm` | Diámetro biepicondilar del húmero | Biepicondylar humerus breadth | cm | sí | < 3 o > 12 | < 5 o > 9 |
| `femur_breadth_cm` | Diámetro bicondilar del fémur | Biepicondylar femur breadth | cm | sí | < 5 o > 16 | < 7,5 o > 12 |

También se rechaza la fila si un perímetro corregido (perímetro − pliegue/10) es ≤ 0. Los rangos son límites de cribado, no valores de referencia. No se imputa ningún valor faltante.

## Columnas derivadas (exportación de datos)

| Columna | Contenido |
|---|---|
| `endo`, `meso`, `ecto` | Componentes sin redondear (Carter, 2002) |
| `hwr` | Talla / ∛masa |
| `X`, `Y` | Coordenadas de la somatocarta |
| `category` | Clave de la categoría (13), calculada sobre componentes a 1 decimal |
| `flags` | `endo_le_zero`, `meso_le_zero`, `ecto_le_zero` (componente ≤ 0 → 0,1), `ecto_hwr_floor` (HWR ≤ 38,25) |
| `review` | `dup_exact`, `dup_same_key`, `dup_same_date` (ver abajo) |
| `reviewed` | 1 si el usuario marcó el registro como revisado |
| `source` | `manual` o nombre del archivo importado |

## Cribado de duplicados (nunca se eliminan automáticamente)

| Código | Regla |
|---|---|
| `dup_exact` | Todas las columnas de entrada idénticas |
| `dup_same_key` | Mismo `athlete_id`, `date` y `visit`, con alguna otra diferencia (por ejemplo, el grupo) |
| `dup_same_date` | Mismo `athlete_id` y `date`, distinto `visit` (posible error de etiqueta) |
| *(sin código)* | Mismo atleta en otra fecha: seguimiento legítimo |

## Una evaluación por atleta (comparaciones de grupos independientes)

`first` (la más antigua por fecha y visita), `last` (la más reciente) o `visit:N` (excluye a quien no tiene la visita N). Se informan los empates (registros con igual fecha y visita) y los atletas con evaluaciones en más de un grupo.

**Desde v0.12.0:** `position` pasa a ser el campo del proyecto con identificador `position` (se migra al abrir proyectos anteriores). La edad decimal se calcula como días entre `birth_date` y `date` / 365,25 (ver `docs/metodos.md`, sección 15).
