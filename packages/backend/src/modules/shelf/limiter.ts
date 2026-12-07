/** Refused because the line is full, rather than for what was asked. */
export class BusyError extends Error {
  constructor() {
    super('busy');
    this.name = 'BusyError';
  }
}

/**
 * Runs at most `running` jobs at once; up to `waiting` more queue for their
 * turn, and any beyond that are refused with {@link BusyError}.
 */
export class Limiter {
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(
    private readonly running: number,
    private readonly waiting: number,
  ) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.active >= this.running) {
      if (this.queue.length >= this.waiting) {
        throw new BusyError();
      }

      // The finishing job hands its slot over, so `active` already counts us.
      await new Promise<void>((resolve) => this.queue.push(resolve));
    } else {
      this.active += 1;
    }

    try {
      return await job();
    } finally {
      const next = this.queue.shift();

      if (next) {
        next();
      } else {
        this.active -= 1;
      }
    }
  }
}
