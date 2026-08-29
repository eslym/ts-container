import type { Container } from './types';

export const handler = {
	get(target, prop, receiver: any) {
		if (Reflect.has(target, prop)) {
			return Reflect.get(target, prop, receiver);
		}
		return typeof prop === 'string' ? target.$.get(prop) : undefined;
	},
	set(target, prop, value) {
		if (Reflect.has(target, prop)) {
			return false;
		}
		if (typeof prop === 'string') {
			target.$.set(prop, value);
			return true;
		}
		return false;
	},
	has(target, prop) {
		return Reflect.has(target, prop) || (typeof prop === 'string' && target.$.has(prop));
	},
	deleteProperty(target, prop) {
		if (Reflect.has(target, prop)) {
			return false;
		}
		if (typeof prop === 'string') {
			target.$.delete(prop);
			return true;
		}
		return false;
	},
	ownKeys(target) {
		return [...Reflect.ownKeys(target), ...target.$.keys()];
	},
	getOwnPropertyDescriptor(target, prop) {
		if (Reflect.has(target, prop)) {
			return Reflect.getOwnPropertyDescriptor(target, prop);
		}
		if (typeof prop === 'string' && target.$.has(prop)) {
			return {
				configurable: true,
				enumerable: true,
				get() {
					return target.$.get(prop);
				},
				set(value) {
					target.$.set(prop, value);
				}
			};
		}
		return undefined;
	},
	defineProperty() {
		return false;
	},
	setPrototypeOf() {
		return false;
	}
} satisfies ProxyHandler<Container<Record<string, unknown>, unknown[]>>;
