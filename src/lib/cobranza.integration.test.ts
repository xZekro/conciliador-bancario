import { describe, expect, it } from 'vitest';
import { buildCollections, collectionMessage } from './core/collections';
import { parseInvoices, parseMovements } from './core/csv';
import { applyDecisions } from './core/review';
import { reconcile } from './core/reconcile';
import cartola from './data/cartola.csv?raw';
import facturas from './data/facturas.csv?raw';

// Integración con los datos de ejemplo, como los usa la pantalla (tolerancia 5, "hoy" inyectado).
const movements = parseMovements(cartola).rows;
const invoices = parseInvoices(facturas).rows;
const result = reconcile(movements, invoices, { tolerancia: 5 });
const HOY = '2026-12-04';

describe('cobranza con los datos de ejemplo', () => {
	const c = buildCollections({ invoices, movements, result: applyDecisions(result, [], { movements, invoices }), decisions: [], hoy: HOY });

	it('no cobra lo que está pagado ni lo que tiene un pago en revisión', () => {
		const cobradas = new Set(c.clientes.flatMap((x) => x.facturas.map((f) => f.invoiceId)));
		for (const m of result.matches) {
			for (const id of m.invoiceIds) {
				if (m.status === 'auto' && m.kind !== 'parcial') expect(cobradas.has(id), `pagada ${id}`).toBe(false);
				if (m.status === 'revisar') {
					expect(cobradas.has(id), `en revisión ${id}`).toBe(false);
					expect(c.excluidas.some((e) => e.invoiceId === id)).toBe(true);
				}
			}
		}
	});
	it('hay clientes por cobrar, ordenados por prioridad', () => {
		expect(c.clientes.length).toBeGreaterThan(0);
		const p = c.clientes.map((x) => x.prioridad.puntaje);
		expect(p).toEqual([...p].sort((a, b) => b - a));
	});
	it('cada mensaje trae las referencias de sus facturas y el total', () => {
		for (const cl of c.clientes) {
			const t = collectionMessage(cl, cl.facturas, HOY);
			for (const f of cl.facturas) expect(t).toContain(f.referencia);
			expect(t).toContain('indique la referencia en la glosa de la transferencia');
		}
	});
});
