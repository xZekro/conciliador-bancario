import { describe, expect, it } from 'vitest';
import { parseInvoices } from './csv';
import { formatClp } from './normalize';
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
const nc = (o: Partial<Invoice> = {}): Invoice => inv({ tipoDte: 61, folio: '501', monto: 119_000, folioReferencia: '1001', ...o });
const mov = (o: Partial<Movement> = {}): Movement => ({ id: `m${++seq}`, fecha: '2026-10-15', glosa: 'TEF 76123450-1 FACT 1001', monto: 1_000_000, ...o });

describe('formatClp', () => {
	it('separa miles con punto', () => {
		expect(formatClp(1234567)).toBe('$1.234.567');
		expect(formatClp(3)).toBe('$3');
		expect(formatClp(-1500)).toBe('-$1.500');
	});
});

describe('identidad de documento = (RUT, tipo, folio)', () => {
	it('una factura y una nota de crédito pueden compartir folio', () => {
		const csv = 'folio;rut;razon_social;monto;emision;vencimiento;tipo_dte;folio_referencia\n' +
			'501;76.123.450-1;Andes;1000000;2026-10-01;2026-10-31;33;\n' +
			'501;76.123.450-1;Andes;100000;2026-10-05;2026-10-31;61;501\n';
		const p = parseInvoices(csv);
		expect(p.errors).toEqual([]);
		expect(p.rows).toHaveLength(2);
	});
	it('la NC que comparte folio con su factura no la confunde en la conciliación', () => {
		const f = inv({ id: 'F', folio: '501' });
		const n = nc({ id: 'N', folio: '501', folioReferencia: '501', monto: 100_000 });
		const r = reconcile([mov({ id: 'M', glosa: 'TEF 76123450-1 FACT 501', monto: 900_000 })], [f, n]);
		expect(r.matches).toHaveLength(1);
		expect(r.matches[0].invoiceIds).toEqual(['F']);
	});
});

describe('notas de crédito', () => {
	it('se descuentan del documento que referencian: se concilia contra el neto y la razón lo dice', () => {
		const f = inv({ id: 'F', monto: 1_190_000 });
		const n = nc({ id: 'N' });
		const r = reconcile([mov({ id: 'M', monto: 1_071_000 })], [f, n]);
		expect(r.matches).toHaveLength(1);
		const m = r.matches[0];
		expect(m).toMatchObject({ invoiceIds: ['F'], status: 'auto', kind: 'exacto', aplicado: { F: 1_071_000 } });
		expect(m.reasons).toContain('neto de NC 501 ($119.000)');
		expect(r.saldos.F).toBe(0);
	});
	it('la NC no es cobrable: no aparece como factura pendiente ni se concilia con un abono', () => {
		const f = inv({ id: 'F' });
		const n = nc({ id: 'N', monto: 50_000 });
		const r = reconcile([mov({ id: 'M', glosa: 'DEPOSITO', monto: 50_000 })], [f, n]);
		expect(r.matches).toEqual([]);
		expect(r.unmatchedInvoices.map((i) => i.id)).toEqual(['F']);
	});
	it('sin la NC el mismo abono no calza con la factura', () => {
		const r = reconcile([mov({ glosa: 'TEF 76123450-1', monto: 881_000 })], [inv({ monto: 1_000_000 })]);
		expect(r.matches).toEqual([]);
	});
	it('una NC sin referencia válida se lista como "NC sin aplicar" y no cambia nada', () => {
		const f = inv({ id: 'F' });
		const sinRef = nc({ id: 'N1', folioReferencia: undefined });
		const otraRef = nc({ id: 'N2', folio: '502', folioReferencia: '9999' });
		const otroRut = nc({ id: 'N3', folio: '503', rut: '79.456.780-8' });
		const r = reconcile([mov({ id: 'M' })], [f, sinRef, otraRef, otroRut]);
		expect(r.ncSinAplicar.map((n) => n.id).sort()).toEqual(['N1', 'N2', 'N3']);
		expect(r.matches[0]).toMatchObject({ invoiceIds: ['F'], status: 'auto' });
	});
	it('una NC mayor que el saldo del documento no se aplica (no deja saldo negativo)', () => {
		const f = inv({ id: 'F', monto: 100_000 });
		const n = nc({ id: 'N', monto: 150_000 });
		const r = reconcile([mov({ monto: 100_000 })], [f, n]);
		expect(r.ncSinAplicar.map((x) => x.id)).toEqual(['N']);
		expect(r.saldos.F).toBe(0);
	});
	it('un documento cubierto por completo por sus NC ya no se cobra', () => {
		const f = inv({ id: 'F', monto: 100_000 });
		const n = nc({ id: 'N', monto: 100_000 });
		const r = reconcile([], [f, n]);
		expect(r.unmatchedInvoices).toEqual([]);
		expect(r.saldos.F).toBe(0);
	});
});

