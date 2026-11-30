export type OrderStatus = 'Confirmed' | 'Needs details' | 'In progress' | 'Delivered';

export type MicState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'needs_confirmation'
  | 'saved';

export type UiLanguage = 'en' | 'hi' | 'mr';

export interface TailoringOrder {
  id: string;
  customerName: string;
  phone?: string;
  garmentType: string;
  designNotes: string;
  measurements: string;
  deliveryDate: string; // ISO YYYY-MM-DD, or '' if explicitly skipped
  fittingDate?: string; // ISO YYYY-MM-DD
  totalAmount: number | null;
  advancePaid: number;
  balance: number | null;
  status: OrderStatus;
  missingFields: string[];
  createdAt: string;
  updatedAt: string;
}

export type DraftOrder = Omit<TailoringOrder, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

export type RecoveryType =
  | 'none'
  | 'noise'
  | 'ambiguous_date'
  | 'low_confidence_name'
  | 'duplicate_name'
  | 'missing_field';

export interface VoiceParseResult {
  intent: 'create_order' | 'slot_fill' | 'query_due_tomorrow' | 'confirm_save' | 'unknown';
  transcript: string;
  extracted: Partial<DraftOrder>;
  recoveryType: RecoveryType;
  recoveryMessage?: string;
  nameCandidates?: string[];
  ambiguousDateLabel?: string;
  ambiguousDateISO?: string;
  duplicateMatches?: TailoringOrder[];
}

export type StorageMode = 'supabase' | 'local';
