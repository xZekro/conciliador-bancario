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

interface RutHit {
	start: number;
	end: number;
	rut: string; // limpio: "761234501"
}

/**
 * RUT válidos (módulo 11) dentro de un texto libre.
 * - Usa lookarounds (?<!\d)/(?!\d) en vez de \b: así "RUT76123450-1" se detecta
 *   y un número más largo (cuenta, operación) no se corta en pedazos.
 * - Con guion o con puntos basta el formato. Un número de 8-9 dígitos pelado
 *   ("761234501") puede ser una cuenta u operación cuyo dígito verificador calza
 *   por azar (~1 de cada 11), así que solo cuenta si va precedido de "RUT" (con espacios o ':').
 */
function rutHits(text: string): RutHit[] {
	const hits: RutHit[] = [];
	for (const m of text.matchAll(/(?<!\d)\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK](?!\d)/g)) {
		if (!isValidRut(m[0])) continue;
		const start = m.index;
		const bare = !/[.-]/.test(m[0]);
		if (bare && !/rut[\s:]*$/i.test(text.slice(0, start))) continue;
		hits.push({ start, end: start + m[0].length, rut: cleanRut(m[0]) });
	}
	return hits;
}

/** Busca RUTs válidos dentro de un texto libre (ver reglas en rutHits). */
export function findRuts(text: string): string[] {
	return [...new Set(rutHits(text).map((h) => h.rut))];
}

/** Devuelve el texto sin los RUT detectados (reemplazados por un espacio). */
export function stripRuts(text: string): string {
	let out = '';
	let pos = 0;
	for (const h of rutHits(text)) {
		out += text.slice(pos, h.start) + ' ';
		pos = h.end;
	}
	return out + text.slice(pos);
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

/**
 * Fecha → ISO (aaaa-mm-dd). Acepta aaaa-mm-dd, dd/mm/aaaa y dd-mm-aaaa.
 * Devuelve null si el formato no se reconoce o si el día no existe (31/02).
 */
export function parseDate(input: string): string | null {
	const t = input.trim();
	let y: string, m: string, d: string;
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
	const cl = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
	if (iso) [, y, m, d] = iso;
	else if (cl) [, d, m, y] = cl;
	else return null;
	const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
	if (dt.getUTCFullYear() !== Number(y) || dt.getUTCMonth() !== Number(m) - 1 || dt.getUTCDate() !== Number(d)) return null;
	return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/** Monto en pesos con puntos de miles: 1234567 -> "$1.234.567" (sin depender de la configuración regional). */
export function formatClp(n: number): string {
	const digits = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
	return `${n < 0 ? '-' : ''}$${digits}`;
}

/** Folio sin ceros a la izquierda ("001001" → "1001"). */
export const normFolio = (s: string): string => s.trim().replace(/^0+(?=\d)/, '');

/** RUT limpio → "76.123.450-1". */
export function formatRut(input: string): string {
	const r = cleanRut(input);
	return `${r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${r.slice(-1)}`;
}

/** "2026-12-04" → "04-12-2026". */
export function formatDate(iso: string): string {
	const [y, m, d] = iso.split('-');
	return `${d}-${m}-${y}`;
}
