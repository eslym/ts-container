import type { ContainerInterface } from './container';
import type { AnyContextKey, ContextKey, ContextType } from './context-key';

export type Dependencies<T extends AnyContextKey[]> = -1 extends T['length']
	? never
	: {
			[K in keyof T]: T[K] extends ContextKey<infer U, any, any> ? U : T[K];
		};

export type AnyFactory = Factory<any, any>;

export type FactoryFn<T, D extends AnyContextKey[]> = (params: {
	container: ContainerInterface;
	deps: Dependencies<D>;
}) => T;

export type FactoryFor<T extends AnyContextKey> = Factory<ContextType<T>, any>;

export class Factory<T, D extends AnyContextKey[]> {
	#depnedencies: D;
	#fn: FactoryFn<T, D>;

	get dependencies(): D {
		return this.#depnedencies;
	}

	constructor(depnedencies: D, fn: FactoryFn<T, D>) {
		this.#depnedencies = depnedencies;
		this.#fn = fn;
	}

	create(container: ContainerInterface, ...deps: Dependencies<D>): T {
		return this.#fn({ container, deps });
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
