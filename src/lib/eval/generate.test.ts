import { describe, expect, it } from 'vitest';
import { generate, FAMILIES, hasOtherSubset } from './generate';
import { isValidRut } from '../core/normalize';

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
	it('las etiquetas son coherentes: el monto del abono es la suma de las facturas esperadas', () => {
		const g = generate(3, { movements: 300 });
		const inv = new Map(g.invoices.map((i) => [i.id, i]));
		const mov = new Map(g.movements.map((m) => [m.id, m]));
		for (const l of g.labels) {
			if (!l.expected) continue;
			const sum = l.expected.invoiceIds.reduce((s, id) => s + (inv.get(id)?.monto ?? NaN), 0);
			expect(sum, l.family).toBe(mov.get(l.movementId)?.monto);
		}
	});
	it('respeta las proporciones y reparte entre todas las familias', () => {
		const g = generate(1, { movements: 300 });
		const count = (f: string) => g.labels.filter((l) => l.family === f).length;
		for (const f of Object.keys(FAMILIES)) expect(count(f), f).toBeGreaterThan(0);
		expect(count('ruido_bancario')).toBe(30);
	});
	it('una familia desconocida falla en voz alta', () => {
		expect(() => generate(1, { movements: 10, mix: { inventada: 0.5 } })).toThrow('inventada');
	});
	it('los datos nuevos son facturas abiertas completas (saldo = monto, tipo 33)', () => {
		for (const i of generate(1, { movements: 50 }).invoices) expect(i).toMatchObject({ tipoDte: 33, saldo: i.monto });
	});
	it('hasOtherSubset detecta otra combinación que suma lo mismo', () => {
		expect(hasOtherSubset([10, 20, 30], [10, 20], 30)).toBe(true);
		expect(hasOtherSubset([10, 20, 35], [10, 20], 30)).toBe(false);
	});
});
