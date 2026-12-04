import { glosaHasPagador } from './alias';
import { cleanRut, daysBetween, findRuts, formatClp, formatDate, formatRut, nameSimilarity, normFolio, stripRuts } from './normalize';
import { findRefs, stripRefs, type FoundRefs } from './reference';
import type { Alias, Invoice, MatchKind, Movement } from './types';

/**
 * Una señal es lo que una regla aporta al puntaje: puntos, una razón en español
 * y si es a favor o en contra del match. `blocksAuto` impide el estado 'auto' sin importar el puntaje.
 */
export interface Signal {
	points: number;
	/** Frase corta en español para quien revisa; sin razón, la señal suma pero no se muestra. */
	reason?: string;
	kind: 'favor' | 'contra';
	blocksAuto?: boolean;
}

/** Todo lo que una regla puede mirar para evaluar un pago contra un conjunto de facturas del mismo cliente. */
export interface RuleContext {
	mov: Movement;
	invs: Invoice[];
	/** Facturas abiertas agrupadas por RUT limpio (para mirar al resto de las del cliente). */
	byRut: Map<string, Invoice[]>;
	/** RUT válidos presentes en la glosa. */
	ruts: string[];
	/** Rachas de dígitos de la glosa sin RUT y sin ceros a la izquierda. */
	nums: Set<string>;
	/** Referencias de pago ("F1001-4") de la glosa, válidas e inválidas. */
	refs: FoundRefs;
	/** Pagadores confirmados por una persona. */
	aliases: Alias[];
	/** Tipo de calce que se está evaluando. */
	kind: MatchKind;
	/** Abono menos la suma de los netos: 0 en exacto/agrupado, distinto de 0 en tolerancia, negativo en parcial. */
	diff: number;
}

export interface Rule {
	id: string;
	evaluate(ctx: RuleContext): Signal | null;
}

export { normFolio };

const numbersCache = new WeakMap<Movement, Set<string>>();
/**
 * Números sueltos de la glosa, sin ceros a la izquierda y DESPUÉS de quitar los RUT detectados
 * (si no, el folio "1" calzaría con el "-1" de un RUT y el "456" con "79.456.780-8").
 * Las referencias de pago ("F1001-4") también se quitan: tienen su propia regla y no deben contar dos veces.
 * Decisión: cada racha de dígitos cuenta como candidato, con o sin prefijo pegado
 * ("FACT 1001", "F1001", "FAC1001", "N°1001"): /\d+/g ya ignora las letras, así que no hace falta
 * una lista de prefijos. Un folio contenido en una racha más larga ("10010") no calza.
 * Se compara por igualdad de cadenas: el folio jamás se interpola en una RegExp.
 */
export function glosaNumbers(mov: Movement): Set<string> {
	let set = numbersCache.get(mov);
	if (!set) {
		set = new Set((stripRefs(stripRuts(mov.glosa)).match(/\d+/g) ?? []).map(normFolio));
		numbersCache.set(mov, set);
	}
	return set;
}

export function contextFor(
	mov: Movement,
	invs: Invoice[],
	byRut: Map<string, Invoice[]>,
	kind: MatchKind = invs.length > 1 ? 'agrupado' : 'exacto',
	diff = 0,
	aliases: Alias[] = []
): RuleContext {
	return { mov, invs, byRut, ruts: findRuts(mov.glosa), nums: glosaNumbers(mov), refs: findRefs(mov.glosa), aliases, kind, diff };
}

/** Folios que la glosa nombra, sueltos o dentro de una referencia de pago válida. */
export function glosaFolios(mov: Movement): Set<string> {
	return new Set([...glosaNumbers(mov), ...findRefs(mov.glosa).refs.map((r) => r.folio)]);
}

const hasFolio = (i: Invoice) => i.folio.trim() !== '';

