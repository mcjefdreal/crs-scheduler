<script lang="ts">
	import '@fontsource-variable/overpass/index.css';
	import '@fontsource/overpass-mono/latin-400.css';
	import '@fontsource/overpass-mono/latin-500.css';
	import '@fontsource/overpass-mono/latin-600.css';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>CRS Scheduler</title>
	<meta
		name="description"
		content="Schedule generator for UPD CRS — fetch, generate, and compare class schedules."
	/>
	<meta name="theme-color" content="#F3F4F5" />
</svelte:head>

<div class="min-h-dvh bg-canvas text-ink antialiased">
	{@render children()}
</div>
