<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { setContext } from 'svelte';
	import { page } from '$app/state';
	import '../app.css';
	import { AppState } from '../lib/state.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const app = new AppState();
	setContext('app', app);
	// Guarda en cada cambio. En el servidor no hay navegador: `persist` no hace nada sin localStorage.
	$effect(() => {
		app.persist();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<header class="topbar">
	<div>
		<a class="brand" href="/"><i aria-hidden="true"></i>Conciliador</a>
		<nav aria-label="Secciones">
			<a href="/" aria-current={page.url.pathname === '/' ? 'page' : undefined}>Conciliar</a>
			<a href="/cobranza" aria-current={page.url.pathname.startsWith('/cobranza') ? 'page' : undefined}>Cobranza</a>
		</nav>
	</div>
</header>

{@render children()}
