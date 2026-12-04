import { activeAliases, activeDecisions, logAlias, logDecision, undo, type LogEntry } from './core/audit';
import { pagadorKey } from './core/alias';
import { parseInvoices, parseMovements } from './core/csv';
import { findRuts, cleanRut, formatClp, formatDate } from './core/normalize';
import { applyDecisions, type Decision } from './core/review';
import { assign, candidates } from './core/reconcile';
import type { Match } from './core/types';
import cartolaDemo from './data/cartola.csv?raw';
import facturasDemo from './data/facturas.csv?raw';
import { load, save, type Store } from './persist';

/** Fecha de hoy en ISO, hora local. Solo la UI lee el reloj; el núcleo recibe "hoy" como dato. */
export const hoyIso = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const browserStore = (): Store | null => {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
};

/**
 * Estado compartido por las pantallas: datos, ajustes y bitácora, más lo que se deriva de ellos.
 * Es el único lugar que toca localStorage; el núcleo sigue puro.
 */
export class AppState {
	cartola = $state(cartolaDemo);
	facturas = $state(facturasDemo);
	umbral = $state(80);
	// Con 5 el caso de redondeo de los datos de ejemplo se ve; el núcleo usa 0 por defecto (monto exacto).
	tolerancia = $state(5);
	log = $state<LogEntry[]>([]);
	warning = $state<string | null>(null);
	hoy = $state(hoyIso());

	pm = $derived(parseMovements(this.cartola));
	pi = $derived(parseInvoices(this.facturas));
	movs = $derived(this.pm.rows);
	invs = $derived(this.pi.rows);
	decisions = $derived(activeDecisions(this.log));
	aliases = $derived(activeAliases(this.log));
	// Paso caro: solo depende de los datos, la tolerancia y los alias.
	cands = $derived(candidates(this.movs, this.invs, { tolerancia: this.tolerancia, aliases: this.aliases }));
	// Paso barato: depende además del umbral.
	base = $derived(assign(this.cands, this.movs, this.invs, { autoThreshold: this.umbral, tolerancia: this.tolerancia, aliases: this.aliases }));
	res = $derived(applyDecisions(this.base, this.decisions, { movements: this.movs, invoices: this.invs }));

	constructor(store: Store | null = browserStore()) {
		const { saved, warning } = load(store);
		this.warning = warning;
		if (saved) {
			this.cartola = saved.cartola;
			this.facturas = saved.facturas;
			this.umbral = saved.umbral;
			this.tolerancia = saved.tolerancia;
			this.log = saved.log;
		}
		this.store = store;
	}
	private store: Store | null;

	/** Guarda todo; la UI lo llama desde un $effect. Devuelve false si el navegador no deja guardar. */
	persist(): boolean {
		return save(this.store, { v: 1, cartola: this.cartola, facturas: this.facturas, umbral: this.umbral, tolerancia: this.tolerancia, log: this.log });
	}

	private describe(m: Match) {
		const mv = this.movs.find((x) => x.id === m.movementId);
		const folios = m.invoiceIds.map((id) => this.invs.find((i) => i.id === id)?.folio ?? '?').join(', ');
		return `abono del ${mv ? formatDate(mv.fecha) : '?'} por ${formatClp(mv?.monto ?? 0)} con folio ${folios}`;
	}
	private decide(m: Match, accion: Decision['accion']) {
		const d: Decision = { movementId: m.movementId, invoiceIds: m.invoiceIds, accion };
		this.log = logDecision(this.log, d, this.hoy, `${accion === 'aprobar' ? 'Aprobaste' : 'Rechazaste'} el ${this.describe(m)}.`);
	}
	aprobar(m: Match) {
		this.decide(m, 'aprobar');
	}
	rechazar(m: Match) {
		this.decide(m, 'rechazar');
	}
	/** ¿Tiene sentido recordar al pagador? Solo si la glosa no trae el RUT del cliente y deja un nombre. */
	puedeRecordar(m: Match): boolean {
		const mv = this.movs.find((x) => x.id === m.movementId);
		const inv = this.invs.find((i) => i.id === m.invoiceIds[0]);
		if (!mv || !inv) return false;
		return pagadorKey(mv.glosa) !== '' && !findRuts(mv.glosa).includes(cleanRut(inv.rut));
	}
	/** Aprueba y guarda el nombre del pagador como alias de ese cliente. */
	aprobarYRecordar(m: Match) {
		const mv = this.movs.find((x) => x.id === m.movementId);
		const inv = this.invs.find((i) => i.id === m.invoiceIds[0]);
		if (!mv || !inv || !this.puedeRecordar(m)) return this.aprobar(m);
		const key = pagadorKey(mv.glosa);
		this.log = logAlias(this.log, { pagadorKey: key, rut: inv.rut, confirmadoEl: this.hoy }, this.hoy, `Recordaste a ${key.toUpperCase()} como pagador de ${inv.razonSocial}.`);
		this.decide(m, 'aprobar');
	}
	deshacer(seq: number) {
		this.log = undo(this.log, seq, this.hoy, `Deshiciste la entrada ${seq}.`);
	}
}
