// Domain types mirroring the data model in AGENTS.md section 4.
// Money is always an integer number of rupiah; timestamps are ISO-8601 strings (UTC).

export type Role = 'owner' | 'cashier'
export type PaymentMethod = 'cash' | 'qris' | 'transfer'
export type TransactionStatus = 'paid' | 'void'
export type ExpenseSource = 'drawer' | 'owner'
export type ExpenseStatus = 'active' | 'void'
export type ReserveMovementType = 'deposit' | 'withdraw'
export type ReserveDepositSource = 'cash' | 'capital'
export type DiscountType = 'percent' | 'amount'
export type OrderStatus = 'open' | 'paid' | 'cancelled'
/**
 * How an expense category counts in the profit tiers (decision #24):
 * operating → operating profit; non_operating (loan installments, assets) → net profit;
 * drawing (owner/family withdrawals) never reduces profit, only free cash.
 */
export type ExpenseKind = 'operating' | 'non_operating' | 'drawing'

export interface Business {
  id: string
  name: string
  logoUrl: string | null
  address: string
  phone: string
  receiptFooter: string
  primaryColor: string
  receiptPrefix: string
  timezone: string
  /** Kas bebas when the business started using Kasiko; owner only (decision #19). */
  openingCash: number
  /** Modal laci: the change float put in the drawer every morning (decision #37). */
  drawerFloat: number
  /** Uang dingin: the reserve's opening balance, kept out of free cash; owner only. */
  openingReserve: number
  /** The owner lets the cashier change catalog prices online (decision #44). */
  cashierCanEditPrices: boolean
  isActive: boolean
}

export interface CatalogCategory {
  id: string
  businessId: string
  name: string
  sortOrder: number
  isActive: boolean
  /** Each service in this category is one vehicle; add-ons are not (decision #43). */
  countsVehicles: boolean
}

export interface CatalogItem {
  id: string
  businessId: string
  categoryId: string
  name: string
  price: number
  sortOrder: number
  isActive: boolean
}

export interface TransactionItem {
  id: string
  catalogItemId: string | null
  nameSnapshot: string
  priceSnapshot: number
  /**
   * Catalog price when the sale reached the server; differs from `priceSnapshot` when the
   * cashier edited the line on the receipt (decision #44). Null before migration 0900.
   */
  catalogPrice?: number | null
  qty: number
  lineTotal: number
}

/** One line of a corrected receipt (decision #44): what is printed, never income. */
export interface ReceiptCorrectionLine {
  name: string
  qty: number
  price: number
}

export interface ReceiptCorrection {
  items: ReceiptCorrectionLine[]
  plateNumber: string | null
}

export interface Transaction {
  id: string
  businessId: string
  receiptNo: string
  occurredAt: string
  plateNumber: string | null
  paymentMethod: PaymentMethod
  /** Σ line totals before the discount. */
  subtotal: number
  /** Discount preset snapshot (decision #35); all null when no discount. */
  discountId: string | null
  discountName: string | null
  discountType: DiscountType | null
  discountValue: number | null
  discountAmount: number
  /** subtotal − discountAmount */
  total: number
  cashReceived: number | null
  changeAmount: number | null
  status: TransactionStatus
  voidReason: string | null
  voidedAt: string | null
  deviceId: string
  /** Set by the server on arrival (decision #17); null while only in the device outbox. */
  receivedAt: string | null
  /** Device time of entry (decision #47); only on the device copy, the server keeps receivedAt. */
  enteredAt?: string | null
  /** What the printed receipt shows after a correction (decision #44); income unchanged. */
  receiptCorrection?: ReceiptCorrection | null
  receiptCorrectedAt?: string | null
  /** The open order this sale settles (decision #34). */
  orderId: string | null
  items: TransactionItem[]
}

/** Owner-defined discount preset the cashier may apply when active (decision #35). */
export interface Discount {
  id: string
  businessId: string
  name: string
  type: DiscountType
  value: number
  sortOrder: number
  isActive: boolean
}

export interface OrderLine {
  catalogItemId: string | null
  name: string
  price: number
  qty: number
}

/** A car checked in and not yet paid (decision #34). Operational only, never income. */
export interface Order {
  id: string
  businessId: string
  deviceId: string
  plateNumber: string | null
  items: OrderLine[]
  total: number
  status: OrderStatus
  openedAt: string
  deviceUpdatedAt: string
  transactionId: string | null
  cancelReason: string | null
  cancelledAt: string | null
}

export interface CashierAccount {
  username: string | null
  /** The sign-in email behind the username (`<username>@kasir.kasiko.invalid`). */
  email: string | null
  isActive: boolean
  /** A copy of the password is kept in the vault (decision #46). */
  hasStoredPassword: boolean
}

export interface ExpenseCategory {
  id: string
  businessId: string
  name: string
  sortOrder: number
  isActive: boolean
  kind: ExpenseKind
  /** Shown on the cashier screen, i.e. may be paid from the drawer (decision #26). */
  allowDrawer: boolean
  /** The catch-all "Lainnya": every expense needs a note of ≥ 3 letters (decision #36). */
  requiresNote: boolean
}

export interface Expense {
  id: string
  businessId: string
  categoryId: string
  amount: number
  note: string
  source: ExpenseSource
  occurredAt: string
  status: ExpenseStatus
  voidReason: string | null
  voidedAt: string | null
  /** Set by the server on arrival; null while only in the device outbox. */
  receivedAt: string | null
  /** Device time of entry (decision #47); only on the device copy. */
  enteredAt?: string | null
}

export interface ReserveMovement {
  id: string
  businessId: string
  type: ReserveMovementType
  amount: number
  /** Only set for deposits. */
  source: ReserveDepositSource | null
  /** Required for withdrawals. */
  reason: string | null
  occurredAt: string
}

/** Imported day from a spreadsheet: analysis only, never touches cash (decision #27). */
export interface HistoricalDay {
  businessId: string
  /** YYYY-MM-DD in the business timezone. */
  dayKey: string
  income: number
  expenses: { categoryId: string; amount: number }[]
  importedAt: string
}

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'qris', 'transfer']

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
}

export const EXPENSE_SOURCE_LABEL: Record<ExpenseSource, string> = {
  drawer: 'Laci kasir',
  owner: 'Owner',
}

export const EXPENSE_KINDS: readonly ExpenseKind[] = ['operating', 'non_operating', 'drawing']

export const EXPENSE_KIND_LABEL: Record<ExpenseKind, string> = {
  operating: 'Operasional',
  non_operating: 'Non-operasional',
  drawing: 'Prive',
}

export const EXPENSE_KIND_HINT: Record<ExpenseKind, string> = {
  operating: 'Biaya menjalankan usaha sehari-hari: bahan, gaji, listrik, sewa.',
  non_operating: 'Cicilan utang, pembelian aset, renovasi.',
  drawing: 'Uang diambil owner/keluarga.',
}

export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = {
  percent: 'Persen',
  amount: 'Nominal',
}
