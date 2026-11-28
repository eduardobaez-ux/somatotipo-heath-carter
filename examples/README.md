# Ejemplos sintéticos (v0.12.0)

Todos los datos de esta carpeta son **sintéticos**: no corresponden a personas reales. Se generan con

```bash
node tools/examples.mjs
```

| Archivo | Contenido |
|---|---|
| `plantilla_futbol_vacia.xlsx` / `plantilla_futbol_completada.xlsx` | Plantilla maestra con fecha de nacimiento, nacionalidad (atleta) y posición de juego (por visita): 16 atletas, 1 a 3 visitas, una fila inválida (nacimiento posterior a la evaluación y una posición fuera de la lista). |
| `plantilla_bjj_vacia.xlsx` / `plantilla_bjj_completada.xlsx` | Fecha de nacimiento, nacionalidad, etnia (sensible; con «Prefiere no responder» y faltantes) y estilo de lucha (por visita). BJJ-01 tiene 9 visitas en siete años, con intervalos irregulares, dos visitas casi coincidentes, una visita que coincide con otra posterior y un regreso hacia el perfil inicial. Incluye una fila con fecha inválida. |
| `figuras/figura_trayectoria_con_numeros.*` | Figura compuesta (SVG y PNG a 300 ppp, 17 cm): A = somatocarta completa; B = ampliación con recuadro de orientación, números de visita y distancias. |
| `figuras/figura_trayectoria_sin_numeros.*` | La misma figura sin números de visita. |
| `figuras/leyenda_*.txt` | Texto de leyenda generado por la aplicación. |

## Reproducir las figuras de trayectoria
1. Abra la aplicación (`python3 tools/serve.py 8765`) y, en **Datos**, pulse «Nuevo proyecto».
2. En **Campos del proyecto**, active los ejemplos «BJJ: estilo de lucha», «Nacionalidad» y «Etnia / autoidentificación». En el campo de etnia agregue las opciones «Mapuche» y «Ninguna».
3. Importe `plantilla_bjj_completada.xlsx`: 21 filas válidas y 1 con error (fecha inválida). Pulse «Importar filas válidas».
4. En **Seguimiento**, escriba `BJJ-01`. La tabla resumen muestra distancia migratoria acumulada = 3,76 y SAD neta = 0,29.
5. En **Figura compuesta**, deje dos paneles de tipo «Trayectoria longitudinal» con el atleta BJJ-01 y el alias «Atleta BJJ»:
   - A: sin ajuste a la trayectoria, distancias en la leyenda;
   - B: con ajuste a la trayectoria, distancias en el panel.

   Use 2 columnas, 17 cm, letra de 8 pt, rótulos abreviados y las 13 zonas visibles. Active o desactive «Mostrar números de visita» en cada panel.
6. Exporte en SVG, PNG o TIFF (300 ppp en la pestaña Exportar). Las distancias de la figura y de su leyenda coinciden con las de Seguimiento.
