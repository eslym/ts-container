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
	type ValuesOfKeys,
	type FactoryFn,
	type FactoryFor
} from './factory';
import { CircularDependencyError, KeyNotRegisteredError } from './error';
import { Hooks } from './hooks';

const notFound = Symbol('notFound');

type MapAsync<T extends any[]> = {
	[K in keyof T]: K extends `${number}` ? Promise<Awaited<T[K]>> : T[K];
};

export class Container {
	#parent?: Container;
	#resolving = new Set<AnyContextKey>();

	#instances = new Map<AnyContextKey, any>();
	#factories = new Map<AnyContextKey, AnyFactory>();
	#hooks = new Hooks<ContainerHooks<this>>();

	get parent(): Container | undefined {
		return this.#parent;
	}

	get hooks(): Hooks<ContainerHooks<this>> {
		return this.#hooks;
	}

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
		const factoryToRegister = factory ?? key.defaultFactory;
		if (!factoryToRegister) {
			throw new Error(`No factory provided for key ${JSON.stringify(key.name)}.`);
		}
		if (this.#factories.has(key)) {
			throw new Error(`Key ${JSON.stringify(key.name)} is already registered.`);
		}
		this.#register(
			key,
			typeof factoryToRegister === 'function'
				? createFactory(factoryToRegister, ...deps)
				: factoryToRegister
		);
		return this;
	}

	set<Key extends AnyContextKey>(key: Key, value: ContextType<Key>): this {
		if (this.#factories.has(key)) {
			throw new Error(`Key ${JSON.stringify(key.name)} is already registered.`);
		}
		this.#register(key, NoOpFactory as FactoryFor<Key>);
		const resolvingEvent = { key, factory: NoOpFactory, container: this } as const;

		this.#hooks.fire('resolving', resolvingEvent);
		key.hooks.fire('resolving', resolvingEvent);

		const resolvedEvent = { ...resolvingEvent, value } as const;
		key.hooks.fire('resolved', resolvedEvent);
		this.#hooks.fire('resolved', resolvedEvent);

		this.#instances.set(key, resolvedEvent.value);

		return this;
	}

	make<Key extends AnyContextKey>(key: Key): ContextType<Key> {
		const value = this.#resolve(key, this.#resolving);
		if (value === notFound) {
			throw new KeyNotRegisteredError(`No factory registered for key ${JSON.stringify(key.name)}.`);
		}
		return value;
	}

	makeAll<Keys extends [AnyContextKey, ...AnyContextKey[]]>(...keys: Keys): ValuesOfKeys<Keys> {
		return keys.map((key) => this.make(key)) as ValuesOfKeys<Keys>;
	}

	makeAllAsync<Keys extends [AnyContextKey, ...AnyContextKey[]]>(
		...keys: Keys
	): MapAsync<ValuesOfKeys<Keys>> {
		return Promise.all(keys.map((key) => this.make(key))) as MapAsync<ValuesOfKeys<Keys>>;
	}

	call<Key extends FunctionKey>(
		key: Key,
		...args: FunctionKeyParameters<Key>
	): Key extends ContextKey<infer U, any, any>
		? U extends Promise<(...args: any[]) => any>
			? Promise<Awaited<FunctionKeyReturnType<Key>>>
			: FunctionKeyReturnType<Key>
		: never {
		const fn = this.make(key);
		if (fn instanceof Promise) {
			return fn.then(invoke.bind(null, args)) as any;
		}
		return invoke(args, fn);
	}

	has(key: AnyContextKey): boolean {
		return this.#factories.has(key) || (this.#parent?.has(key) ?? false);
	}

	resolved(key: AnyContextKey): boolean {
		return (
			this.#instances.has(key) ||
			(!this.#factories.has(key) && (this.#parent?.resolved(key) ?? false))
		);
	}

	#register(key: AnyContextKey, factory: AnyFactory): void {
		this.#factories.set(key, factory);
		const event = { key, factory, container: this } as const;
		this.#hooks.fire('registered', event);
		key.hooks.fire('registered', event);
		factory.hooks.fire('registered', event);
	}

	#resolve(key: AnyContextKey, path = new Set<AnyContextKey>()): any {
		if (path.has(key)) {
			throw new CircularDependencyError(
				`Circular dependency detected: ${[...path, key].map((p) => JSON.stringify(p.name)).join(' → ')}.`
			);
		}
		if (this.#instances.has(key)) {
			return this.#instances.get(key);
		}
		if (!this.#factories.has(key) && this.#parent && this.#parent.has(key)) {
			return this.#parent.#resolve(key, path);
		}
		path.add(key);
		try {
			const factory = this.#factories.get(key) ?? key.defaultFactory;
			if (!factory) {
				return notFound;
			}
			const resolvingEvent = { key, factory, container: this } as const;
			this.#hooks.fire('resolving', resolvingEvent);
			key.hooks.fire('resolving', resolvingEvent);

			const deps = (factory.dependencies as any[]).map((dep) => {
				const result = this.#resolve(dep, path);
				if (result === notFound) {
					throw new KeyNotRegisteredError(
						`Missing dependency for key ${JSON.stringify(key.name)}: ${JSON.stringify(dep.name)}.`
					);
				}
				return result;
			});

			// value should mutable in listener.
			const resolvedEvent = { ...resolvingEvent, value: factory.create(this, ...deps) } as const;
			key.hooks.fire('resolved', resolvedEvent);
			this.#hooks.fire('resolved', resolvedEvent);

			if (key.singleton) {
				this.#instances.set(key, resolvedEvent.value);
			}

			return resolvedEvent.value;
		} finally {
			path.delete(key);
		}
	}
}

function invoke(args: any[], fn: any): any {
	if (typeof fn !== 'function') {
		throw new TypeError(`Expected a function to invoke, but received ${typeof fn}.`);
	}
	return fn(...args);
}

export type ContainerHooks<C extends Container> = {
	registered: [
		param: { readonly key: AnyContextKey; readonly factory: AnyFactory; readonly container: C }
	];
	resolving: [
		param: { readonly key: AnyContextKey; readonly factory: AnyFactory; readonly container: C }
	];
	resolved: [
		param: {
			readonly key: AnyContextKey;
			readonly factory: AnyFactory;
			readonly container: C;
			value: any;
		}
	];
};
