import { describe, expect, test } from 'bun:test';

import { Hooks } from './hooks';

describe('Hooks', () => {
	test('fires listeners and returns a remover', () => {
		type Events = {
			ping: [count: number, label: string];
		};

		const hooks = new Hooks<Events>();
		const calls: Array<[number, string]> = [];

		const remove = hooks.on('ping', (count, label) => {
			calls.push([count, label]);
		});

		hooks.fire('ping', 1, 'first');
		expect(calls).toEqual([[1, 'first']]);
		expect(remove()).toBe(true);

		hooks.fire('ping', 2, 'second');
		expect(calls).toEqual([[1, 'first']]);
	});

	test('off returns false when the listener is missing', () => {
		type Events = {
			ping: [count: number];
		};

		const hooks = new Hooks<Events>();
		const listener = () => undefined;

		expect(hooks.off('ping', listener)).toBe(false);
	});

	test('removes listeners when the abort signal fires', () => {
		type Events = {
			ping: [];
		};

		const hooks = new Hooks<Events>();
		const calls: number[] = [];
		const controller = new AbortController();

		hooks.on(
			'ping',
			() => {
				calls.push(1);
			},
			controller.signal
		);

		controller.abort();
		hooks.fire('ping');

		expect(calls).toEqual([]);
	});

	test('does not register or disturb listeners for an already-aborted signal', () => {
		type Events = {
			ping: [];
		};

		const hooks = new Hooks<Events>();
		const calls: number[] = [];
		const listener = () => {
			calls.push(1);
		};
		const controller = new AbortController();

		hooks.on('ping', listener);
		controller.abort();

		expect(hooks.on('ping', listener, controller.signal)()).toBe(false);
		hooks.fire('ping');

		expect(calls).toEqual([1]);
	});
});
