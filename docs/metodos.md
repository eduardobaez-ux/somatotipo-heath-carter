# Métodos implementados / Implemented methods

Referencia principal: Carter, J. E. L. (2002). *The Heath-Carter Anthropometric Somatotype – Instruction Manual* (versión web de 2003; las páginas citadas corresponden a ese PDF). La verificación de cada fuente está en `../../referencias/NOTAS_fuentes.md`.

## 1. Somatotipo decimal (`src/core/somatotype.js`)
| Componente | Ecuación | Fuente |
|---|---|---|
| Endomorfia | −0,7182 + 0,1451·X − 0,00068·X² + 0,0000014·X³, con X = (tríceps + subescapular + supraespinal) × 170,18 / talla | Carter 2002, pp. 7 y 17 |
| Mesomorfia | 0,858·húmero + 0,601·fémur + 0,188·(brazo flexionado − tríceps/10) + 0,161·(pantorrilla − pliegue de pantorrilla/10) − 0,131·talla + 4,5 | ídem |
| Ectomorfia | HWR = talla/∛masa; HWR ≥ 40,75 → 0,732·HWR − 28,58; 38,25 < HWR < 40,75 → 0,463·HWR − 17,63; HWR ≤ 38,25 → 0,1 | ídem |

Unidades de entrada: talla en cm, masa en kg, pliegues en mm, perímetros y diámetros en cm.

**Componente ≤ 0.** Se asigna 0,1 y se marca para revisión (`endo_le_zero`, `meso_le_zero` o `ecto_le_zero`). Con HWR ≤ 38,25 la ectomorfia vale 0,1 por definición y se marca `ecto_hwr_floor`.

**Precisión.** Todo se calcula en doble precisión, sin redondeos intermedios. Se guardan las medidas originales y los componentes sin redondear.

**Redondeo de presentación.**
- Somatotipo individual: 1 decimal por defecto.
- Tablas: decimales configurables (por defecto, 2 para medias y DE, 2 para estadísticos y 3 para p).
- El redondeo es «mitad hacia afuera», con una corrección de 1e−9 frente a artefactos binarios (1,25 → 1,3).

**Compatibilidad con SOMATOTYPE.**
- El programa clásico guarda los componentes con 1 decimal.
- En la base BJJ, la mesomorfia, la ectomorfia y el HWR coinciden siempre a 1 decimal (2 en el caso del HWR).
- La endomorfia de algunos perfiles se guardó sin corrección por talla: la aplicación lo detecta en la auditoría, pero no lo replica.

## 2. Somatocarta (`src/core/geometry.js`, `src/core/zones.js`)
- X = ecto − endo; Y = 2·meso − endo − ecto (p. 8).
- Se dibuja en el plano métrico (√3·X, Y): una unidad X ocupa √3 unidades Y, como en la somatocarta estándar. El contorno es el triángulo de Reuleaux que pasa por 7-1-1, 1-7-1 y 1-1-7.
- Las diferencias entre componentes dependen solo de X e Y, así que los límites de las 13 categorías son rectas exactas: X = ±0,5 y ±1; Y = −X ± 1 y ±2; Y = X ± 1 y ±2.
- Vista 3D: ejes de endomorfia, mesomorfia y ectomorfia con igual escala por unidad y origen en 0-0-0 (p. 11).

## 3. Categorías (`src/core/classify.js`)
«Igual» significa que dos componentes no difieren más de media unidad (≤ 0,5, inclusivo; p. 10). La regla tiene dos ajustes, en la pestaña Categorías, que quedan registrados en tablas, nota de métodos y manifiesto.

**Precisión**
- **Componentes sin redondear** (por defecto). Es lo que hace el programa clásico: reproduce la categoría guardada en 660/660 perfiles de fútbol y 105/105 de BJJ. Clasificar componentes redondeados a 0,1 reproduce solo 640/660. Por ejemplo, 2,94–5,41–2,36 se muestra 2,9–5,4–2,4, pero sus componentes menores difieren en 0,58: es «mesomorfo endomórfico», no «balanceado».
- **Componentes redondeados a 0,1.** Se compara en décimas enteras.

En ambos casos los umbrales 0,5 y 1,0 son inclusivos, con tolerancia 1e−9 frente a la aritmética binaria. Las evaluaciones importadas solo con componentes almacenados (sin medidas) se clasifican con esos valores, que ya vienen redondeados.

**Orden de las reglas**
- **Manual de Carter (2002)** (por defecto):
  1. central (ningún componente difiere más de 1,0 de los otros dos);
  2. dos mayores iguales → mesomorfo-endomorfo, mesomorfo-ectomorfo o endomorfo-ectomorfo;
  3. dominante con los otros dos iguales → «X balanceado»;
  4. resto → «X Y-ico».
