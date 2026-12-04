# Conciliador bancario

Una empresa que factura recibe transferencias con glosas desordenadas ("TEF 76123450-1 FERRETERIA LOS ANDES FACT 1001") y tiene que asociarlas a facturas a mano, en Excel. Mientras tanto, cobra facturas que quizá ya le pagaron. Este proyecto ataca las dos puntas: **ayuda al cliente a pagar con una referencia que se puede verificar** y **concilia lo que llega, explicando por qué**. Lo dudoso nunca se concilia solo.

Hecho en **TypeScript + SvelteKit (Svelte 5)**, con el núcleo en un módulo puro y probado (`src/lib/core`: sin DOM, sin `localStorage`, sin reloj). Todos los datos son ficticios.

![Conciliación](docs/conciliacion.png)

## El flujo

1. **Cobrar con referencia.** Cada factura tiene una referencia de pago `F{folio}-{dv}` (por ejemplo `F1001-4`). El dígito verificador usa módulo 11, el mismo cálculo del RUT, así que un error de tipeo se detecta en vez de pagarle a otra factura. La pantalla de **Cobranza** arma, por cliente, un mensaje cortés con la tabla de facturas y la petición de copiar la referencia en la glosa.
2. **Recibir.** Se carga la cartola (CSV). Los abonos idénticos se avisan como posible duplicado; no se eliminan, porque pueden ser dos pagos reales.
3. **Conciliar.** Cada par (abono, facturas) recibe un puntaje de 0 a 100 a partir de reglas independientes; cada regla deja una razón en español. Se manejan pagos agrupados, parciales, con diferencia pequeña (tolerancia) y notas de crédito.
4. **Revisar.** Una persona aprueba o rechaza lo dudoso. Todo queda en una bitácora que solo agrega; deshacer agrega una entrada inversa. "Aprobar y recordar pagador" guarda un alias para la próxima vez.
5. **Medir.** `npm run eval` genera datos con respuesta conocida y mide cuántos "automático" fueron errores.

![Revisión y bitácora](docs/revision.png)

## Cómo decide

Parte del principio contrario a la intuición: **ante la duda, "revisar", nunca "automático"**. Las tolerancias, los pagos parciales y los alias nunca producen "automático" por sí solos.

| Regla | Puntos | Notas |
|---|---:|---|
| Monto exacto (una factura) | +45 | Agrupado: +40 si la suma de varias facturas calza |
| Monto con tolerancia | +40 | Solo una factura; bloquea "automático" |
| Pago parcial | +30 | Exige RUT y folio en la glosa; bloquea "automático" |
| RUT válido (módulo 11) del cliente en la glosa | +30 | Con o sin puntos y guion |
| Referencia de pago válida (`F1001-4`) | +50 | Reemplaza al folio suelto (no se cuenta dos veces) |
| Folio de la factura en la glosa | +20 | +15 en pagos agrupados |
| Alias de pagador confirmado por una persona | +25 | Bloquea "automático" salvo que haya RUT, referencia o folio |
| Nombre del cliente en la glosa | hasta +15 | Sin tildes ni "SpA/Ltda" |
| Fecha dentro de 90 días de la emisión | +5 | |
| Folio de *otra* factura del mismo cliente en la glosa | −25 | Bloquea "automático" |
| Referencia válida de *otra* factura | −30 | Bloquea "automático" |
| Referencia con dígito verificador inválido | 0 | Bloquea "automático" en todo el abono: "¿error de tipeo?" |

Además: si dos candidatos quedan a menos de 5 puntos, el resultado es "revisar" y la razón nombra al rival. El umbral automático (80 por defecto) es ajustable; bajo 55 no se propone nada.

### Cobranza

- **No se cobra lo que quizá ya se pagó.** Una factura con un abono por revisar (o un parcial sin aprobar) queda fuera, con el motivo: "posible pago en revisión (abono del 05-11 por $1.428.000)".
- **Antigüedad**: por vencer (hasta el día del vencimiento), 1–30, 31–60, 61–90 y más de 90 días.
- **Prioridad explicable**: suma de saldo vencido × peso del tramo (1, 2, 3, 4) más la cantidad de facturas vencidas. Empate por RUT. La cuenta se muestra en pantalla.

![Cobranza](docs/cobranza.png)

## ¿Cómo sé que funciona?

`npm run eval` genera abonos y facturas ficticios con la respuesta correcta conocida (14 familias de casos: exacto, nombre truncado, RUT sin formato, folio suelto, montos repetidos, agrupado, folio contradictorio, ruido bancario, terceros, parcial, nota de crédito, tolerancia, referencia y alias) y compara lo decidido contra esa respuesta. El generador usa un PRNG propio con semilla: los números son reproducibles. Falla si la precisión de los "automático" baja de 99 % o si la semilla 1 tiene algún "automático" equivocado.

| Semilla | Abonos | Auto | Auto incorrectos | Precisión auto | Cobertura |
|---|---:|---:|---:|---:|---:|
| 1 | 300 | 102 | 0 | 100 % | 88,0 % |
| 2 | 300 | 103 | 0 | 100 % | 88,4 % |
| 3 | 300 | 95 | 0 | 100 % | 88,8 % |

Detalle por familia y limitaciones conocidas: [docs/metrics.md](docs/metrics.md). Son datos sintéticos; con una cartola real la precisión puede ser menor.

## Decisiones

Cada decisión de diseño que no venía especificada, con su contexto y la alternativa descartada, está en [docs/decisiones.md](docs/decisiones.md).

## Limitaciones

- **Datos sintéticos.** La precisión medida es la de un mundo simulado por mí. No se probó con una cartola bancaria real.
- **Sin servidor.** Los CSV y la bitácora se guardan en `localStorage` del navegador: no hay usuarios, ni respaldo, ni varias personas trabajando a la vez. Si se borra el almacenamiento, se pierde la bitácora.
- **La cobranza no envía nada.** Solo arma el texto y lo copia; no integra correo ni WhatsApp.
- **Cobertura de revisión.** Parte de lo que pasa por "revisar" lo decide una persona; con tolerancia activa, el caso de folio contradictorio puede proponer la factura equivocada (siempre en revisión). Detalle en `docs/metrics.md`.
- **Un abono, un tipo de calce.** No concilia un abono que combine varias facturas con parciales o notas de crédito a la vez.
- **Los alias dependen del nombre.** Dos pagadores con el mismo nombre se confundirían; por eso un alias nunca basta para "automático".
- **Sin zonas horarias ni UF.** "Hoy" es la fecha local del navegador y todo es CLP entero.

## Probar

```bash
npm install
npm test          # pruebas (Vitest)
npm run eval      # evaluación y docs/metrics.md
npm run check     # tipos
npm run dev       # http://localhost:5173
```

Formatos CSV (separador `;`): cartola `fecha;glosa;monto` y facturas `folio;rut;razon_social;monto;emision;vencimiento;tipo_dte;saldo;folio_referencia`. Ver `src/lib/data/`. Los montos se leen como pesos enteros y, ante formato dudoso o decimales distintos de cero, la fila se rechaza en vez de adivinarse.

## Estructura

```
src/lib/core/       núcleo puro: normalize, csv, rules, reconcile, reference, alias, ids, review, audit, export, collections
src/lib/eval/       generador sintético con semilla y métricas
src/lib/persist.ts  lectura/escritura validada de localStorage
src/lib/state.svelte.ts  estado compartido de la UI
src/routes/         Conciliar (+page) y Cobranza (cobranza/+page)
```
