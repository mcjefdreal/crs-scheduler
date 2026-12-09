<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		locked: boolean;
		label: string;
		title?: string;
		ontoggle: () => void;
		size?: 'sm' | 'md';
	}

	let { locked, label, title = label, ontoggle, size = 'md' }: Props = $props();
</script>

<button
	type="button"
	class="lock-btn"
	data-size={size}
	data-locked={locked ? 'true' : undefined}
	aria-pressed={locked}
	aria-label={label}
	title={title}
	onclick={ontoggle}
>
	<Icon name={locked ? 'lock' : 'unlock'} size={16} />
</button>

<style>
	.lock-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--color-ink-3);
		cursor: pointer;
	}

	.lock-btn[data-size='sm'] {
		width: 28px;
		height: 28px;
	}

	.lock-btn:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.lock-btn[data-locked='true'],
	.lock-btn[data-locked='true']:hover {
		background-color: var(--color-maroon-tint);
		color: var(--color-maroon);
	}

	@media (max-width: 1023.98px) {
		.lock-btn,
		.lock-btn[data-size='sm'] {
			width: 44px;
			height: 44px;
		}
	}
</style>
