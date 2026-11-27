# Etapa E5: estilo por grupo y círculos de dispersión

Fecha: 2026-11-26 · Versión: 0.5.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Panel «Estilo por grupo» | `index.html`, `src/ui/app.js` | Por grupo: forma (círculo, triángulo, cuadrado, rombo, cruz +, aspa ×), relleno sólido o vacío (solo formas cerradas), color de relleno y de contorno independientes, tamaño y grosor del trazo. Ajustes predefinidos: «un símbolo, distintos colores» y «un color, distintas formas» (alterna relleno sólido y vacío). Restablecer |
| Marcador de medias | `src/ui/symbols.js` (`meanLayers`, `drawMean`) | Mayor tamaño, borde adicional o ambos; el mismo dibujo en 2D, 3D y la leyenda (que muestra individuo y media) |
| Escala de grises | `src/ui/symbols.js` (`toGrey`, luminancia Rec. 709) | Vista previa aplicada a puntos, medias, círculos y leyendas |
| Coherencia | — | Un único objeto de estilo por grupo, guardado en el proyecto, alimenta 2D, 3D, leyenda y (en E7) las exportaciones |
| Círculos de dispersión | `src/core/overlap.js` | Centro: somatotipo medio proyectado (X̄, Ȳ). Radio: SDM = media de las SDD de los individuos a ese centro. SDD = √(3ΔX² + ΔY²), es decir, distancia euclidiana en el plano métrico (√3·X, Y). Se dibujan en ese mismo plano, porque la somatocarta usa 1 unidad X = √3 unidades Y: el cálculo y el dibujo comparten escala |
| Intersección | `src/core/geometry.js` (`circleOverlap`), `src/ui/chart2d.js` | Área de la lente en forma cerrada; casos separados, tangentes, secantes, contenidos y coincidentes. Sombreado con opacidad propia, independiente de la opacidad de los círculos |
| Tabla de solapamiento | pestaña Somatocarta | Por grupo: n, centro, radio y área. Por pareja: relación, área compartida (u²), % de la unión, % del círculo A, % del círculo B (cada denominador nombrado) y, por separado, personas dentro de ambos círculos sobre el n de la pareja |

### Decisiones documentadas
- **Denominadores:** unión, círculo A y círculo B, siempre identificados. El denominador publicado por Irurtia Amigó et al. (2009) no da 100 % en el caso de coincidencia total que describe el propio artículo; no se usa.
- **«Índice I de Ross»:** el término no se usa hasta verificar la fuente original.
- **SDD:** la fórmula proviene de fuentes secundarias (Ross y Wilson, 1973; Carter et al., 1983); el manual de Carter (2002) solo la define. Queda marcada como verificación secundaria en `referencias/NOTAS_fuentes.md`.
- **Datos:** los círculos se calculan con los puntos visibles en la somatocarta, es decir, con los filtros de grupo y de visita. Es un análisis descriptivo.

## Pruebas
`npm test`: **42/42** superadas. Nuevas:
- Círculo: centro = media proyectada; radio = media de SDD calculada a mano: (1 + 1 + √3 + √3)/4.
- Círculos separados (área 0), tangentes (d = 2r, área 0), coincidentes (100 % en los tres denominadores), contenidos (100 % del menor, 25 % del mayor y de la unión).
- Secantes con centros a distancia r: área igual a la lente analítica; % de la unión < % del círculo A.
- Personas en la intersección: 2 de 4 en el caso coincidente, porque dos puntos están a una SDD de √3, mayor que el radio de 1,37.

En navegador (ejemplo sintético): círculos y lente sombreada en 2D; tabla coherente (27,99 + 14,36 − 9,60 = 32,75 → 29,3 % de la unión; 34,3 % de A; 66,9 % de B; 12 de 43 personas en la intersección). También se comprobaron:
- los ajustes predefinidos;
- la edición de forma y relleno;
- el modo de media;
- la escala de grises;
- que el mismo estilo se use en 2D y 3D.

La consola no mostró errores.

## Pendiente
- E6: seguimiento longitudinal.
- E7: exportación de figuras (SVG, PNG y TIFF a 300 o 600 ppp) con estos estilos.
- Etiquetas de zonas en pantallas estrechas.
- git no está instalado.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
