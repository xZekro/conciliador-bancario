import { cleanRut, findRuts, formatClp, normFolio } from './normalize';
import { RULES, contextFor, evaluateRules, glosaFolios } from './rules';
import type { Alias, Invoice, Match, MatchKind, Movement, Options, Result } from './types';

export const DEFAULTS: Options = { autoThreshold: 80, minThreshold: 55, maxGroup: 6, tolerancia: 0 };

/** Dos propuestas del mismo abono a menos de estos puntos de distancia se consideran ambiguas. */
export const AMBIGUITY_GAP = 5;
/** Tope de combinaciones que se prueban por (abono, cliente): evita explosiones con muchas facturas iguales. */
const GROUP_NODE_BUDGET = 50_000;
/** Tope de propuestas agrupadas que se conservan por (abono, cliente). */
const GROUP_LIMIT = 200;

export interface Candidate {
	movement: Movement;
	/** Facturas con `monto` = neto por cobrar (saldo menos notas de crédito aplicadas). */
	invoices: Invoice[];
	kind: MatchKind;
	/** Cuánto del abono se aplica a cada factura. */
	aplicado: Record<string, number>;
	score: number;
	reasons: string[];
	/** Alguna regla impide el estado 'auto' (p. ej. la glosa nombra otra factura del mismo cliente, o es parcial). */
	blocksAuto: boolean;
}

export interface Netted {
	/** Documentos cobrables con saldo neto > 0, con `monto` = neto. */
	open: Invoice[];
	/** Neto por documento cobrable (id → pesos), incluidos los que quedaron en 0. */
	netos: Map<string, number>;
	/** id del documento → frase "neto de NC 501 ($119.000)". */
	notes: Map<string, string>;
	/** Notas de crédito que no descuentan nada. */
	unapplied: Invoice[];
}

/**
 * Descuenta las notas de crédito (tipo 61) del documento que referencian: mismo RUT y `folioReferencia` = folio.
 * Una NC se aplica solo si la referencia identifica un único documento y cabe en su saldo (el neto nunca queda negativo);
 * si no, queda "sin aplicar" y no cambia nada. Las NC no son cobrables: nunca están en `open`.
 */
export function netInvoices(invoices: Invoice[]): Netted {
	const docs = invoices.filter((i) => i.tipoDte !== 61);
	const key = (rut: string, folio: string) => `${cleanRut(rut)}|${normFolio(folio)}`;
	const byKey = new Map<string, Invoice[]>();
	for (const d of docs) push(byKey, key(d.rut, d.folio), d);
	const netos = new Map(docs.map((d) => [d.id, d.saldo]));
	const credits = new Map<string, Invoice[]>();
	const unapplied: Invoice[] = [];
	for (const n of invoices.filter((i) => i.tipoDte === 61)) {
		if (n.saldo <= 0) continue; // crédito ya consumido
		const targets = n.folioReferencia ? (byKey.get(key(n.rut, n.folioReferencia)) ?? []) : [];
		const target = targets.length === 1 ? targets[0] : undefined;
		if (!target || (netos.get(target.id) ?? 0) < n.saldo) {
			unapplied.push(n);
			continue;
		}
		netos.set(target.id, (netos.get(target.id) ?? 0) - n.saldo);
		push(credits, target.id, n);
	}
	const notes = new Map<string, string>();
	for (const [id, ncs] of credits) notes.set(id, `neto de ${ncs.map((n) => `NC ${n.folio} (${formatClp(n.saldo)})`).join(' y ')}`);
	const open = docs.filter((d) => (netos.get(d.id) ?? 0) > 0).map((d) => ({ ...d, monto: netos.get(d.id) ?? 0, saldo: netos.get(d.id) ?? 0 }));
	return { open, netos, notes, unapplied };
}

