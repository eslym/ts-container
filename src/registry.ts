import { Controller } from './controller';
import { Hooks } from './hooks';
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
		{
			[K in keyof T]: {
				readonly key: K;
				readonly replace: boolean;
				factory: Factory<T, Params, K>;
			};
		}[keyof T]
	];
	created: [
		{
			readonly params: Params;
			readonly container: Container<T, Params>;
		}
	];
};

const baseContainer = Object.assign(Object.create(null), {
	[Symbol.asyncDispose]() {
		return (this as any).$[Symbol.asyncDispose]();
	},
	toString: Object.prototype.toString
});

export class ContainerRegistry<T extends Record<string, any>, Params extends any[] = []> {
	#name: string;
	#hooks = new Hooks<RegistryHooks<T, Params>>();
	#invalidates = new Hooks<{ invalidate: [key: string] }>();
	#factories = new Map<string, Function>();

	get name() {
		return this.#name;
	}

	get hooks() {
		return this.#hooks;
	}

	constructor(name: string) {
		this.#name = name;
	}

	register<K extends keyof T>(key: K, factory: Factory<T, Params, K>) {
		const replace = this.#factories.has(key as string);
		const ev = {
			key,
			factory,
			replace
		};
		this.#hooks.fire('register', ev);
		this.#factories.set(key as string, ev.factory);
		if (replace) {
			this.#invalidates.fire('invalidate', key as string);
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

		this.#hooks.fire('created', {
			params,
			container: proxy
		});

		return proxy;
	}
}
