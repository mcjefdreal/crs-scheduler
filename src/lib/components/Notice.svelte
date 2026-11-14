<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		kind: 'info' | 'ok' | 'warn' | 'danger';
		title: string;
		detail?: string;
		items?: string[];
		action?: { label: string; onclick: () => void };
		ondismiss?: () => void;
	}

	let { kind, title, detail, items, action, ondismiss }: Props = $props();

	const assertive = $derived(kind === 'danger' || kind === 'warn');
</script>

<div
	class="notice"
	data-kind={kind}
	role={assertive ? 'alert' : 'status'}
	aria-live={assertive ? 'assertive' : 'polite'}
>
	<div class="notice-head">
		<p class="notice-title">{title}</p>
		{#if ondismiss}
			<button type="button" class="notice-dismiss" aria-label="Dismiss" onclick={ondismiss}>
				<Icon name="close" size={16} />
			</button>
		{/if}
	</div>

	{#if detail}
		<p class="notice-detail">{detail}</p>
	{/if}

	{#if items && items.length > 0}
		<ul class="notice-items">
			{#each items as item, index (index)}
				<li>{item}</li>
			{/each}
		</ul>
	{/if}

	{#if action}
		<div class="notice-action">
			<button type="button" class="btn btn-secondary" onclick={action.onclick}>{action.label}</button>
		</div>
	{/if}
</div>

<style>
	.notice-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.notice-title {
		margin: 0;
		font-size: 13px;
		line-height: 20px;
		font-weight: 600;
	}

	.notice-dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		margin: -4px -8px -4px 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--color-ink-3);
		cursor: pointer;
	}

	.notice-dismiss:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.notice-detail {
		margin: 4px 0 0;
		font-size: 13px;
		line-height: 20px;
		color: var(--color-ink-2);
	}

	.notice-items {
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
		font-size: 13px;
		line-height: 20px;
		color: var(--color-ink-2);
	}

	.notice-items li {
		padding: 6px 0;
	}

	.notice-items li + li {
		border-top: 1px solid var(--color-rule);
	}

	.notice-action {
		margin-top: 12px;
	}

	@media (max-width: 1023.98px) {
		.notice-dismiss {
			width: 44px;
			height: 44px;
			margin: -10px -12px -10px 0;
		}
	}
</style>
