import type { Alias } from './types';
import type { Decision } from './review';

export type LogAction = 'aprobar' | 'rechazar' | 'alias' | 'deshacer';

/** Una línea de la bitácora. Solo se agregan; deshacer agrega una entrada inversa, nunca borra. */
export interface LogEntry {
	seq: number;
	/** Fecha ISO (la entrega quien llama: el núcleo no lee el reloj). */
	at: string;
	accion: LogAction;
	decision?: Decision;
	alias?: Alias;
	/** Solo en 'deshacer': n.º de la entrada que anula. */
	deshace?: number;
	/** Frase en español para quien lee la bitácora. */
	detalle: string;
}

const next = (log: LogEntry[]) => log.length + 1;

export function logDecision(log: LogEntry[], decision: Decision, at: string, detalle: string): LogEntry[] {
	return [...log, { seq: next(log), at, accion: decision.accion, decision, detalle }];
}

export function logAlias(log: LogEntry[], alias: Alias, at: string, detalle: string): LogEntry[] {
	return [...log, { seq: next(log), at, accion: 'alias', alias, detalle }];
}

/** Agrega una entrada inversa que anula la entrada `seq`. */
export function undo(log: LogEntry[], seq: number, at: string, detalle: string): LogEntry[] {
	const target = log.find((e) => e.seq === seq);
	if (!target) throw new Error(`La entrada ${seq} no existe en la bitácora.`);
	if (target.accion === 'deshacer') throw new Error(`La entrada ${seq} es un deshacer: no se puede deshacer.`);
	if (log.some((e) => e.accion === 'deshacer' && e.deshace === seq)) throw new Error(`La entrada ${seq} ya se deshizo.`);
	return [...log, { seq: next(log), at, accion: 'deshacer', deshace: seq, detalle }];
}

/** Entradas que siguen vigentes (no anuladas), en orden. */
export function activeEntries(log: LogEntry[]): LogEntry[] {
	const undone = new Set(log.filter((e) => e.accion === 'deshacer').map((e) => e.deshace));
	return log.filter((e) => e.accion !== 'deshacer' && !undone.has(e.seq));
}

/** Decisiones vigentes: sobre la misma propuesta manda la última. */
export function activeDecisions(log: LogEntry[]): Decision[] {
	const byKey = new Map<string, Decision>();
	for (const e of activeEntries(log)) {
		if (!e.decision) continue;
		byKey.set(`${e.decision.movementId}|${[...e.decision.invoiceIds].sort().join(',')}`, e.decision);
	}
	return [...byKey.values()];
}

export function activeAliases(log: LogEntry[]): Alias[] {
	return activeEntries(log).flatMap((e) => (e.alias ? [e.alias] : []));
}
