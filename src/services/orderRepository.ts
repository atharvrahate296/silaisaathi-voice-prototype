import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createSeedOrders, scopeSeedOrders } from '../data/seedOrders';
import { StorageMode, TailoringOrder } from '../types/order';

const ORDERS_STORAGE_KEY = 'silaisaathi_orders_v1';
const SESSION_STORAGE_KEY = 'silaisaathi_demo_session_v1';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let supabaseClient: SupabaseClient | null = null;
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

export function getDemoSessionId(): string {
  let sessionId = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!sessionId) {
    sessionId = `sess-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  }
  return sessionId;
}

export function getConfiguredStorageMode(): StorageMode {
  return supabaseClient ? 'supabase' : 'local';
}

interface SupabaseOrderRow {
  id: string;
  demo_session_id: string;
  customer_name: string;
  phone: string | null;
  garment_type: string;
  design_notes: string;
  measurements: string;
  delivery_date: string;
  fitting_date: string | null;
  total_amount: number | null;
  advance_paid: number;
  balance: number | null;
  status: TailoringOrder['status'];
  missing_fields: string[] | null;
  created_at: string;
  updated_at: string;
}

function toRow(order: TailoringOrder, sessionId: string): SupabaseOrderRow {
  return {
    id: order.id,
    demo_session_id: sessionId,
    customer_name: order.customerName,
    phone: order.phone ?? null,
    garment_type: order.garmentType,
    design_notes: order.designNotes,
    measurements: order.measurements,
    delivery_date: order.deliveryDate,
    fitting_date: order.fittingDate ?? null,
    total_amount: order.totalAmount,
    advance_paid: order.advancePaid,
    balance: order.balance,
    status: order.status,
    missing_fields: order.missingFields,
    created_at: order.createdAt,
    updated_at: order.updatedAt,
  };
}

function fromRow(row: SupabaseOrderRow): TailoringOrder {
  return {
    id: row.id,
    customerName: row.customer_name,
    phone: row.phone ?? undefined,
    garmentType: row.garment_type,
    designNotes: row.design_notes ?? '',
    measurements: row.measurements ?? '',
    deliveryDate: row.delivery_date ?? '',
    fittingDate: row.fitting_date ?? '',
    totalAmount: row.total_amount !== null ? Number(row.total_amount) : null,
    advancePaid: Number(row.advance_paid ?? 0),
    balance: row.balance !== null ? Number(row.balance) : null,
    status: row.status,
    missingFields: Array.isArray(row.missing_fields) ? row.missing_fields : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function readLocalOrders(): TailoringOrder[] {
  const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
  if (!raw) {
    const seeds = createSeedOrders();
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(seeds));
    return seeds;
  }
  try {
    const parsed = JSON.parse(raw) as TailoringOrder[];
    return Array.isArray(parsed) ? parsed : createSeedOrders();
  } catch {
    const seeds = createSeedOrders();
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(seeds));
    return seeds;
  }
}

function writeLocalOrders(orders: TailoringOrder[]): void {
  localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
}

export async function loadOrders(): Promise<{ orders: TailoringOrder[]; mode: StorageMode }> {
  if (supabaseClient) {
    try {
      const sessionId = getDemoSessionId();
      const { data, error } = await supabaseClient
        .from('orders')
        .select('*')
        .eq('demo_session_id', sessionId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data || data.length === 0) {
        // Session-scoped ids: static seed ids would collide with the first
        // session's rows (409/23505) and silently drop into local mode.
        const seeds = scopeSeedOrders(createSeedOrders(), sessionId);
        const rows = seeds.map((o) => toRow(o, sessionId));
        const { error: seedError } = await supabaseClient.from('orders').insert(rows);
        if (seedError) throw seedError;
        writeLocalOrders(seeds);
        return { orders: seeds, mode: 'supabase' };
      }

      const mapped = (data as SupabaseOrderRow[]).map(fromRow);
      writeLocalOrders(mapped);
      return { orders: mapped, mode: 'supabase' };
    } catch (error) {
      // Automatic fallback to localStorage if Supabase is unreachable
      console.warn('[storage] Supabase load failed — falling back to localStorage:', error);
      return { orders: readLocalOrders(), mode: 'local' };
    }
  }

  return { orders: readLocalOrders(), mode: 'local' };
}

export async function saveOrder(
  order: TailoringOrder
): Promise<{ orders: TailoringOrder[]; mode: StorageMode }> {
  const current = readLocalOrders();
  const existingIdx = current.findIndex((o) => o.id === order.id);
  const updatedLocal =
    existingIdx >= 0
      ? current.map((o) => (o.id === order.id ? order : o))
      : [order, ...current];
  writeLocalOrders(updatedLocal);

  if (supabaseClient) {
    try {
      const sessionId = getDemoSessionId();
      const { error } = await supabaseClient
        .from('orders')
        .upsert(toRow(order, sessionId), { onConflict: 'id' });
      if (error) throw error;
      return { orders: updatedLocal, mode: 'supabase' };
    } catch (error) {
      console.warn('[storage] Supabase save failed — falling back to localStorage:', error);
      return { orders: updatedLocal, mode: 'local' };
    }
  }

  return { orders: updatedLocal, mode: 'local' };
}

export async function resetDemoOrders(): Promise<{ orders: TailoringOrder[]; mode: StorageMode }> {
  const seeds = createSeedOrders();

  if (supabaseClient) {
    try {
      const sessionId = getDemoSessionId();
      await supabaseClient.from('orders').delete().eq('demo_session_id', sessionId);
      const scoped = scopeSeedOrders(seeds, sessionId);
      const { error } = await supabaseClient
        .from('orders')
        .insert(scoped.map((o) => toRow(o, sessionId)));
      if (error) throw error;
      writeLocalOrders(scoped);
      return { orders: scoped, mode: 'supabase' };
    } catch (error) {
      console.warn('[storage] Supabase reset failed — falling back to localStorage:', error);
      writeLocalOrders(seeds);
      return { orders: seeds, mode: 'local' };
    }
  }

  writeLocalOrders(seeds);
  return { orders: seeds, mode: 'local' };
}
