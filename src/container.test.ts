import { describe, expect, test } from 'bun:test';

import { Container } from './container';
import { CircularDependencyError, KeyNotRegisteredError } from './error';
import { context } from './context-key';
import { createFactory, factoryFromConstructor, NoOpFactory } from './factory';

describe('Container', () => {
	test('resolves a key using its default factory', () => {
		const answer = context<number>('answer').key(() => 42);
		const container = new Container();

		expect(container.has(answer)).toBe(false);
		expect(container.make(answer)).toBe(42);
		expect(container.has(answer)).toBe(false);
	});

	test('registers factories and passes resolved dependencies', () => {
		const prefix = context<string>('prefix').key();
		const greeting = context<string>('greeting').key();
		const container = new Container();

		container
			.set(prefix, 'Hello')
			.register(
				greeting,
				({ deps: [value, prefixValue] }) => `${prefixValue}, ${value}!`,
				prefix,
				prefix
			);

		expect(container.make(greeting)).toBe('Hello, Hello!');
	});

	test('emits registered hooks for container, key, and factory', () => {
		const value = context<number>('value').key(createFactory(() => 1));
		const container = new Container();
		const events: string[] = [];

		container.hooks.on('registered', ({ key, factory, container: eventContainer }) => {
			events.push(
				`container:${key.name}:${eventContainer === container}:${factory === value.defaultFactory}`
			);
		});
		value.hooks.on('registered', ({ key, factory, container: eventContainer }) => {
			events.push(
				`key:${key.name}:${eventContainer === container}:${factory === value.defaultFactory}`
			);
		});
		value.defaultFactory.hooks.on('registered', ({ key, container: eventContainer, factory }) => {
			events.push(
				`factory:${key.name}:${eventContainer === container}:${factory === value.defaultFactory}`
			);
		});

		container.register(value);

		expect(events).toEqual([
			'container:value:true:true',
			'key:value:true:true',
			'factory:value:true:true'
		]);
	});

	test('registers a key using its default factory', () => {
		const value = context<number>('value').key(() => 42);
		const container = new Container();

		container.register(value);

		expect(container.has(value)).toBe(true);
		expect(container.make(value)).toBe(42);
	});

	test('reports whether a key has a resolved value', () => {
		const transient = context<number>('transient').key(() => 1);
		const singleton = context<number>('singleton')
			.singleton()
			.key(() => 2);
		const supplied = context<number>('supplied').key();
		const registered = context<number>('registered').key();
		const parentValue = context<number>('parentValue').key();
		const shadowed = context<number>('shadowed')
			.singleton()
			.key(() => 3);
		const parent = new Container().set(parentValue, 4).set(shadowed, 5);
		const container = new Container(parent).register(registered, () => 6).register(shadowed);

		expect(container.resolved(transient)).toBe(false);
		expect(container.resolved(singleton)).toBe(false);
		expect(container.resolved(registered)).toBe(false);
		expect(container.resolved(supplied)).toBe(false);
		expect(container.resolved(parentValue)).toBe(true);
		expect(container.resolved(shadowed)).toBe(false);

		container.set(supplied, 7);
		container.make(transient);
		container.make(singleton);
		container.make(registered);
		container.make(shadowed);

		expect(container.resolved(transient)).toBe(false);
		expect(container.resolved(singleton)).toBe(true);
		expect(container.resolved(registered)).toBe(false);
		expect(container.resolved(supplied)).toBe(true);
		expect(container.resolved(shadowed)).toBe(true);
	});

	test('emits lifecycle hooks when setting a value', () => {
		const value = context<number>('value').key();
		const container = new Container();
		const events: string[] = [];
		const removeFactoryHook = NoOpFactory.hooks.on(
			'registered',
			({ key, container: eventContainer }) => {
				events.push(`factory:registered:${key.name}:${eventContainer === container}`);
			}
		);

		container.hooks.on('registered', ({ key }) => events.push(`container:registered:${key.name}`));
		container.hooks.on('resolving', ({ key }) => events.push(`container:resolving:${key.name}`));
		container.hooks.on('resolved', (event) => {
			events.push(`container:resolved:${event.key.name}:${event.value}`);
			event.value += 1;
		});
		value.hooks.on('registered', ({ key }) => events.push(`key:registered:${key.name}`));
		value.hooks.on('resolving', ({ key }) => events.push(`key:resolving:${key.name}`));
		value.hooks.on('resolved', ({ key, value: resolvedValue }) => {
			events.push(`key:resolved:${key.name}:${resolvedValue}`);
		});

		try {
			container.set(value, 41);
		} finally {
			removeFactoryHook();
		}

		expect(events).toEqual([
			'container:registered:value',
			'key:registered:value',
			'factory:registered:value:true',
			'container:resolving:value',
			'key:resolving:value',
			'key:resolved:value:41',
			'container:resolved:value:41'
		]);
		expect(container.make(value)).toBe(42);
	});

	test('caches singleton values but recreates transient values', () => {
		let singletonCreates = 0;
		let transientCreates = 0;
		const singleton = context<object>('singleton')
			.singleton()
			.key(() => {
				singletonCreates += 1;
				return {};
			});
		const transient = context<object>('transient').key(() => {
			transientCreates += 1;
			return {};
		});
		const container = new Container();

		const firstSingleton = container.make(singleton);
		const secondSingleton = container.make(singleton);
		const firstTransient = container.make(transient);
		const secondTransient = container.make(transient);

		expect(firstSingleton).toBe(secondSingleton);
		expect(singletonCreates).toBe(1);
		expect(firstTransient).not.toBe(secondTransient);
		expect(transientCreates).toBe(2);
	});

	test('singleton resolve to same instance', () => {
		const value = context<Symbol>('value').singleton().key();
		const container = new Container();

		container.register(
			value,
			createFactory(() => Symbol('singleton'))
		);

		const first = container.make(value);
		const second = container.make(value);

		expect(first === second).toBe(true);
	});

	test('singleton resolve to same instance even in dependency chains', () => {
		const value = context<Symbol>('value').singleton().key();
		const dependent = context<Symbol>('dependent').key();
		const container = new Container();
		container.register(
			value,
			createFactory(() => Symbol('singleton'))
		);
		container.register(dependent, ({ deps: [value] }) => value, value);
		const instance = container.make(dependent);

		expect(instance === container.make(value)).toBe(true);
	});

	test('resolves values from a parent container', () => {
		const value = context<string>('value').key();
		const parent = new Container().set(value, 'from parent');
		const child = new Container(parent);

		expect(child.has(value)).toBe(true);
		expect(child.make(value)).toBe('from parent');
	});

	test('allows a child container to override a parent registration', () => {
		const value = context<string>('value').key();
		const parent = new Container().set(value, 'from parent');
		const child = new Container(parent).set(value, 'from child');

		expect(child.make(value)).toBe('from child');
		expect(parent.make(value)).toBe('from parent');
	});

	test('calls synchronous and asynchronous function keys', async () => {
		const sync = context<(left: number, right: number) => number>('sync').key();
		const asyncKey = context<Promise<(value: number) => number>>('async').key();
		const container = new Container();
		container
			.register(sync, () => (left, right) => left + right)
			.register(asyncKey, () => Promise.resolve((value: any) => value * 2));

		expect(container.call(sync, 2, 3)).toBe(5);
		expect(await container.call(asyncKey, 4)).toBe(8);
	});

	test('emits resolving and resolved hooks and allows mutation of the resolved value', () => {
		const value = context<number>('value').key(() => 1);
		const container = new Container();
		const events: string[] = [];

		container.hooks.on('resolving', ({ key, container: eventContainer }) => {
			events.push(`container:resolving:${key.name}:${eventContainer === container}`);
		});
		value.hooks.on('resolving', ({ key, container: eventContainer }) => {
			events.push(`key:resolving:${key.name}:${eventContainer === container}`);
		});
		value.hooks.on('resolved', ({ value: resolvedValue, key, container: eventContainer }) => {
			events.push(`key:resolved:${key.name}:${eventContainer === container}:${resolvedValue}`);
		});
		container.hooks.on('resolved', (event) => {
			events.push(
				`container:resolved:${event.key.name}:${event.container === container}:${event.value}`
			);
			event.value += 41;
		});

		expect(container.make(value)).toBe(42);
		expect(events).toEqual([
			'container:resolving:value:true',
			'key:resolving:value:true',
			'key:resolved:value:true:1',
			'container:resolved:value:true:1'
		]);
	});

	test('creates constructor instances with dependencies', () => {
		const name = context<string>('name').key();
		class User {
			constructor(readonly name: string) {}
		}
		const user = context<User>('user').key(factoryFromConstructor(User, name));
		const container = new Container().set(name, 'Ada');

		expect(container.make(user)).toBeInstanceOf(User);
		expect(container.make(user).name).toBe('Ada');
	});

	test('rejects missing and duplicate registrations', () => {
		const missing = context<number>('missing').key();
		const registered = context<number>('registered').key();
		const container = new Container();

		expect(() => container.make(missing)).toThrow('No factory registered for key "missing".');
		container.set(registered, 1);
		expect(() => container.set(registered, 2)).toThrow('Key "registered" is already registered.');
		expect(() =>
			container.register(
				registered,
				createFactory(() => 2)
			)
		).toThrow('Key "registered" is already registered.');
	});

	test('detects circular dependencies', () => {
		const first = context<number>('first').key();
		const second = context<number>('second').key();
		const container = new Container();
		container.register(
			first,
			createFactory(({ deps: [value] }) => value, second)
		);
		container.register(
			second,
			createFactory(({ deps: [value] }) => value, first)
		);

		expect(() => container.make(first)).toThrow(CircularDependencyError);
	});

	test('detects circular dependencies with dynamic resolution', () => {
		const first = context<number>('first').key();
		const second = context<number>('second').key();
		const container = new Container();
		container.register(
			first,
			createFactory(({ container }) => container.make(second))
		);
		container.register(
			second,
			createFactory(({ container }) => container.make(first))
		);

		expect(() => container.make(first)).toThrow(CircularDependencyError);
	});

	test('rejects attempts to invoke a non-function value', () => {
		const value = context<number>('value').key();
		const container = new Container().set(value, 1);
		const call = container.call.bind(container) as (...args: any[]) => unknown;

		expect(() => call(value)).toThrow('Expected a function to invoke, but received number.');
	});

	test('unmet dependencies throw an error', () => {
		const first = context<number>('first').key();
		const second = context<number>('second').key();
		const container = new Container();
		
		container.register(
			first,
			createFactory(({ deps: [value] }) => value, second)
		);

		expect(() => container.make(first)).toThrow(KeyNotRegisteredError);
	});
});
