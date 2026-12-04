# Conciliador bancario

Cruza los **abonos de una cartola bancaria** con las **facturas por cobrar** y propone qué pago corresponde a qué factura, explicando *por qué*. Lo dudoso no se concilia solo: queda marcado para revisión humana.

Mini proyecto en **TypeScript + SvelteKit (Svelte 5)**, con la lógica en un módulo puro y probado, pensado como ejemplo de cómo atacar un problema real de finanzas operativas en Chile (cobranza y conciliación).

![captura](docs/captura.png)

## Qué resuelve

Una empresa recibe transferencias con glosas desordenadas ("TEF 76123450-1 FERRETERIA LOS ANDES FACT 1001") y debe asociarlas a facturas. Hoy suele hacerse a mano en Excel. Este proyecto automatiza lo evidente y señala lo ambiguo.

## Cómo decide

Cada par (pago, facturas) recibe un puntaje de 0 a 100 a partir de señales independientes, y cada señal deja una razón legible:

| Señal | Puntos |
|---|---|
| Monto exacto (requisito: si no calza, no se propone) | 45 |
| RUT válido (módulo 11) del cliente en la glosa | +30 |
| Folio de la factura en la glosa | +20 |
| Nombre del cliente en la glosa (sin tildes ni "SpA/Ltda") | hasta +15 |
| Fecha dentro de 90 días de la emisión | +5 |
| **Evidencia en contra**: la glosa nombra el folio de *otra* factura del mismo cliente que no está en el grupo propuesto | −25, y nunca es *Automático* |

Detalles de las señales:

- **RUT**: se detecta con o sin puntos y guion, incluso pegado a letras (`RUT76123450-1`). Un número de 8-9 dígitos sin guion ni puntos solo cuenta como RUT si va precedido de `RUT`; si no, podría ser una cuenta u operación cuyo dígito verificador calza por azar.
- **Folio**: se comparan las rachas de dígitos de la glosa, *después de quitar los RUT* y sin ceros a la izquierda, contra el folio. `F1001`, `FACT 1001` y `N°1001` calzan; `10010` no, y el folio `1` no calza con el `-1` de un RUT.

- **Pagos agrupados**: un pago puede cubrir varias facturas del mismo cliente (se buscan combinaciones hasta 6 facturas).
- **Asignación voraz por puntaje**: cada pago y cada factura se usan una sola vez.
- **Ambigüedad**: si hay dos facturas idénticas del mismo cliente, el sistema no adivina; marca *Revisar*.
- **Umbral ajustable**: desde el puntaje configurado es *Automático*; entre 55 y ese umbral, *Revisar*.

## Formatos de monto aceptados

Los montos se interpretan como pesos enteros. Ante la duda se rechaza la fila (nunca se adivina):

| Entrada | Resultado |
|---|---|
| `$1.234.567`, `1234567`, `-1.000` | 1234567, 1234567, −1000 |
| `1.234.567,00` / `1,234,567.00` | 1234567 (con `.` y `,` el último separador es el decimal) |
| `1190000.00` | 1190000 (1-2 dígitos tras el único separador: decimal) |
| `1,190,000` / `1.190` | 1190000 / 1190 (exactamente 3 dígitos tras el separador: miles) |
| `1.190.000,50`, `1190000.5` | rechazado: decimales distintos de 0 (CLP es entero) |
| vacío, `$`, `1.23.456`, `12,3456` | rechazado |

Las filas con monto rechazado no se convierten en movimientos ni facturas.

## ¿Cómo sé que funciona?

`npm run eval` genera abonos y facturas ficticios con la respuesta correcta conocida (nueve familias de casos: pago exacto, solo nombre truncado, RUT sin formato, folio suelto, montos repetidos, pagos agrupados, folio contradictorio, ruido bancario y terceros) y compara lo que decide el conciliador contra esa respuesta. El generador usa un PRNG propio con semilla, así que los números son reproducibles. Corre dentro de `npm test` y en CI, y falla si la precisión de los "auto" baja de 99 % o si la semilla 1 tiene algún "auto" equivocado.

| Semilla | Abonos | Auto | Auto incorrectos | Precisión auto | Cobertura |
|---|---:|---:|---:|---:|---:|
| 1 | 300 | 124 | 0 | 100 % | 90 % |
| 2 | 300 | 122 | 0 | 100 % | 90 % |
| 3 | 300 | 127 | 0 | 100 % | 90 % |

El detalle por familia y las limitaciones conocidas están en [docs/metrics.md](docs/metrics.md). Ojo: son datos sintéticos; la precisión real con una cartola de verdad puede ser menor.

## Decisiones de diseño

- **Reglas explicables antes que un modelo**: en conciliación, quien revisa necesita saber el motivo, y un monto exacto + RUT es evidencia fuerte y barata. Un modelo de lenguaje podría añadirse *después* solo para los casos sin referencias, no para el camino principal.
- **Núcleo sin dependencias** (`src/lib/core`): se prueba sin navegador y se reutiliza desde un backend (Rails, Node) o un job.
- **Montos como enteros en CLP**, sin decimales, para evitar errores de coma flotante.

## Limitaciones (a propósito)

- Solo abonos totales: no maneja pagos parciales ni notas de crédito.
- Datos de ejemplo ficticios (empresas y RUT inventados pero con dígito verificador válido).
- Sin base de datos: el siguiente paso natural es persistir movimientos y conciliaciones en PostgreSQL y recibir cartolas por API o webhook.

## Probar

```bash
npm install
npm test          # pruebas del núcleo (Vitest)
npm run dev       # http://localhost:5173
```

Formatos CSV: `cartola.csv` (`fecha;glosa;monto`) y `facturas.csv` (`folio;rut;razon_social;monto;emision;vencimiento`). Ver `src/lib/data/`.

## Estructura

```
src/lib/core/normalize.ts   RUT, montos, texto
src/lib/core/reconcile.ts   puntaje, agrupación, asignación
src/lib/core/csv.ts         lectura de cartola y facturas
src/lib/core/*.test.ts      pruebas
src/routes/+page.svelte     interfaz
```
