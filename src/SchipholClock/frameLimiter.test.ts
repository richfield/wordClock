import { describe, expect, it } from 'vitest';
import { createFrameLimiter } from './frameLimiter';

describe('frame limiter', () => {
    it.each([ 60, 120 ])('limits %i Hz animation callbacks to approximately 30 updates per second', hz => {
        const shouldRender = createFrameLimiter();
        const updates = Array.from({ length: hz * 2 }, (_, index) => (index + 1) * 1000 / hz)
            .filter(shouldRender);
        expect(updates.length).toBeGreaterThanOrEqual(59);
        expect(updates.length).toBeLessThanOrEqual(60);
    });

    it('does not try to catch up with multiple frames after a delay', () => {
        const shouldRender = createFrameLimiter();
        expect(shouldRender(1000)).toBe(true);
        expect(shouldRender(1001)).toBe(false);
        expect(shouldRender(1034)).toBe(true);
    });
});
