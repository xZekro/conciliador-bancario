# Métricas del conciliador

Generado por `npm run eval` (`src/lib/eval/eval.test.ts`) con datos sintéticos etiquetados y tolerancia de $10. No editar a mano.

- **Precisión auto**: de los abonos que el sistema concilió solo, cuántos eran correctos. Un "auto" sobre un abono que no debía conciliarse, o sobre un caso ambiguo, cuenta como incorrecto.
- **Auto incorrectos**: el número que importa. Cada uno es un error que nadie revisó.
- **Cobertura**: abonos con respuesta esperada para los que hay una propuesta correcta (auto o revisar).
- **Cobertura auto**: abonos no ambiguos que se concilian sin intervención humana.

## Resultado general

| | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| semilla 1 | 300 | 117 | 0 | 100.0 % | 111 | 93.7 % | 88.8 % | 65.0 % |
| semilla 2 | 300 | 118 | 0 | 100.0 % | 110 | 91.8 % | 88.0 % | 65.6 % |
| semilla 3 | 300 | 117 | 0 | 100.0 % | 111 | 91.0 % | 87.6 % | 65.0 % |

## Por familia

### Semilla 1

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 54 | 54 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 36 | 0 | 0 | — | 36 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 24 | 24 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 21 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 27 | 18 | 0 | 100.0 % | 9 | 100.0 % | 100.0 % | 66.7 % |
| folio_contradictorio | 12 | 0 | 0 | — | 12 | 41.7 % | 41.7 % | — |
| ruido_bancario | 27 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 24 | 0 | 0 | — | 0 | — | — | — |
| parcial | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |
| nota_credito | 21 | 21 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| tolerancia | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |

### Semilla 2

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 54 | 54 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 36 | 0 | 0 | — | 36 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 24 | 24 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 21 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 27 | 19 | 0 | 100.0 % | 8 | 100.0 % | 100.0 % | 70.4 % |
| folio_contradictorio | 12 | 0 | 0 | — | 12 | 25.0 % | 25.0 % | — |
| ruido_bancario | 27 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 24 | 0 | 0 | — | 0 | — | — | — |
| parcial | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |
| nota_credito | 21 | 21 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| tolerancia | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |

### Semilla 3

| Familia | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exacto_rut_folio | 54 | 54 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| solo_nombre_truncado | 36 | 0 | 0 | — | 36 | 100.0 % | 100.0 % | 0.0 % |
| rut_sin_formato | 24 | 24 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| folio_corto | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | 0.0 % |
| montos_repetidos | 21 | 0 | 0 | — | 0 | — | 0.0 % | — |
| agrupado | 27 | 18 | 0 | 100.0 % | 9 | 100.0 % | 100.0 % | 66.7 % |
| folio_contradictorio | 12 | 0 | 0 | — | 12 | 16.7 % | 16.7 % | — |
| ruido_bancario | 27 | 0 | 0 | — | 0 | — | — | — |
| tercero_sin_relacion | 24 | 0 | 0 | — | 0 | — | — | — |
| parcial | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |
| nota_credito | 21 | 21 | 0 | 100.0 % | 0 | — | 100.0 % | 100.0 % |
| tolerancia | 18 | 0 | 0 | — | 18 | 100.0 % | 100.0 % | — |

## Limitaciones conocidas

- Los datos son sintéticos: los nombres, glosas y montos salen de un generador propio. La precisión medida es la de ese mundo simulado; con una cartola real puede ser menor.
- `montos_repetidos`: si dos clientes deben el mismo monto y la glosa no dice quién paga, el abono queda sin propuesta (el puntaje máximo es 50, bajo el mínimo de 55). Es lo conservador, pero deja el trabajo al humano.
- `solo_nombre_truncado` y `folio_corto` nunca llegan a "auto" (máximo ~70 puntos): sin RUT el sistema siempre pide revisión.
- `folio_contradictorio` con tolerancia activa: si la factura que cita la glosa difiere en $1 del abono, el sistema propone esa (tolerancia, "revisar") y no la de monto exacto. Es una ambigüedad real —el pagador dice una factura y el monto dice otra— y siempre queda en revisión, pero la propuesta puede ser la equivocada.
- Los abonos con ruido bancario o de terceros cuyo monto coincide por azar con una factura quedan sin propuesta porque no tienen RUT ni folio que los respalde; si lo tuvieran, el sistema no puede saber que es un tercero.
