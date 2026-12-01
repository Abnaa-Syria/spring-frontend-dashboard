import type { ActivityKind, DevicePaymentType, ServiceKind, ServicePriority, ServiceStatus } from '../../lib/labels';

export interface Address {
  id: number;
  label: string | null;
  governorate: string;
  city: string;
  area: string | null;
  street: string | null;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  details: string | null;
  latitude: string | null;
  longitude: string | null;
  isDefault: boolean;
}

export interface CustomerRow {
  id: number;
  name: string;
  phone: string;
  altPhone: string | null;
  legacyCustomerId: string | null;
  userId: number | null;
  isBlacklisted: boolean;
  createdAt: string;
  addresses: { governorate: string; city: string; area: string | null }[];
  devices: { legacyDeviceId: string | null; line: string | null; isExternal: boolean; contractedAt: string | null; installedAt: string | null }[];
  _count: { devices: number; serviceRequests: number; orders: number };
}

/** When the customer started dealing with the company: the first contract (legacy customers were created by the import). */
export function customerSince(c: { createdAt: string; devices: { contractedAt: string | null; installedAt: string | null }[] }) {
  const dates = c.devices.map((d) => d.contractedAt ?? d.installedAt).filter((d): d is string => !!d).sort();
  return dates[0] && dates[0] < c.createdAt ? dates[0] : c.createdAt;
}

export interface CustomerDetail {
  id: number;
  name: string;
  phone: string;
  altPhone: string | null;
  legacyCustomerId: string | null;
  nationalIdLast4: string | null;
  loyaltyPoints: number;
  userId: number | null;
  createdAt: string;
  notes: string | null;
  isBlacklisted: boolean;
  blacklistReason: string | null;
  /** The customer's login on the app (null until they sign up with their mobile). */
  appAccount: { isActive: boolean; phone: string | null; lastLoginAt: string | null; createdAt: string; activeSessions: number } | null;
  addresses: Address[];
  devices: {
    id: number;
    modelName: string;
    serialNumber: string | null;
    installedAt: string | null;
    nextMaintenanceAt: string | null;
    status: 'ACTIVE' | 'INACTIVE' | 'REPLACED';
    addressId: number | null;
    product: { id: number; nameAr: string; sku: string } | null;
    cartridges: { id: number; stage: number; installedAt: string; nextDueAt: string | null; product: { nameAr: string } | null }[];
    /** Card fields (from the legacy register or entered in the office). */
    legacyDeviceId: string | null;
    line: string | null;
    contractNumber: string | null;
    legacyCode: string | null;
    isExternal: boolean;
    contractedAt: string | null;
    price: string | null;
    paymentType: DevicePaymentType | null;
    paymentTerms: string | null;
    salesRep: string | null;
    offer: string | null;
    freeChangesUntil: string | null;
    notes: string | null;
    installmentPlan: InstallmentPlan | null;
    maintenance: { id: number; performedAt: string; tdsIn: number | null; tdsOut: number | null }[];
    _count: { activities: number };
  }[];
  orders: { id: number; number: string; status: string; total: string; createdAt: string }[];
  invoices: {
    id: number; number: string; status: 'ISSUED' | 'VOID'; total: string; issuedAt: string;
    serviceRequestId: number | null; orderId: number | null;
  }[];
  serviceRequests: {
    id: number;
    number: string;
    kind: ServiceKind;
    status: ServiceStatus;
    priority: ServicePriority;
    scheduledAt: string | null;
    createdAt: string;
    technician: { id: number; user: { name: string } } | null;
  }[];
}

export interface InstallmentPlan {
  id: number;
  total: string;
  downPayment: string;
  installmentCount: number;
  installmentAmount: string;
  startsAt: string;
  installments: { id: number; seq: number; dueAt: string; amount: string; paidAmount: string; paidAt: string | null; note: string | null }[];
}

export interface Activity {
  id: number;
  deviceId: number | null;
  occurredAt: string;
  kind: ActivityKind;
  text: string;
  amount: string | null;
  staffName: string | null;
  isLegacy: boolean;
  createdBy: { name: string } | null;
}

export type CustomerDevice = CustomerDetail['devices'][number];