- **Compatible con SOMATOTYPE:** la regla de la pareja va antes que «central», y un perfil es central solo si además el tercer componente está a ≤ 0,5 de los dos mayores. Difiere del manual solo cuando los dos mayores son iguales y el tercero está entre 0,5 y 1,0 por debajo. En la base de fútbol hay un caso (1,61 / 2,25 / 2,27), guardado como «mesomorfo-ectomorfo». Con este orden y precisión completa se reproducen 660/660 categorías.

La numeración 1–13 sigue la clave del programa clásico.

## 4. Distancias y dispersión
- **SAD** = √(Δendo² + Δmeso² + Δecto²), en unidades de componente.
- **SAM** = Σ SAD(i, media del grupo)/n.
- **SAV** = Σ SAD²/n; DE de los somatotipos = √SAV (p. 17).
- **SDD** = √(3ΔX² + ΔY²). Es la distancia en el plano métrico. La fórmula no aparece impresa en el manual de 2002: procede de fuentes secundarias (Ross y Wilson, 1973; Carter et al., 1983).
- **SDM** = media de las SDD al somatotipo medio proyectado.

## 5. Comparación de grupos independientes (`src/core/compare.js`, `src/core/stats.js`)
- **Una evaluación por atleta.** Regla «primera» (por defecto), «última» o «visita N». Se informan los empates, los excluidos y los atletas en más de un grupo. Con «todas», si hay repetidos, los contrastes se bloquean.
- **Descriptivos:** n, media ± DE (divisor n − 1), somatotipo medio, SAM, SAV y HWR.
- **SANOVA** (Carter et al., 1983; p. 17):
  - SC entre = Σ nⱼ·SAD(media j, media global)²;
  - SC dentro = Σ Σ SAD(i, media j)²;
  - la media global es la de todos los individuos.
- **Grados de libertad:** Carter (k − 1, N − k), por defecto y como en SOMATOTYPE; o Cressie et al. (1986): 3(k − 1), 3(N − k). El manual (pp. 13–14) recomienda la primera opción; la elección queda registrada.
- **p:** distribución F mediante la beta incompleta regularizada (fracción continua de Lentz). Con dos grupos, t² = F (razón t de Carter).
- **También se calculan:**
  - ANOVA de un factor por componente y para el HWR;
  - ANOVA de las SAD al centro propio (diferencias de dispersión);
  - pares con p ajustado por Holm cuando k > 2.

## 6. Distribución por categorías (`src/core/categories.js`)
- Tabla 13 × grupos con n (%) del total válido de cada grupo. Conserva los ceros.
- **χ² de Pearson:**
  - excluye las categorías vacías en todos los grupos;
  - gl = (r′ − 1)(c − 1);
  - V de Cramér = √(χ²/(N·(min(r′, c) − 1)));
  - informa las celdas con esperado < 5 (regla de Cochran).
- **Monte Carlo:** hipótesis nula condicionada a ambos márgenes, simulada por permutación de las etiquetas de grupo.
  - p = (1 + nº de X²simulados ≥ X²observado·(1 − 64ε)) / (B + 1), como `chisq.test` de R.
  - Generador mulberry32 con semilla. B y la semilla quedan registrados.

## 7. Círculos de dispersión y solapamiento (`src/core/overlap.js`)
Adaptado de Irurtia Amigó et al. (2009):

- **Centro:** el somatotipo medio proyectado. **Radio:** la SDM. Ambos se calculan y se dibujan en el mismo plano métrico.
- **Área compartida:** se calcula con la fórmula exacta de la lente y se informa en unidades² respecto de tres denominadores identificados: la unión, el círculo A y el círculo B.
- **Denominador publicado:** el de Irurtia Amigó et al. no da 100 % cuando los dos círculos coinciden por completo, aunque el artículo describe ese caso; aquí no se usa.
- **«Índice I de Ross»:** el término queda reservado hasta verificar la fuente original.
- **Personas en la intersección:** el porcentaje de personas con su somatopunto dentro de ambos círculos se informa aparte, porque es otra medida.

## 8. Seguimiento longitudinal (`src/core/longitudinal.js`)
- Visitas ordenadas por fecha y luego por número de visita.
- Cambios por componente y SAD entre visitas consecutivas.
- **Distancia migratoria:** MD = Σ SAD consecutivas (p. 17).
- **SAD neta:** entre la primera y la última evaluación.
- **Matriz de transición** 13 × 13 entre dos visitas emparejadas por ID.

