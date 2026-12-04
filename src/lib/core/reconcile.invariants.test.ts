import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseInvoices, parseMovements } from './csv';
import { reconcile } from './reconcile';

// Único archivo nuevo que usa los CSV de demo: verifica propiedades que deben
// cumplirse para CUALQUIER entrada, no casos concretos.
const read = (f: string) => readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8');
const movs = parseMovements(read('cartola.csv')).rows;
const invs = parseInvoices(read('facturas.csv')).rows;
const TOL = 5;
const res = reconcile(movs, invs, { tolerancia: TOL });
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
	it('lo aplicado de cada match suma el abono (± tolerancia), sin pasarse del saldo de ninguna factura', () => {
		for (const m of res.matches) {
			const aplicado = Object.values(m.aplicado).reduce((s, v) => s + v, 0);
			const tol = m.kind === 'tolerancia' ? TOL : 0;
			expect(Math.abs(aplicado - mov(m.movementId).monto), `movimiento ${m.movementId}`).toBeLessThanOrEqual(tol);
			for (const [id, v] of Object.entries(m.aplicado)) expect(v, `factura ${id}`).toBeLessThanOrEqual(inv(id).saldo);
		}
	});
	it('ningún saldo queda negativo y parcial/tolerancia nunca son automáticos', () => {
		for (const [id, saldo] of Object.entries(res.saldos)) expect(saldo, id).toBeGreaterThanOrEqual(0);
		for (const m of res.matches.filter((x) => x.kind === 'parcial' || x.kind === 'tolerancia')) expect(m.status).toBe('revisar');
	});
	it('los datos demo traen un caso de cada tipo', () => {
		expect(new Set(res.matches.map((m) => m.kind))).toEqual(new Set(['exacto', 'agrupado', 'parcial', 'tolerancia']));
		expect(res.matches.some((m) => m.reasons.some((r) => r.startsWith('neto de NC')))).toBe(true);
	});
	it('un match automático no trae razones de ambigüedad ni de contradicción', () => {
		for (const m of res.matches.filter((x) => x.status === 'auto')) {
			expect(m.reasons.join(' | ')).not.toMatch(/ambigua|refiere al folio/);
		}
	});
	it('lo conciliado y lo pendiente se reparten sin pérdidas ni duplicados', () => {
		const movIds = [...res.matches.map((m) => m.movementId), ...res.unmatchedMovements.map((m) => m.id)];
		// Las notas de crédito no son cobrables: no se concilian ni quedan pendientes.
		const nc = invs.filter((i) => i.tipoDte === 61).map((i) => i.id);
		const invIds = [...res.matches.flatMap((m) => m.invoiceIds), ...res.unmatchedInvoices.map((i) => i.id), ...nc];
		expect(movIds.sort()).toEqual(movs.map((m) => m.id).sort());
		expect(invIds.sort()).toEqual(invs.map((i) => i.id).sort());
	});
});
