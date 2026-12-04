import { cleanRut, daysBetween, formatClp, formatDate, formatRut } from './normalize';
import { paymentRef } from './reference';
import { decisionKey, type Decision } from './review';
import type { Invoice, Movement, Result } from './types';

/** Tramos de antigüedad. "por vencer" incluye el día del vencimiento: recién al día siguiente la factura está vencida. */
export type Tramo = 'por vencer' | '1-30' | '31-60' | '61-90' | '>90';

export const TRAMOS: Tramo[] = ['por vencer', '1-30', '31-60', '61-90', '>90'];
/** Peso de cada tramo en la prioridad: lo más antiguo pesa más. Por vencer no suma. */
export const PESO: Record<Tramo, number> = { 'por vencer': 0, '1-30': 1, '31-60': 2, '61-90': 3, '>90': 4 };

/** Días de atraso → tramo (días ≤ 0: todavía no vence). */
export function tramoDe(dias: number): Tramo {
	if (dias <= 0) return 'por vencer';
	if (dias <= 30) return '1-30';
	if (dias <= 60) return '31-60';
	if (dias <= 90) return '61-90';
	return '>90';
}

export interface CobroItem {
	invoiceId: string;
	folio: string;
	/** ISO. */
	vencimiento: string;
	saldo: number;
	/** Días de atraso respecto de "hoy" (negativo o 0: no vencida). */
	dias: number;
	tramo: Tramo;
	/** Referencia de pago que el cliente debe copiar en la glosa. */
	referencia: string;
}

export interface Excluida {
	invoiceId: string;
	folio: string;
	rut: string;
	razonSocial: string;
	/** Frase en español: por qué no se cobra todavía. */
	motivo: string;
}

export interface Prioridad {
	/** Suma de saldo vencido × peso del tramo. */
	ponderado: number;
	/** Cantidad de facturas vencidas. */
	vencidas: number;
	puntaje: number;
	/** Cuenta explicada en una frase; vacía si no hay nada vencido. */
	explicacion: string;
}

export interface Cliente {
	rut: string;
	razonSocial: string;
	facturas: CobroItem[];
	totalSaldo: number;
	totalVencido: number;
	prioridad: Prioridad;
}

export interface Cobranza {
	/** Clientes con algo por cobrar, del más prioritario al menos; empates por RUT. */
	clientes: Cliente[];
	/** Facturas que no se cobran todavía porque podrían estar pagadas. */
	excluidas: Excluida[];
}

export interface CollectionsInput {
	invoices: Invoice[];
	movements: Movement[];
	/** Resultado de conciliar (idealmente ya con las decisiones aplicadas). */
	result: Result;
	decisions: Decision[];
	/** Fecha ISO de hoy; la entrega quien llama (el núcleo no lee el reloj). */
	hoy: string;
}

const ddmm = (iso: string) => formatDate(iso).slice(0, 5);

/**
 * Qué cobrar y a quién. Conservador: si un abono podría haber pagado una factura (propuesta por revisar, o pago parcial
 * que nadie aprobó) esa factura NO se cobra todavía, para no reclamarle a quien ya pagó. Aprobadas y automáticas descuentan su saldo.
 * Las decisiones también se respetan si `result` viene sin aplicar: aprobar equivale a status 'aprobado'; rechazar ignora la propuesta
 * (y le devuelve el saldo a la factura).
 */
