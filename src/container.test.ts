import { describe, expect, test } from 'bun:test';

import { Container } from './container';
import { CircularDependencyError, ContainerLockedError } from './error';
import { context } from './context-key';
import { createFactory, factoryFromConstructor } from './factory';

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

	test('locks container mutations while resolving a dependency', () => {
		const value = context<number>('value').key();
		const registeredDuringResolve = context<number>('registered').key();
		const container = new Container();
		container.register(
			value,
			createFactory(({ container: resolvingContainer }) => {
				resolvingContainer.set(registeredDuringResolve, 1);
				return 1;
			})
		);

		expect(() => container.make(value)).toThrow(ContainerLockedError);
	});

	test('rejects attempts to invoke a non-function value', () => {
		const value = context<number>('value').key();
		const container = new Container().set(value, 1);
		const call = container.call.bind(container) as (...args: any[]) => unknown;

		expect(() => call(value)).toThrow('Expected a function to invoke, but received number.');
	});
});
