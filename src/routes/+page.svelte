<script lang="ts">
	import { parseInvoices, parseMovements } from '../lib/core/csv';
	import { reconcile } from '../lib/core/reconcile';
	import cartolaDemo from '../lib/data/cartola.csv?raw';
	import facturasDemo from '../lib/data/facturas.csv?raw';

	let cartola = $state(cartolaDemo);
	let facturas = $state(facturasDemo);
	let umbral = $state(80);

	const movs = $derived(parseMovements(cartola).rows);
	const invs = $derived(parseInvoices(facturas).rows);
	const res = $derived(reconcile(movs, invs, { autoThreshold: umbral }));

	const clp = (n: number) => '$' + n.toLocaleString('es-CL');
	const mov = (id: string) => movs.find((m) => m.id === id)!;
	const inv = (id: string) => invs.find((i) => i.id === id)!;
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

	<section class="controls">
		<label>Cartola (CSV) <input type="file" accept=".csv" onchange={(e) => load(e, 'cartola')} /></label>
		<label>Facturas (CSV) <input type="file" accept=".csv" onchange={(e) => load(e, 'facturas')} /></label>
		<label>
			Umbral automático: <b>{umbral}</b>
			<input type="range" min="60" max="100" bind:value={umbral} />
		</label>
	</section>

	<section class="stats">
		<div><b>{res.matches.length}</b><span>de {movs.length} abonos propuestos</span></div>
		<div><b>{auto}</b><span>automáticos</span></div>
		<div><b>{res.matches.length - auto}</b><span>a revisar</span></div>
		<div><b>{clp(conciliado)}</b><span>conciliado de {clp(sum(movs))}</span></div>
	</section>

	<h2>Conciliaciones propuestas</h2>
	<div class="table">
		<table>
			<thead><tr><th>Abono</th><th>Monto</th><th>Factura(s)</th><th>Puntaje</th><th>Estado</th><th>Por qué</th></tr></thead>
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
				{#each res.unmatchedInvoices as i (i.id)}<li>#{i.folio} · {clp(i.monto)} · {i.razonSocial}</li>{/each}
			</ul>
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
	.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; }
</style>