describe('tolerancia', () => {
	const f = () => inv({ id: 'F', monto: 1_000_000 });
	it('con tolerancia 0 una diferencia de $3 no calza (igual que antes)', () => {
		const glosa = 'TEF 76123450-1';
		const r = reconcile([mov({ id: 'M', glosa, monto: 999_997 })], [f()], { tolerancia: 0 });
		expect(r.matches).toEqual([]);
		expect(reconcile([mov({ id: 'M', glosa, monto: 999_997 })], [f()])).toEqual(r);
	});
	it('con tolerancia 5, $3 de diferencia propone kind tolerancia con su razón y nunca "auto"', () => {
		const r = reconcile([mov({ id: 'M', monto: 999_997 })], [f()], { tolerancia: 5 });
		expect(r.matches).toHaveLength(1);
		const m = r.matches[0];
		expect(m).toMatchObject({ kind: 'tolerancia', status: 'revisar', aplicado: { F: 1_000_000 } });
		expect(m.reasons).toContain('diferencia de $3 (posible redondeo o UF)');
		expect(m.score).toBeGreaterThanOrEqual(80); // el puntaje sería de "auto": lo que bloquea es el tipo
	});
	it('también cuando el abono sobra', () => {
		const m = reconcile([mov({ monto: 1_000_004 })], [f()], { tolerancia: 5 }).matches[0];
		expect(m).toMatchObject({ kind: 'tolerancia', status: 'revisar' });
		expect(m.reasons).toContain('diferencia de $4 (posible redondeo o UF)');
	});
	it('fuera de la tolerancia no calza', () => {
		expect(reconcile([mov({ glosa: 'TEF 76123450-1', monto: 999_994 })], [f()], { tolerancia: 5 }).matches).toEqual([]);
	});
	it('con monto exacto la tolerancia no cambia el resultado: sigue siendo "auto"', () => {
		const r = reconcile([mov({ monto: 1_000_000 })], [f()], { tolerancia: 50 });
		expect(r.matches[0]).toMatchObject({ kind: 'exacto', status: 'auto' });
	});
	it('un exacto y una diferencia de $1 con puntajes cercanos hacen ambiguo al exacto', () => {
		// Mismo cliente. A calza exacto pero emitida fuera del rango (75 pts); B difiere en $1 (tolerancia: 40 + 30 + 5 = 75).
		const a = inv({ id: 'A', folio: '2001', monto: 500_000, emision: '2026-01-01' });
		const b = inv({ id: 'B', folio: '2002', monto: 500_001 });
		const r = reconcile([mov({ glosa: 'TEF 76123450-1', monto: 500_000 })], [a, b], { tolerancia: 5 });
		expect(r.matches[0].invoiceIds).toEqual(['A']);
		expect(r.matches[0].status).toBe('revisar');
		expect(r.matches[0].reasons.join(' ')).toMatch(/ambigua/);
	});
	it('un abono corto con RUT y folio y tolerancia 0 es un parcial, no una tolerancia', () => {
		expect(reconcile([mov({ monto: 999_997 })], [f()]).matches[0]).toMatchObject({ kind: 'parcial', status: 'revisar' });
	});
});

describe('pago parcial', () => {
	const f = () => inv({ id: 'F', monto: 1_000_000 });
	it('abono menor con el RUT y el folio en la glosa: parcial, aplicado = monto, queda el resto, siempre revisar', () => {
		const r = reconcile([mov({ id: 'M', monto: 400_000 })], [f()]);
		expect(r.matches).toHaveLength(1);
		expect(r.matches[0]).toMatchObject({ kind: 'parcial', status: 'revisar', aplicado: { F: 400_000 } });
		expect(r.matches[0].reasons).toContain('pago parcial: queda $600.000');
		expect(r.saldos.F).toBe(600_000);
	});
	it('sin el folio en la glosa no se propone un parcial', () => {
		expect(reconcile([mov({ glosa: 'TEF 76123450-1', monto: 400_000 })], [f()]).matches).toEqual([]);
	});
	it('sin el RUT en la glosa no se propone un parcial', () => {
		expect(reconcile([mov({ glosa: 'FACT 1001', monto: 400_000 })], [f()]).matches).toEqual([]);
	});
	it('un abono mayor que la factura no es parcial', () => {
		expect(reconcile([mov({ monto: 1_400_000 })], [f()]).matches).toEqual([]);
	});
	it('a lo más un parcial por factura en una corrida', () => {
		const r = reconcile([mov({ id: 'M1', monto: 400_000 }), mov({ id: 'M2', monto: 300_000 })], [f()]);
		expect(r.matches).toHaveLength(1);
		expect(r.unmatchedMovements).toHaveLength(1);
	});
	it('el parcial se calcula sobre el neto de NC y sobre el saldo, no sobre el monto original', () => {
		const g = inv({ id: 'G', monto: 1_000_000, saldo: 700_000 });
		const r = reconcile([mov({ monto: 200_000 })], [g]);
		expect(r.matches[0].reasons).toContain('pago parcial: queda $500.000');
		expect(r.saldos.G).toBe(500_000);
	});
});

describe('invariantes con saldos', () => {
	it('un pago exacto usa el saldo, no el monto original', () => {
		const g = inv({ id: 'G', monto: 1_000_000, saldo: 700_000 });
		const m = reconcile([mov({ monto: 700_000 })], [g]).matches[0];
		expect(m).toMatchObject({ kind: 'exacto', status: 'auto', aplicado: { G: 700_000 } });
	});
	it('un grupo marca kind agrupado y aplica el neto de cada factura', () => {
		const a = inv({ id: 'A', folio: '3001', monto: 300_000 });
		const b = inv({ id: 'B', folio: '3002', monto: 200_000 });
		const m = reconcile([mov({ glosa: 'TEF 76123450-1', monto: 500_000 })], [a, b]).matches[0];
		expect(m).toMatchObject({ kind: 'agrupado', aplicado: { A: 300_000, B: 200_000 } });
	});
});
