import type { Invoice, Match, Movement, Result } from './types';

export interface Decision {
	movementId: string;
	invoiceIds: string[];
	accion: 'aprobar' | 'rechazar';
}

/** Identifica una propuesta: abono + conjunto de facturas (sin importar el orden). */
export const decisionKey = (movementId: string, invoiceIds: string[]): string => `${movementId}|${[...invoiceIds].sort().join(',')}`;

export interface Reviewed extends Result {
	/** Propuestas que una persona rechazó. */
	rejected: Match[];
}

/**
 * Aplica las decisiones de una persona sobre un resultado. Una decisión solo vale para la propuesta exacta
 * (mismo abono y mismas facturas): si los datos cambiaron y la propuesta ya no existe, se ignora.
 * - aprobar: el estado pasa a 'aprobado'.
 * - rechazar: la propuesta sale de `matches`; el abono y las facturas vuelven a pendientes y los saldos se restituyen.
 */
export function applyDecisions(res: Result, decisions: Decision[], data: { movements: Movement[]; invoices: Invoice[] }): Reviewed {
	const byKey = new Map(decisions.map((d) => [decisionKey(d.movementId, d.invoiceIds), d.accion]));
	const matches: Match[] = [];
	const rejected: Match[] = [];
	for (const m of res.matches) {
		const accion = byKey.get(decisionKey(m.movementId, m.invoiceIds));
		if (accion === 'rechazar') rejected.push(m);
		else matches.push(accion === 'aprobar' ? { ...m, status: 'aprobado' } : m);
	}
	if (rejected.length === 0) return { ...res, matches, rejected };

	const saldos = { ...res.saldos };
	for (const m of rejected) for (const [id, v] of Object.entries(m.aplicado)) saldos[id] += v;
	const usedInv = new Set(matches.flatMap((m) => m.invoiceIds));
	const freed = new Set(rejected.flatMap((m) => m.invoiceIds));
	const mov = new Map(data.movements.map((m) => [m.id, m]));
	const inv = new Map(data.invoices.map((i) => [i.id, i]));
	return {
		...res,
		matches,
		rejected,
		saldos,
		unmatchedMovements: [...res.unmatchedMovements, ...rejected.flatMap((m) => mov.get(m.movementId) ?? [])],
		unmatchedInvoices: [...res.unmatchedInvoices, ...[...freed].filter((id) => !usedInv.has(id)).flatMap((id) => inv.get(id) ?? [])]
	};
}
