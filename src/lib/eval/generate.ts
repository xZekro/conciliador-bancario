import { rutDv } from '../core/normalize';
import { paymentRef } from '../core/reference';
import { pagadorKey } from '../core/alias';
import type { Alias, Invoice, Movement } from '../core/types';
import type { Label } from './metrics';
import { rng, type Rng } from './random';

/**
 * Generador de datos sintéticos con respuesta conocida. Todo es ficticio: los nombres salen de listas
 * inventadas y los RUT se generan en rangos de empresas con dígito verificador calculado.
 * La misma semilla produce siempre los mismos datos.
 */

export interface Generated {
	movements: Movement[];
	invoices: Invoice[];
	labels: Label[];
	/** Pagadores confirmados por una persona (solo los crea la familia `alias`). */
	aliases: Alias[];
}

export interface GenOptions {
	/** Cantidad total de abonos. */
	movements?: number;
	/** Proporción de cada familia (0..1). Lo que falta para completar va a 'exacto_rut_folio'. */
	mix?: Partial<Record<string, number>>;
}

/** Contexto que usa cada familia para crear datos. */
export interface Ctx {
	r: Rng;
	client(): Client;
	/** Factura nueva de un cliente; `monto` por defecto es un monto único. */
	invoice(c: Client, monto?: number): Invoice;
	amount(): number;
	/** Reserva un monto derivado (p. ej. el neto de una NC); false si ya lo usa otro documento o abono. */
	claim(monto: number): boolean;
	/** Nota de crédito (tipo 61) que descuenta `monto` de la factura `inv`. */
	creditNote(inv: Invoice, monto: number): Invoice;
	addMovement(m: { glosa: string; monto: number; fecha: string }, label: { expected: string[] | null; family: string; mustReview?: boolean }): void;
	/** Fecha de pago plausible para una factura (entre 3 y 45 días después de emitirla). */
	payDate(inv: Invoice): string;
	/** Registra un pagador confirmado para el cliente. */
	addAlias(a: Alias): void;
	/** 0–2 facturas más abiertas del mismo cliente, con otros montos. */
	distractors(c: Client, p?: number): Invoice[];
}

export interface Client {
	name: string;
	rut: string; // con puntos y guion
	body: string;
	dv: string;
}

export type FamilyFn = (c: Ctx) => void;

const TYPES = ['Comercial', 'Distribuidora', 'Constructora', 'Transportes', 'Servicios', 'Agrícola', 'Importadora', 'Ferretería', 'Inversiones', 'Panadería'];
const WORDS = ['Pehuén', 'Quillay', 'Lenga', 'Arrayán', 'Copihue', 'Coihue', 'Ñirre', 'Maitén', 'Boldo', 'Litre', 'Peumo', 'Canelo', 'Radal', 'Tepú', 'Avellano', 'Ulmo', 'Raulí', 'Alerce', 'Huingán', 'Chañar'];
const ZONES = ['Austral', 'del Sur', 'Andina', 'Costa', 'Valle', 'Norte', 'Centro', 'Pacífico', 'Cordillera'];
const SUFFIXES = ['SpA', 'Ltda', 'S.A.', 'EIRL'];
const NOISE = ['ABONO INTERESES CUENTA', 'DEPOSITO EFECTIVO CAJA 3', 'REVERSA COMISION MANTENCION', 'DEPOSITO CHEQUE', 'ABONO AJUSTE BANCARIO', 'DEVOLUCION IMPUESTO', 'DEPOSITO EN EFECTIVO'];
const THIRD = ['Juan Soto Rivera', 'Maria Gonzalez Pino', 'Pedro Araya Fuentes', 'Ana Mora Silva', 'Luis Vera Campos', 'Rosa Tapia Ibarra'];

