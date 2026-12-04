import { normFolio, rutDv, stripRuts } from './normalize';
import type { Invoice } from './types';

/**
 * Referencia de pago: "F" + folio + "-" + dígito verificador (módulo 11, el mismo cálculo del RUT).
 * El cliente la copia en la glosa de la transferencia; el dígito permite distinguir un error de tipeo
 * de una referencia a otra factura.
 */
export function paymentRef(inv: Pick<Invoice, 'folio'>): string {
	const folio = normFolio(inv.folio);
	return `F${folio}-${rutDv(folio)}`;
}

export interface RefHit {
	/** Folio sin ceros a la izquierda. */
	folio: string;
	/** Texto normalizado tal como se escribió: "F1001-3". */
	text: string;
}

export interface FoundRefs {
	/** Referencias con dígito verificador correcto, sin repetir. */
	refs: RefHit[];
	/** Parecen referencias pero el dígito no calza (¿error de tipeo?), sin repetir. */
	invalidRefs: RefHit[];
}

// "F1001-4", "F 1001-4", "F1001 4", "f1001-4". No se acepta una letra pegada antes de la F ("TEF 1001 4" no es referencia)
// ni más dígitos después del dígito verificador.
const REF = /(?<![A-Za-z0-9])[Ff]\s?(\d{1,9})[-\s]([\dKk])(?![\dA-Za-z])/g;

const refCache = new Map<string, FoundRefs>();

/**
 * Busca referencias de pago en una glosa. Los RUT se quitan antes (así "F76123450-1" no se lee como referencia)
 * y una referencia de 1 a 9 dígitos no puede confundirse con un RUT, que necesita al menos 7 antes del guion.
 */
export function findRefs(glosa: string): FoundRefs {
	const hit = refCache.get(glosa);
	if (hit) return hit;
	const refs: RefHit[] = [];
	const invalidRefs: RefHit[] = [];
	const seen = new Set<string>();
	for (const m of stripRuts(glosa).matchAll(REF)) {
		const folio = normFolio(m[1]);
		const dv = m[2].toUpperCase();
		const text = `F${folio}-${dv}`;
		if (seen.has(text)) continue;
		seen.add(text);
		(rutDv(folio) === dv ? refs : invalidRefs).push({ folio, text });
	}
	const out = { refs, invalidRefs };
	if (refCache.size > 5000) refCache.clear();
	refCache.set(glosa, out);
	return out;
}

/** Quita las referencias (válidas o no) de un texto que ya no trae RUT: así sus dígitos no cuentan además como folio suelto. */
export function stripRefs(textWithoutRuts: string): string {
	return textWithoutRuts.replace(REF, ' ');
}
