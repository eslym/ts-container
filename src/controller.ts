import { CircularDependencyError, ContainerDisposedError, KeyNotFoundError } from './error';
import { Hooks, type FireFn } from './hooks';
import { MapSet } from './map-set';
import type { Container } from './types';

export type ControllerHooks<T extends Record<string, any>, Params extends any[]> = {
	resolving: [
		event: {
			readonly container: Container<T, Params>;
			readonly key: keyof T;
			readonly params: Params;
		}
	];
	resolved: [
		event: {
			[K in keyof T]: {
				readonly container: Container<T, Params>;
				readonly key: K;
				readonly params: Params;
				readonly value: T[K];
				replaceValue: (value: T[K]) => void;
			};
		}[keyof T]
	];
	invalidated: [
		event: {
			[K in keyof T]: {
				readonly container: Container<T, Params>;
				readonly key: K;
				readonly value: T[K];
			};
		}[keyof T]
	];
	disposed: [
		event: {
			readonly values: Partial<T>;
			queueCleanup(fn: () => Promise<void> | void): void;
		}
	];
};

export class Controller<T extends Record<string, any>, Params extends any[]> {
	#hooks: Hooks<ControllerHooks<T, Params>>;
	#fire: FireFn<ControllerHooks<T, Params>>;

	#instance: any;
	#name: string;
	#values: Map<string, any> = new Map();
	#resolving: Set<string> = new Set();
	#disposed = false;
	#dependants = new MapSet<string, string>();

	#factories: Map<string, Function>;
	#params: any[];

	#cleanup: () => void;

	get name() {
		return this.#name;
	}

	get hooks() {
		return this.#hooks;
	}

	get disposed() {
		return this.#disposed;
	}

	constructor(
		instance: any,
		name: string,
		invalidates: Set<(key: string) => void>,
		registryFire: FireFn<ControllerHooks<T, Params>>,
		factories: Map<string, Function>,
		params: any[]
	) {
		const pair = Hooks.create<ControllerHooks<T, Params>>();
		const fire = pair[1];
		this.#hooks = pair[0];
		this.#fire = (type: string, ...args) => {
			fire(type as any, ...args);
			registryFire(type as any, ...args);
		};
		this.#instance = instance;
		this.#name = name;
		this.#factories = factories;
		this.#params = params;

		const inv = this.#invalidate.bind(this);
		invalidates.add(inv);
		this.#cleanup = () => invalidates.delete(inv);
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
		this.#fire('resolving', {
			container: this.#instance,
			key,
			params: this.#params as any
		});
		try {
			const factory = this.#factories.get(key as string)!;
			let value = factory.apply(this.#instance, this.#params);
			const event = {
				container: this.#instance,
				key,
				params: this.#params as any,
				get value() {
					return value;
				},
				replaceValue(newValue: T[K]) {
					value = newValue;
				}
			};
			this.#fire('resolved', event as any);
			this.#values.set(key as string, value);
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
		if (this.#disposed) {
			throw new ContainerDisposedError(`Container ${this.#name} has been disposed.`);
		}
		return this.#values.has(key as string) || this.#factories.has(key as string);
	}

	keys(): (keyof T)[] {
		if (this.#disposed) {
			return [];
		}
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
		if (this.#disposed) {
			throw new ContainerDisposedError(`Container ${this.#name} has been disposed.`);
		}
		const resolved = this.#values.has(key as string);
		if (whenYes) {
			return resolved ? whenYes(this.#values.get(key as string)!) : whenNo?.();
		}
		return resolved;
	}

	async [Symbol.asyncDispose]() {
		if (this.#disposed) return;

		this.#disposed = true;

		this.#cleanup();
		(this.#cleanup as any) = undefined;
		(this.#instance as any) = undefined;
		(this.#params as any) = undefined;
		(this.#factories as any) = undefined;
		(this.#resolving as any) = undefined;

		const values = Object.fromEntries(this.#values) as any;
		(this.#values as any) = undefined;

		let cleanup = Promise.resolve();
		const event = {
			values,
			queueCleanup(fn: () => Promise<void> | void) {
				cleanup = cleanup.then(fn);
			}
		};

		this.#fire('disposed', event);
		this.#hooks.clear();
		(this.#hooks as any) = undefined;
		(this.#fire as any) = undefined;

		await cleanup;
	}

	#invalidate(key: string) {
		if (!this.#values.has(key)) return;
		const value = this.#values.get(key);
		this.#values.delete(key);
		const dependants = Array.from(this.#dependants.all(key));
		this.#dependants.clear(key);
		this.#fire('invalidated', { container: this.#instance, key, value });
		for (const dependant of dependants) {
			this.#invalidate(dependant);
		}
	}
}
