import { cleanRut, findRuts } from './normalize';
import { RULES, contextFor, evaluateRules, glosaNumbers, normFolio } from './rules';
import type { Invoice, Match, Movement, Options, Result } from './types';

export const DEFAULTS: Options = { autoThreshold: 80, minThreshold: 55, maxGroup: 6 };

/** Dos propuestas del mismo abono a menos de estos puntos de distancia se consideran ambiguas. */
export const AMBIGUITY_GAP = 5;
/** Tope de combinaciones que se prueban por (abono, cliente): evita explosiones con muchas facturas iguales. */
const GROUP_NODE_BUDGET = 50_000;
/** Tope de propuestas agrupadas que se conservan por (abono, cliente). */
const GROUP_LIMIT = 200;

export interface Candidate {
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

/**
 * Subconjuntos de 2 a `max` facturas cuya suma es exactamente `target`.
 * Poda: se ordena de mayor a menor, se corta cuando la suma se pasa y cuando ni tomando
 * las mayores restantes se alcanzaría el monto. Con presupuesto de nodos para casos patológicos.
 */
export function groupsSumming(items: Invoice[], target: number, max: number): Invoice[][] {
	const xs = items.filter((i) => i.monto > 0 && i.monto < target).sort((a, b) => b.monto - a.monto);
	const pre = [0];
	for (const x of xs) pre.push(pre[pre.length - 1] + x.monto);
	const out: Invoice[][] = [];
	let budget = GROUP_NODE_BUDGET;
	const cur: Invoice[] = [];
	const go = (start: number, sum: number) => {
		if (out.length >= GROUP_LIMIT || budget-- <= 0) return;
		if (sum === target) {
			if (cur.length >= 2) out.push([...cur]);
			return;
		}
		if (cur.length === max) return;
		const take = Math.min(max - cur.length, xs.length - start);
		if (sum + pre[start + take] - pre[start] < target) return;
		for (let i = start; i < xs.length; i++) {
			const s = sum + xs[i].monto;
			if (s > target) continue;
			cur.push(xs[i]);
			go(i + 1, s);
			cur.pop();
		}
	};
	go(0, 0);
	return out;
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
	const xs = m.get(k);
	if (xs) xs.push(v);
	else m.set(k, [v]);
};

/**
 * Paso caro: genera todas las propuestas con puntaje ≥ minThreshold.
 * No depende del umbral automático, así que la interfaz puede moverlo sin recalcular esto.
 * - Un pago a una factura: se busca por monto exacto (índice), sin recorrer todas las facturas.
 * - Un pago agrupado: solo para clientes que la glosa nombra por RUT o por el folio de alguna de sus facturas.
 */
export function candidates(movements: Movement[], invoices: Invoice[], opts: Partial<Options> = {}): Candidate[] {
	const o = { ...DEFAULTS, ...opts };
	const byRut = new Map<string, Invoice[]>();
	const byAmount = new Map<number, Invoice[]>();
	const byFolio = new Map<string, Invoice[]>();
	const order = new Map<string, number>();
	invoices.forEach((inv, idx) => {
		push(byRut, cleanRut(inv.rut), inv);
		push(byAmount, inv.monto, inv);
		if (inv.folio.trim() !== '') push(byFolio, normFolio(inv.folio), inv);
		order.set(inv.id, idx);
	});

	const out: Candidate[] = [];
	for (const mov of movements) {
		for (const inv of byAmount.get(mov.monto) ?? []) {
			const s = score(mov, [inv], byRut);
			if (s && s.score >= o.minThreshold) out.push({ movement: mov, invoices: [inv], ...s });
		}
		const ruts = new Set<string>(findRuts(mov.glosa));
		for (const n of glosaNumbers(mov)) for (const inv of byFolio.get(n) ?? []) ruts.add(cleanRut(inv.rut));
		for (const rut of ruts) {
			const group = byRut.get(rut);
			if (!group || group.length < 2) continue;
			for (const sub of groupsSumming(group, mov.monto, o.maxGroup)) {
				sub.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
				const s = score(mov, sub, byRut);
				if (s && s.score >= o.minThreshold) out.push({ movement: mov, invoices: sub, ...s });
			}
		}
	}
	return out;
}

const folios = (invs: Invoice[]) => invs.map((i) => i.folio).join(', ');

/**
 * Paso barato: asignación voraz por puntaje (cada pago y factura se usa una sola vez) y estados.
 * Ambigüedad: otro candidato distinto del mismo abono, a menos de AMBIGUITY_GAP puntos, cuyas facturas no
 * estén ya tomadas por un pago automático. Un rival que quedó en un pago por revisar sigue contando.
 */
export function assign(cands: Candidate[], movements: Movement[], invoices: Invoice[], opts: Partial<Options> = {}): Result {
	const o = { ...DEFAULTS, ...opts };
	const sorted = [...cands].sort((a, b) => b.score - a.score || a.invoices.length - b.invoices.length);
	const byMov = new Map<string, Candidate[]>();
	for (const c of sorted) push(byMov, c.movement.id, c);

	const usedMov = new Set<string>();
	const usedInv = new Set<string>();
	const usedAuto = new Set<string>();
	const matches: Match[] = [];
	for (const c of sorted) {
		if (usedMov.has(c.movement.id) || c.invoices.some((i) => usedInv.has(i.id))) continue;
		const rival = (byMov.get(c.movement.id) ?? []).find(
			(x) =>
				x !== c &&
				Math.abs(x.score - c.score) < AMBIGUITY_GAP &&
				x.invoices.some((i) => !c.invoices.includes(i)) &&
				x.invoices.every((i) => !usedAuto.has(i.id))
		);
		const status = c.score >= o.autoThreshold && !rival && !c.blocksAuto ? 'auto' : 'revisar';
		usedMov.add(c.movement.id);
		c.invoices.forEach((i) => usedInv.add(i.id));
		if (status === 'auto') c.invoices.forEach((i) => usedAuto.add(i.id));
		matches.push({
			movementId: c.movement.id,
			invoiceIds: c.invoices.map((i) => i.id),
			score: c.score,
			status,
			reasons: rival ? [...c.reasons, `ambigua: también calza el folio ${folios(rival.invoices)} (${rival.score} pts vs ${c.score})`] : c.reasons
		});
	}

	return {
		matches,
		unmatchedMovements: movements.filter((m) => !usedMov.has(m.id)),
		unmatchedInvoices: invoices.filter((i) => !usedInv.has(i.id))
	};
}

/** Concilia pagos con facturas: candidatos + asignación. */
export function reconcile(movements: Movement[], invoices: Invoice[], opts: Partial<Options> = {}): Result {
	return assign(candidates(movements, invoices, opts), movements, invoices, opts);
}
