# Etapa E4: distribución por las 13 categorías

Fecha: 2026-11-26 · Versión: 0.4.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Tabla de contingencia | `src/core/categories.js` | 13 filas (orden y numeración de SOMATOTYPE) × grupos; n (%) sobre el total válido de cada grupo; conserva los ceros |
| χ² de Pearson | `src/core/categories.js` | Excluye las categorías vacías en todos los grupos y los grupos vacíos; gl = (r′ − 1)(c − 1); V de Cramér = √(χ² / (N·(min(r′, c) − 1))); informa celdas con esperado < 5, % y mínimo esperado (regla de Cochran: > 20 % de celdas < 5 o alguna < 1) |
| p por Monte Carlo | `src/core/categories.js` | Hipótesis nula condicional a ambos márgenes (la misma que `r2dtable`/`chisq.test` de R), simulada por permutación de las etiquetas de grupo; generador mulberry32 con semilla; p = (1 + nº de X²sim ≥ X²obs·(1 − 64ε)) / (B + 1), como R. Modo automático (si hay esperados bajos), siempre o nunca; B y semilla configurables y registrados en el resultado |
| Precedencia de reglas | `src/core/classify.js` | (1) central; (2) los dos mayores difieren ≤ 0,5 → categoría «X-Y»; (3) el dominante con los otros dos ≤ 0,5 → «balanceado»; (4) en otro caso «X-ico Y». Comparación en décimas enteras: los umbrales 0,5 y 1,0 son inclusivos y exactos |
| Pestaña **Categorías** | `index.html`, `src/ui/app.js` | tabla de tres líneas, barras apiladas al 100 % (SVG, reutilizable en exportaciones; texto oscuro o claro según contraste), leyenda, resultado de χ², advertencias y p por Monte Carlo. Usa los grupos de la somatocarta y la regla por atleta de la pestaña Grupos; con «todas» y atletas repetidos, bloquea la prueba |
| Selección de zona | `src/ui/chart2d.js` | Con las zonas visibles, al hacer clic en una zona se sombrea, se atenúan los puntos de fuera y se muestra n / total (%) por grupo entre los puntos visibles; un segundo clic la quita |
| Colores | `src/ui/catcolors.js` | Tono que recorre la somatocarta; central en gris |

## Pruebas
`npm test`: **39/39** superadas. Nuevas:
- Tabla con 13 filas, ceros y porcentajes por grupo.
- X² a mano: tabla 2×2 y asociación completa 2×3 (X² = N·(min − 1) = 20; V = 1).
- Exclusión de categorías vacías, gl, celdas con esperado bajo y mínimo esperado.
- **Cotejo con R** (`tools/crosscheck_categories.R`: clasificador reimplementado en R desde las definiciones del manual, `chisq.test`). En el fixture sintético de 45 sujetos, los conteos por categoría, X² = 17,1, gl = 6, p, V y el p por Monte Carlo coinciden. El Monte Carlo propio (B = 20 000) queda dentro de 4 errores estándar del de R (B = 100 000).
- Reproducibilidad: misma semilla, mismo p.

### Cotejo con SOMATOTYPE (agregados)
`node tools/check_soma_reports.mjs "../SOMATOTYPE"`: los conteos por categoría de los dos informes PDF se reproducen exactamente con los componentes almacenados:
- guarderos: 10 mesomorfo balanceado y 5 mesomorfo endomórfico;
- pasadores: 11 y 12 mesomorfo endomórfico.

Además, las 105 categorías guardadas en los `.soma` coinciden con `classify()` (E0–E1). SOMATOTYPE no informa una prueba de χ² en estos reportes: el contraste se validó con R y con casos calculados a mano.

### En navegador
- Pestaña Categorías con el ejemplo sintético: 13 filas, 9 categorías vacías excluidas, χ²(3) = 5,11, aviso de esperados bajos (50 % de celdas) y p por Monte Carlo con B y semilla.
- Clic en la zona «mesomorfo balanceado»: zona sombreada y conteos por grupo.

## Pendiente
- Exportación de tablas y figuras (E7).
- Panel de estilo por grupo y círculos de dispersión (E5).
- git no está instalado.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
