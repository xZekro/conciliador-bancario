import type { Result } from '../core/types';

/** La respuesta correcta para un abono generado. */
export interface Label {
	movementId: string;
	/** Facturas que el abono realmente pagó; null si no debía conciliarse (ruido, tercero). */
	expected: { invoiceIds: string[] } | null;
	family: string;
	/** El caso es ambiguo a propósito: lo correcto es 'revisar', y un 'auto' cuenta como error aunque acierte. */
	mustReview?: boolean;
}

export interface Metrics {
	total: number;
	/** Abonos con respuesta esperada (expected ≠ null). */
	expectedCount: number;
	nAuto: number;
	autoCorrect: number;
	/** El número que importa: autos que no debieron serlo (factura equivocada, abono sin respuesta o caso ambiguo). */
	autoWrong: number;
	autoPrecision: number | null;
	nRevisar: number;
	revisarCorrect: number;
	revisarPrecision: number | null;
	/** Propuestas (auto o revisar) con la factura correcta. */
	proposalsCorrect: number;
	/** propuestas correctas / abonos con respuesta esperada */
	coverage: number | null;
	/** autos correctos / abonos con respuesta esperada y sin ambigüedad (cuánto se automatiza de verdad) */
	autoCoverage: number | null;
	/** Abonos sin ninguna propuesta. */
	noProposal: number;
	/** Propuestas sobre abonos que no debían conciliarse. */
	falseProposals: number;
}

export interface Evaluation {
	overall: Metrics;
	byFamily: Record<string, Metrics>;
}

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function empty(): Metrics {
	return {
		total: 0, expectedCount: 0, nAuto: 0, autoCorrect: 0, autoWrong: 0, autoPrecision: null, nRevisar: 0,
		revisarCorrect: 0, revisarPrecision: null, proposalsCorrect: 0, coverage: null, autoCoverage: null,
		noProposal: 0, falseProposals: 0
	};
}

/** Compara el resultado de reconcile() con las respuestas correctas. */
export function evaluate(result: Result, labels: Label[]): Evaluation {
	const byMov = new Map(result.matches.map((m) => [m.movementId, m]));
	const overall = empty();
	const byFamily: Record<string, Metrics> = {};
	const unambiguous = { overall: 0 } as Record<string, number>;

	for (const l of labels) {
		const fam = (byFamily[l.family] ??= empty());
		const m = byMov.get(l.movementId);
		const correct = !!m && !!l.expected && sameSet(m.invoiceIds, l.expected.invoiceIds);
		for (const t of [overall, fam]) {
			t.total++;
			if (l.expected) t.expectedCount++;
			if (!m) t.noProposal++;
			else if (!l.expected) t.falseProposals++;
			if (m?.status === 'auto') {
				t.nAuto++;
				if (correct && !l.mustReview) t.autoCorrect++;
				else t.autoWrong++;
			} else if (m) {
				t.nRevisar++;
				if (correct) t.revisarCorrect++;
			}
			if (correct) t.proposalsCorrect++;
		}
		if (l.expected && !l.mustReview) {
			unambiguous.overall++;
			unambiguous[l.family] = (unambiguous[l.family] ?? 0) + 1;
		}
	}
	const finish = (t: Metrics, key: string) => {
		t.autoPrecision = ratio(t.autoCorrect, t.nAuto);
		t.revisarPrecision = ratio(t.revisarCorrect, t.nRevisar);
		t.coverage = ratio(t.proposalsCorrect, t.expectedCount);
		t.autoCoverage = ratio(t.autoCorrect, unambiguous[key] ?? 0);
	};
	finish(overall, 'overall');
	for (const [k, t] of Object.entries(byFamily)) finish(t, k);
	return { overall, byFamily };
}
