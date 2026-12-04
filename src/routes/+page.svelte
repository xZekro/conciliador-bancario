<script lang="ts">
	import { parseInvoices, parseMovements } from '../lib/core/csv';
	import { formatClp as clp } from '../lib/core/normalize';
	import { paymentRef } from '../lib/core/reference';
	import { assign, candidates } from '../lib/core/reconcile';
	import cartolaDemo from '../lib/data/cartola.csv?raw';
	import facturasDemo from '../lib/data/facturas.csv?raw';

	let cartola = $state(cartolaDemo);
	let facturas = $state(facturasDemo);
	let umbral = $state(80);
	// Con 5 el caso de redondeo de los datos de ejemplo se ve; el núcleo usa 0 por defecto (monto exacto).
	let tolerancia = $state(5);

	const pm = $derived(parseMovements(cartola));
	const pi = $derived(parseInvoices(facturas));
	const movs = $derived(pm.rows);
	const invs = $derived(pi.rows);
	// Paso caro: solo depende de los datos. Mover el deslizador no lo recalcula.
	const cands = $derived(candidates(movs, invs, { tolerancia }));
	// Paso barato: depende además del umbral.
	const res = $derived(assign(cands, movs, invs, { autoThreshold: umbral, tolerancia }));
	const problems = $derived([
		...pm.errors.map((e) => ({ file: 'Cartola', ...e })),
		...pi.errors.map((e) => ({ file: 'Facturas', ...e }))
	]);

	// Los ids salen de `res`, que se calcula a partir de movs e invs: la búsqueda siempre encuentra el elemento.
	const mov = (id: string) => movs.find((m) => m.id === id)!;
	const inv = (id: string) => invs.find((i) => i.id === id)!;
	const TIPO: Record<string, string> = { exacto: 'Exacto', agrupado: 'Agrupado', parcial: 'Parcial', tolerancia: 'Tolerancia' };
	const sum = (xs: { monto: number }[]) => xs.reduce((s, x) => s + x.monto, 0);
	const conciliado = $derived(sum(res.matches.map((m) => mov(m.movementId))));
	const auto = $derived(res.matches.filter((m) => m.status === 'auto').length);

	async function load(e: Event, target: 'cartola' | 'facturas') {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!f) return;
		const text = await f.text();
		if (target === 'cartola') cartola = text;
		else facturas = text;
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
			Umbral automático: <b>{umbral}</b>
			<input type="range" min="60" max="100" bind:value={umbral} />
		</label>
		<label>
			Tolerancia de monto: <b>{clp(tolerancia)}</b>
			<input type="range" min="0" max="50" bind:value={tolerancia} />
		</label>
	</section>

	<div class="problems" role="status" aria-live="polite">
		{#if problems.length > 0}
			<h2>Filas que no se pudieron leer ({problems.length})</h2>
			<ul>
				{#each problems as p}<li><b>{p.file}, línea {p.line}:</b> {p.reason}</li>{/each}
			</ul>
		{/if}
		{#if pm.skipped > 0}<p><small>{pm.skipped} cargo(s) de la cartola se ignoraron: solo se concilian abonos.</small></p>{/if}
	</div>

	<section class="stats">
		<div><b>{res.matches.length}</b><span>de {movs.length} abonos propuestos</span></div>
		<div><b>{auto}</b><span>automáticos</span></div>
		<div><b>{res.matches.length - auto}</b><span>a revisar</span></div>
		<div><b>{clp(conciliado)}</b><span>conciliado de {clp(sum(movs))}</span></div>
	</section>

	<h2>Conciliaciones propuestas</h2>
	<div class="table">
		<table>
			<caption class="sr">Conciliaciones propuestas, con puntaje, estado y motivos</caption>
			<thead>
				<tr>
					<th scope="col">Abono</th><th scope="col">Monto</th><th scope="col">Factura(s)</th>
					<th scope="col">Tipo</th><th scope="col">Puntaje</th><th scope="col">Estado</th><th scope="col">Por qué</th>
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
						<td><span class="badge {m.status}">{m.status === 'auto' ? 'Automático' : 'Revisar'}</span></td>
						<td><ul>{#each m.reasons as r}<li>{r}</li>{/each}</ul></td>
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
	.badge.revisar { background: #fff0c9; color: #7a5200; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
	.problems:not(:empty) { background: #fff4f2; border: 1px solid #f0c4bd; border-radius: 10px; padding: 4px 16px 8px; margin-bottom: 16px; }
	.problems h2 { font-size: 16px; }
	.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; }
</style>
