import { BusyError, Limiter } from './limiter';

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
};

describe('Limiter', () => {
  it('runs at most so many at once and queues the rest in order', async () => {
    const limiter = new Limiter(2, 5);
    const gates = [deferred(), deferred(), deferred()];
    let peak = 0;
    let active = 0;
    const order: number[] = [];

    const jobs = gates.map((gate, index) =>
      limiter.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        order.push(index);
        await gate.promise;
        active -= 1;
      }),
    );

    await Promise.resolve();
    expect(order).toEqual([0, 1]);

    gates[0].resolve();
    gates[1].resolve();
    gates[2].resolve();
    await Promise.all(jobs);

    expect(order).toEqual([0, 1, 2]);
    expect(peak).toBe(2);
  });

  it('refuses once the line is full', async () => {
    const limiter = new Limiter(1, 1);
    const gate = deferred();
    const first = limiter.run(() => gate.promise);
    const second = limiter.run(async (): Promise<void> => undefined);

    await expect(
      limiter.run(async (): Promise<void> => undefined),
    ).rejects.toBeInstanceOf(BusyError);

    gate.resolve();
    await Promise.all([first, second]);
  });
});
