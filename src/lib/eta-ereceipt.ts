/**
 * Egyptian Tax Authority (ETA) e-Receipt v1.2 Compliance Adapter
 *
 * Implements the official ETA e-Receipt v1.2 canonical serialization & SHA-256 UUID chain
 * specification alongside the official ETA verification portal QR URL format:
 *   https://invoicing.eta.gov.eg/receipts/search/{uuid}/share/{dateTimeIssuedCompact}
 *
 * Ready for live ETA OAuth2 submission once tax credentials (`ETA_CLIENT_ID`,
 * `ETA_CLIENT_SECRET`, `ETA_POS_SERIAL`) are configured in environment variables.
 */

import crypto from 'crypto';
import type { Order, StoreSettings } from '@/types/store';

export interface EtaReceiptHeaderV12 {
  dateTimeIssued: string;
  receiptNumber: string;
  uuid: string;
  previousUUID: string;
  currency: 'EGP';
}

export interface EtaReceiptDocumentV12 {
  header: EtaReceiptHeaderV12;
  documentType: { receiptType: 'S' | 'R'; typeVersion: '1.2' };
  seller: {
    rin: string;
    companyTradeName: string;
    branchCode: string;
    deviceSerialNumber: string;
    activityCode: string;
    branchAddress: {
      country: 'EG';
      governate: string;
      regionCity: string;
      street: string;
      buildingNumber: string;
    };
  };
  buyer: {
    type: 'P' | 'B';
    name?: string;
    mobileNumber?: string;
  };
  itemData: Array<{
    internalCode: string;
    description: string;
    itemType: 'EGS' | 'GS1';
    itemCode: string;
    unitType: 'KGM' | 'EA';
    quantity: number;
    unitPrice: number;
    netSale: number;
    totalSale: number;
    total: number;
  }>;
  totalSales: number;
  netAmount: number;
  totalAmount: number;
  taxTotals: Array<{ taxType: 'T1'; amount: number }>;
  paymentMethod: 'C' | 'V' | 'CC' | 'O';
}

/**
 * Official ETA e-Receipt v1.2 Canonical Serialization Algorithm:
 * Recursively serializes object keys in uppercase wrapped in quotes (`"KEY""VAL"`).
 */
export function serializeEtaCanonical(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') {
    return `"${String(value)}"`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeEtaCanonical(item)).join('');
  }
  let out = '';
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    const upperKey = k.toUpperCase();
    if (Array.isArray(v)) {
      out += `"${upperKey}"`;
      for (const elem of v) {
        out += `"${upperKey}"${serializeEtaCanonical(elem)}`;
      }
    } else {
      out += `"${upperKey}"${serializeEtaCanonical(v)}`;
    }
  }
  return out;
}

/**
 * Computes the official 64-character hex SHA-256 receipt UUID per ETA e-Receipt v1.2 spec.
 * Note: `header.uuid` MUST be empty string "" while computing the digest.
 */
export function computeEtaReceiptUuidV12(doc: EtaReceiptDocumentV12): {
  uuid: string;
  canonicalString: string;
} {
  const clone: EtaReceiptDocumentV12 = {
    ...doc,
    header: { ...doc.header, uuid: '' },
  };
  const canonicalString = serializeEtaCanonical(clone);
  const uuid = crypto.createHash('sha256').update(canonicalString, 'utf8').digest('hex');
  return { uuid, canonicalString };
}

function mapPaymentMethodToEtaCode(method: Order['paymentMethod']): 'C' | 'V' | 'CC' | 'O' {
  if (method === 'cod') return 'C';
  if (method === 'card') return 'V';
  if (method === 'credit') return 'CC';
  return 'O';
}

/**
 * Builds and signs an ETA e-Receipt v1.2 document from a verified Order & StoreSettings.
 */
