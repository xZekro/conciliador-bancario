<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { setContext } from 'svelte';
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

<nav aria-label="Secciones">
	<a href="/">Conciliar</a>
	<a href="/cobranza">Cobranza</a>
</nav>

{@render children()}

<style>
	nav { max-width: 1100px; margin: 0 auto; padding: 12px 16px 0; display: flex; gap: 16px; font-size: 14px; }
	nav a { color: #1c4fd8; }
</style>
