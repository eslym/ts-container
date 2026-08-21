import type { Container } from './container';
import { createFactory, Factory, type FactoryFn, type FactoryFor } from './factory';
import { Hooks } from './hooks';

export type ContextType<T> = T extends ContextKey<infer U, any, any> ? U : never;

export type AnyContextKey = ContextKey<any, any, any>;

export type KeyWithFactory<T> = ContextKey<T, Factory<T, any>, any>;
export type KeyWithoutFactory<T> = ContextKey<T, never, any>;

export type AnyFunction = (...args: any[]) => any;
export type FunctionKey = ContextKey<AnyFunction | Promise<AnyFunction>, never, any>;

export type FunctionKeyParameters<T extends FunctionKey> =
	T extends ContextKey<infer U, any, any>
		? U extends (...args: infer P) => any
			? P
			: U extends Promise<(...args: infer P) => any>
				? P
				: never
		: never;

export type FunctionKeyReturnType<T extends FunctionKey> =
	T extends ContextKey<infer U, any, any>
		? U extends (...args: any[]) => infer R
			? R
			: U extends Promise<(...args: any[]) => infer R>
				? R
				: never
		: never;

export class ContextKey<T, F extends Factory<T, any> | never, S extends boolean> {
	#name: string;
	#defaultFactory: F;
	#singleton: S;
	#hooks = new Hooks<ContextKeyHooks<this>>();

	get name(): string {
		return this.#name;
	}

	get singleton(): S {
		return this.#singleton;
	}

	get defaultFactory(): F {
		return this.#defaultFactory;
	}

	get hooks(): Hooks<ContextKeyHooks<this>> {
		return this.#hooks;
	}

	constructor(name: string, defaultFactory: F extends never ? undefined : F, singleton: S) {
		this.#name = name;
		this.#defaultFactory = defaultFactory as F;
		this.#singleton = singleton;
	}

	createFactory<D extends AnyContextKey[]>(fn: FactoryFn<T, D>, ...dependencies: D): Factory<T, D> {
		return createFactory(fn, ...dependencies);
	}
}

class KeyBuilder<T, S extends boolean> {
	#name: string;
	#singleton: boolean;

	constructor(name: string, singleton: boolean = false) {
		this.#name = name;
		this.#singleton = singleton;
	}

	singleton(): KeyBuilder<T, true>;
	singleton(singleton: true): KeyBuilder<T, true>;
	singleton(singleton: false): KeyBuilder<T, false>;
	singleton(singleton = true): KeyBuilder<T, boolean> {
		return new KeyBuilder(this.#name, singleton);
	}

	key(): ContextKey<T, never, S>;
	key<D extends AnyContextKey[]>(
		fn: FactoryFn<T, D>,
		...dependencies: D
	): ContextKey<T, Factory<T, D>, S>;
	key<D extends AnyContextKey[]>(factory: Factory<T, D>): ContextKey<T, Factory<T, D>, S>;
	key(...args: any[]) {
		if (args.length) {
			if (args[0] instanceof Factory) {
				return new ContextKey(this.#name, args[0], this.#singleton) as any;
			}
			return new ContextKey(
				this.#name,
				createFactory(args[0], ...args.slice(1)),
				this.#singleton
			) as any;
		}
		return new ContextKey(this.#name, undefined as never, this.#singleton) as any;
	}
}

export function context<T>(name: string): KeyBuilder<T, false> {
	return new KeyBuilder(name);
}

export type ContextKeyHooks<T extends AnyContextKey> = {
	registered: [
		param: { readonly key: T; readonly factory: FactoryFor<T>; readonly container: Container }
	];
	resolving: [
		param: { readonly key: T; readonly factory: FactoryFor<T>; readonly container: Container }
	];
	resolved: [
		param: {
			readonly key: T;
			readonly factory: FactoryFor<T>;
			readonly container: Container;
			value: ContextType<T>;
		}
	];
};
