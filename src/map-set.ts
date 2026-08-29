export class MapSet<K, V> {
	#map: Map<K, Set<V>> = new Map();

	add(key: K, ...values: V[]) {
		if (!this.#map.has(key)) {
			if (!values.length) return;
			this.#map.set(key, new Set(values));
			return;
		}
		const set = this.#map.get(key)!;
		for (const v of values) {
			set.add(v);
		}
	}

	*all(key: K) {
		if (!this.#map.has(key)) return;
		for (const value of this.#map.get(key)!) {
			yield value;
		}
	}

	has(key: K, value?: V): boolean {
		if (arguments.length === 1) {
			return this.#map.has(key);
		}
		return this.#map.has(key) && this.#map.get(key)!.has(value!);
	}

	delete(key: K, value: V) {
		if (!this.#map.has(key)) return;
		this.#map.get(key)!.delete(value);
		if (this.#map.get(key)!.size === 0) {
			this.#map.delete(key);
		}
	}

	clear(key?: K) {
		if (arguments.length) {
			this.#map.delete(key!);
		} else {
			this.#map.clear();
		}
	}
}
