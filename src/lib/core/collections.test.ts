import { describe, expect, it } from 'vitest';
import { collectionMessage, buildCollections, tramoDe } from './collections';
import { reconcile } from './reconcile';
import { applyDecisions } from './review';
import { addDays } from '../eval/generate';
import type { Invoice, Movement } from './types';

let n = 0;
const inv = (o: Partial<Invoice> = {}): Invoice => ({
	id: `f${++n}`,
	folio: '1001',
	rut: '76.123.450-1',
	razonSocial: 'Comercial Andes SpA',
	monto: 1_000_000,
	emision: '2026-08-01',
	vencimiento: '2026-08-31',
	tipoDte: 33,
	saldo: o.monto ?? 1_000_000,
	...o
});
const mov = (o: Partial<Movement> = {}): Movement => ({ id: `m${++n}`, fecha: '2026-11-05', glosa: '', monto: 1_000_000, ...o });
const HOY = '2026-12-04';
const build = (invoices: Invoice[], movements: Movement[] = []) => {
	const result = reconcile(movements, invoices);
	return buildCollections({ invoices, movements, result, decisions: [], hoy: HOY });
};

describe('tramos de antigüedad', () => {
	it.each([
		[-5, 'por vencer'],
		[0, 'por vencer'],
		[1, '1-30'],
		[30, '1-30'],
		[31, '31-60'],
		[60, '31-60'],
		[61, '61-90'],
		[90, '61-90'],
		[91, '>90']
	] as const)('%i días de atraso → %s', (dias, tramo) => expect(tramoDe(dias)).toBe(tramo));

	it('buildCollections usa la fecha de hoy inyectada: vence hoy = por vencer; ayer = 1-30', () => {
		const hoy = build([inv({ vencimiento: HOY }), inv({ folio: '1002', vencimiento: addDays(HOY, -1) })]).clientes[0].facturas;
		expect(hoy.map((f) => [f.folio, f.dias, f.tramo])).toEqual([['1002', 1, '1-30'], ['1001', 0, 'por vencer']]);
	});
});

describe('exclusión de facturas con posible pago', () => {
	it('un abono por revisar excluye la factura, con el motivo', () => {
		const f = inv({ monto: 1_428_000 });
		const m = mov({ monto: 1_428_000, glosa: 'TRANSF COMERCIAL ANDES' });
		const r = reconcile([m], [f]);
		expect(r.matches[0].status).toBe('revisar');
		const c = buildCollections({ invoices: [f], movements: [m], result: r, decisions: [], hoy: HOY });
		expect(c.clientes).toEqual([]);
		expect(c.excluidas).toEqual([expect.objectContaining({ folio: '1001', motivo: 'posible pago en revisión (abono del 05-11 por $1.428.000)' })]);
	});
	it('un pago parcial sin aprobar excluye la factura aunque quede saldo', () => {
		const f = inv({ monto: 1_000_000 });
		const m = mov({ monto: 400_000, glosa: 'TEF 76123450-1 FACT 1001' });
		const r = reconcile([m], [f]);
		expect(r.matches[0].kind).toBe('parcial');
		const c = buildCollections({ invoices: [f], movements: [m], result: r, decisions: [], hoy: HOY });
		expect(c.clientes).toEqual([]);
		expect(c.excluidas).toHaveLength(1);
	});
	it('aprobado el parcial, se cobra solo lo que queda', () => {
		const f = inv({ monto: 1_000_000 });
		const m = mov({ monto: 400_000, glosa: 'TEF 76123450-1 FACT 1001' });
		const r = reconcile([m], [f]);
		const d = [{ movementId: m.id, invoiceIds: [f.id], accion: 'aprobar' as const }];
		const c = buildCollections({ invoices: [f], movements: [m], result: applyDecisions(r, d, { movements: [m], invoices: [f] }), decisions: d, hoy: HOY });
		expect(c.excluidas).toEqual([]);
		expect(c.clientes[0].facturas[0].saldo).toBe(600_000);
	});
	it('rechazado el pago, la factura vuelve a cobrarse completa (con o sin aplicar las decisiones antes)', () => {
		const f = inv();
		const m = mov({ glosa: 'TRANSF COMERCIAL ANDES' });
		const r = reconcile([m], [f]);
		const d = [{ movementId: m.id, invoiceIds: [f.id], accion: 'rechazar' as const }];
		const sinAplicar = buildCollections({ invoices: [f], movements: [m], result: r, decisions: d, hoy: HOY });
		const aplicado = buildCollections({ invoices: [f], movements: [m], result: applyDecisions(r, d, { movements: [m], invoices: [f] }), decisions: d, hoy: HOY });
		expect(sinAplicar).toEqual(aplicado);
		expect(aplicado.clientes[0].totalSaldo).toBe(1_000_000);
	});
	it('un pago automático la saca de la cobranza sin excluirla', () => {
		const f = inv();
		const m = mov({ glosa: 'TEF 76123450-1 FACT 1001 COMERCIAL ANDES' });
		const c = build([f], [m]);
		expect(c.clientes).toEqual([]);
		expect(c.excluidas).toEqual([]);
	});
	it('las notas de crédito no se cobran y rebajan la factura', () => {
		const f = inv({ folio: '1001' });
		const nc = inv({ folio: '1002', tipoDte: 61, monto: 300_000, folioReferencia: '1001' });
		const c = build([f, nc]);
		expect(c.clientes[0].facturas.map((x) => [x.folio, x.saldo])).toEqual([['1001', 700_000]]);
	});
});

