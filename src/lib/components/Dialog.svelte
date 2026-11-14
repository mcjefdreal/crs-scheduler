<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Props {
		open: boolean;
		title: string;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		onclose: () => void;
		children: Snippet;
		footer?: Snippet;
	}

	let { open, title, size = 'md', onclose, children, footer }: Props = $props();

	const uid = $props.id();
	const titleId = `${uid}-title`;

	let dialogEl = $state<HTMLDialogElement | null>(null);

	function attachDialog(node: HTMLDialogElement) {
		dialogEl = node;
		return () => {
			dialogEl = null;
		};
	}

	$effect(() => {
		if (typeof window === 'undefined') return;

		const el = dialogEl;
		if (!el) return;

		if (open) {
			if (!el.open && typeof el.showModal === 'function') el.showModal();
		} else if (el.open) {
			el.close();
		}
	});

	$effect(() => {
		if (!open || typeof document === 'undefined') return;

		const root = document.documentElement;
		const previous = root.style.overflow;
		root.style.overflow = 'hidden';

		return () => {
			root.style.overflow = previous;
		};
	});

	function closeDialog() {
		const el = dialogEl;
		if (el?.open) el.close();
	}

	// `open` is still true when the user closes the dialog (Esc, backdrop), so
	// this announces it once. When the parent drives `open` to false we close
	// programmatically and the prop is already false, so we stay silent.
	function handleClose() {
		if (open) onclose();
	}

	function handleCancel(event: Event) {
		// Let the close event be the single source of `onclose`.
		event.preventDefault();
		closeDialog();
	}

	function handleClick(event: MouseEvent) {
		if (event.target === dialogEl) closeDialog();
	}
</script>

<dialog
	{@attach attachDialog}
	class="dialog"
	data-size={size}
	aria-labelledby={titleId}
	onclose={handleClose}
	oncancel={handleCancel}
	onclick={handleClick}
>
	<header class="dialog-head">
		<h2 id={titleId} class="dialog-title">{title}</h2>
		<button type="button" class="dialog-close" aria-label="Close" onclick={closeDialog}>
			<Icon name="close" size={16} />
		</button>
	</header>

	<div class="dialog-body">
		{@render children()}
	</div>

	{#if footer}
		<footer class="dialog-foot">
			{@render footer()}
		</footer>
	{/if}
</dialog>

<style>
	.dialog {
		width: min(560px, calc(100vw - 32px));
		max-width: calc(100vw - 32px);
		max-height: 90dvh;
		margin: auto;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--color-rule);
		border-radius: var(--radius-lg);
		background-color: var(--color-surface);
		color: var(--color-ink);
		box-shadow: var(--shadow-dialog);
	}

	.dialog[data-size='sm'] {
		width: min(400px, calc(100vw - 32px));
	}

	.dialog[data-size='lg'] {
		width: min(760px, calc(100vw - 32px));
	}

	.dialog[data-size='xl'] {
		width: min(1200px, calc(100vw - 32px));
	}

	.dialog[open] {
		display: flex;
		flex-direction: column;
	}

	@media (prefers-reduced-motion: no-preference) {
		.dialog[open] {
			animation: dialog-in 160ms var(--ease-out);
		}
	}

	@keyframes dialog-in {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.dialog-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding: 20px 24px 16px;
		border-bottom: 1px solid var(--color-rule);
	}

	.dialog-title {
		margin: 0;
		font-size: var(--text-md);
		line-height: var(--text-md--line-height);
		font-weight: 600;
		letter-spacing: var(--tracking-snug);
	}

	.dialog-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		margin: -4px -8px 0 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--color-ink-3);
		cursor: pointer;
	}

	.dialog-close:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.dialog-body {
		flex: 1 1 auto;
		min-height: 0;
		padding: 20px 24px;
		overflow-y: auto;
	}

	.dialog-foot {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		padding: 16px 24px;
		border-top: 1px solid var(--color-rule);
	}

	@media (max-width: 639.98px) {
		.dialog,
		.dialog[data-size] {
			width: 100vw;
			max-width: 100vw;
			height: 100dvh;
			max-height: 100dvh;
			margin: 0;
			border: 0;
			border-radius: 0;
		}

		.dialog-head {
			padding: 16px;
		}

		.dialog-body {
			padding: 16px;
		}

		.dialog-foot {
			padding: 12px 16px;
		}

		.dialog-close {
			width: 44px;
			height: 44px;
			margin: -10px -10px 0 0;
		}
	}
</style>
