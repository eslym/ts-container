# @eslym/container

A lightweight, type-safe dependency injection container for TypeScript and JavaScript.

`@eslym/container` uses typed context keys to describe values, factories, and dependencies. Values
are resolved lazily, with optional singleton caching and parent-container lookup.

## Installation

```sh
npm install @eslym/container
```

The package provides both ESM and CommonJS builds, plus bundled TypeScript declarations.

## Quick Start

```ts
import { Container, context } from '@eslym/container';

const apiUrl = context<string>('apiUrl').key();
const apiClient = context<ApiClient>('apiClient')
	.singleton()
	.key(({ deps: [url] }) => {
		return new ApiClient(url);
	}, apiUrl);

class UserService {
	constructor(readonly client: ApiClient) {}
}

const userService = context<UserService>('userService')
	.singleton()
	.key(({ deps: [client] }) => new UserService(client), apiClient);

const container = new Container().set(apiUrl, 'https://example.com');

const service = container.make(userService);
```

The dependency types are inferred from the keys passed to `key`, so factories receive typed
dependencies without a string-based lookup API.

## Context Keys

Create a key with `context<T>(name)`. A key can optionally define a default factory and can be
marked as a singleton:

```ts
const transientId = context<string>('transientId').key(() => crypto.randomUUID());
const applicationName = context<string>('applicationName')
	.singleton()
	.key(() => 'my-app');

const container = new Container();

container.make(transientId); // A new value on each call
container.make(applicationName); // The same value on each call
```

Keys without a default factory must be supplied to a container with `set` or `register`.

## Registering Values And Factories

Use `set` for an existing value:

```ts
const config = context<{ debug: boolean }>('config').key();

const container = new Container().set(config, { debug: true });
```

Use `register` to provide a factory after creating the key. Dependencies are resolved before the
factory runs:

```ts
const host = context<string>('host').key();
const port = context<number>('port').key();
const address = context<string>('address').key();

const container = new Container()
	.set(host, 'localhost')
	.set(port, 8080)
	.register(
		address,
		({ deps: [currentHost, currentPort] }) => {
			return `${currentHost}:${currentPort}`;
		},
		host,
		port
	);

container.make(address); // "localhost:8080"
```

`createFactory` makes a reusable factory explicit, while `factoryFromConstructor` adapts a class
constructor:

```ts
import { Container, context, factoryFromConstructor } from '@eslym/container';

const name = context<string>('name').key();

class User {
	constructor(readonly name: string) {}
}

const user = context<User>('user').key(factoryFromConstructor(User, name));
const container = new Container().set(name, 'Ada');

container.make(user); // User { name: 'Ada' }
```

## Function Keys

Function keys provide typed invocation through `container.call`:

```ts
const add = context<(left: number, right: number) => number>('add').key();
const loadUser = context<Promise<(id: string) => string>>('loadUser').key();

const container = new Container()
	.register(add, () => (left, right) => left + right)
	.register(loadUser, () => Promise.resolve((id) => `loaded: ${id}`));

container.call(add, 2, 3); // 5
await container.call(loadUser, 'user-1');
```

## Parent Containers

A container can resolve registrations from a parent container. Child registrations remain local to
the child:

```ts
const logger = context<Logger>('logger').key();
const parent = new Container().set(logger, new Logger());
const child = new Container(parent);
child.make(logger); // Resolves from parent
```

Use `has` to check whether a key is registered in the container or one of its parents:

```ts
child.has(logger); // true
```

## Resolution Rules

- Factory-backed values are resolved lazily when `make` or `call` is used.
- Singleton keys cache their resolved value in the container; keys are transient by default.
- A key can only be registered once per container.
- Circular dependencies throw `CircularDependencyError`.
- Container mutations and nested `make` or `call` operations are locked while a dependency graph is resolving.
- Missing factories throw an error identifying the key name.

## Development

This project uses [Bun](https://bun.sh/) for package scripts and tests.

```sh
bun install
bun test
bun run build
bun run lint
bun run format
```

## License

MIT. See [LICENSE](./LICENSE).
