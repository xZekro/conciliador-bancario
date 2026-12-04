import { describe, expect, it } from 'vitest';
import { reconcile } from './reconcile';
import type { Invoice, Match, Movement } from './types';

// Fábricas con datos ficticios. RUT 76.123.450-1 y 79.456.780-8 tienen dígito verificador válido.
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
const mov = (o: Partial<Movement> = {}): Movement => ({
	id: `m${++seq}`,
	fecha: '2026-10-15',
	glosa: '',
	monto: 1_000_000,
	...o
});
const only = (movs: Movement[], invs: Invoice[]): Match => {
	const r = reconcile(movs, invs);
	expect(r.matches).toHaveLength(1);
	return r.matches[0];
};
const hasFolio = (m: Match) => m.reasons.some((r) => /^folio /.test(r));

describe('señal de folio en la glosa', () => {
	it('un folio con caracteres de RegExp no lanza', () => {
		const i = inv({ folio: '10(1' });
		expect(() => reconcile([mov({ glosa: 'TEF 76123450-1 PAGO 10(1' })], [i])).not.toThrow();
	});
	it('el folio "1" no coincide con el dígito verificador del RUT', () => {
		const i = inv({ folio: '1', razonSocial: 'Zeta Uno SpA' });
		const m = only([mov({ glosa: 'TRANSF DE 76123450-1 PAGO' })], [i]);
		expect(hasFolio(m)).toBe(false);
		expect(m.score).toBe(80); // 45 monto + 30 RUT + 5 fecha, sin los +20 del folio
	});
	it('el folio "456" no coincide con un pedazo de otro RUT', () => {
		const i = inv({ folio: '456', rut: '79.456.780-8', razonSocial: 'Zeta Uno SpA' });
		const m = only([mov({ glosa: 'TEF 79.456.780-8' })], [i]);
		expect(hasFolio(m)).toBe(false);
	});
	// Decisión: se compara contra cada racha de dígitos de la glosa (tras quitar los RUT), así que
	// un prefijo pegado o suelto (F, FAC, FACT, N°, "NRO") no impide el calce y no hace falta
	// una lista de prefijos. Lo que NO calza es un folio contenido dentro de una racha más larga.
	it.each(['FACT 1001', 'F1001', 'FAC1001', 'N°1001', 'FACT N° 1001', 'FACT 001001'])('folio 1001 sí coincide en "%s"', (g) => {
		const m = only([mov({ glosa: `TEF 76123450-1 ${g}` })], [inv()]);
		expect(hasFolio(m)).toBe(true);
	});
	it('el folio 1001 no coincide dentro de 10010 ni de 21001', () => {
		for (const g of ['FACT 10010', 'OP 21001']) {
			const m = only([mov({ glosa: `TEF 76123450-1 ${g}` })], [inv()]);
			expect(hasFolio(m)).toBe(false);
		}
	});
});

describe('evidencia contradictoria: la glosa nombra otra factura del mismo cliente', () => {
	const a = () => inv({ folio: '2001', monto: 1_000_000 });
	const b = () => inv({ folio: '2002', monto: 999_999 });

	it('2001 por $1.000.000 con glosa "FACT 2002" queda en revisar, con la razón', () => {
		const m = only([mov({ glosa: 'TEF 76123450-1 FACT 2002' })], [a(), b()]);
		expect(m.status).toBe('revisar');
		expect(m.reasons).toContain('la glosa refiere al folio 2002');
		expect(m.score).toBe(55); // 45 + 30 RUT + 5 fecha - 25
	});
	it('nunca es automático, ni bajando el umbral automático a 0', () => {
		const r = reconcile([mov({ glosa: 'TEF 76123450-1 FACT 2002' })], [a(), b()], { autoThreshold: 0 });
		expect(r.matches[0].status).toBe('revisar');
	});
	it('control: si el pago calza con la factura que la glosa nombra, no hay penalización', () => {
		const m = only([mov({ glosa: 'TEF 76123450-1 FACT 2002', monto: 999_999 })], [a(), b()]);
		expect(m.reasons.join(' ')).not.toMatch(/refiere/);
		expect(m.status).toBe('auto');
	});
	it('control: el folio de una factura de OTRO RUT no penaliza', () => {
		const otro = inv({ folio: '2002', rut: '79.456.780-8', monto: 999_999 });
		const m = only([mov({ glosa: 'TEF 76123450-1 FACT 2002' })], [a(), otro]);
		expect(m.reasons.join(' ')).not.toMatch(/refiere/);
		expect(m.status).toBe('auto');
	});
});
