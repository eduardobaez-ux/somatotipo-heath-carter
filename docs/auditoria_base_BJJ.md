# Auditoría y validación con la base real (BJJ) — resultados agregados

Fecha: 2026-11-26 · App v0.8.0 · Herramienta: `tools/audit.mjs` (Node v24.22.3)

Este informe publica **solo resultados agregados**. Los identificadores, nombres y filas individuales quedan en `private/audit/`, una carpeta excluida del control de versiones.

## 1. Fuente y alcance
- **Base:** documentos del programa SOMATOTYPE (Carter y Goulding) en `SOMATOTYPE/`. No hay en el equipo una base de futbolistas («Somatotipo futbolistas.soma»), así que las cifras previas (947 registros fechados, 927 comparables) no pudieron comprobarse. La auditoría usa las tres bases BJJ disponibles.
- **Originales:** se leen sin escribir en ellos. La suma SHA-256 de los 8 archivos de `SOMATOTYPE/` es idéntica antes y después de la auditoría.

| Archivo | Formato | Filas | SHA-256 (prefijo) |
|---|---|---|---|
| BRASIL BJJ.soma | pila LiveCode `REVO2700`, propiedad `cFileData` | 24 | `598f715ae12f7213` |
| CHILE BJJ.soma | ídem | 29 | `010da55ed18707bf` |
| guarderos vs pasadores combinados.soma | ídem | 52 | `a13bd57ea3678e02` |
| BJJ CHILE.txt | exportación tabulada de SOMATOTYPE (ISO-8859-1) | 27 | `c822dd921ba89197` |

- **Campos:** 35 por perfil. Incluyen identificación, fecha de prueba (día/mes/año), fecha de nacimiento, edad, sexo, país y deporte, las 10 medidas (cm, kg, mm) y los valores que guarda el programa: endomorfia, mesomorfia, ectomorfia, HWR, categoría, X e Y.

## 2. Lector `.soma`
- Los 105 perfiles se leen con 35 campos cada uno.
- Frente a la exportación `.txt` (otra versión del documento chileno, con 27 filas): 24 filas emparejadas por nombre y fecha. De ellas, 23 son idénticas en los 35 campos. Una difiere en las etiquetas de deporte e intensidad (edición entre versiones). 3 filas no tienen pareja (versiones distintas del documento).
- El CSV generado por la conversión se importó con el **importador normal** de la aplicación, sin rutas especiales (ver §6).

## 3. Recuentos (reconciliados)
| | n |
|---|---|
| Filas leídas | 105 |
| Rechazadas | 4 (fecha faltante: 2 perfiles sin fecha, presentes en dos documentos) |
| Utilizables | 101 |
| Utilizables pendientes de revisión | 74 |
| Evaluaciones distintas | 53 |
| Atletas | 53 |
| Atletas con seguimiento real (≥ 2 evaluaciones distintas) | 0 |

105 = 4 + 101. No se imputó ningún valor.

Las 74 filas pendientes de revisión se explican así:
- 48 son copias entre documentos (ver §4);
- 3 tienen HWR ≤ 38,25 (ectomorfia fijada en 0,1 por regla);
- las demás son filas originales de esas mismas evaluaciones copiadas.

Ninguna medida quedó fuera de los rangos plausibles.

## 4. Duplicados y seguimientos (ninguno se elimina automáticamente)
| Clase | Conjuntos | Filas adicionales |
|---|---|---|
| Duplicado exacto (copia entre documentos, misma fecha y etiquetas) | 24 | 24 |
| Misma evaluación con distinta etiqueta | 0 | 0 |
| Conflicto (misma fecha, medidas distintas) | 0 | 0 |
| **Medidas idénticas en otra fecha** (copia con fecha cambiada) | 24 | 24 |

**Hallazgo.** El documento combinado contiene 24 evaluaciones brasileñas con las 10 medidas idénticas a las de `BRASIL BJJ.soma`, la misma edad en la mayoría y otra fecha de prueba. El combinado las fecha en septiembre de 2012; el documento brasileño, entre febrero y julio de 2012 (desfase de 62 días en 15 casos, 123 días en 1 y 213 días en 8).

Unas mediciones repetidas reales nunca coinciden en las 10 variables, así que se clasificaron como copias con fecha alterada, **no como seguimientos**. Sin esta regla, la base habría mostrado 24 «seguimientos» falsos.

La clase se incorporó también al cribado de la aplicación (`dup_same_measures`).

**Ambigüedad documentada.** No se puede saber cuál de las dos fechas es la verdadera. El conjunto `records_unique.csv` conserva la más antigua, supuesto que el informe declara.

Etiquetas observadas, normalizadas con reglas explícitas e informadas:
- país: «Brasil» (48) y «Brazil» (1), unificadas como Brasil; «Chile» (56);
- deporte: «BJJ guardero» (43), «BJJ-guardero» (2) y «BJJ pasador» (36) pasan a la posición guardero o pasador; «Jiu Jitsu» (19), «Jiu jitsu» (1) y «BJJ» (4) quedan sin posición;
- sexo: todos «Male».

