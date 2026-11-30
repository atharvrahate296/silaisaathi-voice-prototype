import { describe, it, expect } from 'vitest';
import { toCaptureResult, toReviewCommand, type Understanding } from './orderUnderstanding';
import { createSeedOrders } from '../data/seedOrders';
const data = (overrides: Partial<Understanding> = {}): Understanding => ({ language: 'mr', intent: 'create_order', fields: { customerName: 'वैशाली', garmentType: 'Blouse', advancePaid: 500 }, dateAmbiguous: false, clarification: null, ...overrides });
describe('multilingual understanding into application actions', () => {
  it('maps Marathi names and fields directly without losing script or zero payments', () => {
    const output = toCaptureResult(data({ fields: { customerName: 'वैशाली', advancePaid: 0, phone: '9876543210', fittingDate: '2026-12-03' } }), 'वैशाली', [], true);
    expect(output.extracted).toEqual({ customerName: 'वैशाली', advancePaid: 0, phone: '9876543210', fittingDate: '2026-12-03' });
  });
  it('confirms ambiguous dates and surfaces duplicate customers', () => {
    const output = toCaptureResult(data({ fields: { customerName: 'Meena', deliveryDate: '2026-12-04' }, dateAmbiguous: true, clarification: 'शुक्रवार ४ डिसेंबर का?' }), 'मीना का ब्लाउज शुक्रवार', createSeedOrders(), false);
    expect(output.recoveryType).toBe('ambiguous_date'); expect(output.duplicateMatches?.length).toBeGreaterThan(0);
  });
  it('does not apply unknown utterances or ambiguous review edits', () => {
    expect(toCaptureResult(data({ intent: 'unknown' }), 'noise', [], false).extracted).toEqual({});
    expect(toReviewCommand(data({ intent: 'update_order', dateAmbiguous: true }), 'कल').action).toBe('unknown');
  });
  it('supports tomorrow queries and explicit Marathi confirmation but never negated saves', () => {
    expect(toCaptureResult(data({ intent: 'query_due_tomorrow' }), 'udya kay dyayche', [], false).intent).toBe('query_due_tomorrow');
    expect(toReviewCommand(data({ intent: 'confirm_save' }), 'ऑर्डर सेव्ह करा').action).toBe('confirm_save');
    for (const text of ['ऑर्डर सेव मत करो', 'ऑर्डर सेव्ह करू नका', "don't save order", 'नाही सेव करा']) expect(toReviewCommand(data({ intent: 'confirm_save' }), text).action).toBe('unknown');
  });
});
