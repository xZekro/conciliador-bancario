import { normalizeText, stripRuts } from './normalize';
import { stripRefs } from './reference';

// Palabras que traen las glosas bancarias y no identifican a quien paga.
const NOISE = new Set(['transf', 'transferencia', 'transferencias', 'tef', 'pago', 'pagos', 'abono', 'dep', 'deposito', 'de', 'del', 'recibida', 'recibido', 'desde', 'cuenta', 'fact', 'facturas', 'factura', 'fac', 'rut', 'por', 'la', 'el']);

/** Nombre del pagador sacado de la glosa: sin RUT, referencia, números ni palabras bancarias ("TRANSF RECIBIDA JUAN PEREZ" → "juan perez"). Vacío si no queda nombre. */
export function pagadorKey(glosa: string): string {
	return normalizeText(stripRefs(stripRuts(glosa)))
		.split(' ')
		.filter((t) => t.length > 1 && !/\d/.test(t) && !NOISE.has(t))
		.join(' ');
}

/** ¿La glosa nombra a este pagador? (las palabras del alias aparecen juntas y en orden, con o sin otras palabras alrededor). */
export function glosaHasPagador(glosa: string, key: string): boolean {
	return key !== '' && ` ${pagadorKey(glosa)} `.includes(` ${key} `);
}
