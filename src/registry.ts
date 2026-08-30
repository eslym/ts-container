import { Controller, type ControllerHooks } from './controller';
import { Hooks, type FireFn } from './hooks';
import { handler } from './proxy';
import type { Container } from './types';

type Factory<T extends Record<string, any>, Params extends any[], K extends keyof T> = (
	this: Container<T, Params>,
	...params: Params
) => T[K];

type Factories<T extends Record<string, any>, Params extends any[] = []> = {
	[K in keyof T]?: Factory<T, Params, K>;
};

type RegistryHooks<T extends Record<string, any>, Params extends any[] = []> = {
	register: [
		event: {
			[K in keyof T]: {
				readonly key: K;
				readonly replace: boolean;
				readonly factory: Factory<T, Params, K>;
				replaceFactory: (factory: Factory<T, Params, K>) => void;
			};
		}[keyof T]
	];
	created: [
		event: {
			readonly params: Params;
			readonly container: Container<T, Params>;
		}
	];
} & ControllerHooks<T, Params>;

const baseContainer = Object.assign(Object.create(null), {
	[Symbol.asyncDispose]() {
		return (this as any).$[Symbol.asyncDispose]();
	},
	toString: Object.prototype.toString
});

export class ContainerRegistry<T extends Record<string, any>, Params extends any[] = []> {
	#name: string;
	#hooks: Hooks<RegistryHooks<T, Params>>;
	#fire: FireFn<RegistryHooks<T, Params>>;
	#invalidates = new Set<(key: string) => void>();
	#factories = new Map<string, Function>();

	get name() {
		return this.#name;
	}

	get hooks() {
		return this.#hooks;
	}

	constructor(name: string) {
		this.#name = name;
		[this.#hooks, this.#fire] = Hooks.create<RegistryHooks<T, Params>>();
	}

	register<K extends keyof T>(key: K, factory: Factory<T, Params, K>) {
		const replace = this.#factories.has(key as string);
		const ev = {
			key,
			replace,
			get factory() {
				return factory;
			},
			replaceFactory(newFactory: Factory<T, Params, K>) {
				factory = newFactory;
			}
		};
		this.#fire('register', ev as any);
		this.#factories.set(key as string, factory);
		if (replace) {
			for (const invalidate of this.#invalidates) {
				invalidate(key as string);
			}
		}
		return this;
	}

	registerAll(factories: Factories<T, Params>) {
		for (const [key, factory] of Object.entries(factories)) {
			if (!factory) continue;
			this.register(key as keyof T, factory);
		}
		return this;
	}

	create(...params: Params): Container<T, Params> {
		const raw = Object.create(baseContainer);
		const proxy = new Proxy(raw, handler);

		const controller = new Controller(
			proxy,
			this.#name,
			this.#invalidates,
			this.#fire,
			this.#factories,
			params
		);
		Object.defineProperty(raw, '$', {
			value: controller,
			writable: false,
			enumerable: false,
			configurable: false
		});
		Object.defineProperty(raw, Symbol.toStringTag, {
			value: this.#name,
			writable: false,
			enumerable: false,
			configurable: false
		});

		this.#fire('created', {
			params,
			container: proxy
		});

		return proxy;
	}
}
