import { ConfigService } from '@nestjs/config';

import { MockGatewayAdapter } from '@/payments/mock-gateway.adapter';

describe('MockGatewayAdapter', () => {
  const config = { getOrThrow: () => 'test-value' } as unknown as ConfigService;
  const gateway = new MockGatewayAdapter(config);
  const payment = { paymentId: 'PAY-01', amountPoisha: 500 };
  afterEach(() => jest.useRealTimers());

  it('accepts its own recent events and refuses changed or old ones', async () => {
    const event = await gateway.execute(payment, 'SUCCESS');
    expect(gateway.verify(event)).toBe(true);
    expect(gateway.verify({ ...event, body: event.body.replace('500', '900') })).toBe(false);
    expect(gateway.verify({ ...event, signature: 'nonsense' })).toBe(false);
    jest.useFakeTimers({ now: Date.now() + 6 * 60_000 });
    expect(gateway.verify(event)).toBe(false);
  });
});
