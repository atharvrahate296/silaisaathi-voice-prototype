import { TailoringOrder } from '../types/order';
import { addDays, getTomorrowISO, toISODate } from '../utils/dateResolver';

/**
 * Generates fictional sample orders anchored to the current date so that
 * "What is due tomorrow?" and duplicate-name disambiguation always work out of the box.
 */
export function createSeedOrders(now: Date = new Date()): TailoringOrder[] {
  const tomorrow = getTomorrowISO(now);
  const inThreeDays = toISODate(addDays(now, 3));
  const inFiveDays = toISODate(addDays(now, 5));
  const timestamp = now.toISOString();

  return [
    {
      id: 'ord-seed-1',
      customerName: 'Kavita',
      phone: '98XXXXXX12',
      garmentType: 'Salwar Suit',
      designNotes: 'Piping neck, straight pant',
      measurements: 'Length 40 in, Sleeve 15 in',
      deliveryDate: tomorrow,
      fittingDate: '',
      totalAmount: 1800,
      advancePaid: 800,
      balance: 1000,
      status: 'Confirmed',
      missingFields: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'ord-seed-2',
      customerName: 'Roshni',
      phone: '98XXXXXX45',
      garmentType: 'Lehenga Blouse',
      designNotes: 'Back dori, padded',
      measurements: 'Bust 34 in, Waist 28 in',
      deliveryDate: tomorrow,
      fittingDate: '',
      totalAmount: 2200,
      advancePaid: 1200,
      balance: 1000,
      status: 'In progress',
      missingFields: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'ord-seed-3',
      customerName: 'Meena',
      phone: '98XXXXXX89',
      garmentType: 'Pink Kurta',
      designNotes: 'Collar neck, side slit',
      measurements: 'Length 42 in',
      deliveryDate: inThreeDays,
      fittingDate: '',
      totalAmount: 1200,
      advancePaid: 1200,
      balance: 0,
      status: 'Confirmed',
      missingFields: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'ord-seed-4',
      customerName: 'Anjali',
      garmentType: 'Saree Fall & Pico',
      designNotes: 'Matching cotton fall',
      measurements: 'Standard',
      deliveryDate: inFiveDays,
      fittingDate: '',
      totalAmount: 450,
      advancePaid: 200,
      balance: 250,
      status: 'Confirmed',
      missingFields: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ];
}

/**
 * Seed ids are static so localStorage stays stable across reloads, but Supabase
 * scopes rows per demo session with `id` as the primary key. Scoping the ids
 * per session keeps a second browser/session from colliding with the first
 * session's seed rows — that unique violation (409/23505) used to be swallowed
 * by the repository's catch block and silently drop the app into local mode.
 */
export function scopeSeedOrders(seeds: TailoringOrder[], sessionId: string): TailoringOrder[] {
  const suffix = sessionId.replace(/[^A-Za-z0-9_-]/g, '');
  return seeds.map((seed) => ({ ...seed, id: `${seed.id}-${suffix}` }));
}
