import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseInvoices, parseMovements } from './csv';
import { reconcile } from './reconcile';

// Único archivo nuevo que usa los CSV de demo: verifica propiedades que deben
// cumplirse para CUALQUIER entrada, no casos concretos.
const read = (f: string) => readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8');
const movs = parseMovements(read('cartola.csv')).rows;
const invs = parseInvoices(read('facturas.csv')).rows;
const res = reconcile(movs, invs);
const inv = (id: string) => invs.find((i) => i.id === id)!;
const mov = (id: string) => movs.find((m) => m.id === id)!;

describe('invariantes de reconcile (datos demo)', () => {
	it('hay resultados que revisar (la prueba no es vacua)', () => {
		expect(res.matches.length).toBeGreaterThan(3);
		expect(res.matches.some((m) => m.status === 'auto')).toBe(true);
		expect(res.matches.some((m) => m.status === 'revisar')).toBe(true);
	});
	it('ninguna factura aparece en dos matches', () => {
		const used = res.matches.flatMap((m) => m.invoiceIds);
		expect(new Set(used).size).toBe(used.length);
	});
	it('ningún movimiento aparece en dos matches', () => {
		const used = res.matches.map((m) => m.movementId);
		expect(new Set(used).size).toBe(used.length);
	});
	it('la suma de las facturas de cada match es igual al monto del movimiento', () => {
		for (const m of res.matches) {
			const sum = m.invoiceIds.reduce((s, id) => s + inv(id).monto, 0);
			expect(sum, `movimiento ${m.movementId}`).toBe(mov(m.movementId).monto);
		}
	});
	it('un match automático no trae razones de ambigüedad ni de contradicción', () => {
		for (const m of res.matches.filter((x) => x.status === 'auto')) {
			expect(m.reasons.join(' | ')).not.toMatch(/ambigua|refiere al folio/);
		}
	});
	it('lo conciliado y lo pendiente se reparten sin pérdidas ni duplicados', () => {
		const movIds = [...res.matches.map((m) => m.movementId), ...res.unmatchedMovements.map((m) => m.id)];
		const invIds = [...res.matches.flatMap((m) => m.invoiceIds), ...res.unmatchedInvoices.map((i) => i.id)];
		expect(movIds.sort()).toEqual(movs.map((m) => m.id).sort());
		expect(invIds.sort()).toEqual(invs.map((i) => i.id).sort());
	});
});