## 9. Importación de datos procesados (formato SOMATOTYPE) — `src/io/somaformat.js`
- **Entradas aceptadas:** `.xlsx`/`.csv` con las 35 columnas del programa (First Name … Y-Val; columnas extra ignoradas), su exportación `.txt` y documentos `.soma`. Se detectan automáticamente o se eligen en «Formato de entrada».
- **Opciones de conversión** (visibles en la vista previa):
  - columna que define el grupo y la posición, incluida la división de «Sport» en la parte anterior y posterior a «_» (p. ej., «FUTBOL Sub 20_Volantes» → grupo «Sub 20», posición «Volantes»);
  - identificador: nombre y apellido (solo en el equipo) o seudónimo HMAC con sal del proyecto;
  - componentes: recalcular con Carter (2002) cuando están las 10 medidas, y si no usar los almacenados; o usar siempre los almacenados.
- **Unificación de etiquetas:** opcional y transparente, con la lista de cambios visible.
  - Se unifican mayúsculas, singular/plural, errores de una letra (solo en palabras de 5 o más letras sin dígitos, de modo que «C/L», «15/17» o «A/B» nunca se fusionan), marcas de dato faltante («SIN DATO») y el prefijo común («FUTBOL »).
  - En un empate de frecuencia, se elige la forma más larga y luego el orden alfabético.
- **Visitas:** se numeran por el orden de las fechas distintas de cada atleta (proyecto e importación).
- **Controles de la salida almacenada:**
  - X/Y guardados frente a los calculados desde los componentes (tolerancia 0,1 en X y 0,2 en Y, el efecto máximo del redondeo);
  - categoría guardada frente a la calculada;
  - HWR guardado frente a talla/∛masa.
- **Resumen de concordancia:** motor frente a valores almacenados en las filas con las 10 medidas, incluida la detección de endomorfia guardada sin corrección por talla.

## 10. Validación de datos y duplicados (`src/core/model.js`, `src/core/duplicates.js`)
- El mismo validador sirve para la carga manual, la importación CSV/XLSX, los proyectos y la auditoría.
- Rango duro → la fila se rechaza; rango blando → advertencia. Los rangos están en `diccionario_datos.md`.
- **Duplicados:** solo se marcan para revisión; nunca se eliminan.

| Clase | Criterio |
|---|---|
| Exacto | Todos los campos idénticos |
| Mismo atleta, fecha y visita | Con otra diferencia (p. ej., el grupo) |
| Mismo atleta y fecha | Distinta visita |
| Mismas 10 medidas | En otra fecha |

## 11. Exportaciones (`src/export/*`, `src/io/*`)
- **Figuras:**
  - SVG en puntos tipográficos, con ancho físico en cm;
  - PNG con `pHYs` y TIFF RGB con XResolution/YResolution;
  - píxeles = cm/2,54 × ppp; 1 px de pantalla = 0,75 pt.
- **Tablas:** DOCX de tres líneas; XLSX con estilos; CSV con «;» en español.
- **Manifiesto de reproducibilidad:** versión, reglas, filtros, parámetros y huella SHA-256 de las medidas, independiente del orden.
- **Archivos de intercambio:** encabezados en inglés `snake_case`, punto decimal, fechas ISO 8601 y UTF-8. Los informes usan el formato regional del idioma de exportación.

## 12. Estadísticos en la figura, tabla maestra y somatocarta de categorías (v0.11.0)
- **Estadísticos en la somatocarta.** Dentro de la figura van solo el somatotipo medio junto a cada media (las etiquetas que se superpondrían se apilan con líneas guía) y, si se pide, la SAM de cada grupo en la leyenda. SANOVA y χ² de categorías no se dibujan: van en un texto de leyenda bajo la somatocarta, en el idioma de exportación, listo para copiar, que también se guarda en el ZIP (`figuras/leyenda_somatocarta.txt`). Todo se calcula sobre exactamente las evaluaciones dibujadas; las pruebas se omiten, con aviso, si un atleta aparece más de una vez. Los rótulos de endomorfia y ectomorfia se escriben en diagonal, sobre la prolongación de su eje y fuera del contorno.
- **Tabla maestra** (`src/core/master.js`). Compara por grupo, por posición o por grupo × posición, con la misma regla de una evaluación por atleta de la pestaña Grupos. Filas: edad, talla, masa, HWR, los tres componentes (media ± DE; ANOVA de un factor), somatotipo medio (SANOVA) y SAM ± DE de las SAD (ANOVA sobre las SAD). Columnas: un nivel por columna con su letra, total, F (gl), p y η² (SC entre / SC total). Un asterisco en la variable marca p < α. Los superíndices indican diferencia con la columna de esa letra, según comparaciones por pares con la varianza combinada del ANOVA y ajuste de Holm; en el somatotipo medio se usa SANOVA por pares con Holm. El pie de tabla reúne la SANOVA global, el χ² de categorías (con p por Monte Carlo cuando corresponde), los n disponibles por variable y las exclusiones. Las columnas con n por debajo del mínimo elegido (2 por defecto) se excluyen y se nombran en el pie. La tabla se copia como tabla para Word o Excel y es la tabla 1 de la exportación.
- **Somatocarta de categorías.** Cada una de las 13 zonas se sombrea con una escala secuencial de un solo tono (claro → oscuro) proporcional al porcentaje de evaluaciones del panel en esa categoría; el blanco se reserva para las zonas vacías y la escala es común a todos los paneles. Usa la misma tabla que la pestaña Categorías (misma regla por atleta y misma regla de clasificación). El valor de cada zona se escribe en el centroide de la parte de la zona que queda dentro del contorno de la somatocarta.