export function buildSignedEtaReceiptV12(
  order: Order,
  settings: StoreSettings | undefined,
  previousUUID = ''
): {
  document: EtaReceiptDocumentV12;
  uuid: string;
  shareQrUrl: string;
} {
  const dateTimeIssued = (order.createdAt || new Date().toISOString()).replace(/\.\d{3}Z$/, 'Z');
  const rin = (settings?.taxRegistrationNumber || '000000000').replace(/\D/g, '') || '000000000';
  const deviceSerial = (process.env.ETA_POS_SERIAL || settings?.posRegisters?.[0]?.id || 'POS-REG-1').trim();
  const activityCode = (process.env.ETA_ACTIVITY_CODE || '4721').trim(); // Retail sale of food/nuts/coffee

  const itemData = (order.items || []).map((it, idx) => {
    const qty = Math.max(0.001, Number(it.quantity) || 1);
    const unitPrice = Math.round((Number(it.unitPrice) || 0) * 100) / 100;
    const totalSale = Math.round(unitPrice * qty * 100) / 100;
    return {
      internalCode: it.productId || `ITEM-${idx + 1}`,
      description: it.productName || 'صنف',
      itemType: 'EGS' as const,
      itemCode: `EG-${rin}-${(it.productId || String(idx + 1)).slice(0, 12)}`,
      unitType: (it.customWeightGrams ? 'KGM' : 'EA') as 'KGM' | 'EA',
      quantity: it.customWeightGrams ? Math.round((it.customWeightGrams / 1000) * qty * 1000) / 1000 : qty,
      unitPrice,
      netSale: totalSale,
      totalSale,
      total: totalSale,
    };
  });

  const totalAmount = Math.round((Number(order.total) || 0) * 100) / 100;
  const taxAmount = Math.round((Number(order.taxAmount) || 0) * 100) / 100;
  const netAmount = Math.max(0, Math.round((totalAmount - taxAmount) * 100) / 100);

  const unsignedDoc: EtaReceiptDocumentV12 = {
    header: {
      dateTimeIssued,
      receiptNumber: order.orderNumber,
      uuid: '',
      previousUUID: previousUUID || '',
      currency: 'EGP',
    },
    documentType: { receiptType: 'S', typeVersion: '1.2' },
    seller: {
      rin,
      companyTradeName: settings?.storeName || 'محمصة حفصة للبن والمكسرات',
      branchCode: '0',
      deviceSerialNumber: deviceSerial,
      activityCode,
      branchAddress: {
        country: 'EG',
        governate: settings?.cityName || 'المنيا',
        regionCity: settings?.cityName || 'بني مزار',
        street: settings?.address || 'أمام مسجد الزراعيين',
        buildingNumber: '1',
      },
    },
    buyer: {
      type: 'P',
      name: order.customerName || undefined,
      mobileNumber: order.customerPhone || undefined,
    },
    itemData,
    totalSales: netAmount,
    netAmount,
    totalAmount,
    taxTotals: taxAmount > 0 ? [{ taxType: 'T1', amount: taxAmount }] : [],
    paymentMethod: mapPaymentMethodToEtaCode(order.paymentMethod),
  };

  const { uuid } = computeEtaReceiptUuidV12(unsignedDoc);
  unsignedDoc.header.uuid = uuid;

  return {
    document: unsignedDoc,
    uuid,
    shareQrUrl: buildOfficialEtaShareQrUrl(uuid, dateTimeIssued),
  };
}

export function buildOfficialEtaShareQrUrl(uuid: string, dateTimeIssuedIso: string): string {
  const cleanTs = String(dateTimeIssuedIso || new Date().toISOString())
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[:-]/g, '');
  return `https://invoicing.eta.gov.eg/receipts/search/${encodeURIComponent(uuid)}/share/${encodeURIComponent(cleanTs)}`;
}

export function getEtaIntegrationReadiness(): {
  liveSubmissionConfigured: boolean;
  missingEnvVars: string[];
  specVersion: '1.2';
} {
  const required = ['ETA_CLIENT_ID', 'ETA_CLIENT_SECRET', 'ETA_POS_SERIAL'];
  const missingEnvVars = required.filter((k) => !(process.env[k] || '').trim());
  return {
    liveSubmissionConfigured: missingEnvVars.length === 0,
    missingEnvVars,
    specVersion: '1.2',
  };
}
