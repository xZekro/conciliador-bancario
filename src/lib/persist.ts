import type { LogEntry } from './core/audit';

/** Lo que se guarda en el navegador. Los textos de los CSV van completos: así lo revisado sobrevive a recargar. */
export interface Saved {
	v: 1;
	cartola: string;
	facturas: string;
	umbral: number;
	tolerancia: number;
	log: LogEntry[];
}

export const STORAGE_KEY = 'conciliador:v1';

/** Lo mínimo del `Storage` del navegador que se usa (permite probar con uno falso). */
export interface Store {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface Loaded {
	saved: Saved | null;
	/** Frase en español si había datos guardados pero no se pudieron leer. */
	warning: string | null;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Valida la forma del JSON guardado; null si no sirve. Nunca se confía en lo que hay en localStorage. */
export function parseSaved(raw: string): Saved | null {
	let j: unknown;
	try {
		j = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isObj(j) || j.v !== 1) return null;
	const { cartola, facturas, umbral, tolerancia, log } = j;
	if (typeof cartola !== 'string' || typeof facturas !== 'string') return null;
	if (typeof umbral !== 'number' || typeof tolerancia !== 'number') return null;
	if (!Array.isArray(log) || !log.every((e) => isObj(e) && typeof e.seq === 'number' && typeof e.at === 'string' && typeof e.accion === 'string' && typeof e.detalle === 'string')) return null;
	return { v: 1, cartola, facturas, umbral, tolerancia, log: log as LogEntry[] };
}

/** Lee el estado guardado. Si el JSON está corrupto o el almacenamiento falla, parte de cero y avisa. */
export function load(store: Store | null): Loaded {
	if (!store) return { saved: null, warning: null };
	let raw: string | null;
	try {
		raw = store.getItem(STORAGE_KEY);
	} catch {
		return { saved: null, warning: 'No se pudo leer lo guardado en este navegador; se empezó de cero.' };
	}
	if (raw === null) return { saved: null, warning: null };
	const saved = parseSaved(raw);
	return saved ? { saved, warning: null } : { saved: null, warning: 'Lo guardado en este navegador estaba dañado y se descartó; se empezó de cero.' };
}

/** Guarda; devuelve false si el navegador lo impide (modo privado, cuota llena). */
export function save(store: Store | null, s: Saved): boolean {
	if (!store) return false;
	try {
		store.setItem(STORAGE_KEY, JSON.stringify(s));
		return true;
	} catch {
		return false;
	}
}
