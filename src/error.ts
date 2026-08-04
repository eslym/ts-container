export class ContainerError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
	}
}
ContainerError.prototype.name = 'ContainerError';

/**
 * @deprecated container will nolonger be locked when resolving dependencies.
 */
export class ContainerLockedError extends ContainerError {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
	}
}
ContainerLockedError.prototype.name = 'ContainerLockedError';

export class CircularDependencyError extends ContainerError {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
	}
}
CircularDependencyError.prototype.name = 'CircularDependencyError';

export class KeyNotRegisteredError extends ContainerError {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
	}
}
KeyNotRegisteredError.prototype.name = 'KeyNotRegisteredError';
