# Métricas del conciliador

Generado por `npm run eval` (`src/lib/eval/eval.test.ts`) con datos sintéticos etiquetados. No editar a mano.

- **Precisión auto**: de los abonos que el sistema concilió solo, cuántos eran correctos. Un "auto" sobre un abono que no debía conciliarse, o sobre un caso ambiguo, cuenta como incorrecto.
- **Auto incorrectos**: el número que importa. Cada uno es un error que nadie revisó.
- **Cobertura**: abonos con respuesta esperada para los que hay una propuesta correcta (auto o revisar).
- **Cobertura auto**: abonos no ambiguos que se concilian sin intervención humana.

## Resultado general

| | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| semilla 1 | 300 | 124 | 0 | 100.0 % | 92 | 100.0 % | 90.0 % | 61.7 % |
| semilla 2 | 300 | 122 | 0 | 100.0 % | 94 | 100.0 % | 90.0 % | 60.7 % |
| semilla 3 | 300 | 127 | 0 | 100.0 % | 89 | 100.0 % | 90.0 % | 63.2 % |

## Por familia

### Semilla 1

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 75 | 75 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 45 | 0 | 0 | — | 45 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 30 | 30 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 21 | 0 | 0 | — | 21 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 24 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 30 | 19 | 0 | 100.0 % | 11 | 100.0 % | 100.0 % | 63.3 % |
| folio_contradictorio | 15 | 0 | 0 | — | 15 | 100.0 % | 100.0 % | — |
| ruido_bancario | 30 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 30 | 0 | 0 | — | 0 | — | — | — |

### Semilla 2

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 75 | 75 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 45 | 0 | 0 | — | 45 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 30 | 30 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 21 | 0 | 0 | — | 21 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 24 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 30 | 17 | 0 | 100.0 % | 13 | 100.0 % | 100.0 % | 56.7 % |
| folio_contradictorio | 15 | 0 | 0 | — | 15 | 100.0 % | 100.0 % | — |
| ruido_bancario | 30 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 30 | 0 | 0 | — | 0 | — | — | — |

### Semilla 3

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 75 | 75 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 45 | 0 | 0 | — | 45 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 30 | 30 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 21 | 0 | 0 | — | 21 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 24 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 30 | 22 | 0 | 100.0 % | 8 | 100.0 % | 100.0 % | 73.3 % |
| folio_contradictorio | 15 | 0 | 0 | — | 15 | 100.0 % | 100.0 % | — |
| ruido_bancario | 30 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 30 | 0 | 0 | — | 0 | — | — | — |

## Limitaciones conocidas

- Los datos son sintéticos: los nombres, glosas y montos salen de un generador propio. La precisión medida es la de ese mundo simulado; con una cartola real puede ser menor.
- `montos_repetidos`: si dos clientes deben el mismo monto y la glosa no dice quién paga, el abono queda sin propuesta (el puntaje máximo es 50, bajo el mínimo de 55). Es lo conservador, pero deja el trabajo al humano.
- `solo_nombre_truncado` y `folio_corto` nunca llegan a "auto" (máximo ~70 puntos): sin RUT el sistema siempre pide revisión.
- Los abonos con ruido bancario o de terceros cuyo monto coincide por azar con una factura quedan sin propuesta porque no tienen RUT ni folio que los respalde; si lo tuvieran, el sistema no puede saber que es un tercero.
