<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		message: string;
		actionLabel?: string;
		onaction?: () => void;
		onDismiss: () => void;
		timeoutMs?: number;
	}

	let { message, actionLabel, onaction, onDismiss, timeoutMs = 7000 }: Props = $props();

	let remaining = 0;
	let startedAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let hovered = false;
	let focused = false;

	function clearTimer() {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	function startTimer() {
		clearTimer();
		startedAt = Date.now();
		timer = setTimeout(() => {
			timer = undefined;
			onDismiss();
		}, Math.max(0, remaining));
	}

	function pauseTimer() {
		if (timer === undefined) return;
		remaining = Math.max(0, remaining - (Date.now() - startedAt));
		clearTimer();
	}

	function syncPause() {
		if (hovered || focused) {
			pauseTimer();
		} else if (timer === undefined) {
			startTimer();
		}
	}

	function handleFocusOut(event: FocusEvent) {
		const next = event.relatedTarget;
		const bar = event.currentTarget;
		if (next instanceof Node && bar instanceof Node && bar.contains(next)) return;
		focused = false;
		syncPause();
	}

	function startOnMount() {
		remaining = timeoutMs;
		startTimer();
		return clearTimer;
	}
</script>

<div
	{@attach startOnMount}
	class="undo-bar"
	role="status"
	aria-live="polite"
	onpointerenter={() => {
		hovered = true;
		syncPause();
	}}
	onpointerleave={() => {
		hovered = false;
		syncPause();
	}}
	onfocusin={() => {
		focused = true;
		syncPause();
	}}
	onfocusout={handleFocusOut}
>
	<p class="undo-message">{message}</p>

	{#if actionLabel && onaction}
		<button type="button" class="undo-action" onclick={onaction}>{actionLabel}</button>
	{/if}

	<button type="button" class="undo-dismiss" aria-label="Dismiss" onclick={onDismiss}>
		<Icon name="close" size={16} />
	</button>
</div>

<style>
	.undo-bar {
		position: fixed;
		left: 50%;
		bottom: 24px;
		z-index: var(--z-toast);
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		max-width: min(560px, calc(100vw - 32px));
		padding: 0 6px 0 16px;
		border-radius: var(--radius-md);
		background-color: var(--color-ink);
		color: #ffffff;
		box-shadow: var(--shadow-popover);
		transform: translateX(-50%);
	}

	@media (prefers-reduced-motion: no-preference) {
		.undo-bar {
			animation: undo-in 160ms var(--ease-out);
		}
	}

	@keyframes undo-in {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	.undo-message {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
	}

	.undo-action {
		flex: none;
		min-height: 32px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: #ffffff;
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 500;
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}

	.undo-action:hover {
		background-color: rgb(255 255 255 / 0.12);
	}

	.undo-dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: #ffffff;
		cursor: pointer;
	}

	.undo-dismiss:hover {
		background-color: rgb(255 255 255 / 0.12);
	}

	.undo-action:focus-visible,
	.undo-dismiss:focus-visible {
		outline: 2px solid #ffffff;
		outline-offset: 2px;
	}

	@media (max-width: 1023.98px) {
		.undo-bar {
			bottom: calc(var(--actionbar-h) + env(safe-area-inset-bottom) + 12px);
		}

		.undo-action,
		.undo-dismiss {
			min-height: 44px;
			min-width: 44px;
		}
	}
</style>
