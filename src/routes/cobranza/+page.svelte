<script lang="ts">
	import { getContext } from 'svelte';
	import { collectionMessage, buildCollections, TRAMOS } from '../../lib/core/collections';
	import { cobranzaRows, toCsv } from '../../lib/core/export';
	import { formatClp as clp, formatDate } from '../../lib/core/normalize';
	import { download } from '../../lib/download';
	import type { AppState } from '../../lib/state.svelte';

	const app = getContext<AppState>('app');
	// La cobranza usa el mismo resultado que la pantalla de conciliación, con las decisiones ya aplicadas.
	const cobranza = $derived(buildCollections({ invoices: app.invs, movements: app.movs, result: app.res, decisions: app.decisions, hoy: app.hoy }));
	const porTramo = $derived(
		TRAMOS.map((t) => ({ t, total: cobranza.clientes.flatMap((c) => c.facturas).filter((f) => f.tramo === t).reduce((s, f) => s + f.saldo, 0) }))
	);
	let aviso = $state('');

	async function copiar(i: number) {
		const c = cobranza.clientes[i];
		const texto = collectionMessage(c, c.facturas, app.hoy);
		try {
			await navigator.clipboard.writeText(texto);
			aviso = `Mensaje para ${c.razonSocial} copiado.`;
		} catch {
			aviso = `No se pudo copiar automáticamente el mensaje para ${c.razonSocial}; selecciónalo y cópialo a mano.`;
		}
	}
	function exportar() {
		download('cobranza.csv', toCsv(cobranzaRows(cobranza.clientes)));
		aviso = `Se exportaron ${cobranza.clientes.reduce((s, c) => s + c.facturas.length, 0)} facturas por cobrar.`;
	}
</script>

<svelte:head><title>Cobranza · Conciliador bancario</title></svelte:head>

<main>
	<header class="hero rise">
		<span class="kicker">Prioridad por antigüedad</span>
		<h1>Cobranza</h1>
		<p>
			Qué cobrar y a quién, al {formatDate(app.hoy)}. Las facturas con un posible pago en revisión no se cobran todavía:
			primero se resuelve la conciliación. Cada mensaje pide al cliente copiar la referencia de pago en la glosa.
		</p>
	</header>

	<p class="sr" role="status" aria-live="polite">{aviso}</p>
	{#if aviso}<p class="aviso" aria-hidden="true">{aviso}</p>{/if}

	<section class="stats" aria-label="Saldo por antigüedad">
		{#each porTramo as p, k}<div class="rise {k > 2 ? 't-warn' : k > 0 ? 't-info' : 't-ok'}" style="--i:{k + 1}"><b>{clp(p.total)}</b><span>{p.t === 'por vencer' ? 'por vencer' : `vencido ${p.t} días`}</span></div>{/each}
	</section>

	<div class="head">
		<h2>Clientes por cobrar ({cobranza.clientes.length})</h2>
		<button type="button" onclick={exportar}>Exportar CSV</button>
	</div>

	{#each cobranza.clientes as c, i (c.rut)}
		<section class="card rise" style="--i:{Math.min(i, 8) + 2}" aria-labelledby="c{i}">
			<div class="head">
				<h3 id="c{i}">{i + 1}. {c.razonSocial} <small>{c.rut}</small></h3>
				<button type="button" onclick={() => copiar(i)} aria-label="Copiar mensaje de cobranza para {c.razonSocial}">Copiar mensaje</button>
			</div>
			<p><small>
				Por cobrar {clp(c.totalSaldo)}, vencido {clp(c.totalVencido)}.
				{#if c.prioridad.explicacion}Prioridad {c.prioridad.puntaje.toLocaleString('es-CL')}: {c.prioridad.explicacion}.{:else}Sin facturas vencidas.{/if}
			</small></p>
			<div class="table">
				<table>
					<caption class="sr">Facturas por cobrar de {c.razonSocial}</caption>
					<thead><tr><th scope="col">Folio</th><th scope="col">Vencimiento</th><th scope="col">Saldo</th><th scope="col">Antigüedad</th><th scope="col">Referencia</th></tr></thead>
					<tbody>
						{#each c.facturas as f (f.invoiceId)}
							<tr>
								<th scope="row">{f.folio}</th>
								<td>{formatDate(f.vencimiento)}</td>
								<td class="num">{clp(f.saldo)}</td>
								<td>{f.dias > 0 ? `${f.dias} días vencida (${f.tramo})` : 'por vencer'}</td>
								<td><code>{f.referencia}</code></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{:else}
		<p>No hay facturas por cobrar.</p>
	{/each}

	{#if cobranza.excluidas.length > 0}
		<h2>No se cobran todavía ({cobranza.excluidas.length})</h2>
		<div class="table">
			<table>
				<caption class="sr">Facturas excluidas de la cobranza por un posible pago</caption>
				<thead><tr><th scope="col">Folio</th><th scope="col">Cliente</th><th scope="col">Motivo</th></tr></thead>
				<tbody>
					{#each cobranza.excluidas as e (e.invoiceId)}<tr><th scope="row">{e.folio}</th><td>{e.razonSocial}</td><td>{e.motivo}</td></tr>{/each}
				</tbody>
			</table>
		</div>
	{/if}
</main>