/** Puntúa un calce de `mov` contra `invs` (mismo cliente); `diff` = abono menos la suma de los netos. */
function scored(mov: Movement, invs: Invoice[], byRut: Map<string, Invoice[]>, kind: MatchKind, diff: number, notes: Map<string, string>, aliases: Alias[]) {
	const s = evaluateRules(contextFor(mov, invs, byRut, kind, diff, aliases), RULES);
	const extra = invs.map((i) => notes.get(i.id)).filter((x): x is string => !!x);
	return { ...s, reasons: [...s.reasons, ...extra] };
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
	const { open, notes } = netInvoices(invoices);
	const byRut = new Map<string, Invoice[]>();
	const byAmount = new Map<number, Invoice[]>();
	const byFolio = new Map<string, Invoice[]>();
	const order = new Map<string, number>();
	open.forEach((inv, idx) => {
		push(byRut, cleanRut(inv.rut), inv);
		push(byAmount, inv.monto, inv);
		if (inv.folio.trim() !== '') push(byFolio, normFolio(inv.folio), inv);
		order.set(inv.id, idx);
	});
	const applied = (invs: Invoice[]) => Object.fromEntries(invs.map((i) => [i.id, i.monto]));

	const out: Candidate[] = [];
	const add = (mov: Movement, invs: Invoice[], kind: MatchKind, diff: number, aplicado: Record<string, number>) => {
		const s = scored(mov, invs, byRut, kind, diff, notes, o.aliases ?? []);
		if (s.score >= o.minThreshold) out.push({ movement: mov, invoices: invs, kind, aplicado, ...s });
	};
	for (const mov of movements) {
		// Una factura, monto exacto.
		for (const inv of byAmount.get(mov.monto) ?? []) add(mov, [inv], 'exacto', 0, applied([inv]));
		// Una factura, diferencia dentro de la tolerancia (redondeo, UF): siempre a revisión.
		for (let d = 1; d <= o.tolerancia; d++)
			for (const inv of [...(byAmount.get(mov.monto + d) ?? []), ...(byAmount.get(mov.monto - d) ?? [])]) add(mov, [inv], 'tolerancia', mov.monto - inv.monto, applied([inv]));

		const glosaRuts = new Set<string>(findRuts(mov.glosa));
		const nums = glosaFolios(mov);
		// Pago parcial: abono menor que el neto, y la glosa trae el RUT del cliente Y el folio de la factura.
		if (mov.monto > 0)
			for (const n of nums)
				for (const inv of byFolio.get(n) ?? [])
					if (glosaRuts.has(cleanRut(inv.rut)) && mov.monto < inv.monto) add(mov, [inv], 'parcial', mov.monto - inv.monto, { [inv.id]: mov.monto });

		// Pago agrupado: solo clientes que la glosa nombra por RUT o por el folio de alguna de sus facturas.
		const ruts = new Set<string>(glosaRuts);
		for (const n of nums) for (const inv of byFolio.get(n) ?? []) ruts.add(cleanRut(inv.rut));
		for (const rut of ruts) {
			const group = byRut.get(rut);
			if (!group || group.length < 2) continue;
			for (const sub of groupsSumming(group, mov.monto, o.maxGroup)) {
				sub.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
				add(mov, sub, 'agrupado', 0, applied(sub));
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
			kind: c.kind,
			aplicado: c.aplicado,
			score: c.score,
			status,
			reasons: rival ? [...c.reasons, `ambigua: también calza el folio ${folios(rival.invoices)} (${rival.score} pts vs ${c.score})`] : c.reasons
		});
	}

	// Lo que queda por cobrar de cada documento si se aceptaran todas las propuestas.
	const { netos, unapplied } = netInvoices(invoices);
	const saldos: Record<string, number> = {};
	for (const [id, neto] of netos) saldos[id] = neto;
	for (const m of matches) for (const [id, v] of Object.entries(m.aplicado)) saldos[id] -= v;

	return {
		matches,
		unmatchedMovements: movements.filter((m) => !usedMov.has(m.id)),
		unmatchedInvoices: invoices.filter((i) => i.tipoDte !== 61 && (netos.get(i.id) ?? 0) > 0 && !usedInv.has(i.id)),
		saldos,
		ncSinAplicar: unapplied
	};
}

/** Concilia pagos con facturas: candidatos + asignación. */
export function reconcile(movements: Movement[], invoices: Invoice[], opts: Partial<Options> = {}): Result {
	return assign(candidates(movements, invoices, opts), movements, invoices, opts);
}
