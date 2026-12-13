export type Role = 'admin' | 'driver';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
}

export interface Vehicle {
  id: string;
  registration_number: string;
  type: string;
  model: string | null;
  capacity_tons: number | null;
  assigned_driver: string | null;
  purchase_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DriverDetail {
  user_id: string;
  license_number: string | null;
  license_expiry: string | null;
  monthly_salary: number | null;
  per_trip_rate: number | null;
  joined_on: string | null;
  emergency_contact: string | null;
}

export type TripStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type TripApproval = 'pending' | 'approved' | 'rejected';
export type BillingType = 'fixed' | 'per_tonne' | 'per_kg' | 'per_km' | 'per_trip' | 'per_day' | 'per_hour' | 'per_litre' | 'per_bag' | 'per_box';

export interface Trip {
  id: string;
  trip_number: number;
  origin: string;
  destination: string;
  cargo: string | null;
  freight_amount: number;
  additional_income: number;
  driver_id: string;
  vehicle_id: string | null;
  status: TripStatus;
  scheduled_date: string;
  completed_at: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  start_km: number | null;
  end_km: number | null;
  total_km: number | null;
  driver_rate_snapshot: number | null;
  approval: TripApproval;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  party_id: string | null;
  billing_type: BillingType | null;
  billing_quantity: number | null;
  billing_rate: number | null;
}

export type TripWithRefs = Trip & {
  profiles: { full_name: string } | null;
  vehicles: { registration_number: string } | null;
};

export interface TripLog {
  id: string;
  trip_id: string;
  driver_id: string | null;
  event: string;
  note: string | null;
  created_at: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave' | 'on_trip';

export interface Attendance {
  id: string;
  driver_id: string;
  work_date: string;
  status: AttendanceStatus;
  note: string | null;
  marked_by: string | null;
  created_at: string;
}

export type ExpenseCategory =
  | 'fuel'
  | 'toll'
  | 'loading'
  | 'unloading'
  | 'parking'
  | 'maintenance'
  | 'repairs'
  | 'salary'
  | 'advance'
  | 'insurance'
  | 'office'
  | 'food'
  | 'other';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expense_date: string;
  trip_id: string | null;
  vehicle_id: string | null;
  paid_by: string | null;
  receipt_url: string | null;
  created_by: string | null;
  created_at: string;
  approval: ApprovalStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  bill_path: string | null;
}

export type CollectionMethod = 'cash' | 'bank' | 'upi' | 'cheque' | 'other';

export interface FreightCollection {
  id: string;
  trip_id: string;
  amount: number;
  method: CollectionMethod;
  collected_on: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export type PaymentKind = 'salary' | 'advance' | 'bonus' | 'deduction';

export interface DriverPayment {
  id: string;
  driver_id: string;
  kind: PaymentKind;
  amount: number;
  paid_on: string;
  month_of: string;
  trip_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Bill {
  id: string;
  title: string;
  vendor: string | null;
  amount: number | null;
  bill_date: string;
  file_path: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string | null;
  target_role: 'admin' | 'driver' | null;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}

export interface Party {
  id: string;
  party_code: string;
  party_name: string;
  contact_person: string | null;
  mobile_number: string | null;
  email: string | null;
  billing_address: string | null;
  gstin: string | null;
  state: string | null;
  state_code: string | null;
  opening_balance: number;
  notes: string | null;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PartyBillingSettings {
  party_id: string;
  billing_type: BillingType;
  default_rate: number;
  updated_by: string;
  updated_at: string;
}

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
export type TaxMode = 'none' | 'gst';

export interface Invoice {
  id: string;
  invoice_number: number;
  party_id: string;
  invoice_date: string;
  due_date: string | null;
  status: InvoiceStatus;
  company_name: string;
  company_address: string | null;
  company_phone: string | null;
  company_email: string | null;
  company_gstin: string | null;
  company_state: string | null;
  company_state_code: string | null;
  party_name: string;
  party_address: string | null;
  party_gstin: string | null;
  party_state: string | null;
  party_state_code: string | null;
  tax_mode: TaxMode;
  cgst_rate: number;
  sgst_rate: number;
  igst_rate: number;
  subtotal: number;
  additional_charges: number;
  discount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  payment_terms: string | null;
  notes: string | null;
  created_by: string;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceLine {
  id: string;
  invoice_id: string;
  trip_id: string;
  trip_number: number;
  vehicle_number: string | null;
  driver_name: string | null;
  origin: string;
  destination: string;
  scheduled_date: string;
  billing_type: BillingType;
  quantity: number;
  rate: number;
  freight_amount: number;
  additional_charges: number;
  line_total: number;
}

export type CustomerPaymentMethod = 'cash' | 'bank' | 'upi' | 'cheque' | 'other';
export interface CustomerPayment {
  id: string;
  party_id: string;
  payment_date: string;
  amount: number;
  method: CustomerPaymentMethod;
  reference: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export interface PaymentAllocation {
  id: string;
  payment_id: string;
  invoice_id: string;
  amount: number;
  created_at: string;
}

export interface LedgerTransaction {
  id: string;
  party_id: string;
  transaction_date: string;
  transaction_type: 'opening_balance' | 'invoice' | 'payment' | 'adjustment';
  invoice_id: string | null;
  payment_id: string | null;
  description: string;
  debit: number;
  credit: number;
  created_at: string;
}

export interface CollectionReminder {
  id: string;
  party_id: string;
  invoice_id: string | null;
  reminder_date: string;
  note: string;
  next_follow_up: string | null;
  created_by: string;
  created_at: string;
}
