import { redirect } from 'next/navigation';

export default function SupplierRedirectPage() {
  redirect('/admin?tab=supply_invoices');
}
