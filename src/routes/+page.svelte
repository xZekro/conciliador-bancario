<script lang="ts">
	import { getContext } from 'svelte';
	import { matchesRows, toCsv } from '../lib/core/export';
	import { formatClp as clp, formatDate } from '../lib/core/normalize';
	import { paymentRef } from '../lib/core/reference';
	import type { AppState } from '../lib/state.svelte';
	import { download } from '../lib/download';

	const app = getContext<AppState>('app');
	const movs = $derived(app.movs);
	const invs = $derived(app.invs);
	const res = $derived(app.res);
	const problems = $derived([
		...app.pm.errors.map((e) => ({ file: 'Cartola', ...e })),
		...app.pi.errors.map((e) => ({ file: 'Facturas', ...e }))
	]);
	const warnings = $derived(app.pm.warnings);

	// Los ids salen de `res`, que se calcula a partir de movs e invs: la búsqueda siempre encuentra el elemento.
	const mov = (id: string) => movs.find((m) => m.id === id)!;
	const inv = (id: string) => invs.find((i) => i.id === id)!;
	const TIPO: Record<string, string> = { exacto: 'Exacto', agrupado: 'Agrupado', parcial: 'Parcial', tolerancia: 'Tolerancia' };
	const ESTADO: Record<string, string> = { auto: 'Automático', revisar: 'Revisar', aprobado: 'Aprobado' };
	const sum = (xs: { monto: number }[]) => xs.reduce((s, x) => s + x.monto, 0);
	const conciliado = $derived(sum(res.matches.map((m) => mov(m.movementId))));
	const auto = $derived(res.matches.filter((m) => m.status === 'auto').length);
	const aprobados = $derived(res.matches.filter((m) => m.status === 'aprobado').length);
	const folios = (ids: string[]) => ids.map((id) => inv(id).folio).join(', ');
	const vigentes = $derived(new Set(app.log.filter((e) => e.accion !== 'deshacer').map((e) => e.seq)));
	const deshechas = $derived(new Set(app.log.flatMap((e) => (e.deshace ? [e.deshace] : []))));
	let aviso = $state('');

	async function load(e: Event, target: 'cartola' | 'facturas') {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!f) return;
		const text = await f.text();
		if (target === 'cartola') app.cartola = text;
		else app.facturas = text;
	}
	function exportar() {
		download('conciliaciones.csv', toCsv(matchesRows(res.matches, movs, invs)));
		aviso = `Se exportaron ${res.matches.length} conciliaciones.`;
	}
</script>

<svelte:head><title>Conciliador bancario</title></svelte:head>

