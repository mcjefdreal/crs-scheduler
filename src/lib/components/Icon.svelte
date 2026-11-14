<script lang="ts">
	interface Props {
		name: 'chevron' | 'close' | 'lock' | 'unlock' | 'search' | 'plus' | 'refresh' | 'print' | 'check';
		size?: 16 | 20;
	}

	let { name, size = 16 }: Props = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.5"
	stroke-linecap="square"
	stroke-linejoin="miter"
	aria-hidden="true"
	focusable="false"
>
	{#if name === 'chevron'}
		<path d="M9 5l7 7-7 7" />
	{:else if name === 'close'}
		<path d="M6 6l12 12M18 6L6 18" />
	{:else if name === 'lock'}
		<rect x="5" y="10.5" width="14" height="9.5" />
		<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
	{:else if name === 'unlock'}
		<rect x="5" y="10.5" width="14" height="9.5" />
		<path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7" />
	{:else if name === 'search'}
		<circle cx="10.5" cy="10.5" r="6" />
		<path d="M15 15l4.5 4.5" />
	{:else if name === 'plus'}
		<path d="M12 5v14M5 12h14" />
	{:else if name === 'refresh'}
		<path d="M19.5 11.5a7.5 7.5 0 1 1-2.2-5.3" />
		<path d="M19.5 4v4.5H15" />
	{:else if name === 'check'}
		<path d="M5 12.5l4.5 4.5L19 7.5" />
	{:else if name === 'print'}
		<path d="M7 8V4h10v4" />
		<path d="M7 16H5V9h14v7h-2" />
		<path d="M7 14h10v6H7z" />
	{/if}
</svg>
