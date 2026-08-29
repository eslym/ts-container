export class ContainerError extends Error {
	constructor(message?: string, options?: ErrorOptions) {
		super(message, options);
	}
}
ContainerError.prototype.name = 'ContainerError';

export class ContainerDisposedError extends Error {
	constructor(message?: string, options?: ErrorOptions) {
		super(message, options);
	}
}
ContainerDisposedError.prototype.name = 'ContainerDisposedError';

export class ResolutionError extends ContainerError {
	constructor(message?: string, options?: ErrorOptions) {
		super(message, options);
	}
}
ResolutionError.prototype.name = 'ResolutionError';

export class KeyNotFoundError extends ResolutionError {
	constructor(message?: string, options?: ErrorOptions) {
		super(message, options);
	}
}
KeyNotFoundError.prototype.name = 'KeyNotFoundError';

export class CircularDependencyError extends ResolutionError {
	constructor(message?: string, options?: ErrorOptions) {
		super(message, options);
	}
}
CircularDependencyError.prototype.name = 'CircularDependencyError';
