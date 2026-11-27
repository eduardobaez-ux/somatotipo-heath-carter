# Etapa E3: comparación de grupos independientes

Fecha: 2026-11-26 · Versión: 0.3.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Comparación | `src/core/compare.js` | n, media ± DE (n − 1) por componente, somatotipo medio, SAM, SAV (divisor n), √SAV, HWR; matriz SAD entre medias; SANOVA; ANOVA por componente y HWR; ANOVA de las SAD al centro propio (dispersión); pares con p de Holm cuando k > 2; razón t de Carter (t² = F) |
| Independencia | `src/core/select.js` | Por defecto, primera evaluación de cada atleta. Con «todas», si hay atletas repetidos se bloquean los contrastes y se muestra el aviso |
| Grados de libertad | `src/core/stats.js` | Carter (k − 1, N − k), por defecto, como SOMATOTYPE; alternativa de Cressie et al. (1986): 3(k − 1), 3(N − k). Carter (2002, p. 13) recomienda la primera y documenta la controversia |
| Interfaz | pestaña **Grupos** | regla por atleta, gl, decimales configurables (medias, DE, estadísticos, p), tablas de tres líneas, notas con fórmulas y regla aplicada; respeta los grupos marcados en la somatocarta |
| Cotejo independiente | `tools/crosscheck.R` | implementación en R base (cálculo desde las medidas, SANOVA, `aov`, `pf`) |
| Cotejo SOMATOTYPE | `tools/check_soma_reports.mjs` | lee los `.soma` privados de una ruta local y compara con los informes PDF; imprime solo agregados |

### Fórmulas (Carter, 2002, pp. 13 y 17)
- SAD(A, B) = √[(endoA − endoB)² + (mesoA − mesoB)² + (ectoA − ectoB)²]
- SAM = Σ SAD(i, media del grupo) / n; SAV = Σ SAD² / n
- SC entre = Σ nⱼ · SAD(media j, media global)²; SC dentro = Σ Σ SAD(i, media j)²; media global = media de todos los individuos (ponderada por n)
- F = (SC entre / gl₁) / (SC dentro / gl₂); p = P(F(gl₁, gl₂) > F), con la función beta incompleta regularizada

## Pruebas
`npm test`: **35/35** superadas. Nuevas:
- Dos grupos calculados a mano: SAM, SAV, SAD entre medias (3,0), SC entre 9, SC dentro 4, F 4,5, gl (1, 2); t² = F.
- Tres grupos: pares con Holm (p ajustado ≥ p bruto) y F de cada par igual a la SANOVA de dos grupos.
- Ajuste de Holm a mano.
- Atletas repetidos: «todas» bloquea la inferencia; «primera» y «última» seleccionan correctamente.
- Grados de libertad de Cressie.
- **Cotejo con R** (`tests/fixtures/synthetic_three_groups.csv`, 45 sujetos, 3 grupos): componentes, medias, SAM, SAV, SC, F y p de SANOVA y ANOVA coinciden con R 4.6.2 con error ≤ 1e−9 (p relativo ≤ 1e−6).

### Cotejo con SOMATOTYPE (datos BJJ privados, solo agregados)
`node tools/check_soma_reports.mjs "../SOMATOTYPE"`

| Comprobación | Referencia (PDF) | Obtenido |
|---|---|---|
| Guarderos: n, media, DE | 15; 2,39-5,84-1,90; 0,43-0,52-0,38 | idéntico |
| Pasadores (n = 11): subconjunto con media y DE del informe | — | 1 candidato único |
| SANOVA 15 vs 11: F; gl; p | 10,96; 1 y 24; 0,003 | 10,915; 1 y 24; 0,003 |
| ANOVA endo / meso / ecto | 7,06 / 9,6 / 18,8 | 6,90 / 9,63 / 18,67 |
| SANOVA 15 vs 12: F; gl; p | 10,58; 1 y 25; 0,003 | 10,537; 1 y 25; 0,003 |
| ANOVA endo / meso / ecto | 6,3 / 11,28 / 21,4 | 6,30 / 11,20 / 21,32 |

Conclusión: los grados de libertad, las medias, las DE y p (a 3 decimales) coinciden. F difiere en |ΔF| ≈ 0,04. Las hipótesis descartadas fueron:
- componentes a precisión completa recalculados desde las medidas, con y sin corrección de endomorfia;
- componentes redondeados a media unidad;
- ANOVA desde medias y DE redondeadas a 2 decimales.

La razón entre los F oficiales y los obtenidos no es constante (0,997–1,023), así que no es un factor de escala ni de grados de libertad. Lo más probable es que los informes se generaran con los documentos «bjj guarderos chilenos» y «bjj pasadores chilenos», que no están en la carpeta y difieren levemente de los `.soma` disponibles. **Cotejo exacto pendiente de esos dos documentos.** La exactitud del método queda validada con los casos a mano y con R.

## Pendiente
- E4: 13 categorías (tabla, barras, χ², V de Cramér, Monte Carlo).
- Exportación de estas tablas a DOCX/XLSX/CSV (E7).
- git no está instalado.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
