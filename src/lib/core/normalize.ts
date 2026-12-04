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

/** Interpreta montos chilenos: "$1.234.567", "1234567", "1.234.567,00". */
export function parseClp(input: string): number {
	const s = input.replace(/[^0-9,.-]/g, '');
	const noDecimals = s.replace(/,\d{1,2}$/, ''); // coma decimal
	const n = Number(noDecimals.replace(/\./g, '').replace(/,/g, ''));
	return Number.isFinite(n) ? Math.round(n) : NaN;
}

export function daysBetween(a: string, b: string): number {
	return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
