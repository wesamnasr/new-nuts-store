'use client';

import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Order,
  SupplierPaymentRecord,
  SupplyInvoice,
  TreasuryAccountId,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import type { TreasuryAccountBalance } from '@/lib/treasury';
import { useStore } from '@/context/StoreContext';
import { broadcastLiveSync, subscribeLiveSync } from '@/lib/live-sync';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import {
  buildEditTxPayload,
  buildSuppliersStatement,
  buildSupplyInvoicesSignature,
  buildVoucherPayload,
  fetchTreasuryAndCreditSnapshot,
  postTreasuryJson,
  resolveTreasuryMutationFeedback,
} from './treasury.api';

interface UseTreasuryWorkspaceParams {
  readOnly: boolean;
  supplyInvoices: SupplyInvoice[];
  onRefreshStore?: () => void;
}

export function useTreasuryWorkspace({
  readOnly,
  supplyInvoices,
  onRefreshStore,
}: UseTreasuryWorkspaceParams) {
  const [subTab, setSubTab] = useState<'treasury' | 'credit' | 'suppliers_ap'>('treasury');
  const [loading, setLoading] = useState(true);
  const [editingTx, setEditingTx] = useState<TreasuryTransaction | null>(null);
  const [editTxTitle, setEditTxTitle] = useState('');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxAccount, setEditTxAccount] = useState<TreasuryAccountId>('main_safe');
  const [editTxDirection, setEditTxDirection] = useState<'in' | 'out'>('in');
  const [editTxNotes, setEditTxNotes] = useState('');
  const [savingTxEdit, setSavingTxEdit] = useState(false);
  const [accountingLockDate, setAccountingLockDate] = useState<string | null>(null);
  const [lockDateInput, setLockDateInput] = useState<string>('');
  const [savingLockDate, setSavingLockDate] = useState(false);
  const [reversingTxId, setReversingTxId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [accounts, setAccounts] = useState<Record<TreasuryAccountId, TreasuryAccountBalance> | null>(
    null
  );
  const [totalLiquidity, setTotalLiquidity] = useState<number>(0);
  const [totalSupplierPayables, setTotalSupplierPayables] = useState<number>(0);
  const [transactions, setTransactions] = useState<TreasuryTransaction[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPaymentRecord[]>([]);
  const [txAccountFilter, setTxAccountFilter] = useState<TreasuryAccountId | 'all'>('all');

  const [voucherAccount, setVoucherAccount] = useState<TreasuryAccountId>('main_safe');
  const [voucherDirection, setVoucherDirection] = useState<'in' | 'out'>('in');
  const [voucherCategory, setVoucherCategory] =
    useState<TreasuryTransaction['category']>('owner_deposit');
  const [voucherAmount, setVoucherAmount] = useState<string>('');
  const [voucherTitle, setVoucherTitle] = useState<string>('');
  const [voucherNotes, setVoucherNotes] = useState<string>('');
  const [submittingVoucher, setSubmittingVoucher] = useState(false);

  const [fromAccount, setFromAccount] = useState<TreasuryAccountId>('main_safe');
  const [toAccount, setToAccount] = useState<TreasuryAccountId>('instapay_bank');
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  const [enableCreditSales, setEnableCreditSales] = useState<boolean>(false);
  const [creditSalesRequireApproval, setCreditSalesRequireApproval] = useState<boolean>(true);
  const [totalReceivables, setTotalReceivables] = useState<number>(0);
  const [creditCustomers, setCreditCustomers] = useState<VipMember[]>([]);
  const [creditOrders, setCreditOrders] = useState<Order[]>([]);
  const [togglingCreditLock, setTogglingCreditLock] = useState(false);

  const [custPhone, setCustPhone] = useState<string>('');
  const [custName, setCustName] = useState<string>('');
  const [custLimit, setCustLimit] = useState<string>('2000');
  const [custAllow, setCustAllow] = useState<boolean>(true);
  const [savingCustomerCredit, setSavingCustomerCredit] = useState(false);

  const [collectingCustomer, setCollectingCustomer] = useState<VipMember | null>(null);
  const [collectAmount, setCollectAmount] = useState<string>('');
  const [collectAccount, setCollectAccount] = useState<TreasuryAccountId>('main_safe');
  const [collectNotes, setCollectNotes] = useState<string>('');
  const [submittingCollect, setSubmittingCollect] = useState(false);

  const fetchAllFinancialData = useCallback(async () => {
    setLoading(true);
    try {
      const { trsData, crdData } = await fetchTreasuryAndCreditSnapshot();
      if (trsData) {
        setAccounts(trsData.accounts || null);
        setTotalLiquidity(trsData.totalLiquidity || 0);
        setTotalSupplierPayables(trsData.totalSupplierPayables || 0);
        setAccountingLockDate(trsData.accountingLockDate || null);
        setLockDateInput(trsData.accountingLockDate || '');
        setTransactions(Array.isArray(trsData.transactions) ? trsData.transactions : []);
        setSupplierPayments(Array.isArray(trsData.supplierPayments) ? trsData.supplierPayments : []);
      }
      if (crdData) {
        setEnableCreditSales(Boolean(crdData.enableCreditSales));
        setCreditSalesRequireApproval(crdData.creditSalesRequireApproval !== false);
        setTotalReceivables(crdData.totalReceivables || 0);
        setCreditCustomers(Array.isArray(crdData.customers) ? crdData.customers : []);
        setCreditOrders(Array.isArray(crdData.creditOrders) ? crdData.creditOrders : []);
      }
    } catch {
      // ignore transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  const supplySignature = useMemo(
    () => buildSupplyInvoicesSignature(supplyInvoices),
    [supplyInvoices]
  );

  const syncAfterMutation = useCallback(async () => {
    await fetchAllFinancialData();
    onRefreshStore?.();
    broadcastLiveSync('treasury');
  }, [fetchAllFinancialData, onRefreshStore]);

  useEffect(() => {
    void fetchAllFinancialData();
  }, [fetchAllFinancialData, supplySignature]);

  useEffect(() => subscribeLiveSync(() => void fetchAllFinancialData()), [fetchAllFinancialData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOutboxChanged = () => void fetchAllFinancialData();
    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    return () => window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
  }, [fetchAllFinancialData]);

  const openEditTxModal = (tx: TreasuryTransaction) => {
    setEditingTx(tx);
    setEditTxTitle(tx.title || '');
    setEditTxAmount(String(tx.amount || 0));
    setEditTxAccount(tx.accountId);
    setEditTxDirection(tx.direction);
    setEditTxNotes(tx.notes || '');
  };

  const handleSaveTxEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setSavingTxEdit(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson(
        '/api/admin/treasury',
        'PATCH',
        buildEditTxPayload({
          id: editingTx.id,
          title: editTxTitle,
          amount: editTxAmount,
          accountId: editTxAccount,
          direction: editTxDirection,
          notes: editTxNotes,
        })
      );
      if (!ok) {
        setFeedback({ type: 'error', message: data.error || 'تعذر تعديل الحركة المالية' });
      } else {
        setEditingTx(null);
        setFeedback({ type: 'success', message: data.message || 'تم تعديل حركة الخزينة بنجاح' });
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم أثناء تعديل الحركة' });
    } finally {
      setSavingTxEdit(false);
    }
  };

  const handleSaveAccountingLock = async (targetDate: string | null) => {
    if (readOnly) return;
    setSavingLockDate(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/treasury', 'POST', {
        action: 'set_accounting_lock_date',
        accountingLockDate: targetDate,
      });
      if (!ok) {
        setFeedback({ type: 'error', message: data.error || 'تعذر تحديث قفل الفترة المحاسبية' });
      } else {
        setAccountingLockDate(data.accountingLockDate || null);
        setLockDateInput(data.accountingLockDate || '');
        setFeedback({ type: 'success', message: data.message || 'تم تحديث قفل الفترة المحاسبية' });
        onRefreshStore?.();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم أثناء تحديث قفل الفترة' });
    } finally {
      setSavingLockDate(false);
    }
  };

  const handleReverseTx = async (tx: TreasuryTransaction) => {
    const reason =
      typeof window !== 'undefined'
        ? window.prompt(
            `إصدار قيد عكسي لتصحيح الحركة #${tx.txNumber} (${tx.amount} ج.م) دون حذفها من الدفتر المحاسبي.\nأدخل سبب القيد العكسي:`,
            'تصحيح قيد محاسبي'
          )
        : 'تصحيح قيد محاسبي';
    if (reason === null) return;
    setReversingTxId(tx.id);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/treasury', 'POST', {
        action: 'reverse_transaction',
        txId: tx.id,
        reason: reason.trim() || 'تصحيح قيد محاسبي',
      });
      if (!ok) {
        setFeedback({ type: 'error', message: data.error || 'تعذر إصدار القيد العكسي' });
      } else {
        setFeedback({ type: 'success', message: data.message || 'تم إصدار القيد العكسي بنجاح' });
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم أثناء إصدار القيد العكسي' });
    } finally {
      setReversingTxId(null);
    }
  };

  const filteredTransactions = useMemo(
    () =>
      txAccountFilter === 'all'
        ? transactions
        : transactions.filter((t) => t.accountId === txAccountFilter),
    [transactions, txAccountFilter]
  );

  const { storeData } = useStore();
  const suppliersStatement = useMemo(
    () => buildSuppliersStatement(supplyInvoices, storeData?.suppliers || []),
    [supplyInvoices, storeData?.suppliers]
  );

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setSubmittingVoucher(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson(
        '/api/admin/treasury',
        'POST',
        buildVoucherPayload({
          accountId: voucherAccount,
          direction: voucherDirection,
          category: voucherCategory,
          amount: voucherAmount,
          title: voucherTitle,
          notes: voucherNotes,
        })
      );
      setFeedback(
        resolveTreasuryMutationFeedback(
          ok,
          data,
          'تم تسجيل السند المالي وتحديث رصيد الخزينة بنجاح',
          'فشل حفظ السند المالي'
        )
      );
      if (ok) {
        setVoucherAmount('');
        setVoucherTitle('');
        setVoucherNotes('');
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم' });
    } finally {
      setSubmittingVoucher(false);
    }
  };

  const handleTransferFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setSubmittingTransfer(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/treasury', 'POST', {
        action: 'transfer',
        fromAccountId: fromAccount,
        toAccountId: toAccount,
        amount: Number(transferAmount),
        notes: transferNotes,
      });
      setFeedback(
        resolveTreasuryMutationFeedback(
          ok,
          data,
          'تم تنفيذ التحويل بين الحسابات وتوثيقه بسجل الرقابة بنجاح',
          'تعذر تنفيذ التحويل المالي'
        )
      );
      if (ok) {
        setTransferAmount('');
        setTransferNotes('');
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم' });
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleToggleMasterCredit = async (
    nextEnable: boolean,
    nextRequireApproval = creditSalesRequireApproval
  ) => {
    if (readOnly) return;
    setTogglingCreditLock(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/credit', 'PATCH', {
        action: 'toggle_master_credit',
        enableCreditSales: nextEnable,
        creditSalesRequireApproval: nextRequireApproval,
      });
      const resolvedEnable = data?.queuedOffline ? nextEnable : Boolean(data?.enableCreditSales);
      const resolvedApproval = data?.queuedOffline ? nextRequireApproval : Boolean(data?.creditSalesRequireApproval);
      if (ok) {
        setEnableCreditSales(resolvedEnable);
        setCreditSalesRequireApproval(resolvedApproval);
        onRefreshStore?.();
      }
      setFeedback(
        resolveTreasuryMutationFeedback(
          ok,
          data,
          resolvedEnable
            ? 'تم فتح وتفعيل البيع الآجل على الكاشير وفق السياسة المحددة'
            : 'تم قفل وإيقاف البيع الآجل بالكامل على جميع شاشات الكاشير',
          'تعذر تحديث إعداد البيع الآجل'
        )
      );
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم' });
    } finally {
      setTogglingCreditLock(false);
    }
  };

  const handleSaveCustomerCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setSavingCustomerCredit(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/credit', 'PATCH', {
        action: 'update_customer_credit',
        phone: custPhone,
        customerName: custName,
        creditLimit: Number(custLimit),
        allowCredit: custAllow,
      });
      setFeedback(
        resolveTreasuryMutationFeedback(
          ok,
          data,
          `تم تحديث اعتماد العميل (${data?.customer?.customerName || custPhone}) بنجاح`,
          'تعذر تحديث حد ائتمان العميل'
        )
      );
      if (ok) {
        setCustPhone('');
        setCustName('');
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم' });
    } finally {
      setSavingCustomerCredit(false);
    }
  };

  const handleCollectDebtSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !collectingCustomer) return;
    setSubmittingCollect(true);
    setFeedback(null);
    try {
      const { ok, data } = await postTreasuryJson('/api/admin/credit', 'POST', {
        phone: collectingCustomer.phone,
        amount: Number(collectAmount),
        accountId: collectAccount,
        notes: collectNotes,
      });
      setFeedback(
        resolveTreasuryMutationFeedback(
          ok,
          data,
          `تم تحصيل ${data?.paidAmount} ج.م من العميل وإيداعها في الخزينة (المتبقي: ${data?.remainingDebt} ج.م)`,
          'تعذر تحصيل الدفعة'
        )
      );
      if (ok) {
        setCollectingCustomer(null);
        setCollectAmount('');
        setCollectNotes('');
        await syncAfterMutation();
      }
    } catch {
      setFeedback({ type: 'error', message: 'خطأ في الاتصال بالخادم' });
    } finally {
      setSubmittingCollect(false);
    }
  };

  return {
    subTab, setSubTab, loading, editingTx, setEditingTx, editTxTitle, setEditTxTitle,
    editTxAmount, setEditTxAmount, editTxAccount, setEditTxAccount, editTxDirection,
    setEditTxDirection, editTxNotes, setEditTxNotes, savingTxEdit, accountingLockDate,
    lockDateInput, setLockDateInput, savingLockDate, reversingTxId, feedback, setFeedback,
    accounts, totalLiquidity, totalSupplierPayables, filteredTransactions, supplierPayments,
    suppliersStatement, txAccountFilter, setTxAccountFilter, voucherAccount, setVoucherAccount,
    voucherDirection, setVoucherDirection, voucherCategory, setVoucherCategory, voucherAmount,
    setVoucherAmount, voucherTitle, setVoucherTitle, voucherNotes, setVoucherNotes,
    submittingVoucher, fromAccount, setFromAccount, toAccount, setToAccount, transferAmount,
    setTransferAmount, transferNotes, setTransferNotes, submittingTransfer, enableCreditSales,
    creditSalesRequireApproval, totalReceivables, creditCustomers, creditOrders,
    togglingCreditLock, custPhone, setCustPhone, custName, setCustName, custLimit, setCustLimit,
    custAllow, setCustAllow, savingCustomerCredit, collectingCustomer, setCollectingCustomer,
    collectAmount, setCollectAmount, collectAccount, setCollectAccount, collectNotes,
    setCollectNotes, submittingCollect, fetchAllFinancialData, openEditTxModal, handleSaveTxEdit,
    handleSaveAccountingLock, handleReverseTx, handleCreateVoucher, handleTransferFunds,
    handleToggleMasterCredit, handleSaveCustomerCredit, handleCollectDebtSubmit,
  };
}