<main>
	<header>
		<h1>Conciliador bancario</h1>
		<p>
			Cruza los abonos de una cartola con las facturas por cobrar. Cada propuesta explica
			<em>por qué</em> coincide; lo dudoso queda para revisión humana. Datos de ejemplo ficticios.
		</p>
	</header>

	<section class="controls" aria-label="Datos y umbral">
		<label>Cartola (CSV) <input type="file" accept=".csv" onchange={(e) => load(e, 'cartola')} /></label>
		<label>Facturas (CSV) <input type="file" accept=".csv" onchange={(e) => load(e, 'facturas')} /></label>
		<label>
			Umbral automático: <b>{app.umbral}</b>
			<input type="range" min="60" max="100" bind:value={app.umbral} />
		</label>
		<label>
			Tolerancia de monto: <b>{clp(app.tolerancia)}</b>
			<input type="range" min="0" max="50" bind:value={app.tolerancia} />
		</label>
	</section>

	<div class="problems" role="status" aria-live="polite">
		{#if app.warning}<p>{app.warning}</p>{/if}
		{#each warnings as w}<p>{w}</p>{/each}
		{#if problems.length > 0}
			<h2>Filas que no se pudieron leer ({problems.length})</h2>
			<ul>
				{#each problems as p}<li><b>{p.file}, línea {p.line}:</b> {p.reason}</li>{/each}
			</ul>
		{/if}
		{#if app.pm.skipped > 0}<p><small>{app.pm.skipped} cargo(s) de la cartola se ignoraron: solo se concilian abonos.</small></p>{/if}
	</div>

	<section class="stats">
		<div><b>{res.matches.length}</b><span>de {movs.length} abonos propuestos</span></div>
		<div><b>{auto}</b><span>automáticos</span></div>
		<div><b>{res.matches.length - auto - aprobados}</b><span>a revisar</span></div>
		<div><b>{aprobados}</b><span>aprobados por una persona</span></div>
		<div><b>{clp(conciliado)}</b><span>conciliado de {clp(sum(movs))}</span></div>
	</section>

	<div class="head"><h2>Conciliaciones propuestas</h2><button type="button" onclick={exportar}>Exportar CSV</button></div>
	<p class="sr" role="status" aria-live="polite">{aviso}</p>
	<div class="table">
		<table>
			<caption class="sr">Conciliaciones propuestas, con puntaje, estado y motivos</caption>
			<thead>
				<tr>
					<th scope="col">Abono</th><th scope="col">Monto</th><th scope="col">Factura(s)</th>
					<th scope="col">Tipo</th><th scope="col">Puntaje</th><th scope="col">Estado</th><th scope="col">Por qué</th><th scope="col">Acciones</th>
				</tr>
			</thead>
			<tbody>
				{#each res.matches as m (m.movementId)}
					<tr>
						<td>{mov(m.movementId).fecha}<br /><small>{mov(m.movementId).glosa}</small></td>
						<td class="num">{clp(mov(m.movementId).monto)}</td>
						<td>
							{#each m.invoiceIds as id}
								<div>#{inv(id).folio} · {inv(id).razonSocial}</div>
							{/each}
						</td>
						<td>{TIPO[m.kind]}</td>
						<td class="num">{m.score}</td>
						<td><span class="badge {m.status}">{ESTADO[m.status]}</span></td>
						<td><ul>{#each m.reasons as r}<li>{r}</li>{/each}</ul></td>
						<td class="acts">
							{#if m.status !== 'aprobado'}
								<button type="button" onclick={() => app.aprobar(m)} aria-label="Aprobar folio {folios(m.invoiceIds)}">Aprobar</button>
								{#if app.puedeRecordar(m)}
									<button type="button" onclick={() => app.aprobarYRecordar(m)} aria-label="Aprobar folio {folios(m.invoiceIds)} y recordar pagador">Aprobar y recordar pagador</button>
								{/if}
							{/if}
							<button type="button" onclick={() => app.rechazar(m)} aria-label="Rechazar folio {folios(m.invoiceIds)}">Rechazar</button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<div class="two">
		<div>
			<h2>Abonos sin conciliar ({res.unmatchedMovements.length})</h2>
			<ul class="plain">
				{#each res.unmatchedMovements as m (m.id)}<li>{m.fecha} · {clp(m.monto)} · <small>{m.glosa}</small></li>{/each}
			</ul>
		</div>
		<div>
			<h2>Facturas pendientes ({res.unmatchedInvoices.length})</h2>
			<ul class="plain">
				{#each res.unmatchedInvoices as i (i.id)}
					<li>#{i.folio} · {clp(res.saldos[i.id])} por cobrar{#if res.saldos[i.id] !== i.monto} <small>(factura de {clp(i.monto)})</small>{/if} · {i.razonSocial} · <small>referencia <code>{paymentRef(i)}</code></small></li>
				{/each}
			</ul>
			{#if res.ncSinAplicar.length > 0}
				<h2>NC sin aplicar ({res.ncSinAplicar.length})</h2>
				<ul class="plain">
					{#each res.ncSinAplicar as n (n.id)}
						<li>NC #{n.folio} · {clp(n.saldo)} · {n.razonSocial} · <small>{n.folioReferencia ? `no se encontró la factura ${n.folioReferencia} de este RUT con saldo suficiente` : 'sin folio de referencia'}</small></li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>

	<section aria-labelledby="bitacora">
		<h2 id="bitacora">Bitácora ({app.log.length})</h2>
		{#if app.log.length === 0}
			<p><small>Aún no hay decisiones. Lo que apruebes o rechaces queda registrado acá y se puede deshacer.</small></p>
		{:else}
			<div class="table">
				<table>
					<caption class="sr">Bitácora de decisiones, de la más antigua a la más reciente</caption>
					<thead><tr><th scope="col">N.º</th><th scope="col">Fecha</th><th scope="col">Detalle</th><th scope="col">Acción</th></tr></thead>
					<tbody>
						{#each app.log as e (e.seq)}
							<tr class:anulada={deshechas.has(e.seq)}>
								<th scope="row">{e.seq}</th>
								<td>{formatDate(e.at)}</td>
								<td>{e.detalle}{#if deshechas.has(e.seq)} <small>(deshecha)</small>{/if}</td>
								<td>
									{#if vigentes.has(e.seq) && !deshechas.has(e.seq)}
										<button type="button" onclick={() => app.deshacer(e.seq)} aria-label="Deshacer la entrada {e.seq}">Deshacer</button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</main>

<style>
	:global(body) { font-family: system-ui, sans-serif; margin: 0; background: #f6f7f9; color: #1c2430; }
	main { max-width: 1100px; margin: 0 auto; padding: 24px 16px 64px; }
	h1 { margin: 0 0 4px; }
	header p { color: #5a6573; max-width: 70ch; }
	.controls { display: flex; flex-wrap: wrap; gap: 20px; background: #fff; padding: 14px 16px; border-radius: 10px; margin: 16px 0; }
	.controls label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 8px; }
	.stats div { background: #fff; border-radius: 10px; padding: 12px 16px; display: flex; flex-direction: column; }
	.stats b { font-size: 22px; }
	.stats span { color: #5a6573; font-size: 13px; }
	.table { overflow-x: auto; background: #fff; border-radius: 10px; }
	table { border-collapse: collapse; width: 100%; font-size: 14px; }
	th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #eceff3; vertical-align: top; }
	.num { text-align: right; white-space: nowrap; }
	small { color: #5a6573; }
	ul { margin: 0; padding-left: 16px; }
	ul.plain { list-style: none; padding: 0; background: #fff; border-radius: 10px; }
	ul.plain li { padding: 10px 12px; border-bottom: 1px solid #eceff3; font-size: 14px; }
	.badge { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
	.badge.auto { background: #dcf5e4; color: #14663a; }
	.badge.aprobado { background: #d9e6ff; color: #1c3f99; }
	.badge.revisar { background: #fff0c9; color: #7a5200; }
	.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.acts { display: flex; flex-direction: column; gap: 4px; }
	.anulada { color: #5a6573; text-decoration: line-through; }
	button { font: inherit; font-size: 13px; padding: 4px 10px; border-radius: 6px; border: 1px solid #b7c0cc; background: #fff; cursor: pointer; }
	button:focus-visible { outline: 2px solid #1c4fd8; outline-offset: 2px; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
	.problems:not(:empty) { background: #fff4f2; border: 1px solid #f0c4bd; border-radius: 10px; padding: 4px 16px 8px; margin-bottom: 16px; }
	.problems h2 { font-size: 16px; }
	.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; }
</style>