## 5. Concordancia del motor con SOMATOTYPE
Motor: Carter (2002), endomorfia corregida por la talla, sin redondeo intermedio. Se considera concordancia la igualdad tras redondear a 1 decimal; la tolerancia es una diferencia de 0,05 o menos.

**Evaluaciones distintas (n = 53)**

| Componente | Comparables | Concordancia a 1 decimal | Dentro de ±0,05 | Error abs. máx. | Discrepancias | Causa probable |
|---|---|---|---|---|---|---|
| Endomorfia | 53 | 31 (58,5 %) | 31 | 0,307 | 22 | 22: el valor guardado se calculó **sin** corrección por talla |
| Mesomorfia | 53 | 53 (100 %) | 53 | 0,048 | 0 | — |
| Ectomorfia | 53 | 53 (100 %) | 53 | 0,049 | 0 | — |
| HWR (2 decimales) | 53 | 53 (100 %) | 53 | 0,005 | 0 | — |
| Categoría (sobre componentes guardados) | 53 | 53 (100 %) | — | — | 0 | — |

**Todas las filas utilizables (n = 101, incluye copias):** endomorfia 59/101; mesomorfia, ectomorfia, HWR y categoría 101/101. Las 42 discrepancias de endomorfia tienen la misma causa.

Las 22 discrepancias (42 con copias) se explican **todas** por la variante sin corrección por talla. La endomorfia recalculada con Σ3 pliegues sin el factor 170,18/talla coincide a 1 decimal con el valor guardado en el 100 % de esos casos. Ocurre sobre todo en el documento brasileño. Lo más probable es que esos perfiles se crearan con la opción de endomorfia no corregida del programa, o con una versión anterior.

La aplicación usa siempre la ecuación corregida, la preferida en el manual (p. 7). El listado con ID seudonimizado está en `private/audit/discrepancies.csv`, solo en local.

## 6. Prueba funcional en navegador con la base auditada
Esta prueba es funcional, distinta de la validación numérica de §5 y de los cotejos de E3 y E4:

- **Importación de todas las filas** (101): el importador marca de forma independiente las mismas 48 filas que la auditoría (24 `dup_exact` y 24 `dup_same_measures`).
- **Importación del conjunto único:** 53 válidas, 0 errores, 53 atletas, 2 grupos.
- **Grupos** (una evaluación por atleta, regla «primera»): Brasil n = 25 y Chile n = 28; somatotipos medios 2,16–6,33–1,75 y 2,82–6,33–1,46; SAD entre medias 0,71; SANOVA calculada.
- **Categorías:** χ²(2) = 7,58; p = 0,023; V = 0,38. El 33 % de las celdas tiene esperado menor que 5, así que se aplicó Monte Carlo automático: p = 0,022 (B = 10 000, semilla 20261126).
- **Somatocartas** 2D y 3D con 53 puntos y 2 medias.
- **Exportar para manuscrito:** 13 archivos; el manifiesto registra 53 evaluaciones.
- **Seguimiento:** 0 atletas con visitas válidas. La base no tiene seguimientos reales; la trayectoria está probada con datos sintéticos (E6).

## 7. Cotejo con informes de SOMATOTYPE (sin salida de referencia directa)
| Informe PDF | Resultado |
|---|---|
| Comparación guarderos vs pasadores (n = 15 y 11; 15 y 12) | n, medias, DE y categorías idénticas. Gl de la SANOVA idénticos; p igual a 3 decimales; F con diferencia de 0,04 (E3) |
| Descriptivo «todos bjj» (n = 53) | Las 55 evaluaciones distintas con componentes guardados (incluidas las 2 sin fecha) no reproducen el informe. La mejor reconstrucción, quitando 2 perfiles, iguala 75 de 80 estadísticos (mediana, media, DE y rango de 16 variables más la SAD). Los 5 restantes difieren en 0,01. El documento de 53 perfiles no está en la carpeta |

## 8. Limitaciones
- La base de futbolistas no estaba disponible: las cifras 947/927 siguen pendientes. El comando es el mismo: `node tools/audit.mjs "<carpeta o archivo>"`.
- Los informes PDF de SOMATOTYPE se generaron con documentos que no están en la carpeta; los cotejos de F y de los descriptivos no pueden ser exactos.
- El supuesto de la «fecha más antigua» en las copias con fecha cambiada es una decisión documentada, no una verificación.
- La regla de identidad usa el nombre normalizado: dos personas homónimas se fusionarían. No se observaron casos, pero no puede descartarse.

## 9. Cómo repetir
```bash
cd somatotipo-app
npm run audit -- "../SOMATOTYPE" --out private/audit
node tools/check_soma_reports.mjs "../SOMATOTYPE"
```
La sal del seudónimo se crea una vez en `private/audit/salt.txt`, así que los ID son estables entre ejecuciones. Para otra base, se usa la ruta de la carpeta o del archivo `.soma`/`.txt`.
