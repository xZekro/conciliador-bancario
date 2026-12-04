import { describe, expect, it } from 'vitest';
import { evaluate, type Label } from './metrics';
import type { Match, Result } from '../core/types';

const match = (movementId: string, invoiceIds: string[], status: 'auto' | 'revisar'): Match => ({
	movementId,
	invoiceIds,
	status,
	kind: invoiceIds.length > 1 ? 'agrupado' : 'exacto',
	aplicado: {},
	score: 90,
	reasons: []
});
const result = (matches: Match[]): Result => ({ matches, unmatchedMovements: [], unmatchedInvoices: [], saldos: {}, ncSinAplicar: [] });
const lab = (movementId: string, ids: string[] | null, family = 'a', mustReview = false): Label => ({
	movementId,
	expected: ids ? { invoiceIds: ids } : null,
	family,
	...(mustReview ? { mustReview } : {})
});

describe('evaluate', () => {
	it('un auto correcto y uno incorrecto: precisión 50% y 1 auto incorrecto', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto'), match('m2', ['f9'], 'auto')]), [lab('m1', ['f1']), lab('m2', ['f2'])]);
		expect(e.overall).toMatchObject({ nAuto: 2, autoCorrect: 1, autoWrong: 1, autoPrecision: 0.5 });
	});
	it('un auto sobre un abono que no debía conciliarse cuenta como incorrecto', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto')]), [lab('m1', null, 'ruido')]);
		expect(e.overall.autoWrong).toBe(1);
		expect(e.byFamily.ruido.falseProposals).toBe(1);
	});
	it('un auto en un caso que debía revisarse es incorrecto aunque acierte la factura', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto')]), [lab('m1', ['f1'], 'repetidos', true)]);
		expect(e.overall).toMatchObject({ autoCorrect: 0, autoWrong: 1 });
	});
	it('en revisar se mide aparte: un revisar con la factura correcta es una propuesta correcta', () => {
		const e = evaluate(result([match('m1', ['f1'], 'revisar'), match('m2', ['f3'], 'revisar')]), [lab('m1', ['f1']), lab('m2', ['f2'])]);
		expect(e.overall).toMatchObject({ nRevisar: 2, revisarCorrect: 1, revisarPrecision: 0.5, nAuto: 0, autoPrecision: null });
	});
	it('cobertura = propuestas correctas / abonos con respuesta esperada (los null no cuentan)', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto'), match('m3', ['f7'], 'revisar')]), [
			lab('m1', ['f1']),
			lab('m2', ['f2']),
			lab('m3', null),
			lab('m4', null)
		]);
		expect(e.overall.expectedCount).toBe(2);
		expect(e.overall.coverage).toBe(0.5);
		expect(e.overall.noProposal).toBe(2); // m2 (debía conciliarse) y m4 (bien: no se concilió)
	});
	it('un grupo se compara como conjunto, sin importar el orden', () => {
		const e = evaluate(result([match('m1', ['f2', 'f1'], 'auto')]), [lab('m1', ['f1', 'f2'])]);
		expect(e.overall.autoCorrect).toBe(1);
	});
	it('un grupo parcial no es correcto', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto')]), [lab('m1', ['f1', 'f2'])]);
		expect(e.overall.autoCorrect).toBe(0);
	});
	it('desglosa por familia', () => {
		const e = evaluate(result([match('m1', ['f1'], 'auto'), match('m2', ['f2'], 'auto')]), [lab('m1', ['f1'], 'x'), lab('m2', ['f9'], 'y')]);
		expect(e.byFamily.x.autoWrong).toBe(0);
		expect(e.byFamily.y.autoWrong).toBe(1);
		expect(Object.keys(e.byFamily).sort()).toEqual(['x', 'y']);
	});
	it('sin autos la precisión es null (no 100%)', () => {
		expect(evaluate(result([]), [lab('m1', ['f1'])]).overall.autoPrecision).toBeNull();
	});
});
