import { describe, expect, it } from 'vitest';
import { pagadorKey } from './alias';
import { reconcile } from './reconcile';
import type { Alias, Invoice, Movement } from './types';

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
const mov = (glosa: string, o: Partial<Movement> = {}): Movement => ({ id: 'm1', fecha: '2026-10-15', glosa, monto: 1_000_000, ...o });
const alias: Alias = { pagadorKey: 'juan perez', rut: '76.123.450-1', confirmadoEl: '2026-12-04' };

describe('pagadorKey', () => {
	it('deja solo el nombre del pagador, sin prefijos bancarios, números ni RUT', () => {
		expect(pagadorKey('TRANSF RECIBIDA JUAN PEREZ')).toBe('juan perez');
		expect(pagadorKey('TEF 76.123.450-1 Juan  Pérez 12345')).toBe('juan perez');
		expect(pagadorKey('transferencia de JUAN PEREZ F1001-4')).toBe('juan perez');
	});
	it('glosas sin nombre dan clave vacía (nunca se crea un alias)', () => {
		expect(pagadorKey('TRANSF 12345')).toBe('');
		expect(pagadorKey('ABONO')).toBe('');
	});
});

describe('regla alias', () => {
	it('sin alias, el pagador desconocido no calza (50 < 55)', () => {
		expect(reconcile([mov('TRANSF RECIBIDA JUAN PEREZ')], [inv()]).matches).toHaveLength(0);
	});
	it('con alias propone la factura del cliente, +25 con la fecha y el RUT con formato', () => {
		const m = reconcile([mov('TRANSF RECIBIDA JUAN PEREZ')], [inv()], { aliases: [alias] }).matches[0];
		expect(m.invoiceIds).toEqual(['f1']);
		expect(m.score).toBe(75);
		expect(m.reasons).toContain('alias confirmado el 04-12-2026: JUAN PEREZ → 76.123.450-1');
	});
	it('nunca produce "auto" por sí solo: ni siquiera sumándole el nombre del cliente', () => {
		const m = reconcile([mov('TRANSF JUAN PEREZ COMERCIAL ANDES')], [inv()], { aliases: [alias] }).matches[0];
		expect(m.score).toBeGreaterThanOrEqual(80);
		expect(m.status).toBe('revisar');
	});
	it('un alias de otro cliente no suma', () => {
		const otro: Alias = { ...alias, rut: '79.456.780-8' };
		expect(reconcile([mov('TRANSF RECIBIDA JUAN PEREZ')], [inv()], { aliases: [otro] }).matches).toHaveLength(0);
	});
});
