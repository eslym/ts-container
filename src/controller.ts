import { CircularDependencyError, ContainerDisposedError, KeyNotFoundError } from './error';
import { Hooks } from './hooks';
import { MapSet } from './map-set';
import type { Container } from './types';

type ControllerHooks<T extends Record<string, any>, Params extends any[]> = {
	resolving: [
		{
			readonly container: Container<T, Params>;
			readonly key: keyof T;
			readonly params: Params;
		}
	];
	resolved: [
		{
			[K in keyof T]: {
				readonly container: Container<T, Params>;
				readonly key: K;
				readonly params: Params;
				value: T[K];
			};
		}[keyof T]
	];
	invalidated: [
		{
			[K in keyof T]: {
				readonly container: Container<T, Params>;
				readonly key: K;
				readonly value: T[K];
			};
		}[keyof T]
	];
};

export class Controller<T extends Record<string, any>, Params extends any[]> {
	#hooks: Hooks<ControllerHooks<T, Params>> = new Hooks();
	#instance: any;
	#name: string;
	#values: Map<string, any> = new Map();
	#resolving: Set<string> = new Set();
	#disposed = false;
	#dependants = new MapSet<string, string>();

	#factories: Map<string, Function>;
	#params: any[];

	#disposeQueue: (() => Promise<void> | void)[] = [];

	#abort: AbortController = new AbortController();

	get name() {
		return this.#name;
	}

	get hooks() {
		return this.#hooks;
	}

	constructor(
		instance: any,
		name: string,
		factoryHooks: Hooks<{ invalidate: [key: string] }>,
		factories: Map<string, Function>,
		params: any[]
	) {
		this.#instance = instance;
		this.#name = name;
		this.#factories = factories;
		this.#params = params;
		factoryHooks.on('invalidate', this.#invalidate.bind(this), this.#abort.signal);
	}

	get<K extends keyof T>(key: K): T[K] {
		if (this.#disposed) {
			throw new ContainerDisposedError(`Container ${this.#name} has been disposed.`);
		}
		if (this.#values.has(key as string)) {
			this.#dependants.add(key as string, ...this.#resolving);
			return this.#values.get(key as string);
		}
		if (this.#resolving.has(key as string)) {
			throw new CircularDependencyError(
				`Circular dependency detected while resolving key: ${JSON.stringify(key)} in ${this.#name}`
			);
		}
		if (!this.#factories.has(key as string)) {
			throw new KeyNotFoundError(`Key ${JSON.stringify(key)} not found in ${this.#name}`);
		}
		let resolved = false;
		this.#resolving.add(key as string);
		this.#hooks.fire('resolving', {
			container: this.#instance,
			key,
			params: this.#params as any
		});
		try {
			const factory = this.#factories.get(key as string)!;
			const value = factory.apply(this.#instance, this.#params);
			const event = {
				container: this.#instance,
				key,
				params: this.#params as any,
				value
			};
			this.#hooks.fire('resolved', event);
			this.#values.set(key as string, event.value);
			resolved = true;
			return value;
		} finally {
			this.#resolving.delete(key as string);
			if (resolved) {
				this.#dependants.add(key as string, ...this.#resolving);
			}
		}
	}

	set<K extends keyof T>(key: K, value: T[K]) {
		if (this.#disposed) {
			throw new ContainerDisposedError(`Container ${this.#name} has been disposed.`);
		}
		this.#invalidate(key as string);
		this.#values.set(key as string, value);
	}

	delete<K extends keyof T>(key: K) {
		if (this.#disposed) {
			throw new ContainerDisposedError(`Container ${this.#name} has been disposed.`);
		}
		if (!this.#factories.has(key as string)) {
			throw new KeyNotFoundError(`Key ${JSON.stringify(key)} not found in ${this.#name}`);
		}
		this.#invalidate(key as string);
	}

	has<K extends keyof T>(key: K): boolean {
		return this.#values.has(key as string) || this.#factories.has(key as string);
	}

	keys(): (keyof T)[] {
		return Array.from(new Set([...this.#values.keys(), ...this.#factories.keys()]));
	}

	resolved<K extends keyof T>(key: K): boolean;
	resolved<K extends keyof T, RYes>(key: K, whenYes: (value: T[K]) => RYes): RYes | void;
	resolved<K extends keyof T, RNo, RYes>(
		key: K,
		whenYes: (value: T[K]) => RYes,
		whenNo: () => RNo
	): RYes | RNo;
	resolved(key: keyof T, whenYes?: (value: T[keyof T]) => any, whenNo?: () => any): boolean | any {
		const resolved = this.#values.has(key as string);
		if (whenYes) {
			return resolved ? whenYes(this.#values.get(key as string)!) : whenNo?.();
		}
		return resolved;
	}

	async [Symbol.asyncDispose]() {
		if (this.#disposed) return;

		this.#disposed = true;
		this.#abort.abort();

		const values = Array.from(this.#values.values());
		this.#hooks.clear();

		(this.#abort as any) = undefined;
		(this.#hooks as any) = undefined;
		(this.#instance as any) = undefined;
		(this.#values as any) = undefined;
		(this.#params as any) = undefined;
		(this.#factories as any) = undefined;
		(this.#resolving as any) = undefined;

		for (const value of values) {
			if (typeof value?.[Symbol.asyncDispose] === 'function') {
				await value[Symbol.asyncDispose]();
			} else if (typeof value?.[Symbol.dispose] === 'function') {
				value[Symbol.dispose]();
			}
		}
	}

	#invalidate(key: string) {
		if (!this.#values.has(key)) return;
		const value = this.#values.get(key);
		const dispose = value?.[Symbol.asyncDispose] ?? value?.[Symbol.dispose];
		if (dispose) {
			const run = !this.#disposeQueue.length;
			this.#disposeQueue.push(dispose.bind(value));
			if (run) queueMicrotask(this.#runDisposeQueue.bind(this));
		}
		this.#values.delete(key);
		const dependants = Array.from(this.#dependants.all(key));
		this.#dependants.clear(key);
		this.#hooks.fire('invalidated', { container: this.#instance, key, value });
		for (const dependant of dependants) {
			this.#invalidate(dependant);
		}
	}

	#runDisposeQueue() {
		while (this.#disposeQueue.length) {
			const dispose = this.#disposeQueue.shift()!;
			const result = dispose();
			if (result instanceof Promise) {
				result.catch(console.error).then(this.#runDisposeQueue.bind(this));
				break;
			}
		}
	}
}
