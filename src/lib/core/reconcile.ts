import { daysBetween, findRuts, cleanRut, nameSimilarity, stripRuts } from './normalize';
import type { Invoice, Match, Movement, Options, Result } from './types';

export const DEFAULTS: Options = { autoThreshold: 80, minThreshold: 55, maxGroup: 6 };

interface Candidate {
	movement: Movement;
	invoices: Invoice[];
	score: number;
	reasons: string[];
	/** La glosa nombra otra factura del mismo cliente: nunca puede ser automático. */
	contradicted: boolean;
}

/** Folio sin ceros a la izquierda ("001001" → "1001"). */
const normFolio = (s: string): string => s.trim().replace(/^0+(?=\d)/, '');

const numbersCache = new WeakMap<Movement, Set<string>>();
/**
 * Números sueltos de la glosa, sin ceros a la izquierda y DESPUÉS de quitar los RUT detectados
 * (si no, el folio "1" calzaría con el "-1" de un RUT y el "456" con "79.456.780-8").
 * Decisión: cada racha de dígitos cuenta como candidato, con o sin prefijo pegado
 * ("FACT 1001", "F1001", "FAC1001", "N°1001"): /\d+/g ya ignora las letras, así que no hace falta
 * una lista de prefijos. Un folio contenido en una racha más larga ("10010") no calza.
 * Se compara por igualdad de cadenas: el folio jamás se interpola en una RegExp.
 */
function glosaNumbers(mov: Movement): Set<string> {
	let set = numbersCache.get(mov);
	if (!set) {
		set = new Set((stripRuts(mov.glosa).match(/\d+/g) ?? []).map(normFolio));
		numbersCache.set(mov, set);
	}
	return set;
}

/**
 * Puntúa un pago contra un conjunto de facturas del mismo cliente.
 * Cada señal suma puntos y deja una razón legible: el resultado es explicable,
 * que es lo que necesita quien revisa una conciliación.
 */
function score(
	mov: Movement,
	invs: Invoice[],
	byRut: Map<string, Invoice[]>
): { score: number; reasons: string[]; contradicted: boolean } | null {
	const total = invs.reduce((s, i) => s + i.monto, 0);
	if (total !== mov.monto) return null; // el monto debe calzar exacto
	const reasons: string[] = [invs.length > 1 ? `la suma de ${invs.length} facturas calza con el monto` : 'monto exacto'];
	let pts = invs.length > 1 ? 40 : 45;

	const ruts = findRuts(mov.glosa);
	if (ruts.includes(cleanRut(invs[0].rut))) {
		pts += 30;
		reasons.push('RUT del cliente en la glosa');
	}
	const nums = glosaNumbers(mov);
	const folios = invs.filter((i) => i.folio.trim() !== '' && nums.has(normFolio(i.folio)));
	if (folios.length > 0) {
		pts += invs.length > 1 ? 15 : 20;
		reasons.push(`folio ${folios.map((f) => f.folio).join(', ')} en la glosa`);
	}
	// Evidencia en contra: la glosa nombra el folio de OTRA factura abierta del mismo RUT que no
	// está en el conjunto propuesto (p. ej. 2001 vs 2002 que difieren en $1). Resta y bloquea 'auto'.
	const proposed = new Set(invs.map((i) => normFolio(i.folio)));
	const others = (byRut.get(cleanRut(invs[0].rut)) ?? []).filter(
		(i) => i.folio.trim() !== '' && !proposed.has(normFolio(i.folio)) && nums.has(normFolio(i.folio))
	);
	if (others.length > 0) {
		pts -= 25;
		reasons.push(`la glosa refiere al folio ${others.map((i) => i.folio).join(', ')}`);
	}
	const sim = Math.max(...invs.map((i) => nameSimilarity(mov.glosa, i.razonSocial)));
	if (sim > 0) {
		pts += Math.round(sim * 15);
		reasons.push(`nombre coincide ${Math.round(sim * 100)}%`);
	}
	const d = daysBetween(invs[0].emision, mov.fecha);
	if (d >= 0 && d <= 90) pts += 5;
	else reasons.push('fecha fuera del rango esperado');
	return { score: Math.min(100, pts), reasons, contradicted: others.length > 0 };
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
			status: c.score >= o.autoThreshold && !ambiguous && !c.contradicted ? 'auto' : 'revisar',
			reasons: ambiguous ? [...c.reasons, 'ambigua: hay otra factura igual de este cliente'] : c.reasons
		});
	}

	return {
		matches,
		unmatchedMovements: movements.filter((m) => !usedMov.has(m.id)),
		unmatchedInvoices: invoices.filter((i) => !usedInv.has(i.id))
	};
}
