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

- **Pagos agrupados**: un pago puede cubrir varias facturas del mismo cliente (se buscan combinaciones hasta 6 facturas).
- **Asignación voraz por puntaje**: cada pago y cada factura se usan una sola vez.
- **Ambigüedad**: si hay dos facturas idénticas del mismo cliente, el sistema no adivina; marca *Revisar*.
- **Umbral ajustable**: desde el puntaje configurado es *Automático*; entre 55 y ese umbral, *Revisar*.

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
npm test          # 11 pruebas (Vitest)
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
