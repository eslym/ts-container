import type {
	AnyContextKey,
	ContextKey,
	ContextType,
	FunctionKey,
	FunctionKeyParameters,
	FunctionKeyReturnType,
	KeyWithFactory
} from './context-key';
import {
	createFactory,
	NoOpFactory,
	type AnyFactory,
	type Dependencies,
	type FactoryFn,
	type FactoryFor
} from './factory';
import { CircularDependencyError, ContainerLockedError } from './error';

const notFound = Symbol('notFound');

export interface ContainerInterface {
	register<Key extends KeyWithFactory<any>>(key: Key): this;
	register<Key extends AnyContextKey>(key: Key, factory: FactoryFor<Key>): this;
	register<Key extends AnyContextKey, Deps extends AnyContextKey[]>(
		key: Key,
		factory: (...args: Dependencies<Deps>) => ContextType<Key>,
		...deps: Deps
	): this;
	set<Key extends AnyContextKey>(key: Key, value: ContextType<Key>): this;

	make<Key extends AnyContextKey>(key: Key): ContextType<Key>;

	call<Key extends FunctionKey>(
		key: Key,
		...args: FunctionKeyParameters<Key>
	): Key extends ContextKey<infer U, any, any>
		? U extends Promise<(...args: any[]) => any>
			? Promise<Awaited<FunctionKeyReturnType<Key>>>
			: FunctionKeyReturnType<Key>
		: never;

	has(key: AnyContextKey): boolean;
}

export class Container implements ContainerInterface {
	#parent?: Container;
	#resolving = false;

	#instances = new Map<AnyContextKey, any>();
	#factories = new Map<AnyContextKey, AnyFactory>();

	constructor(parent?: Container) {
		this.#parent = parent;
	}

	register<Key extends KeyWithFactory<any>>(key: Key): this;
	register<Key extends AnyContextKey>(key: Key, factory: FactoryFor<Key>): this;
	register<Key extends AnyContextKey, Deps extends AnyContextKey[]>(
		key: Key,
		factory: FactoryFn<ContextType<Key>, Deps>,
		...deps: Deps
	): this;
	register(
		key: AnyContextKey,
		factory?: AnyFactory | ((params: any) => any),
		...deps: AnyContextKey[]
	): this {
		if (this.#resolving) {
			throw new ContainerLockedError('Unable to register key while resolving dependencies.');
		}
		const factoryToRegister = factory ?? key.defaultFactory;
		if (!factory) {
			throw new Error(`No factory provided for key ${JSON.stringify(key.name)}.`);
		}
		if (this.#factories.has(key)) {
			throw new Error(`Key ${JSON.stringify(key.name)} is already registered.`);
		}
		this.#factories.set(
			key,
			typeof factoryToRegister === 'function'
				? createFactory(factoryToRegister, ...deps)
				: factoryToRegister
		);
		return this;
	}

	set<Key extends AnyContextKey>(key: Key, value: ContextType<Key>): this {
		if (this.#resolving) {
			throw new ContainerLockedError('Unable to set value while resolving dependencies.');
		}
		if (this.#factories.has(key)) {
			throw new Error(`Key ${JSON.stringify(key.name)} is already registered.`);
		}
		this.#factories.set(key, NoOpFactory as FactoryFor<Key>);
		this.#instances.set(key, value);
		return this;
	}

	make<Key extends AnyContextKey>(key: Key): ContextType<Key> {
		if (this.#resolving) {
			throw new ContainerLockedError('Unable to make value while resolving dependencies.');
		}
		try {
			this.#resolving = true;
			const value = this.#resolve(key);
			if (value === notFound) {
				throw new Error(`No factory registered for key ${JSON.stringify(key.name)}.`);
			}
			if (key.singleton) {
				this.#instances.set(key, value);
			}
			return value;
		} finally {
			this.#resolving = false;
		}
	}

	call<Key extends FunctionKey>(
		key: Key,
		...args: FunctionKeyParameters<Key>
	): Key extends ContextKey<infer U, any, any>
		? U extends Promise<(...args: any[]) => any>
			? Promise<Awaited<FunctionKeyReturnType<Key>>>
			: FunctionKeyReturnType<Key>
		: never {
		if (this.#resolving) {
			throw new ContainerLockedError('Unable to call function while resolving dependencies.');
		}
		const fn = this.make(key);
		if (fn instanceof Promise) {
			return fn.then(invoke.bind(null, args)) as any;
		}
		return invoke(args, fn);
	}

	has(key: AnyContextKey): boolean {
		return this.#factories.has(key) || (this.#parent?.has(key) ?? false);
	}

	#resolve(key: AnyContextKey, path = new Set<AnyContextKey>()): any {
		if (path.has(key)) {
			throw new CircularDependencyError(
				`Circular dependency detected: ${[...path, key].map((p) => JSON.stringify(p)).join(' → ')}.`
			);
		}
		if (this.#instances.has(key)) {
			return this.#instances.get(key);
		}
		if (!this.#factories.has(key) && this.#parent && this.#parent.has(key)) {
			return this.#parent.#resolve(key, path);
		}
		const factory = this.#factories.get(key) ?? key.defaultFactory;
		if (!factory) {
			return notFound;
		}
		path.add(key);
		const deps = (factory.dependencies as any[]).map((dep) => this.#resolve(dep, path));
		path.delete(key);
		return factory.create(this, ...deps);
	}
}

function invoke(args: any[], fn: any): any {
	if (typeof fn !== 'function') {
		throw new TypeError(`Expected a function to invoke, but received ${typeof fn}.`);
	}
	return fn(...args);
}