## 13. Figura compuesta (`src/export/layout.js`, `src/export/distchart.js`)
- Paneles posibles: somatocarta con todos los datos (individuos y medias), somatocarta solo con medias, distribución de categorías «limpia» y distribución sombreada. Las somatocartas usan los grupos y la visita elegidos en la pestaña Somatocarta. Las distribuciones usan la tabla de la pestaña Categorías: una evaluación por atleta según la pestaña Grupos y la regla de clasificación activa.
- **Distribución limpia.** Se dibujan el contorno, los tres ejes (sólidos hasta los vértices y prolongados con línea punteada fuera del contorno) y, fuera del contorno, el «% (n)» de cada categoría con casos, en la dirección del centroide de su zona; la categoría central va al centro. Las zonas pueden sombrearse con la misma escala secuencial de la somatocarta de categorías, común a todos los paneles de distribución.
- **Composición.** Cuadrícula de 1 a 4 columnas; un panel puede ocupar varias columnas. Cada panel se genera al ancho final de su celda, de modo que los tamaños de letra en puntos son exactos, y se anida en el SVG final. Los paneles se rotulan A, B, C… (o (A), a, o sin letras). Hay una leyenda común de grupos opcional. Se exporta en SVG, PNG o TIFF a la resolución de la pestaña Exportar. La app genera también un texto de leyenda que describe cada panel y las reglas de selección; ese texto va en el ZIP para manuscrito.

## 14. Rótulos de los ejes (`src/export/axislabels.js`)
Cinco modos, elegibles por separado para la somatocarta única (pestaña Somatocarta, que también rige la somatocarta de categorías) y para la figura compuesta:
- palabra completa;
- abreviatura (ENDO, MESO, ECTO);
- siluetas;
- silueta con abreviatura;
- sin rótulos.

Las siluetas son dibujos propios y simples: corporal redondeado para endomorfia, tronco en V para mesomorfia y figura delgada para ectomorfia. Todos los rótulos quedan fuera del contorno: mesomorfia sobre su vértice, endomorfia y ectomorfia sobre la prolongación de su eje. Los márgenes se calculan con el modo elegido, así que con rótulos cortos o siluetas la somatocarta ocupa más del ancho del panel. Valores por defecto: palabra completa en la somatocarta única y abreviatura en la figura compuesta.

## Referencias
Verificada contra la fuente: Carter (2002), en `referencias/`. DOI de Heath y Carter (1967), Cressie et al. (1986) e Irurtia Amigó et al. (2009) tomados del encargo. Los demás datos bibliográficos se escribieron sin acceso al texto y deben **verificarse** antes de citarlos (marcados con †).

- Carter, J. E. L. (2002). *The Heath-Carter anthropometric somatotype: Instruction manual*. San Diego State University.
- † Heath, B. H., & Carter, J. E. L. (1967). A modified somatotype method. *American Journal of Physical Anthropology, 27*(1), 57–74. https://doi.org/10.1002/ajpa.1330270108
- † Carter, J. E. L., Ross, W. D., Duquet, W., & Aubry, S. P. (1983). Advances in somatotype methodology and analysis. *Yearbook of Physical Anthropology, 26*.
- † Cressie, N. A. C., Withers, R. T., & Craig, N. P. (1986). https://doi.org/10.1002/ajpa.1330290509 (título y páginas por verificar).
- † Irurtia Amigó, A., et al. (2009). https://doi.org/10.1016/S1886-6581(09)70104-5 (autores completos, título y revista por verificar).
- † Ross, W. D., & Wilson, B. D. (1973). A somatotype dispersion index. *Research Quarterly, 44*.
