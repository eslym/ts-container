import { describe, expect, test } from 'bun:test';
import { CircularDependencyError, ContainerDisposedError, KeyNotFoundError } from './error';
import { ContainerRegistry } from './registry';

describe('Container', () => {
	test('resolves lazily and caches values per container', () => {
		type Services = { value: object };
		let calls = 0;
		const registry = new ContainerRegistry<Services>('services');
		registry.register('value', () => {
			calls++;
			return { call: calls };
		});

		const first = registry.create();
		const second = registry.create();

		expect(calls).toBe(0);
		const firstValue = first.value;
		expect(first.value).toBe(firstValue);
		expect(second.value).not.toBe(firstValue);
		expect(calls).toBe(2);
	});

	test('passes create parameters to factories', () => {
		type Services = { greeting: string };
		const registry = new ContainerRegistry<Services, [name: string]>('greetings');
		registry.register('greeting', (name) => `Hello, ${name}`);

		expect(registry.create('Ada').greeting).toBe('Hello, Ada');
		expect(registry.create('Lin').greeting).toBe('Hello, Lin');
	});

	test('invalidates dependent values when an override changes their dependency', () => {
		type Services = { config: { offset: number }; total: number; doubled: number };
		let totalCalls = 0;
		let doubledCalls = 0;
		const registry = new ContainerRegistry<Services>('numbers');
		registry.register('config', () => ({ offset: 1 }));
		registry.register('total', function () {
			totalCalls++;
			return this.config.offset + 10;
		});
		registry.register('doubled', function () {
			doubledCalls++;
			return this.total * 2;
		});
		const container = registry.create();

		expect(container.doubled).toBe(22);
		expect(totalCalls).toBe(1);
		expect(doubledCalls).toBe(1);

		container.config = { offset: 5 };

		expect(container.doubled).toBe(30);
		expect(totalCalls).toBe(2);
		expect(doubledCalls).toBe(2);
	});

	test('reruns a factory after its value is deleted', () => {
		type Services = { value: number };
		let calls = 0;
		const registry = new ContainerRegistry<Services>('values');
		registry.register('value', () => ++calls);
		const container = registry.create();

		expect(container.value).toBe(1);
		// @ts-expect-error container.value is not opional in definition.
		expect(delete container.value).toBe(true);
		expect(container.value).toBe(2);
	});

	test('updates existing containers when a factory is replaced', () => {
		type Services = { value: string };
		const registry = new ContainerRegistry<Services>('replaceable');
		registry.register('value', () => 'old');
		const container = registry.create();

		expect(container.value).toBe('old');
		registry.register('value', () => 'new');
		expect(container.value).toBe('new');
	});

	test('reports missing and circular dependencies with typed errors', () => {
		type Missing = { present: string };
		const missing = new ContainerRegistry<Missing>('missing').create();
		expect(() => missing.present).toThrow(KeyNotFoundError);

		type Circular = { first: string; second: string };
		const circular = new ContainerRegistry<Circular>('circular');
		circular.register('first', function () {
			return this.second;
		});
		circular.register('second', function () {
			return this.first;
		});

		expect(() => circular.create().first).toThrow(CircularDependencyError);
	});

	test('exposes registered and resolved services through the inspection API', () => {
		type Services = { lazy: string; value: number };
		const registry = new ContainerRegistry<Services>('inspection');
		registry.register('lazy', () => 'loaded');
		registry.register('value', () => 4);
		const container = registry.create();

		expect(container.$.has('lazy')).toBe(true);
		expect(container.$.resolved('lazy')).toBe(false);
		expect(
			container.$.resolved(
				'lazy',
				() => 'yes',
				() => 'no'
			)
		).toBe('no');
		expect(Object.keys(container)).toEqual(['lazy', 'value']);
		expect(container.$.get('value')).toBe(4);
		expect(container.lazy).toBe('loaded');
		expect(container.$.resolved('value', (value) => value + 1)).toBe(5);
		expect(container.$.resolved('lazy')).toBe(true);
		expect(new Set(container.$.keys())).toEqual(new Set(['lazy', 'value']));
	});

	test('emits lifecycle events with the resolved value and invalidation cause', () => {
		type Services = { value: number };
		const registry = new ContainerRegistry<Services>('events');
		const registryEvents: string[] = [];
		const containerEvents: string[] = [];
		registry.hooks.on('register', ({ key, replace }) =>
			registryEvents.push(`${String(key)}:${replace}`)
		);
		registry.hooks.on('created', ({ container }) => containerEvents.push(String(container.$.name)));
		registry.register('value', () => 7);
		const container = registry.create();
		container.$.hooks.on('resolving', ({ key }) =>
			containerEvents.push(`resolving:${String(key)}`)
		);
		container.$.hooks.on('resolved', ({ key, value }) =>
			containerEvents.push(`resolved:${String(key)}:${value}`)
		);
		container.$.hooks.on('invalidated', ({ key, value }) =>
			containerEvents.push(`invalidated:${String(key)}:${value}`)
		);

		expect(container.value).toBe(7);
		container.value = 9;

		expect(registryEvents).toEqual(['value:false']);
		expect(containerEvents).toEqual([
			'events',
			'resolving:value',
			'resolved:value:7',
			'invalidated:value:7'
		]);
	});

	test('forwards container lifecycle events to registry hooks', async () => {
		type Services = { value: number };
		const registry = new ContainerRegistry<Services>('forwarded');
		const events: string[] = [];
		registry.register('value', () => 7);
		registry.hooks.on('resolving', ({ key }) => events.push(`resolving:${String(key)}`));
		registry.hooks.on('resolved', ({ key, value }) =>
			events.push(`resolved:${String(key)}:${value}`)
		);
		registry.hooks.on('invalidated', ({ key, value }) =>
			events.push(`invalidated:${String(key)}:${value}`)
		);
		registry.hooks.on('disposed', ({ values }) => events.push(`disposed:${values.value}`));
		const container = registry.create();

		expect(container.value).toBe(7);
		container.value = 9;
		await container[Symbol.asyncDispose]();

		expect(events).toEqual([
			'resolving:value',
			'resolved:value:7',
			'invalidated:value:7',
			'disposed:9'
		]);
	});

	test('disposes sync and async resources and is idempotent', async () => {
		type Services = {
			sync: { [Symbol.dispose]: () => void };
			async: { [Symbol.asyncDispose]: () => Promise<void> };
		};
		const disposed: string[] = [];
		const registry = new ContainerRegistry<Services>('disposal');
		registry.register('sync', () => ({ [Symbol.dispose]: () => disposed.push('sync') }));
		registry.register('async', () => ({
			[Symbol.asyncDispose]: async () => {
				disposed.push('async');
			}
		}));
		registry.hooks.on('disposed', ({ queueCleanup, values }) => {
			if (values.sync)
				queueCleanup(() => {
					values.sync![Symbol.dispose]();
				});
			if (values.async)
				queueCleanup(() => {
					values.async![Symbol.asyncDispose]();
				});
		});
		const container = registry.create();
		container.sync;
		container.async;

		await container[Symbol.asyncDispose]();

		expect(disposed).toEqual(['sync', 'async']);
		expect(() => container.sync).toThrow(ContainerDisposedError);
	});
});