describe('prioridad explicable', () => {
	const A = { rut: '76.123.450-1', razonSocial: 'Andes SpA' };
	const B = { rut: '79.456.780-8', razonSocial: 'Maipo SA' };
	it('suma saldo vencido × peso del tramo más la cantidad de vencidas', () => {
		const c = build([
			inv({ ...A, folio: '1', vencimiento: addDays(HOY, -10), monto: 1_000_000 }), // 1-30 ×1
			inv({ ...A, folio: '2', vencimiento: addDays(HOY, -100), monto: 500_000 }), // >90 ×4
			inv({ ...A, folio: '3', vencimiento: addDays(HOY, 5), monto: 9_000_000 }) // por vencer: no suma
		]).clientes[0];
		expect(c.prioridad).toMatchObject({ ponderado: 3_000_000, vencidas: 2, puntaje: 3_000_002 });
		expect(c.prioridad.explicacion).toBe('$1.000.000 × 1 (tramo 1-30) + $500.000 × 4 (tramo >90) = $3.000.000, más 2 por cantidad de facturas vencidas');
		expect(c.totalVencido).toBe(1_500_000);
		expect(c.totalSaldo).toBe(10_500_000);
	});
	it('ordena de mayor a menor prioridad y el empate se resuelve por RUT', () => {
		const venc = addDays(HOY, -10);
		const c = build([inv({ ...B, folio: '1', vencimiento: venc }), inv({ ...A, folio: '2', vencimiento: venc })]);
		expect(c.clientes.map((x) => x.rut)).toEqual(['76.123.450-1', '79.456.780-8']);
		const d = build([inv({ ...A, folio: '1', vencimiento: venc }), inv({ ...B, folio: '2', vencimiento: addDays(HOY, -40) })]);
		expect(d.clientes.map((x) => x.rut)).toEqual(['79.456.780-8', '76.123.450-1']);
	});
	it('es determinista: el orden de entrada no cambia el resultado', () => {
		const xs = [inv({ ...A, folio: '1', vencimiento: addDays(HOY, -10) }), inv({ ...B, folio: '2', vencimiento: addDays(HOY, -10) }), inv({ ...A, folio: '3', vencimiento: addDays(HOY, 3) })];
		expect(build([...xs].reverse())).toEqual(build(xs));
	});
});

describe('mensaje de cobranza', () => {
	it('texto cortés con tabla, total y la petición de la referencia', () => {
		const c = build([
			inv({ folio: '1001', monto: 1_190_000, vencimiento: '2026-11-01' }),
			inv({ folio: '1009', monto: 452_200, vencimiento: '2026-11-20' })
		]).clientes[0];
		expect(collectionMessage(c, c.facturas, HOY)).toMatchInlineSnapshot(`
			"Estimados Comercial Andes SpA:

			Junto con saludar, le escribimos para recordarle que, al 04-12-2026, tiene 2 facturas pendientes de pago:

			Folio  Vencimiento       Saldo  Referencia
			1001   01-11-2026   $1.190.000  F1001-4
			1009   20-11-2026     $452.200  F1009-K

			Total por pagar: $1.642.200

			Le agradeceremos regularizar los pagos a la brevedad. Para poder identificarlos, indique la referencia en la glosa de la transferencia.

			Si ya efectuó el pago, por favor haga caso omiso de este mensaje y avísenos para actualizar nuestros registros.

			Saludos cordiales."
		`);
	});
	it('con una sola factura habla en singular', () => {
		const c = build([inv({ folio: '1001' })]).clientes[0];
		const t = collectionMessage(c, c.facturas, HOY);
		expect(t).toContain('tiene una factura pendiente');
		expect(t).toContain('indique la referencia en la glosa de la transferencia');
	});
});
