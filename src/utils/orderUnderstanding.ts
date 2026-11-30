import type { DraftOrder, TailoringOrder, VoiceParseResult } from '../types/order';
import { formatReadableDate } from './dateResolver';
import { isConfirmSaveCommand, parseVoiceUtterance, type ReviewVoiceCommandResult } from './voiceParser';

export interface Understanding {
  language: 'en' | 'hi' | 'hinglish' | 'mr';
  intent: 'create_order' | 'update_order' | 'confirm_save' | 'query_due_tomorrow' | 'unknown';
  fields: Partial<DraftOrder>;
  dateAmbiguous: boolean;
  clarification: string | null;
}
export async function understandOrder(transcript: string, options: {
  mode: 'capture' | 'review'; draft: Partial<DraftOrder>; requestedSlot?: string; signal: AbortSignal;
}): Promise<Understanding> {
  const response = await fetch('/api/understand', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript, mode: options.mode, draft: options.draft, requestedSlot: options.requestedSlot }),
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(55_000)]),
  });
  // A static host answers /api with HTML; treat that as "service missing"
  // rather than surfacing a JSON parse failure.
  const result = await response.json().catch(() => null);
  if (!result || typeof result !== 'object') throw new Error('Language service is not reachable in this deployment.');
  if (!response.ok) throw new Error(typeof result.error === 'string' && result.error ? result.error : 'Language understanding failed.');
  if (!result.fields || typeof result.fields !== 'object' || !['create_order', 'update_order', 'confirm_save', 'query_due_tomorrow', 'unknown'].includes(result.intent)) throw new Error('Invalid language understanding result.');
  return result;
}

export function toCaptureResult(data: Understanding, transcript: string, existingOrders: TailoringOrder[], isSlotFill: boolean): VoiceParseResult {
  const result: VoiceParseResult = {
    intent: data.intent === 'update_order' ? 'slot_fill' : data.intent,
    transcript, extracted: data.intent === 'unknown' ? {} : data.fields, recoveryType: 'none',
  };
  if (data.intent === 'unknown') return { ...result, recoveryType: 'noise', recoveryMessage: data.clarification || 'Please repeat the order details.' };
  if (data.intent === 'confirm_save' || data.intent === 'query_due_tomorrow') return { ...result, extracted: {} };
  const date = data.fields.deliveryDate;
  // Existing demo names can be romanized while speech returns Devanagari.
  const localName = parseVoiceUtterance(transcript).extracted.customerName;
  const matches = !isSlotFill && data.fields.customerName ? existingOrders.filter(order =>
    [data.fields.customerName, localName].some(name => name && name.normalize('NFC').toLowerCase() === order.customerName.normalize('NFC').toLowerCase())) : [];
  if (data.dateAmbiguous && date) return { ...result, recoveryType: 'ambiguous_date', recoveryMessage: data.clarification || `Do you mean ${formatReadableDate(date)}?`, ambiguousDateISO: date, ambiguousDateLabel: formatReadableDate(date), duplicateMatches: matches };
  if (data.clarification || data.dateAmbiguous) return { ...result, recoveryType: 'missing_field', recoveryMessage: data.clarification || 'Please clarify the delivery date.' };
  if (matches.length) return { ...result, recoveryType: 'duplicate_name', duplicateMatches: matches, recoveryMessage: `New order or existing order for ${data.fields.customerName}?` };
  return result;
}
export function toReviewCommand(data: Understanding, transcript: string): ReviewVoiceCommandResult {
  if (data.intent === 'confirm_save') {
    // Only explicit known save commands can trigger the existing voice-save action.
    return isConfirmSaveCommand(transcript)
      ? { action: 'confirm_save', updates: {}, summary: 'Confirming and saving order…' }
      : { action: 'unknown', updates: {}, summary: 'Please tap Confirm & Save Order to confirm.' };
  }
  if (data.clarification || data.dateAmbiguous) return { action: 'unknown', updates: {}, summary: data.clarification || 'Please clarify the date before applying this change.' };
  if (['create_order', 'update_order'].includes(data.intent) && Object.keys(data.fields).length) return { action: 'update_fields', updates: data.fields, summary: 'Updated the spoken details. Review before saving.' };
  return { action: 'unknown', updates: {}, summary: data.clarification || 'Please describe an order change or say “save order”.' };
}
