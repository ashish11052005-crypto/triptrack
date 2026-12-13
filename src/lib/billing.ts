import { BillingType } from '@/lib/types';

export const billingTypes: { value: BillingType; label: string; unit: string }[] = [
  { value: 'fixed', label: 'Fixed', unit: 'trip' },
  { value: 'per_tonne', label: 'Per Tonne', unit: 'tonnes' },
  { value: 'per_kg', label: 'Per KG', unit: 'kg' },
  { value: 'per_km', label: 'Per KM', unit: 'km' },
  { value: 'per_trip', label: 'Per Trip', unit: 'trips' },
  { value: 'per_day', label: 'Per Day', unit: 'days' },
  { value: 'per_hour', label: 'Per Hour', unit: 'hours' },
  { value: 'per_litre', label: 'Per Litre', unit: 'litres' },
  { value: 'per_bag', label: 'Per Bag', unit: 'bags' },
  { value: 'per_box', label: 'Per Box', unit: 'boxes' },
];

export function billingLabel(type: BillingType | null): string {
  return billingTypes.find((item) => item.value === type)?.label ?? 'Fixed';
}

export function billingUnit(type: BillingType): string {
  return billingTypes.find((item) => item.value === type)?.unit ?? 'units';
}

export function calculateFreight(type: BillingType, quantity: number, rate: number): number {
  if (type === 'fixed') return Math.max(0, rate);
  return Math.max(0, quantity) * Math.max(0, rate);
}
