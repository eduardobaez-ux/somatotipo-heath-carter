# Informe de validación / Validation report

Versión 0.9.0 · 2026-11-26 · `npm test`: 55 pruebas automáticas (Node.js `node:test`, sin dependencias externas).

Columna **Tipo**:
- **M:** comprobado con el manual de Carter (2002);
- **H:** cálculo a mano o caso sintético de resultado conocido;
- **R:** cotejo con una implementación independiente en R base (4.6.2);
- **S:** cotejo con salidas del programa clásico SOMATOTYPE (datos privados; solo agregados).

## 1. Cálculo del somatotipo
| Prueba | Tipo | Fuente | Esperado | Obtenido | Tolerancia |
|---|---|---|---|---|---|
| Sujeto 573 | M | Carter 2002, p. 7 y fig. 1 | 1,6–5,4–3,2; HWR 43,4 | 1,590–5,437–3,246; HWR 43,48 | igual a 1 decimal |
| Sujeto B-188 | M | Carter 2002, p. 7 y fig. 2 | 3,0–2,1–4,8; HWR 45,56 | 3,029–2,099–4,769; HWR 45,56 | igual a 1 decimal |
| Categorías de los ejemplos | M | p. 10 | 573 mesomorfo ectomórfico; B-188 ectomorfo endomórfico | ídem | exacto |
| HWR = 40,75 | M/H | p. 7 | rama superior; 0,732·40,75 − 28,58 = 1,249 | 1,249 | 1e−12 |
| HWR = 38,25 y 38,25 + 1e−9 | M/H | p. 7 | 0,1 y rama intermedia | ídem | exacto |
| Componente ≤ 0 | M | p. 7 | 0,1 con bandera | ídem | exacto |
| Motor frente a R desde las medidas (45 sujetos) | R | `tools/crosscheck.R` | componentes de R | iguales | 1e−11 |
| Motor frente a componentes guardados (53 evaluaciones distintas) | S | `tools/audit.mjs` | — | mesomorfia 53/53, ectomorfia 53/53, HWR 53/53 a 1 decimal (2 en HWR); endomorfia 31/53. Las 22 diferencias se explican por una endomorfia guardada sin corrección por talla | ±0,05 |

### Base de fútbol (formato SOMATOTYPE, 679 filas; solo agregados)
| Prueba | Tipo | Resultado |
|---|---|---|
| Lectura e importación | S | 679 leídas, 679 válidas: 660 con las 10 medidas y 19 solo con componentes almacenados |
| Motor frente a componentes guardados (660) | S | endomorfia, mesomorfia y ectomorfia: **660/660** a 1 decimal |
| Controles de la salida guardada | S | 19 Y guardados imposibles (77–83); 1 categoría distinta por orden de reglas; 2 HWR ≤ 38,25 |

## 2. Somatocarta y distancias
| Prueba | Tipo | Esperado | Obtenido | Tolerancia |
|---|---|---|---|---|
| 2-3-4 y 3-4-5 | H | coinciden en 2D (2, 0); en 3D, SAD = √3 | ídem | 1e−12 |
| SDD en el plano métrico | H | distancia euclidiana en (√3·X, Y) = SDD | ídem | 1e−12 |
| X, Y del manual (573, B-188) | M | p. 8: calculados con valores de media unidad | coherente | — |
| Zonas: anclas de etiqueta dentro de su categoría | H | 13/13 | 13/13 | exacto |

## 3. Clasificación
| Prueba | Tipo | Esperado | Obtenido |
|---|---|---|---|
| 13 categorías alcanzables | H | 13 | 13 |
| Bordes 0,5 y 1,0 (inclusivos), empates, redondeo previo a 1 decimal | H/M | según reglas | ídem |
| Reimplementación independiente en R | R | conteos idénticos | idénticos |
| Categorías guardadas por SOMATOTYPE, BJJ (105 perfiles) | S | 105 | 105/105 (con cualquier ajuste) |
| Categorías guardadas por SOMATOTYPE, fútbol (660 perfiles con medidas) | S | 660 | precisión completa + orden del manual: 659/660; precisión completa + orden SOMATOTYPE: **660/660**; componentes a 0,1: 640/660 |
| Conteos por categoría de dos informes PDF | S | guarderos 10 y 5; pasadores 11 y 12 | idénticos |

## 4. Comparación de grupos
| Prueba | Tipo | Esperado | Obtenido | Tolerancia |
|---|---|---|---|---|
| SAM y SAV (3 puntos) | H | (√2 + 2√5)/3; 12/3 | ídem | 1e−12 |
| SANOVA, dos grupos de dos | H | SC entre 9, SC dentro 4, F 4,5, gl (1, 2) | ídem | 1e−12 |
| t² = F | H | igualdad | ídem | 1e−9 |
| Gl de Cressie | H | (3, 6) | ídem | exacto |
| Holm | H | (0,03; 0,06; 0,06) | ídem | 1e−12 |
| SANOVA y ANOVA frente a R (3 grupos, 45 sujetos) | R | SC, F y p de R | iguales | 1e−9 (p relativo 1e−6) |
| Medias y DE de guarderos (n = 15) | S | 2,39-5,84-1,90; 0,43-0,52-0,38 | idénticas | 0,005 |
| SANOVA 15 vs 11 | S | F 10,96; gl 1 y 24; p 0,003 | F 10,915; gl 1 y 24; p 0,003 | **ΔF 0,045** |
| SANOVA 15 vs 12 | S | F 10,58; gl 1 y 25; p 0,003 | F 10,537; gl 1 y 25; p 0,003 | **ΔF 0,043** |

