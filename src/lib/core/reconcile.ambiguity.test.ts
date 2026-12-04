import { describe, expect, it } from 'vitest';
import { reconcile } from './reconcile';
import type { Invoice, Movement } from './types';

let seq = 0;
const inv = (o: Partial<Invoice> = {}): Invoice => ({
	id: `f${++seq}`,
	folio: '1001',
	rut: '76.123.450-1',
	razonSocial: 'Comercial Andes SpA',
	monto: 1_000_000,
	emision: '2026-10-01',
	vencimiento: '2026-10-31',
	tipoDte: 33,
	saldo: o.monto ?? 1_000_000,
	...o
});
const mov = (o: Partial<Movement> = {}): Movement => ({ id: `m${++seq}`, fecha: '2026-10-15', glosa: '', monto: 1_000_000, ...o });

// A: nombre sin coincidencias → 45 + 30 (RUT) + 5 (fecha) = 80.
// B: 1 de 8 palabras de su razón social aparece en la glosa → round(0.125 × 15) = 2 puntos más.
const a = () => inv({ id: 'A', folio: '4001', razonSocial: 'Zeta Omega SpA' });
const b = () => inv({ id: 'B', folio: '4002', razonSocial: 'Alfa Beta Gamma Delta Epsilon Zeta Eta Theta Ltda' });
const glosa = 'TEF 76123450-1 ALFA';

describe('ambigüedad por cercanía de puntaje', () => {
	it('dos candidatos a menos de 5 puntos: aunque el mejor pase el umbral, queda en revisar', () => {
		const r = reconcile([mov({ glosa })], [a(), b()], { autoThreshold: 80 });
		expect(r.matches).toHaveLength(1);
		const m = r.matches[0];
		expect(m.invoiceIds).toEqual(['B']);
		expect(m.score).toBe(82);
		expect(m.status).toBe('revisar');
	});
	it('la razón nombra el folio alternativo y los puntajes', () => {
		const m = reconcile([mov({ glosa })], [a(), b()]).matches[0];
		expect(m.reasons.at(-1)).toBe('ambigua: también calza el folio 4001 (80 pts vs 82)');
	});
	it('80 contra 78: el caso del enunciado', () => {
		// B: 1 de 5 palabras en la glosa → 3 pts de nombre, y emisión fuera de rango → 45 + 30 + 3 = 78.
		const rival = inv({ id: 'B', folio: '4002', razonSocial: 'Alfa Beta Gamma Delta Epsilon Ltda', emision: '2026-04-01' });
		const m = reconcile([mov({ glosa })], [a(), rival]).matches[0];
		expect(m.invoiceIds).toEqual(['A']);
		expect(m.score).toBe(80);
		expect(m.status).toBe('revisar');
		expect(m.reasons.at(-1)).toBe('ambigua: también calza el folio 4002 (78 pts vs 80)');
	});
	it('a exactamente 5 puntos ya no es ambiguo', () => {
		const lejos = inv({ id: 'C', folio: '4003', razonSocial: 'Zeta Omega SpA', emision: '2026-04-01' }); // 75: fecha fuera de rango
		const m = reconcile([mov({ glosa: 'TEF 76123450-1' })], [a(), lejos]).matches[0];
		expect(m.invoiceIds).toEqual(['A']);
		expect(m.score).toBe(80);
		expect(m.status).toBe('auto');
		expect(m.reasons.join(' ')).not.toMatch(/ambigua/);
	});
	it('un rival ya tomado por un pago automático no vuelve ambiguo al siguiente', () => {
		const x = inv({ id: 'X', folio: '5001', razonSocial: 'Zeta Omega SpA' });
		const y = inv({ id: 'Y', folio: '5002', razonSocial: 'Zeta Omega SpA' });
		const r = reconcile(
			[mov({ id: 'm1', glosa: 'TEF 76123450-1 FACT 5001' }), mov({ id: 'm2', glosa: 'TEF 76123450-1' })],
			[x, y]
		);
		expect(r.matches.map((m) => [m.invoiceIds[0], m.status])).toEqual([['X', 'auto'], ['Y', 'auto']]);
	});
	it('pero si el rival quedó en un pago por revisar, sigue siendo rival (conservador)', () => {
		const x = inv({ id: 'X', folio: '5001', razonSocial: 'Zeta Omega SpA' });
		const y = inv({ id: 'Y', folio: '5002', razonSocial: 'Zeta Omega SpA' });
		const r = reconcile([mov({ id: 'm1', glosa: 'TEF 76123450-1' }), mov({ id: 'm2', glosa: 'TEF 76123450-1' })], [x, y]);
		expect(r.matches.map((m) => m.status)).toEqual(['revisar', 'revisar']);
	});
});
