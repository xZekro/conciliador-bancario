import { describe, expect, it } from 'vitest';
import { rutDv } from './normalize';
import { reconcile } from './reconcile';
import type { Invoice, Movement } from './types';

const inv = (o: Partial<Invoice> & { id: string }): Invoice => ({
	folio: o.id,
	rut: '76.123.450-1',
	razonSocial: 'Comercial Andes SpA',
	monto: 1_000_000,
	emision: '2026-10-01',
	vencimiento: '2026-10-31',
	tipoDte: 33,
	saldo: o.monto ?? 1_000_000,
	...o
});
const mov = (o: Partial<Movement> & { id: string }): Movement => ({ fecha: '2026-10-15', glosa: '', monto: 1_000_000, ...o });
const rut = (n: number) => `${n}-${rutDv(String(n))}`;

describe('pagos agrupados', () => {
	// 30 facturas del mismo cliente con montos distintos; el pago cubre tres de ellas.
	const invs = Array.from({ length: 30 }, (_, i) => inv({ id: `f${i}`, folio: String(3000 + i), monto: 100_000 + i * 13_337 }));
	const pick = [invs[2], invs[9], invs[21]];
	const total = pick.reduce((s, i) => s + i.monto, 0);

	it('un cliente con 30 facturas recibe una propuesta agrupada (antes se saltaba en silencio)', () => {
		const r = reconcile([mov({ id: 'm1', monto: total, glosa: 'TEF 76123450-1 COMERCIAL ANDES' })], invs);
		expect(r.matches).toHaveLength(1);
		const ids = r.matches[0].invoiceIds;
		expect(ids.length).toBeGreaterThanOrEqual(2);
		expect(ids.reduce((s, id) => s + (invs.find((i) => i.id === id)?.monto ?? 0), 0)).toBe(total);
	});
	it('con el RUT y los folios en la glosa elige exactamente el grupo pagado', () => {
		const glosa = `TEF 76123450-1 FACT ${pick.map((p) => p.folio).join(' ')}`;
		const r = reconcile([mov({ id: 'm1', monto: total, glosa })], invs);
		expect([...r.matches[0].invoiceIds].sort()).toEqual(pick.map((p) => p.id).sort());
		expect(r.matches[0].status).toBe('auto');
	});
	it('no busca grupos para un cliente que la glosa no nombra por RUT ni por folio', () => {
		const r = reconcile([mov({ id: 'm1', monto: total, glosa: 'TRANSFERENCIA VARIOS' })], invs);
		expect(r.matches).toHaveLength(0);
	});
	it('busca grupos del dueño de un folio que aparece en la glosa aunque falte el RUT', () => {
		const r = reconcile([mov({ id: 'm1', monto: total, glosa: `PAGO FACT ${pick[0].folio}` })], invs);
		expect(r.matches).toHaveLength(1);
		expect(r.matches[0].invoiceIds.length).toBeGreaterThanOrEqual(2);
	});
	it('respeta maxGroup', () => {
		const r = reconcile([mov({ id: 'm1', monto: total, glosa: 'TEF 76123450-1' })], invs, { maxGroup: 2 });
		expect(r.matches.every((m) => m.invoiceIds.length <= 2)).toBe(true);
	});
});

describe('rendimiento', () => {
	it('40 facturas idénticas del mismo cliente no hacen explotar la búsqueda (presupuesto de nodos)', () => {
		const same = Array.from({ length: 40 }, (_, i) => inv({ id: `f${i}`, folio: String(7000 + i), monto: 100_000 }));
		const t0 = performance.now();
		const r = reconcile([mov({ id: 'm1', monto: 600_000, glosa: 'TEF 76123450-1' })], same);
		expect(performance.now() - t0).toBeLessThan(1000);
		expect(r.matches[0].status).toBe('revisar'); // hay miles de combinaciones iguales: ambiguo
	});
	it('500 abonos contra 1.000 facturas terminan en menos de 1 s', () => {
		const ruts = Array.from({ length: 50 }, (_, i) => rut(76_000_000 + i * 137));
		// 50 clientes × 20 facturas: cada pago cubre una factura y nombra el RUT.
		const invs = Array.from({ length: 1000 }, (_, i) =>
			inv({ id: `f${i}`, folio: String(10_000 + i), rut: ruts[i % 50], monto: 50_000 + i * 997 })
		);
		const movs = Array.from({ length: 500 }, (_, i) =>
			mov({ id: `m${i}`, monto: invs[i * 2].monto, glosa: `TEF ${ruts[(i * 2) % 50]} PAGO` })
		);
		const t0 = performance.now();
		const r = reconcile(movs, invs);
		const ms = performance.now() - t0;
		expect(r.matches.length).toBeGreaterThan(450);
		expect(ms).toBeLessThan(1000);
	});
});
