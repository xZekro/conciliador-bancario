import { describe, expect, it } from 'vitest';
import { RULES, contextFor, evaluateRules, type Rule } from './rules';
import type { Invoice, Movement } from './types';

const inv = (o: Partial<Invoice> = {}): Invoice => ({
	id: 'f1',
	folio: '1001',
	rut: '76.123.450-1',
	razonSocial: 'Comercial Andes SpA',
	monto: 1_000_000,
	emision: '2026-10-01',
	vencimiento: '2026-10-31',
	tipoDte: 33,
	saldo: 1_000_000,
	...o
});
const mov = (o: Partial<Movement> = {}): Movement => ({ id: 'm1', fecha: '2026-10-15', glosa: '', monto: 1_000_000, ...o });
const ctx = (m: Movement, invs: Invoice[], all = invs) => contextFor(m, invs, new Map([['761234501', all]]));
const rule = (id: string) => RULES.find((r) => r.id === id) as Rule;

describe('reglas como datos', () => {
	it('cada regla tiene un id único', () => {
		const ids = RULES.map((r) => r.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toEqual(['monto', 'rut', 'folio', 'referencia', 'folio_contradictorio', 'referencia_ajena', 'referencia_invalida', 'alias', 'nombre', 'fecha']);
	});
	it('rut: +30 a favor solo si el RUT del cliente está en la glosa', () => {
		const i = inv();
		expect(rule('rut').evaluate(ctx(mov({ glosa: 'TEF 76123450-1' }), [i]))).toMatchObject({ points: 30, kind: 'favor' });
		expect(rule('rut').evaluate(ctx(mov({ glosa: 'TEF' }), [i]))).toBeNull();
	});
	it('folio_contradictorio: -25, en contra y bloquea auto', () => {
		const a = inv({ id: 'a', folio: '2001' });
		const b = inv({ id: 'b', folio: '2002' });
		expect(rule('folio_contradictorio').evaluate(ctx(mov({ glosa: 'PAGO 2002' }), [a], [a, b]))).toEqual({
			points: -25,
			kind: 'contra',
			blocksAuto: true,
			reason: 'la glosa refiere al folio 2002'
		});
	});
	it('fecha fuera de rango suma 0 y deja una razón; dentro suma 5 sin razón', () => {
		const i = inv();
		expect(rule('fecha').evaluate(ctx(mov({ fecha: '2026-10-15' }), [i]))).toEqual({ points: 5, kind: 'favor' });
		expect(rule('fecha').evaluate(ctx(mov({ fecha: '2027-03-01' }), [i]))).toMatchObject({ points: 0, reason: 'fecha fuera del rango esperado' });
	});
	it('evaluateRules suma las señales, junta las razones y acota a 0..100', () => {
		const i = inv();
		const r = evaluateRules(ctx(mov({ glosa: 'TEF 76123450-1 FACT 1001 COMERCIAL ANDES' }), [i]));
		expect(r.score).toBe(100);
		expect(r.reasons).toEqual(['monto exacto', 'RUT del cliente en la glosa', 'folio 1001 en la glosa', 'nombre coincide 100%']);
		expect(r.blocksAuto).toBe(false);
	});
	it('una regla nueva se agrega como dato, sin tocar el evaluador', () => {
		const extra: Rule = { id: 'x', evaluate: () => ({ points: 10, kind: 'favor', reason: 'extra', blocksAuto: true }) };
		const r = evaluateRules(ctx(mov(), [inv()]), [...RULES, extra]);
		expect(r.reasons).toContain('extra');
		expect(r.blocksAuto).toBe(true);
	});
	it('una penalización no deja el puntaje bajo 0', () => {
		const neg: Rule = { id: 'n', evaluate: () => ({ points: -500, kind: 'contra', reason: 'n' }) };
		expect(evaluateRules(ctx(mov(), [inv()]), [neg]).score).toBe(0);
	});
});
