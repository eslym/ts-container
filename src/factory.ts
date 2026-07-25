import type { Container } from './container';
import type { AnyContextKey, ContextKey, ContextType } from './context-key';
import { Hooks } from './hooks';

export type Dependencies<T extends AnyContextKey[]> = -1 extends T['length']
	? never
	: {
			[K in keyof T]: T[K] extends ContextKey<infer U, any, any> ? U : T[K];
		};

export type AnyFactory = Factory<any, any>;

export type FactoryFn<T, D extends AnyContextKey[]> = (params: {
	container: Container;
	deps: Dependencies<D>;
	factory: Factory<T, D>;
}) => T;

export type FactoryFor<T extends AnyContextKey> = Factory<ContextType<T>, any>;

export class Factory<T, D extends AnyContextKey[]> {
	#depnedencies: D;
	#fn: FactoryFn<T, D>;
	#hooks = new Hooks<FactoryHooks<this>>();

	get dependencies(): D {
		return this.#depnedencies;
	}

	get hooks(): Hooks<FactoryHooks<this>> {
		return this.#hooks;
	}

	constructor(depnedencies: D, fn: FactoryFn<T, D>) {
		this.#depnedencies = depnedencies;
		this.#fn = fn;
	}

	create(container: Container, ...deps: Dependencies<D>): T {
		return this.#fn({ container, deps, factory: this });
	}
}

export function createFactory<T, D extends AnyContextKey[]>(
	fn: FactoryFn<T, D>,
	...dependencies: D
): Factory<T, D> {
	return new Factory(dependencies, fn);
}

export function factoryFromConstructor<T, D extends AnyContextKey[]>(
	ctor: new (...args: Dependencies<D>) => T,
	...dependencies: D
): Factory<T, D> {
	return new Factory(dependencies, ({ deps }) => new ctor(...deps));
}

export const NoOpFactory = createFactory(() => undefined) as AnyFactory;

export type FactoryHooks<F extends AnyFactory> = {
	registered: [
		param: { readonly key: AnyContextKey; readonly factory: F; readonly container: Container }
	];
};
