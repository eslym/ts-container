import { describe, expect, test } from 'bun:test';

import { Hooks } from './hooks';

describe('Hooks', () => {
	test('fires listeners and returns a remover', () => {
		type Events = {
			ping: [count: number, label: string];
		};

		const [hooks, fire] = Hooks.create<Events>();
		const calls: Array<[number, string]> = [];

		const remove = hooks.on('ping', (count, label) => {
			calls.push([count, label]);
		});

		fire('ping', 1, 'first');
		expect(calls).toEqual([[1, 'first']]);
		expect(remove()).toBe(true);

		fire('ping', 2, 'second');
		expect(calls).toEqual([[1, 'first']]);
	});

	test('off returns false when the listener is missing', () => {
		type Events = {
			ping: [count: number];
		};

		const [hooks] = Hooks.create<Events>();
		const listener = () => undefined;

		expect(hooks.off('ping', listener)).toBe(false);
	});

	test('removes listeners when the abort signal fires', () => {
		type Events = {
			ping: [];
		};

		const [hooks, fire] = Hooks.create<Events>();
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
		fire('ping');

		expect(calls).toEqual([]);
	});

	test('does not register or disturb listeners for an already-aborted signal', () => {
		type Events = {
			ping: [];
		};

		const [hooks, fire] = Hooks.create<Events>();
		const calls: number[] = [];
		const listener = () => {
			calls.push(1);
		};
		const controller = new AbortController();

		hooks.on('ping', listener);
		controller.abort();

		expect(hooks.on('ping', listener, controller.signal)()).toBe(false);
		fire('ping');

		expect(calls).toEqual([1]);
	});

	test('fires listeners in registration order and only once when duplicated', () => {
		type Events = { ping: [value: string] };
		const [hooks, fire] = Hooks.create<Events>();
		const calls: string[] = [];
		const listener = (value: string) => calls.push(`shared:${value}`);

		hooks.on('ping', listener);
		hooks.on('ping', () => calls.push('second'));
		hooks.on('ping', listener);
		fire('ping', 'go');

		expect(calls).toEqual(['shared:go', 'second']);
	});

	test('removing a listener is idempotent and clear removes listeners', () => {
		type Events = { ping: []; pong: [] };
		const [hooks, fire] = Hooks.create<Events>();
		let calls = 0;
		const listener = () => calls++;
		const remove = hooks.on('ping', listener);

		expect(remove()).toBe(true);
		expect(remove()).toBe(false);
		hooks.on('ping', listener);
		hooks.on('pong', listener);
		hooks.clear('ping');
		fire('ping');
		fire('pong');
		expect(calls).toBe(1);

		hooks.clear();
		fire('pong');
		expect(calls).toBe(1);
	});

	test('returns false when abort removes an already removed listener', () => {
		type Events = { ping: [] };
		const [hooks] = Hooks.create<Events>();
		const controller = new AbortController();
		const remove = hooks.on('ping', () => undefined, controller.signal);

		expect(remove()).toBe(true);
		controller.abort();
		expect(remove()).toBe(false);
	});
});