/** Reglas en el orden en que se muestran las razones. Agregar una señal nueva es agregar una regla. */
export const RULES: Rule[] = [
	{
		id: 'monto',
		// Exacto es el requisito normal. Tolerancia y parcial puntúan menos y bloquean 'auto': los decide una persona.
		evaluate: ({ invs, kind, diff }) => {
			if (kind === 'tolerancia')
				return { points: 40, kind: 'favor', blocksAuto: true, reason: `diferencia de ${formatClp(Math.abs(diff))} (posible redondeo o UF)` };
			if (kind === 'parcial')
				return { points: 30, kind: 'favor', blocksAuto: true, reason: `pago parcial: queda ${formatClp(-diff)}` };
			return invs.length > 1
				? { points: 40, kind: 'favor', reason: `la suma de ${invs.length} facturas calza con el monto` }
				: { points: 45, kind: 'favor', reason: 'monto exacto' };
		}
	},
	{
		id: 'rut',
		evaluate: ({ invs, ruts }) =>
			ruts.includes(cleanRut(invs[0].rut)) ? { points: 30, kind: 'favor', reason: 'RUT del cliente en la glosa' } : null
	},
	{
		id: 'folio',
		evaluate: ({ invs, nums }) => {
			const hits = invs.filter((i) => hasFolio(i) && nums.has(normFolio(i.folio)));
			return hits.length === 0
				? null
				: {
						points: invs.length > 1 ? 15 : 20,
						kind: 'favor',
						reason: `folio ${hits.map((f) => f.folio).join(', ')} en la glosa`
					};
		}
	},
	{
		// La referencia de pago ("F1001-4") es la señal más fuerte: trae el folio y un dígito que detecta errores de tipeo.
		id: 'referencia',
		evaluate: ({ invs, refs }) => {
			const hit = refs.refs.find((r) => invs.some((i) => hasFolio(i) && normFolio(i.folio) === r.folio));
			return hit ? { points: 50, kind: 'favor', reason: `referencia de pago ${hit.text}` } : null;
		}
	},
	{
		// Evidencia en contra: la glosa nombra el folio de OTRA factura abierta del mismo RUT que no
		// está en el conjunto propuesto (p. ej. 2001 vs 2002 que difieren en $1). Resta y bloquea 'auto'.
		id: 'folio_contradictorio',
		evaluate: ({ invs, byRut, nums }) => {
			const proposed = new Set(invs.map((i) => normFolio(i.folio)));
			const others = (byRut.get(cleanRut(invs[0].rut)) ?? []).filter(
				(i) => hasFolio(i) && !proposed.has(normFolio(i.folio)) && nums.has(normFolio(i.folio))
			);
			return others.length === 0
				? null
				: {
						points: -25,
						kind: 'contra',
						blocksAuto: true,
						reason: `la glosa refiere al folio ${others.map((i) => i.folio).join(', ')}`
					};
		}
	},
	{
		// La glosa trae una referencia válida, pero de una factura que no está en el conjunto propuesto.
		id: 'referencia_ajena',
		evaluate: ({ invs, refs }) => {
			const mine = new Set(invs.filter(hasFolio).map((i) => normFolio(i.folio)));
			const other = refs.refs.filter((r) => !mine.has(r.folio));
			return other.length === 0
				? null
				: { points: -30, kind: 'contra', blocksAuto: true, reason: `la referencia ${other.map((r) => r.text).join(', ')} corresponde a otra factura` };
		}
	},
	{
		// Parece una referencia pero el dígito no calza: no suma, y nada del abono se concilia solo.
		id: 'referencia_invalida',
		evaluate: ({ refs }) =>
			refs.invalidRefs.length === 0
				? null
				: {
						points: 0,
						kind: 'contra',
						blocksAuto: true,
						reason: `referencia ${refs.invalidRefs.map((r) => r.text).join(', ')} con dígito verificador inválido (¿error de tipeo?)`
					}
	},
	{
		// Un pagador que una persona ya confirmó. Suma poco y bloquea 'auto' salvo que el RUT, la referencia o el folio también lo respalden.
		id: 'alias',
		evaluate: ({ mov, invs, ruts, refs, nums, aliases }) => {
			const rut = cleanRut(invs[0].rut);
			const a = aliases.find((x) => cleanRut(x.rut) === rut && glosaHasPagador(mov.glosa, x.pagadorKey));
			if (!a) return null;
			const evidence =
				ruts.includes(rut) ||
				refs.refs.some((r) => invs.some((i) => hasFolio(i) && normFolio(i.folio) === r.folio)) ||
				invs.some((i) => hasFolio(i) && nums.has(normFolio(i.folio)));
			return {
				points: 25,
				kind: 'favor',
				blocksAuto: !evidence,
				reason: `alias confirmado el ${formatDate(a.confirmadoEl)}: ${a.pagadorKey.toUpperCase()} → ${formatRut(a.rut)}`
			};
		}
	},
	{
		id: 'nombre',
		evaluate: ({ mov, invs }) => {
			const sim = Math.max(...invs.map((i) => nameSimilarity(mov.glosa, i.razonSocial)));
			return sim > 0 ? { points: Math.round(sim * 15), kind: 'favor', reason: `nombre coincide ${Math.round(sim * 100)}%` } : null;
		}
	},
	{
		id: 'fecha',
		evaluate: ({ mov, invs }) => {
			const d = daysBetween(invs[0].emision, mov.fecha);
			return d >= 0 && d <= 90
				? { points: 5, kind: 'favor' }
				: { points: 0, kind: 'contra', reason: 'fecha fuera del rango esperado' };
		}
	}
];

export interface Scored {
	score: number; // 0..100
	reasons: string[];
	blocksAuto: boolean;
}

/** Suma las señales de todas las reglas. El puntaje se acota a 0..100. */
export function evaluateRules(ctx: RuleContext, rules: Rule[] = RULES): Scored {
	let pts = 0;
	const reasons: string[] = [];
	let blocksAuto = false;
	for (const r of rules) {
		const s = r.evaluate(ctx);
		if (!s) continue;
		pts += s.points;
		if (s.reason) reasons.push(s.reason);
		if (s.blocksAuto) blocksAuto = true;
	}
	return { score: Math.max(0, Math.min(100, pts)), reasons, blocksAuto };
}
