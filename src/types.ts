import type { Controller } from './controller';

export type Container<T extends Record<string, any>, Params extends any[] = []> = T & {
	$: Controller<T, Params>;
	[Symbol.asyncDispose]: () => Promise<void>;
};
