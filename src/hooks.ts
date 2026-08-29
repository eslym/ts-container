export class Hooks<T extends { [key: string]: any[] }> {
	#listeners: Map<string, Set<(...args: any[]) => void>> = new Map();

	fire<K extends keyof T>(type: K, ...args: T[K]): void {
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
}
