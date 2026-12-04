import { describe, expect, it } from 'vitest';
import { generate, FAMILIES, hasOtherSubset } from './generate';
import { isValidRut } from '../core/normalize';

/** Falla con un mensaje claro si falta algo (en vez de usar `!`). */
function must<T>(x: T | undefined, what = 'valor'): T {
	if (x === undefined) throw new Error(`falta ${what}`);
	return x;
}

describe('generate', () => {
	it('es determinista: misma semilla, mismos datos; otra semilla, otros', () => {
		expect(generate(7, { movements: 60 })).toEqual(generate(7, { movements: 60 }));
		expect(generate(7, { movements: 60 })).not.toEqual(generate(8, { movements: 60 }));
	});
	it('genera la cantidad pedida de abonos y una etiqueta por abono', () => {
		const g = generate(1, { movements: 300 });
		expect(g.movements).toHaveLength(300);
		expect(g.labels).toHaveLength(g.movements.length);
		expect(new Set(g.movements.map((m) => m.id)).size).toBe(g.movements.length);
	});
	it('todos los RUT son válidos, ficticios (76–79 millones) y los folios son únicos', () => {
		const g = generate(2, { movements: 200 });
		for (const i of g.invoices) {
			expect(isValidRut(i.rut)).toBe(true);
			const n = Number(i.rut.replace(/\./g, '').split('-')[0]);
			expect(n).toBeGreaterThanOrEqual(76_000_000);
			expect(n).toBeLessThan(80_000_000);
		}
		expect(new Set(g.invoices.map((i) => i.folio)).size).toBe(g.invoices.length);
	});
	it('las etiquetas son coherentes con los montos según la familia', () => {
		const g = generate(3, { movements: 300 });
		const inv = new Map(g.invoices.map((i) => [i.id, i]));
		const mov = new Map(g.movements.map((m) => [m.id, m]));
		const credit = (i: { rut: string; folio: string }) =>
			g.invoices.filter((n) => n.tipoDte === 61 && n.rut === i.rut && n.folioReferencia === i.folio).reduce((s, n) => s + n.monto, 0);
		for (const l of g.labels) {
			if (!l.expected) continue;
			const invs = l.expected.invoiceIds.map((id) => must(inv.get(id), `factura ${id}`));
			const net = invs.reduce((s, i) => s + i.monto - credit(i), 0);
			const monto = must(mov.get(l.movementId), `abono ${l.movementId}`).monto;
			if (l.family === 'parcial') expect(monto, l.family).toBeLessThan(net);
			else if (l.family === 'tolerancia') {
				expect(Math.abs(monto - net), l.family).toBeGreaterThanOrEqual(1);
				expect(Math.abs(monto - net), l.family).toBeLessThanOrEqual(10);
			} else if (l.family === 'montos_repetidos' || l.family === 'folio_contradictorio') expect(monto).toBe(net);
			else expect(net, l.family).toBe(monto);
		}
	});
	it('respeta las proporciones y reparte entre todas las familias', () => {
		const g = generate(1, { movements: 300 });
		const count = (f: string) => g.labels.filter((l) => l.family === f).length;
		for (const f of Object.keys(FAMILIES)) expect(count(f), f).toBeGreaterThan(0);
		expect(count('ruido_bancario')).toBe(27);
	});
	it('una familia desconocida falla en voz alta', () => {
		expect(() => generate(1, { movements: 10, mix: { inventada: 0.5 } })).toThrow('inventada');
	});
	it('las notas de crédito referencian una factura del mismo RUT y la factura cubre su monto', () => {
		const g = generate(4, { movements: 300 });
		const ncs = g.invoices.filter((i) => i.tipoDte === 61);
		expect(ncs.length).toBeGreaterThan(10);
		for (const n of ncs) {
			const f = must(g.invoices.find((i) => i.tipoDte === 33 && i.rut === n.rut && i.folio === n.folioReferencia), `factura de la NC ${n.folio}`);
			expect(f.monto).toBeGreaterThan(n.monto);
		}
	});
	it('los datos nuevos son facturas abiertas completas (saldo = monto, tipo 33)', () => {
		for (const i of generate(1, { movements: 50 }).invoices.filter((x) => x.tipoDte === 33)) expect(i).toMatchObject({ tipoDte: 33, saldo: i.monto });
	});
	it('hasOtherSubset detecta otra combinación que suma lo mismo', () => {
		expect(hasOtherSubset([10, 20, 30], [10, 20], 30)).toBe(true);
		expect(hasOtherSubset([10, 20, 35], [10, 20], 30)).toBe(false);
	});
});
