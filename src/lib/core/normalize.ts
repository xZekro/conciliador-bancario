/** Limpia un RUT chileno a "12345678K" (sin puntos ni guion, DV en mayúscula). */
export function cleanRut(input: string): string {
	return input.replace(/[^0-9kK]/g, '').toUpperCase();
}

/** Dígito verificador (módulo 11) para el cuerpo numérico de un RUT. */
export function rutDv(body: string): string {
	let sum = 0;
	let mul = 2;
	for (let i = body.length - 1; i >= 0; i--) {
		sum += Number(body[i]) * mul;
		mul = mul === 7 ? 2 : mul + 1;
	}
	const r = 11 - (sum % 11);
	return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}

export function isValidRut(input: string): boolean {
	const r = cleanRut(input);
	if (r.length < 2) return false;
	return rutDv(r.slice(0, -1)) === r.slice(-1);
}

/** Busca RUTs válidos dentro de un texto libre (con o sin puntos y guion). */
export function findRuts(text: string): string[] {
	const out = new Set<string>();
	for (const m of text.matchAll(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g)) {
		if (isValidRut(m[0])) out.add(cleanRut(m[0]));
	}
	return [...out];
}

/** Minúsculas, sin tildes ni signos; deja letras y números separados por espacio. */
export function normalizeText(s: string): string {
	return s
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

const STOP = new Set(['spa', 'ltda', 'sa', 'eirl', 'de', 'del', 'la', 'el', 'y', 'e', 'cia', 'trans', 'transf', 'transferencia']);

export function tokens(s: string): string[] {
	return normalizeText(s)
		.split(' ')
		.filter((t) => t.length > 2 && !STOP.has(t));
}

/** Similitud 0..1: proporción de palabras de la razón social que aparecen en la glosa. */
export function nameSimilarity(glosa: string, razonSocial: string): number {
	const want = tokens(razonSocial);
	if (want.length === 0) return 0;
	const have = new Set(tokens(glosa));
	return want.filter((t) => have.has(t)).length / want.length;
}

/**
 * Interpreta montos en CLP (entero). Formatos aceptados:
 * - "$1.234.567", "1234567", "-1.000"
 * - "1.234.567,00" y "1,234,567.00": si hay '.' y ',', el ÚLTIMO separador es el decimal.
 * - Con un solo tipo de separador: si lo siguen exactamente 3 dígitos es de miles
 *   ("1.190", "1,190,000"); si lo siguen 1-2 dígitos es decimal ("1190000.00").
 * Decimales distintos de 0, vacío, sin dígitos o formato dudoso → NaN (nunca se adivina).
 */
export function parseClp(input: string): number {
	const s = input.replace(/[^0-9,.-]/g, '');
	const neg = s.startsWith('-');
	const body = neg ? s.slice(1) : s;
	if (!/\d/.test(body) || /-/.test(body)) return NaN;

	let int: string;
	let dec = '';
	const lastDot = body.lastIndexOf('.');
	const lastComma = body.lastIndexOf(',');
	if (lastDot >= 0 && lastComma >= 0) {
		const i = Math.max(lastDot, lastComma);
		const thousands = lastDot > lastComma ? ',' : '.';
		int = body.slice(0, i).split(thousands).join('');
		dec = body.slice(i + 1);
		if (/[.,]/.test(int) || /[.,]/.test(dec)) return NaN;
	} else if (lastDot >= 0 || lastComma >= 0) {
		const sep = lastDot >= 0 ? '.' : ',';
		const parts = body.split(sep);
		const last = parts[parts.length - 1];
		if (parts.length > 2) {
			// Separador repetido: solo puede ser de miles (grupos de 3 tras el primero).
			if (!parts.slice(1).every((g) => g.length === 3)) return NaN;
			int = parts.join('');
		} else if (last.length === 3) {
			int = parts.join('');
		} else if (last.length >= 1 && last.length <= 2) {
			int = parts[0];
			dec = last;
		} else return NaN;
	} else int = body;

	if (int === '' && dec === '') return NaN;
	if (/[^0]/.test(dec)) return NaN; // CLP es entero
	const n = Number(int || '0');
	return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

export function daysBetween(a: string, b: string): number {
	return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