La diferencia de F no es constante ni de escala. Lo más probable es que los informes se generaran con documentos `.soma` que no están en la carpeta.

## 5. χ² y Monte Carlo
| Prueba | Tipo | Esperado | Obtenido | Tolerancia |
|---|---|---|---|---|
| 2×2 a mano | H | 4/12 + 4/18 + 4/28 + 4/42 | ídem | 1e−12 |
| Asociación completa 2×3 | H | χ² = 20; V = 1 | ídem | 1e−12 |
| Categorías vacías y esperados bajos | H | 10 excluidas; 4 celdas < 5; mínimo 2,5 | ídem | exacto |
| Frente a `chisq.test` de R | R | χ² 17,1; gl 6; p 0,00892; V 0,436 | iguales | 1e−9 |
| Monte Carlo frente a R (B = 100 000) | R | p ≈ 0,00496 | p (B = 20 000) dentro de 4 EE | 4 EE + 0,0005 |
| Reproducibilidad con semilla | H | p idéntico | idéntico | exacto |

## 6. Solapamiento de círculos
| Caso | Tipo | Esperado | Obtenido |
|---|---|---|---|
| Separados | H | área 0 | 0 |
| Tangentes (d = 2r) | H | área 0 | 0 (1e−9) |
| Coincidentes | H | 100 % de la unión, de A y de B | ídem |
| Contenidos (r/2, mismo centro) | H | 100 % de B; 25 % de A y de la unión | ídem |
| Secantes con d = r | H | lente analítica 2r²·acos(½) − (r/2)·√(3r²) | ídem (1e−9) |
| Radio = media de SDD | H | (1 + 1 + √3 + √3)/4 | ídem |

## 7. Seguimiento longitudinal
| Prueba | Tipo | Esperado | Obtenido |
|---|---|---|---|
| 2-3-4 → 3-4-5 → 3-5-4, ingresado desordenado | H | SAD √3 y √2; MD √3 + √2; SAD neta √5; 151 y 304 días | ídem |
| Transición 1 → 2 | H | 1 estable, 1 cambio, 1 sin pareja en cada visita | ídem |
| Fixture de dos grupos y un atleta con tres visitas (importador normal) | H/M | primera visita 1,6–5,4–3,2; MD ≥ SAD neta | ídem |

## 8. Entrada, duplicados y archivos
| Prueba | Tipo | Resultado |
|---|---|---|
| CSV con «;», coma decimal y 5 tipos de error | H | 6 válidas y 5 rechazadas con su motivo |
| XLSX generado por LibreOffice (fechas con formato, tildes) | H | los ejemplos de Carter importan y dan los valores esperados |
| Ida y vuelta XLSX y ZIP | H | sin pérdida |
| Plantillas CSV y XLSX | H | mismo registro |
| Clases de duplicado (4) frente a datos guardados y dentro del archivo | H | ídem |
| Lector `.soma` frente a la exportación `.txt` | S | 23/24 filas idénticas en los 35 campos; la restante es otra versión del documento |
| Documentos `.soma` sintéticos y herramienta de auditoría | H | recuentos reconciliados; ningún nombre en las salidas |
| PNG `pHYs` y TIFF (300 y 600 ppp) | H | ppp leídos de vuelta; también con Pillow |
| Píxeles para 8,5 cm | H | 1004 px (300 ppp) y 2008 px (600 ppp) |
| DOCX y XLSX | H | abiertos por LibreOffice; revisión visual de las tablas de tres líneas |
| SVG | H | XML válido; LibreOffice lo renderiza |

## 9. Pruebas funcionales en navegador (manuales)
- Ingreso manual y «Guardar y agregar otro».
- Importación CSV y XLSX con vista previa y exportación de problemas.
- Proyecto: guardar, abrir y migrar.
- Somatocartas 2D y 3D: rotación, selección y zonas.
- 50 000 evaluaciones sintéticas.
- Grupos, Categorías, círculos, estilos, Seguimiento, Exportar y paquete para manuscrito.
- Base BJJ auditada.

Las pruebas funcionales con la base real se distinguen de la validación numérica de las secciones 1 a 8.

## 10. Pendiente
- Base de futbolistas, para comprobar 947 registros fechados y 927 comparables.
- Documentos originales de los informes PDF, para el cotejo exacto de F y de los descriptivos.
- Verificación primaria de la fórmula de la SDD y de Irurtia Amigó et al. (2009).
