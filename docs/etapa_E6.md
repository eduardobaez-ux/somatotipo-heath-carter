# Etapa E6: seguimiento longitudinal

Fecha: 2026-11-26 · Versión: 0.6.0

## Implementado
| Elemento | Archivo | Detalle |
|---|---|---|
| Trayectoria | `src/core/longitudinal.js` (`trajectory`) | Busca por ID estable y ordena por fecha y luego por número de visita. Por visita: cambios por componente y SAD con la anterior. Distancia migratoria (MD) = Σ SAD consecutivas (Carter, 2002, p. 17). SAD neta = SAD(primera, última). También fechas, número de evaluaciones, periodo en días, cambio total por componente, categoría de cada visita y aviso de empates (misma fecha y visita) |
| Atletas con seguimiento | `allTrajectories` | Todos los atletas con 2 o más evaluaciones: n, primera y última fecha, días, MD y SAD neta |
| Matriz de transición | `transitionMatrix` | 13 × 13 entre dos visitas elegidas («primera», «última» o visita N), emparejadas por ID. Informa parejas, sin cambio de categoría, atletas solo en una de las dos visitas y selecciones ambiguas |
| Dibujo de trayectorias | `src/ui/tracks.js` | Línea con flechas en el sentido cronológico; etiqueta «V1, V2…»; inicio con marcador hueco y «inicio»; término con marcador sólido y «término». Usa el estilo del grupo. El mismo código sirve en 2D (somatocarta) y 3D (proyección) |
| Pestaña **Seguimiento** | `index.html`, `src/ui/app.js` | Búsqueda de ID con sugerencias; somatocarta 2D/3D propia; opción «Ajustar a la trayectoria» (encuadra la 2D en el recorrido); tablas de evaluaciones, cambios consecutivos, resumen y atletas con seguimiento (clic en una fila para abrirlo); matriz de transición con solo las categorías no vacías. Respeta el filtro de grupos |

## Corrección derivada
Al dibujar un lienzo oculto, la escala resultaba negativa y `arc` lanzaba un error. Ahora los gráficos no dibujan mientras están ocultos (se dibujan al mostrarse) y la escala se acota a un valor positivo.

## Pruebas
`npm test`: **46/46** superadas. Nuevas:
- Atleta con visitas desordenadas, 2-3-4 → 3-4-5 → 3-5-4: SAD √3 y √2, MD = √3 + √2, SAD neta = √5, cambios (0, +1, −1), 304 y 151 días.
- Una sola visita: MD = 0 y SAD neta = 0; `allTrajectories` solo incluye atletas con 2 o más evaluaciones.
- Matriz de transición calculada a mano: una pareja estable, una que cambia y un atleta sin pareja en cada visita.
- **Fixture sintético `synthetic_followup.csv`** (dos grupos; un atleta con tres visitas en orden alterado; la primera son las medidas del sujeto 573 de Carter), procesado por el importador normal. Se comprueban el orden cronológico, el somatotipo 1,6–5,4–3,2, MD = suma de SAD, MD ≥ SAD neta y el periodo.

En navegador (ejemplo sintético, atleta T0001 con 3 visitas):
- tablas coherentes: MD = 0,21 + 0,21 = 0,42;
- categoría de mesomorfo endomórfico a mesomorfo balanceado y matriz «primera → última» con 1 pareja;
- trayectoria en 2D (ajustada) y en 3D;
- recorrido por todas las pestañas sin errores.

## Pendiente
- E7: tablas y figuras para manuscritos (DOCX, XLSX, CSV; SVG, PNG y TIFF con resolución) y «Exportar para manuscrito».
- Superposición de trayectorias sobre la somatocarta principal (por ahora están en la pestaña Seguimiento).
- git no está instalado.

## Abrir la aplicación
```bash
python3 tools/serve.py 8765
```
