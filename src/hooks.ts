export type FireFn<T extends { [key: string]: any[] }> = <K extends keyof T>(
	type: K,
	...args: T[K]
) => void;

export class Hooks<T extends { [key: string]: any[] }> {
	static #privateCall = false;

	#listeners: Map<string, Set<(...args: any[]) => void>> = new Map();

	private constructor() {
		if (!Hooks.#privateCall) {
			throw new Error('Hooks constructor is private. Use Hooks.create() instead.');
		}
	}

	#fire<K extends keyof T>(type: K, ...args: T[K]): void {
		if (!this.#listeners.has(type as string)) {
			return;
		}
		for (const listener of this.#listeners.get(type as string)!) {
			listener(...args);
		}
	}

	on<K extends keyof T>(
		type: K,
		listener: (...args: T[K]) => void,
		remove?: AbortSignal
	): () => boolean {
		if (remove?.aborted) {
			return () => false;
		}
		const listeners = this.#listeners.get(type as string) ?? new Set();
		listeners.add(listener as (...args: any[]) => void);
		this.#listeners.set(type as string, listeners);

		const removeListener = () => this.off(type, listener);

		if (remove) {
			remove.addEventListener('abort', removeListener);
		}

		return removeListener;
	}

	off<K extends keyof T>(type: K, listener: (...args: T[K]) => void): boolean {
		const listeners = this.#listeners.get(type as string);
		if (!listeners) {
			return false;
		}
		const result = listeners.delete(listener as (...args: any[]) => void);
		if (listeners.size === 0) {
			this.#listeners.delete(type as string);
		}
		return result;
	}

	clear(type?: keyof T): void {
		if (type) {
			this.#listeners.delete(type as string);
		} else {
			this.#listeners.clear();
		}
	}

	static create<T extends { [key: string]: any[] }>(): [hooks: Hooks<T>, fire: FireFn<T>] {
		Hooks.#privateCall = true;
		const hooks = new Hooks<T>();
		Hooks.#privateCall = false;
		return [hooks, hooks.#fire.bind(hooks)];
	}
}
