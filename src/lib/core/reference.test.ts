import { describe, expect, it } from 'vitest';
import { findRefs, paymentRef } from './reference';
import { reconcile } from './reconcile';
import { findRuts } from './normalize';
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

describe('paymentRef', () => {
	it('folio 1001 → F1001-4 (módulo 11)', () => {
		expect(paymentRef(inv({ folio: '1001' }))).toBe('F1001-4');
	});
	it('puede terminar en K y ignora ceros a la izquierda', () => {
		expect(paymentRef(inv({ folio: '001001' }))).toBe('F1001-4');
		expect(paymentRef(inv({ folio: '1009' }))).toBe('F1009-K');
	});
});

describe('findRefs', () => {
	it.each(['F1001-4', 'F 1001-4', 'F1001 4', 'f1001-4', 'PAGO F1001-4 GRACIAS', 'TEF F1001-4'])('detecta "%s"', (g) => {
		const r = findRefs(g);
		expect(r.refs.map((x) => x.folio)).toEqual(['1001']);
		expect(r.invalidRefs).toEqual([]);
	});
	it('dígito verificador inválido: va a invalidRefs, no a refs', () => {
		const r = findRefs('PAGO F1001-3');
		expect(r.refs).toEqual([]);
		expect(r.invalidRefs.map((x) => x.text)).toEqual(['F1001-3']);
	});
	it('no confunde un RUT ni una palabra con F', () => {
		expect(findRefs('TRANSF 76.123.450-1').refs).toEqual([]);
		expect(findRefs('TRANSF 76.123.450-1').invalidRefs).toEqual([]);
		expect(findRefs('TEF 1001-4 FACT 1001 4').refs).toEqual([]);
		expect(findRefs('FACT 1001-4').invalidRefs).toEqual([]);
		expect(findRefs('F76123450-1').refs).toEqual([]);
	});
	it('un número más largo no se corta en pedazos', () => {
		expect(findRefs('F1001-44').refs).toEqual([]);
	});
	it('una referencia no se confunde con un RUT', () => {
		expect(findRuts('F1001-4')).toEqual([]);
	});
	it('varias referencias en la misma glosa, sin repetir', () => {
		const r = findRefs('F1001-4 F1009-K F1001-4');
		expect(r.refs.map((x) => x.folio)).toEqual(['1001', '1009']);
	});
});

describe('reglas de referencia', () => {
	it('monto exacto + referencia válida llega a auto aun sin RUT', () => {
		const r = reconcile([mov({ glosa: 'TRANSF F1001-4' })], [inv()]);
		expect(r.matches[0].status).toBe('auto');
		expect(r.matches[0].reasons).toContain('referencia de pago F1001-4');
	});
	it('referencia de otra factura: resta, bloquea auto y lo dice', () => {
		const a = inv({ id: 'A', folio: '1001' });
		const b = inv({ id: 'B', folio: '1009', monto: 500_000 });
		const r = reconcile([mov({ glosa: 'TRANSF COMERCIAL ANDES 76123450-1 F1009-K' })], [a, b]);
		const m = r.matches.find((x) => x.invoiceIds.includes('A'));
		expect(m?.status).toBe('revisar');
		expect(m?.reasons).toContain('la referencia F1009-K corresponde a otra factura');
	});
	it('dígito inválido: no suma puntos, bloquea auto y avisa de un posible error de tipeo', () => {
		const r = reconcile([mov({ glosa: 'TRANSF 76123450-1 F1001-3' })], [inv()]);
		const m = r.matches[0];
		expect(m.status).toBe('revisar');
		expect(m.reasons).toContain('referencia F1001-3 con dígito verificador inválido (¿error de tipeo?)');
		expect(m.reasons.join(' ')).not.toMatch(/referencia de pago/);
	});
	it('un error de tipeo en el folio no deja un auto con otra factura', () => {
		// F1002-4 es inválida; 1002 es el folio de otra factura con el mismo monto y RUT en la glosa.
		const otra = inv({ id: 'O', folio: '1002' });
		const r = reconcile([mov({ glosa: 'TRANSF 76123450-1 F1002-4' })], [otra]);
		expect(r.matches.every((m) => m.status !== 'auto')).toBe(true);
	});
	it('un grupo cuyas facturas están todas citadas por referencia suma una sola vez', () => {
		const a = inv({ id: 'A', folio: '1001', monto: 400_000 });
		const b = inv({ id: 'B', folio: '1009', monto: 600_000 });
		const r = reconcile([mov({ glosa: 'F1001-4 F1009-K' })], [a, b]);
		expect(r.matches[0].invoiceIds.sort()).toEqual(['A', 'B']);
		expect(r.matches[0].status).toBe('auto');
	});
});