export function buildCollections({ invoices, movements, result, decisions, hoy }: CollectionsInput): Cobranza {
	const accion = new Map(decisions.map((d) => [decisionKey(d.movementId, d.invoiceIds), d.accion]));
	const mov = new Map(movements.map((m) => [m.id, m]));
	const saldo = { ...result.saldos };
	const dudosa = new Map<string, string>(); // factura → motivo

	for (const m of result.matches) {
		const a = accion.get(decisionKey(m.movementId, m.invoiceIds));
		if (a === 'rechazar') {
			for (const [id, v] of Object.entries(m.aplicado)) saldo[id] += v;
			continue;
		}
		const status = a === 'aprobar' ? 'aprobado' : m.status;
		if (status !== 'revisar') continue;
		const mv = mov.get(m.movementId);
		const motivo = `posible pago en revisión (abono del ${mv ? ddmm(mv.fecha) : '?'} por ${formatClp(mv?.monto ?? 0)})`;
		for (const id of m.invoiceIds) if (!dudosa.has(id)) dudosa.set(id, motivo);
	}

	const porCliente = new Map<string, Cliente>();
	const excluidas: Excluida[] = [];
	for (const inv of invoices) {
		if (inv.tipoDte === 61) continue;
		const pendiente = saldo[inv.id] ?? inv.saldo;
		const motivo = dudosa.get(inv.id);
		if (motivo) {
			excluidas.push({ invoiceId: inv.id, folio: inv.folio, rut: inv.rut, razonSocial: inv.razonSocial, motivo });
			continue;
		}
		if (pendiente <= 0) continue;
		const rut = cleanRut(inv.rut);
		const dias = daysBetween(inv.vencimiento, hoy);
		let c = porCliente.get(rut);
		if (!c) porCliente.set(rut, (c = { rut: formatRut(rut), razonSocial: inv.razonSocial, facturas: [], totalSaldo: 0, totalVencido: 0, prioridad: { ponderado: 0, vencidas: 0, puntaje: 0, explicacion: '' } }));
		c.facturas.push({ invoiceId: inv.id, folio: inv.folio, vencimiento: inv.vencimiento, saldo: pendiente, dias, tramo: tramoDe(dias), referencia: paymentRef(inv) });
		c.totalSaldo += pendiente;
	}

	const clientes = [...porCliente.entries()].map(([key, c]) => ({ key, c }));
	for (const { c } of clientes) {
		c.facturas.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento) || a.folio.localeCompare(b.folio, undefined, { numeric: true }));
		const vencidas = c.facturas.filter((f) => f.dias > 0);
		c.totalVencido = vencidas.reduce((s, f) => s + f.saldo, 0);
		const ponderado = vencidas.reduce((s, f) => s + f.saldo * PESO[f.tramo], 0);
		const partes = TRAMOS.filter((t) => PESO[t] > 0)
			.map((t) => ({ t, suma: vencidas.filter((f) => f.tramo === t).reduce((s, f) => s + f.saldo, 0) }))
			.filter((p) => p.suma > 0)
			.map((p) => `${formatClp(p.suma)} × ${PESO[p.t]} (tramo ${p.t})`);
		c.prioridad = {
			ponderado,
			vencidas: vencidas.length,
			puntaje: ponderado + vencidas.length,
			explicacion:
				vencidas.length === 0
					? ''
					: `${partes.join(' + ')} = ${formatClp(ponderado)}, más ${vencidas.length} por cantidad de facturas vencidas`
		};
	}
	clientes.sort((a, b) => b.c.prioridad.puntaje - a.c.prioridad.puntaje || a.key.localeCompare(b.key));
	excluidas.sort((a, b) => cleanRut(a.rut).localeCompare(cleanRut(b.rut)) || a.folio.localeCompare(b.folio, undefined, { numeric: true }));
	return { clientes: clientes.map((x) => x.c), excluidas };
}

/**
 * Texto plano, en español y cortés, para pegar en un correo o mensaje. Incluye una tabla de texto con folio, vencimiento,
 * saldo y referencia de pago, el total, y pide indicar la referencia en la glosa para poder conciliar el pago.
 */
export function collectionMessage(cliente: { razonSocial: string }, facturas: CobroItem[], hoy: string): string {
	const filas = facturas.map((f) => [f.folio, formatDate(f.vencimiento), formatClp(f.saldo), f.referencia]);
	const cab = ['Folio', 'Vencimiento', 'Saldo', 'Referencia'];
	const ancho = cab.map((h, i) => Math.max(h.length, ...filas.map((r) => r[i].length)));
	const linea = (r: string[]) => r.map((c, i) => (i === 2 ? c.padStart(ancho[i]) : c.padEnd(ancho[i]))).join('  ').trimEnd();
	const total = facturas.reduce((s, f) => s + f.saldo, 0);
	const una = facturas.length === 1;
	return [
		`Estimados ${cliente.razonSocial}:`,
		'',
		`Junto con saludar, le escribimos para recordarle que, al ${formatDate(hoy)}, ${una ? 'tiene una factura pendiente' : `tiene ${facturas.length} facturas pendientes`} de pago:`,
		'',
		linea(cab),
		...filas.map(linea),
		'',
		`Total por pagar: ${formatClp(total)}`,
		'',
		`Le agradeceremos regularizar ${una ? 'el pago' : 'los pagos'} a la brevedad. Para poder identificarlo${una ? '' : 's'}, indique la referencia en la glosa de la transferencia.`,
		'',
		'Si ya efectuó el pago, por favor haga caso omiso de este mensaje y avísenos para actualizar nuestros registros.',
		'',
		'Saludos cordiales.'
	].join('\n');
}