export const dotted = (body: string, dv: string): string => `${body.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;

const BASE = Date.UTC(2026, 7, 1); // 2026-08-01
export const addDays = (iso: string, days: number): string => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
const dayIso = (n: number): string => new Date(BASE + n * 86_400_000).toISOString().slice(0, 10);

/** ¿Alguna otra combinación de estos montos suma `target` (distinta de `chosen`)? Para evitar casos ambiguos sin querer. */
export function hasOtherSubset(amounts: number[], chosen: number[], target: number): boolean {
	const key = (xs: number[]) => [...xs].sort((a, b) => a - b).join(',');
	const want = key(chosen);
	for (let mask = 1; mask < 1 << amounts.length; mask++) {
		const sub = amounts.filter((_, i) => mask & (1 << i));
		if (sub.reduce((a, b) => a + b, 0) === target && key(sub) !== want) return true;
	}
	return false;
}

/** Proporciones por defecto. Las familias que agregan fases posteriores se registran en FAMILIES/DEFAULT_MIX. */
export const DEFAULT_MIX: Record<string, number> = {
	exacto_rut_folio: 0.12,
	solo_nombre_truncado: 0.12,
	rut_sin_formato: 0.08,
	folio_corto: 0.06,
	montos_repetidos: 0.07,
	agrupado: 0.09,
	folio_contradictorio: 0.04,
	ruido_bancario: 0.09,
	tercero_sin_relacion: 0.08,
	parcial: 0.06,
	nota_credito: 0.07,
	tolerancia: 0.06,
	referencia: 0.06,
	alias: 0.05
};

const exacto: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.4);
	c.addMovement({ glosa: `TRANSF ${cl.rut} FACT ${inv.folio}`, monto: inv.monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'exacto_rut_folio' });
};

const nombreTruncado: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.3);
	c.addMovement(
		{ glosa: `TRANSF ${cl.name.toUpperCase().slice(0, 20)}`, monto: inv.monto, fecha: c.payDate(inv) },
		{ expected: [inv.id], family: 'solo_nombre_truncado' }
	);
};

const rutSinFormato: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.3);
	const forms = [`PAGO RUT ${cl.body}${cl.dv}`, `PAGO ${cl.body}-${cl.dv}`, `TRANSF RUT ${cl.body}-${cl.dv.toLowerCase()}`];
	c.addMovement({ glosa: c.r.pick(forms), monto: inv.monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'rut_sin_formato' });
};

const folioCorto: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.3);
	c.addMovement({ glosa: `PAGO FACT ${inv.folio}`, monto: inv.monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'folio_corto' });
};

/** Dos clientes con facturas del mismo monto y una glosa que no distingue: lo correcto es 'revisar'. */
const montosRepetidos: FamilyFn = (c) => {
	const monto = c.amount();
	const a = c.client();
	const b = c.client();
	const ia = c.invoice(a, monto);
	const ib = c.invoice(b, monto);
	const real = c.r.chance(0.5) ? ia : ib;
	c.addMovement(
		{ glosa: c.r.pick(['TRANSFERENCIA RECIBIDA', 'ABONO TRANSFERENCIA', 'TRANSF DE TERCEROS']), monto, fecha: c.payDate(real) },
		{ expected: [real.id], family: 'montos_repetidos', mustReview: true }
	);
};

const agrupado: FamilyFn = (c) => {
	for (let attempt = 0; attempt < 20; attempt++) {
		const cl = c.client();
		const n = c.r.int(2, 5);
		const invs = Array.from({ length: n }, () => c.invoice(cl));
		const extra = c.distractors(cl, 0.7);
		const monto = invs.reduce((s, i) => s + i.monto, 0);
		if (hasOtherSubset([...invs, ...extra].map((i) => i.monto), invs.map((i) => i.monto), monto)) continue;
		const withFolios = c.r.chance(0.6);
		const glosa = withFolios ? `PAGO FACT ${invs.map((i) => i.folio).join(' ')} ${cl.rut}` : `PAGO FACTURAS ${cl.rut}`;
		c.addMovement({ glosa, monto, fecha: c.payDate(invs[invs.length - 1]) }, { expected: invs.map((i) => i.id), family: 'agrupado' });
		return;
	}
};

/** La glosa cita el folio de otra factura del mismo cliente: no se puede automatizar. */
const folioContradictorio: FamilyFn = (c) => {
	const cl = c.client();
	const a = c.invoice(cl);
	const b = c.invoice(cl, c.r.chance(0.5) ? a.monto + 1 : undefined);
	c.addMovement(
		{ glosa: `TRANSF ${cl.rut} FACT ${b.folio}`, monto: a.monto, fecha: c.payDate(a) },
		{ expected: [a.id], family: 'folio_contradictorio', mustReview: true }
	);
};

/** Intereses, depósitos en efectivo, reversas: no corresponden a ninguna factura (a veces con un monto que coincide por azar). */
const ruidoBancario: FamilyFn = (c) => {
	let monto = c.amount();
	let fecha = dayIso(c.r.int(20, 120));
	if (c.r.chance(0.25)) {
		const other = c.invoice(c.client());
		monto = other.monto;
		fecha = c.payDate(other);
	}
	c.addMovement({ glosa: c.r.pick(NOISE), monto, fecha }, { expected: null, family: 'ruido_bancario' });
};

/** Un tercero (persona o empresa que no es cliente) transfiere; su RUT no está entre las facturas. */
const terceroSinRelacion: FamilyFn = (c) => {
	const body = String(c.r.int(96_000_000, 99_999_999));
	let monto = c.amount();
	let fecha = dayIso(c.r.int(20, 120));
	if (c.r.chance(0.5)) {
		const other = c.invoice(c.client());
		monto = other.monto;
		fecha = c.payDate(other);
	}
	c.addMovement({ glosa: `TRANSF ${c.r.pick(THIRD).toUpperCase()} ${dotted(body, rutDv(body))}`, monto, fecha }, { expected: null, family: 'tercero_sin_relacion' });
};

/** Abono menor que la factura, con RUT y folio en la glosa: siempre debe quedar en revisión, nunca en auto. */
const parcial: FamilyFn = (c) => {
	for (;;) {
		const cl = c.client();
		const inv = c.invoice(cl);
		const monto = Math.floor((inv.monto * c.r.int(20, 80)) / 1000) * 10;
		if (!c.claim(monto)) continue;
		c.distractors(cl, 0.3);
		c.addMovement({ glosa: `ABONO ${cl.rut} FACT ${inv.folio}`, monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'parcial', mustReview: true });
		return;
	}
};

/** La factura tiene una NC: el cliente paga el neto. */
const notaCredito: FamilyFn = (c) => {
	for (;;) {
		const cl = c.client();
		const inv = c.invoice(cl);
		const nc = Math.floor((inv.monto * c.r.int(5, 40)) / 1000) * 10;
		if (!c.claim(inv.monto - nc)) continue;
		c.creditNote(inv, nc);
		c.distractors(cl, 0.3);
		c.addMovement({ glosa: `TRANSF ${cl.rut} FACT ${inv.folio}`, monto: inv.monto - nc, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'nota_credito' });
		return;
	}
};

/** Diferencia de $1 a $10 (redondeo, UF): se propone, pero siempre en revisión. */
const tolerancia: FamilyFn = (c) => {
	for (;;) {
		const cl = c.client();
		const inv = c.invoice(cl);
		const monto = inv.monto + c.r.int(1, 10) * (c.r.chance(0.5) ? 1 : -1);
		if (!c.claim(monto)) continue;
		c.distractors(cl, 0.3);
		c.addMovement({ glosa: `TRANSF ${cl.rut} FACT ${inv.folio}`, monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'tolerancia', mustReview: true });
		return;
	}
};

/**
 * El cliente copió la referencia de pago en la glosa (sin RUT). El 10 % tiene un error de tipeo:
 * un dígito del folio o el dígito verificador cambiado. Ahí lo correcto es 'revisar', nunca 'auto'.
 */
const referencia: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.3);
	let ref = paymentRef(inv);
	const typo = c.r.chance(0.1);
	if (typo) {
		const digits = ref.slice(1, -2); // folio
		const dv = ref.slice(-1);
		if (c.r.chance(0.5)) {
			const i = c.r.int(0, digits.length - 1);
			const d = (Number(digits[i]) + c.r.int(1, 9)) % 10;
			ref = `F${digits.slice(0, i)}${d}${digits.slice(i + 1)}-${dv}`;
		} else {
			ref = `F${digits}-${dv === '0' ? '1' : '0'}`;
		}
	}
	c.addMovement(
		{ glosa: c.r.pick([`TRANSF ${ref}`, `PAGO ${ref}`, `TEF ${cl.name.toUpperCase().slice(0, 12)} ${ref}`]), monto: inv.monto, fecha: c.payDate(inv) },
		{ expected: [inv.id], family: 'referencia', ...(typo ? { mustReview: true } : {}) }
	);
};

/**
 * Una persona (no la empresa) paga por el cliente y su nombre ya fue confirmado como alias.
 * La glosa no trae RUT, folio ni referencia: el alias solo suma, así que lo correcto es 'revisar'.
 */
const alias: FamilyFn = (c) => {
	const cl = c.client();
	const inv = c.invoice(cl);
	c.distractors(cl, 0.3);
	const persona = c.r.pick(THIRD).toUpperCase();
	const glosa = `TRANSF ${persona}`;
	c.addAlias({ pagadorKey: pagadorKey(glosa), rut: cl.rut, confirmadoEl: '2026-09-01' });
	c.addMovement({ glosa, monto: inv.monto, fecha: c.payDate(inv) }, { expected: [inv.id], family: 'alias', mustReview: true });
};

export const FAMILIES: Record<string, FamilyFn> = {
	exacto_rut_folio: exacto,
	solo_nombre_truncado: nombreTruncado,
	rut_sin_formato: rutSinFormato,
	folio_corto: folioCorto,
	montos_repetidos: montosRepetidos,
	agrupado,
	folio_contradictorio: folioContradictorio,
	ruido_bancario: ruidoBancario,
	tercero_sin_relacion: terceroSinRelacion,
	parcial,
	nota_credito: notaCredito,
	tolerancia,
	referencia,
	alias
};

export function generate(seed: number, opts: GenOptions = {}): Generated {
	const r = rng(seed);
	const total = opts.movements ?? 300;
	const mix = { ...DEFAULT_MIX, ...opts.mix };

	const invoices: Invoice[] = [];
	const movements: Movement[] = [];
	const labels: Label[] = [];
	const aliases: Alias[] = [];
	const usedNames = new Set<string>();
	const usedRuts = new Set<string>();
	const usedAmounts = new Set<number>();
	let folio = 1000;
	let tmp = 0;

	const amount = (): number => {
		for (;;) {
			const a = r.int(5_000, 500_000) * 10;
			if (!usedAmounts.has(a)) {
				usedAmounts.add(a);
				return a;
			}
		}
	};
	const claim = (monto: number): boolean => {
		if (monto <= 0 || usedAmounts.has(monto)) return false;
		usedAmounts.add(monto);
		return true;
	};
	const creditNote = (inv: Invoice, monto: number): Invoice => {
		folio += r.int(1, 7);
		const n: Invoice = {
			...inv,
			id: `t${tmp++}`,
			folio: String(folio),
			monto,
			saldo: monto,
			tipoDte: 61,
			folioReferencia: inv.folio,
			emision: addDays(inv.emision, r.int(1, 10))
		};
		invoices.push(n);
		return n;
	};
	const client = (): Client => {
		let name: string;
		do name = `${r.pick(TYPES)} ${r.pick(WORDS)} ${r.pick(ZONES)} ${r.pick(SUFFIXES)}`;
		while (usedNames.has(name));
		usedNames.add(name);
		let body: string;
		do body = String(r.int(76_000_000, 79_999_999));
		while (usedRuts.has(body));
		usedRuts.add(body);
		const dv = rutDv(body);
		return { name, body, dv, rut: dotted(body, dv) };
	};
	const invoice = (c: Client, monto?: number): Invoice => {
		folio += r.int(1, 7);
		const emision = dayIso(r.int(0, 60));
		const inv: Invoice = {
			id: `t${tmp++}`,
			folio: String(folio),
			rut: c.rut,
			razonSocial: c.name,
			monto: monto ?? amount(),
			emision,
			vencimiento: addDays(emision, 30),
			tipoDte: 33,
			saldo: 0
		};
		inv.saldo = inv.monto;
		invoices.push(inv);
		return inv;
	};
	const ctx: Ctx = {
		r,
		client,
		invoice,
		amount,
		claim,
		creditNote,
		payDate: (inv) => addDays(inv.emision, r.int(3, 45)),
		addAlias: (a) => void aliases.push(a),
		distractors: (c, p = 0.4) => (r.chance(p) ? Array.from({ length: r.int(1, 2) }, () => invoice(c)) : []),
		addMovement: (m, l) => {
			const id = `t${tmp++}`;
			movements.push({ id, ...m });
			labels.push({ movementId: id, expected: l.expected ? { invoiceIds: l.expected } : null, family: l.family, ...(l.mustReview ? { mustReview: true } : {}) });
		}
	};

	// Cuántos casos por familia: round(total × proporción); lo que sobra o falta se ajusta en 'exacto_rut_folio'.
	const names = Object.keys(mix).filter((k) => (mix[k] ?? 0) > 0);
	const counts = Object.fromEntries(names.map((k) => [k, Math.round(total * (mix[k] ?? 0))]));
	const sum = Object.values(counts).reduce((a, b) => a + b, 0);
	counts.exacto_rut_folio = Math.max(0, (counts.exacto_rut_folio ?? 0) + (total - sum));
	for (const k of names) {
		const fn = FAMILIES[k];
		if (!fn) throw new Error(`Familia desconocida: ${k}`);
		for (let i = 0; i < counts[k]; i++) fn(ctx);
	}

	// Orden aleatorio e ids definitivos (m1.., f1..), como saldrían de leer un CSV.
	const mid = new Map<string, string>();
	const fid = new Map<string, string>();
	const mvs = r.shuffle(movements).map((m, i) => (mid.set(m.id, `m${i + 1}`), { ...m, id: `m${i + 1}` }));
	const ivs = r.shuffle(invoices).map((v, i) => (fid.set(v.id, `f${i + 1}`), { ...v, id: `f${i + 1}` }));
	const lbs = labels.map((l) => ({
		...l,
		movementId: mid.get(l.movementId) as string, // siempre existe: lo creó addMovement junto con la etiqueta
		expected: l.expected ? { invoiceIds: l.expected.invoiceIds.map((x) => fid.get(x) as string) } : null
	}));
	return { movements: mvs, invoices: ivs, labels: lbs, aliases };
}
