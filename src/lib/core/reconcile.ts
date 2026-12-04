import { cleanRut } from './normalize';
import { RULES, contextFor, evaluateRules } from './rules';
import type { Invoice, Match, Movement, Options, Result } from './types';

export const DEFAULTS: Options = { autoThreshold: 80, minThreshold: 55, maxGroup: 6 };

interface Candidate {
	movement: Movement;
	invoices: Invoice[];
	score: number;
	reasons: string[];
	/** Alguna regla impide el estado 'auto' (p. ej. la glosa nombra otra factura del mismo cliente). */
	blocksAuto: boolean;
}

/** Puntúa un pago contra un conjunto de facturas del mismo cliente; null si el monto no calza exacto. */
function score(mov: Movement, invs: Invoice[], byRut: Map<string, Invoice[]>) {
	if (invs.reduce((s, i) => s + i.monto, 0) !== mov.monto) return null;
	return evaluateRules(contextFor(mov, invs, byRut), RULES);
}

function subsets(items: Invoice[], max: number): Invoice[][] {
	const out: Invoice[][] = [];
	const go = (start: number, cur: Invoice[]) => {
		if (cur.length >= 2) out.push([...cur]);
		if (cur.length === max) return;
		for (let i = start; i < items.length; i++) go(i + 1, [...cur, items[i]]);
	};
	go(0, []);
	return out;
}

/** Concilia pagos con facturas. Asignación voraz por puntaje: cada pago y factura se usa una sola vez. */
export function reconcile(movements: Movement[], invoices: Invoice[], opts: Partial<Options> = {}): Result {
	const o = { ...DEFAULTS, ...opts };
	const byRut = new Map<string, Invoice[]>();
	for (const inv of invoices) {
		const k = cleanRut(inv.rut);
		byRut.set(k, [...(byRut.get(k) ?? []), inv]);
	}

	const cands: Candidate[] = [];
	for (const mov of movements) {
		// 1 a 1: cualquier factura con ese monto; agrupado: facturas de un mismo RUT (acotado por maxGroup).
		for (const inv of invoices) {
			const s = score(mov, [inv], byRut);
			if (s && s.score >= o.minThreshold) cands.push({ movement: mov, invoices: [inv], ...s });
		}
		for (const group of byRut.values()) {
			if (group.length < 2 || group.length > 14) continue;
			for (const sub of subsets(group, o.maxGroup)) {
				const s = score(mov, sub, byRut);
				if (s && s.score >= o.minThreshold) cands.push({ movement: mov, invoices: sub, ...s });
			}
		}
	}

	cands.sort((a, b) => b.score - a.score || a.invoices.length - b.invoices.length);

	const usedMov = new Set<string>();
	const usedInv = new Set<string>();
	const matches: Match[] = [];
	for (const c of cands) {
		if (usedMov.has(c.movement.id) || c.invoices.some((i) => usedInv.has(i.id))) continue;
		usedMov.add(c.movement.id);
		c.invoices.forEach((i) => usedInv.add(i.id));
		// Ambigüedad: otra combinación distinta con el mismo puntaje para este pago (p. ej. dos facturas idénticas).
		const ambiguous = cands.some(
			(x) => x !== c && x.movement.id === c.movement.id && x.score === c.score && x.invoices.some((i) => !c.invoices.includes(i))
		);
		matches.push({
			movementId: c.movement.id,
			invoiceIds: c.invoices.map((i) => i.id),
			score: c.score,
			status: c.score >= o.autoThreshold && !ambiguous && !c.blocksAuto ? 'auto' : 'revisar',
			reasons: ambiguous ? [...c.reasons, 'ambigua: hay otra factura igual de este cliente'] : c.reasons
		});
	}

	return {
		matches,
		unmatchedMovements: movements.filter((m) => !usedMov.has(m.id)),
		unmatchedInvoices: invoices.filter((i) => !usedInv.has(i.id))
	};
}
