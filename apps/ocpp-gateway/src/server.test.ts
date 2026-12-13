import { describe, expect, it } from 'vitest';
import { getGatewayStatus } from './status.js';

describe('OCPP gateway status', () => {
  it('marks sandbox behavior explicitly', () => {
    expect(getGatewayStatus()).toMatchObject({
      service: 'VoltCharge OCPP Gateway',
      mode: 'sandbox_simulation',
    });
  });
});
