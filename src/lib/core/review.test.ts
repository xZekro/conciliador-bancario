import { describe, expect, it } from 'vitest';
import { reconcile } from './reconcile';
import { applyDecisions, decisionKey } from './review';
import { activeAliases, activeDecisions, logAlias, logDecision, undo } from './audit';
import type { Invoice, Movement } from './types';

const inv = (folio: string, monto: number, o: Partial<Invoice> = {}): Invoice => ({
	id: `f${folio}`,
	folio,
	rut: '76.123.450-1',
	razonSocial: 'Comercial Andes SpA',
	monto,
	emision: '2026-10-01',
	vencimiento: '2026-10-31',
	tipoDte: 33,
	saldo: monto,
	...o
});
const mov = (id: string, glosa: string, monto: number): Movement => ({ id, fecha: '2026-10-15', glosa, monto });

const movs = [mov('m1', 'TRANSF COMERCIAL ANDES', 1_000_000), mov('m2', 'TRANSF 76123450-1 FACT 1002 COMERCIAL ANDES', 500_000)];
const invs = [inv('1001', 1_000_000), inv('1002', 500_000)];
const base = () => reconcile(movs, invs);

describe('applyDecisions', () => {
	it('sin decisiones deja el resultado igual y sin rechazados', () => {
		const r = applyDecisions(base(), [], { movements: movs, invoices: invs });
		expect(r.matches).toEqual(base().matches);
		expect(r.rejected).toEqual([]);
	});
	it('aprobar pasa el estado a "aprobado"', () => {
		const m = base().matches.find((x) => x.movementId === 'm1')!;
		expect(m.status).toBe('revisar');
		const r = applyDecisions(base(), [{ movementId: 'm1', invoiceIds: m.invoiceIds, accion: 'aprobar' }], { movements: movs, invoices: invs });
		expect(r.matches.find((x) => x.movementId === 'm1')?.status).toBe('aprobado');
		expect(r.matches.find((x) => x.movementId === 'm2')?.status).toBe(base().matches.find((x) => x.movementId === 'm2')?.status);
	});
	it('rechazar saca la propuesta, devuelve abono y factura a pendientes y restituye el saldo', () => {
		const b = base();
		const m = b.matches.find((x) => x.movementId === 'm1')!;
		expect(b.saldos['f1001']).toBe(0);
		const r = applyDecisions(b, [{ movementId: 'm1', invoiceIds: m.invoiceIds, accion: 'rechazar' }], { movements: movs, invoices: invs });
		expect(r.matches.map((x) => x.movementId)).not.toContain('m1');
		expect(r.rejected.map((x) => x.movementId)).toEqual(['m1']);
		expect(r.unmatchedMovements.map((x) => x.id)).toContain('m1');
		expect(r.unmatchedInvoices.map((x) => x.id)).toContain('f1001');
		expect(r.saldos['f1001']).toBe(1_000_000);
	});
	it('una decisión sobre una propuesta que ya no existe se ignora (no aprueba otra cosa)', () => {
		const r = applyDecisions(base(), [{ movementId: 'm1', invoiceIds: ['f9999'], accion: 'aprobar' }], { movements: movs, invoices: invs });
		expect(r.matches.some((x) => x.status === 'aprobado')).toBe(false);
	});
	it('la clave no depende del orden de las facturas', () => {
		expect(decisionKey('m1', ['b', 'a'])).toBe(decisionKey('m1', ['a', 'b']));
	});
});

describe('bitácora', () => {
	const d = { movementId: 'm1', invoiceIds: ['f1001'], accion: 'aprobar' as const };
	it('agrega entradas con n.º correlativo y nunca modifica las anteriores', () => {
		const l1 = logDecision([], d, '2026-12-04', 'Aprobó el abono');
		const l2 = logDecision(l1, { ...d, accion: 'rechazar' }, '2026-12-05', 'Rechazó el abono');
		expect(l1).toHaveLength(1);
		expect(l2.map((e) => e.seq)).toEqual([1, 2]);
		expect(l2[0]).toBe(l1[0]);
	});
	it('la decisión vigente es la última', () => {
		let l = logDecision([], d, '2026-12-04', 'a');
		l = logDecision(l, { ...d, accion: 'rechazar' }, '2026-12-05', 'b');
		expect(activeDecisions(l).map((x) => x.accion)).toEqual(['rechazar']);
	});
	it('deshacer agrega una entrada inversa y deja la decisión anulada, sin borrar nada', () => {
		const l1 = logDecision([], d, '2026-12-04', 'a');
		const l2 = undo(l1, 1, '2026-12-04', 'Deshizo la aprobación');
		expect(l2).toHaveLength(2);
		expect(l2[1]).toMatchObject({ accion: 'deshacer', deshace: 1 });
		expect(activeDecisions(l2)).toEqual([]);
	});
	it('no se puede deshacer dos veces ni deshacer un deshacer ni algo que no existe', () => {
		const l2 = undo(logDecision([], d, '2026-12-04', 'a'), 1, '2026-12-04', 'x');
		expect(() => undo(l2, 1, '2026-12-04', 'x')).toThrow(/ya se deshizo/);
		expect(() => undo(l2, 2, '2026-12-04', 'x')).toThrow(/no se puede deshacer/);
		expect(() => undo(l2, 9, '2026-12-04', 'x')).toThrow(/no existe/);
	});
	it('un alias vigente se anula al deshacer la entrada', () => {
		const a = { pagadorKey: 'juan perez', rut: '76.123.450-1', confirmadoEl: '2026-12-04' };
		const l1 = logAlias([], a, '2026-12-04', 'Recordó el pagador');
		expect(activeAliases(l1)).toEqual([a]);
		expect(activeAliases(undo(l1, 1, '2026-12-05', 'x'))).toEqual([]);
	});
});
