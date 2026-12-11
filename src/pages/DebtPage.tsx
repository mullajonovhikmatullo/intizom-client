import { useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Plus, ArrowUpRight, ArrowDownLeft, Scale, HandCoins, Handshake, Landmark, AlarmClock } from "lucide-react";
import { Debt, DebtDirection, DebtPayment, Loan, LoanInstallment } from "@/lib/types";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { ListSentinel } from "@/components/ListSentinel";
import { DebtCard } from "@/components/debts/DebtCard";
import { DebtDialog } from "@/components/debts/DebtDialog";
import { LoanCard } from "@/components/loans/LoanCard";
import { LoanDialog } from "@/components/loans/LoanDialog";
import { EmptyState } from "@/components/EmptyState";
import { ListLoading } from "@/components/DataLoading";
import { SkeletonMask } from "@/components/SkeletonMask";
import { recallLayout, rememberLayout } from "@/lib/layout-cache";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { ApiError, isSessionExpiredError } from "@/lib/api";
import { subscribeCreateItem } from "@/lib/ui-events";
import {
  addDebtPayment as addDebtPaymentApi,
  createDebt,
  deleteDebt as deleteDebtApi,
  DebtSummary,
  fetchDebtPage,
  fetchDebtSummary,
  setDebtPaid,
  updateDebt,
} from "@/lib/debts";
import {
  createLoan,
  deleteLoan as deleteLoanApi,
  fetchLoans,
  setLoanInstallmentPaid,
  updateLoan,
} from "@/lib/loans";

type Section = "debts" | "loans";

function showDebtFlowError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;

  if (error instanceof ApiError) {
    if (error.code === "PAST_DATE_NOT_ALLOWED") {
      toast.error("O'tgan sana muddat sifatida kiritilmaydi");
      return;
    }

    if (error.code === "DEBT_AMOUNT_TOO_SMALL") {
      toast.error("Qarz summasi to'langan miqdordan kichik bo'lmasligi kerak");
      return;
    }

    if (error.code === "PAYMENT_TOO_LARGE") {
      toast.error("To'lov qoldiq qarzdan oshib ketmasligi kerak");
      return;
    }

    if (error.code === "VALIDATION_ERROR") {
      toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
      return;
    }
  }

  toast.error(fallback);
}

/** Server-computed amounts still owed, keyed by currency (zero sums left out). */
function toCurrencyMap(rows: DebtSummary["borrowed"]["remaining"] | undefined): Map<string, number> {
  const map = new Map<string, number>();
  rows?.forEach((row) => {
    if (row.amount > 0) map.set(row.currency, row.amount);
  });
  return map;
}

/** The server's order for debts: newest first. */
function compareDebts(a: Debt, b: Debt) {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

const fetchBorrowedUnpaid = (offset: number, limit: number) => fetchDebtPage("borrowed", false, offset, limit);
const fetchBorrowedPaid = (offset: number, limit: number) => fetchDebtPage("borrowed", true, offset, limit);
const fetchLentUnpaid = (offset: number, limit: number) => fetchDebtPage("lent", false, offset, limit);
const fetchLentPaid = (offset: number, limit: number) => fetchDebtPage("lent", true, offset, limit);
const onDebtLoadError = (error: unknown) => showDebtFlowError(error, "Qarzlarni yuklab bo'lmadi");

function sumLoansByCurrency(loans: Loan[]): Map<string, number> {
  const map = new Map<string, number>();
  loans.forEach((l) => {
    const remaining = l.installments.filter((i) => !i.paid).length * l.monthlyPayment;
    if (remaining > 0) map.set(l.currency, (map.get(l.currency) ?? 0) + remaining);
  });
  return map;
}

function formatCurrencyMap(map: Map<string, number>, sign = ""): string {
  if (map.size === 0) return sign + "0";
  return Array.from(map.entries())
    .map(([cur, val]) => {
      const isUsd = cur === "$";
      return isUsd
        ? `${sign}$${val.toFixed(2)}`
        : `${sign}${Math.round(val).toLocaleString()}${cur}`;
    })
    .join(" • ");
}

/** While the skeleton shows, the sentinel only holds its place and loads nothing. */
const noSentinel = () => {};

interface DebtLayout {
  summary: DebtSummary;
  borrowed: Debt[];
  lent: Debt[];
}

/** Rows kept for the next visit's loading state: one page, enough to fill a screen. */
const LAYOUT_CACHE_ROWS = 20;
const placeholderDebt = (id: string, person: string, amount: number): Debt => ({
  id, person, amount, direction: "borrowed", currency: " so'm", isPaid: false, createdAt: "2026-01-01T00:00:00.000Z",
});
const PLACEHOLDER_DEBTS: DebtLayout = {
  summary: {
    total: 3,
    borrowed: { unpaidCount: 3, paidCount: 0, remaining: [{ currency: " so'm", amount: 1500000 }] },
    lent: { unpaidCount: 0, paidCount: 0, remaining: [] },
  },
  borrowed: [
    placeholderDebt("placeholder-1", "Aziz", 500000),
    placeholderDebt("placeholder-2", "Dilshod", 300000),
    placeholderDebt("placeholder-3", "Sardor", 700000),
  ],
  lent: [],
};

/** First-visit stand-in for the loans section: one running loan. */
function placeholderLoans(): Loan[] {
  const installments: LoanInstallment[] = Array.from({ length: 12 }, (_, i) => ({
    id: `placeholder-${i}`,
    index: i + 1,
    dueDate: `2026-${String(i + 1).padStart(2, "0")}-15`,
    paid: i < 3,
  }));
  return [{
    id: "placeholder", title: "Kredit", totalMonths: 12, monthlyPayment: 1000000, paymentDay: 15,
    currency: " so'm", startDate: "2026-01-15", installments, createdAt: "2026-01-01T00:00:00.000Z",
  }];
}

export default function DebtPage() {
  const [section, setSection] = useState<Section>("debts");
  // Hidden parts are drawn the first time they are opened, then kept, so the
  // page's first render holds only what is on screen.
  const [loansSeen, setLoansSeen] = useState(false);
  const [lentSeen, setLentSeen] = useState(false);
  useEffect(() => {
    if (section === "loans") setLoansSeen(true);
  }, [section]);

  // === Debts state ===
  // Four server-paginated lists (open and paid, per direction) that load more on
  // scroll. Paid ones load only once their section is opened. Totals, counts and
  // badges come from the server summary, since the lists hold only what was scrolled.
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [activeTab, setActiveTab] = useState<"borrowed" | "lent">("borrowed");
  const [initialDirection, setInitialDirection] = useState<"borrowed" | "lent">("borrowed");
  const [paidOpen, setPaidOpen] = useState<Record<DebtDirection, boolean>>({ borrowed: false, lent: false });

  const lists = {
    borrowed: {
      unpaid: useInfiniteList({ fetchPage: fetchBorrowedUnpaid, compare: compareDebts, onError: onDebtLoadError }),
      paid: useInfiniteList({ fetchPage: fetchBorrowedPaid, compare: compareDebts, onError: onDebtLoadError, enabled: paidOpen.borrowed }),
    },
    lent: {
      unpaid: useInfiniteList({ fetchPage: fetchLentUnpaid, compare: compareDebts, onError: onDebtLoadError }),
      paid: useInfiniteList({ fetchPage: fetchLentPaid, compare: compareDebts, onError: onDebtLoadError, enabled: paidOpen.lent }),
    },
  };
  const listFor = (debt: Debt) => lists[debt.direction][debt.isPaid ? "paid" : "unpaid"];
  const allLists = [lists.borrowed.unpaid, lists.borrowed.paid, lists.lent.unpaid, lists.lent.paid];
  const loadingDebts = !summary || lists.borrowed.unpaid.loading || lists.lent.unpaid.loading;

  const refreshSummary = async () => {
    try {
      setSummary(await fetchDebtSummary());
    } catch (error) {
      showDebtFlowError(error, "Qarzlarni yuklab bo'lmadi");
    }
  };

  useEffect(() => {
    void refreshSummary();
  }, []);

  /** Puts a debt the server just returned into the one list it now belongs to. */
  const place = (debt: Debt) => {
    allLists.forEach((list) => list.remove(debt.id));
    listFor(debt).insert(debt);
  };

  // While loading, each section draws what it showed last time under a skeleton
  // mask, so the loading state already has the loaded layout. First visit: placeholders.
  const [cachedDebts] = useState(() => recallLayout<DebtLayout>("debts") ?? PLACEHOLDER_DEBTS);
  useEffect(() => {
    if (loadingDebts) return;
    rememberLayout<DebtLayout>("debts", {
      summary,
      borrowed: lists.borrowed.unpaid.items.slice(0, LAYOUT_CACHE_ROWS),
      lent: lists.lent.unpaid.items.slice(0, LAYOUT_CACHE_ROWS),
    });
  }, [loadingDebts, summary, lists.borrowed.unpaid.items, lists.lent.unpaid.items]);
  const debtView = loadingDebts
    ? cachedDebts
    : { summary, borrowed: lists.borrowed.unpaid.items, lent: lists.lent.unpaid.items };

  const borrowedTotals = useMemo(() => toCurrencyMap(debtView.summary.borrowed.remaining), [debtView.summary]);
  const lentTotals = useMemo(() => toCurrencyMap(debtView.summary.lent.remaining), [debtView.summary]);

  const openNew = (direction: "borrowed" | "lent") => {
    setEditing(null);
    setInitialDirection(direction);
    setOpen(true);
  };

  const save = async (data: Omit<Debt, "id" | "createdAt" | "isPaid" | "payments"> & { id?: string }) => {
    if (data.id) {
      try {
        // An edit can change the direction, so the debt may move to the other tab.
        place(await updateDebt(data.id, data));
        void refreshSummary();
        toast.success("Qarz yangilandi");
      } catch (error) {
        showDebtFlowError(error, "Qarzni yangilab bo'lmadi");
        throw error;
      }
      return;
    }

    try {
      place(await createDebt(data));
      void refreshSummary();
      toast.success("Qarz qo'shildi");
    } catch (error) {
      showDebtFlowError(error, "Qarzni qo'shib bo'lmadi");
      throw error;
    }
  };

  const remove = async (debt: Debt) => {
    const list = listFor(debt);
    const saved = list.snapshot();
    list.remove(debt.id);
    try {
      await deleteDebtApi(debt.id);
      void refreshSummary();
      toast.success("Qarz o'chirildi");
    } catch (error) {
      list.restore(saved);
      showDebtFlowError(error, "Qarzni o'chirib bo'lmadi");
    }
  };

  /** Moves the debt between the open and paid lists at once; undoes it on failure. */
  const togglePaid = async (debt: Debt) => {
    const nextPaid = !debt.isPaid;
    const from = listFor(debt);
    const to = lists[debt.direction][nextPaid ? "paid" : "unpaid"];
    const savedFrom = from.snapshot();
    const savedTo = to.snapshot();
    from.remove(debt.id);
    to.insert({ ...debt, isPaid: nextPaid });
    try {
      to.update(await setDebtPaid(debt.id, nextPaid));
      void refreshSummary();
    } catch (error) {
      from.restore(savedFrom);
      to.restore(savedTo);
      showDebtFlowError(error, "Qarz holatini saqlab bo'lmadi");
    }
  };

  const addPayment = async (id: string, payment: Omit<DebtPayment, "id">) => {
    try {
      const result = await addDebtPaymentApi(id, payment);
      // A payment that settles the debt marks it paid, which moves it to that list.
      place(result.debt);
      void refreshSummary();
      toast.success("To'lov qo'shildi");
    } catch (error) {
      showDebtFlowError(error, "To'lovni qo'shib bo'lmadi");
      throw error;
    }
  };

  // === Loans state ===
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(true);
  const [loanOpen, setLoanOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [cachedLoans] = useState(() => recallLayout<Loan[]>("loans") ?? placeholderLoans());
  useEffect(() => {
    if (!loadingLoans) rememberLayout("loans", loans.slice(0, LAYOUT_CACHE_ROWS));
  }, [loadingLoans, loans]);
  const shownLoans = loadingLoans ? cachedLoans : loans;
  const loansTotals = useMemo(() => sumLoansByCurrency(shownLoans), [shownLoans]);

  useEffect(() => {
    let alive = true;

    const loadLoans = async () => {
      try {
        const remoteLoans = await fetchLoans();
        if (alive) setLoans(remoteLoans);
      } catch (error) {
        if (alive) showDebtFlowError(error, "Kreditlarni yuklab bo'lmadi");
      } finally {
        if (alive) setLoadingLoans(false);
      }
    };

    void loadLoans();

    return () => {
      alive = false;
    };
  }, []);

  const dueSoonCount = useMemo(() => {
    let c = 0;
    shownLoans.forEach((l) => {
      const next = l.installments.find((i) => !i.paid);
      if (!next) return;
      const dl = differenceInCalendarDays(parseISO(next.dueDate), new Date());
      if (dl <= 1) c++;
    });
    return c;
  }, [shownLoans]);

  const saveLoan = async (data: Omit<Loan, "id" | "createdAt" | "installments"> & { id?: string }) => {
    if (data.id) {
      try {
        const updated = await updateLoan(data.id, data);
        setLoans((arr) => arr.map((l) => (l.id === updated.id ? updated : l)));
        toast.success("Kredit yangilandi");
      } catch (error) {
        showDebtFlowError(error, "Kreditni yangilab bo'lmadi");
        throw error;
      }
      return;
    }

    try {
      const created = await createLoan(data);
      setLoans((arr) => [created, ...arr]);
      toast.success("Kredit qo'shildi");
    } catch (error) {
      showDebtFlowError(error, "Kreditni qo'shib bo'lmadi");
      throw error;
    }
  };

  const removeLoan = async (id: string) => {
    const previousLoans = loans;
    setLoans((arr) => arr.filter((l) => l.id !== id));
    try {
      await deleteLoanApi(id);
      toast.success("Kredit o'chirildi");
    } catch (error) {
      setLoans(previousLoans);
      showDebtFlowError(error, "Kreditni o'chirib bo'lmadi");
    }
  };

  const toggleInstallment = async (loanId: string, instId: string) => {
    const loan = loans.find((l) => l.id === loanId);
    const installment = loan?.installments.find((i) => i.id === instId);
    if (!loan || !installment) return;
    const nextPaid = !installment.paid;
    const paidDate = nextPaid ? new Date().toISOString().slice(0, 10) : undefined;
    const previousLoans = loans;
    setLoans((arr) => arr.map((l) => {
      if (l.id !== loanId) return l;
      return {
        ...l,
        installments: l.installments.map((i) =>
          i.id === instId ? { ...i, paid: nextPaid, paidDate } : i
        ),
      };
    }));
    try {
      const updatedInstallment = await setLoanInstallmentPaid(loanId, instId, nextPaid, paidDate);
      setLoans((arr) => arr.map((l) => {
        if (l.id !== loanId) return l;
        return {
          ...l,
          installments: l.installments.map((i) => (i.id === instId ? updatedInstallment : i)),
        };
      }));
    } catch (error) {
      setLoans(previousLoans);
      showDebtFlowError(error, "Kredit to'lov holatini saqlab bo'lmadi");
    }
  };

  const activeLoans = shownLoans.filter((l) => l.installments.some((i) => !i.paid));
  const finishedLoans = shownLoans.filter((l) => l.installments.every((i) => i.paid));

  useEffect(
    () =>
      subscribeCreateItem(() => {
        if (section === "debts") {
          setEditing(null);
          setInitialDirection(activeTab);
          setOpen(true);
          return;
        }

        setEditingLoan(null);
        setLoanOpen(true);
      }),
    [activeTab, section]
  );

  return (
    <>
      <AppHeader title="Qarzlar" />

      <div className="space-y-4 px-4 pt-4">
        {/* Top-level segmented switch (Section) */}
        <div className="relative grid grid-cols-2 rounded-2xl bg-muted p-1 text-sm font-semibold shadow-inset dark:bg-background">
          <span
            className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-background shadow-tab transition-transform duration-300 dark:bg-muted"
            style={{ transform: section === "loans" ? "translateX(100%)" : "translateX(0)" }}
            aria-hidden
          />
          <button
            onClick={() => setSection("debts")}
            className={cn(
              "relative z-10 flex items-center justify-center gap-1.5 rounded-xl py-2 transition-colors",
              section === "debts" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <HandCoins className="h-4 w-4" />
            Qarzlar
          </button>
          <button
            onClick={() => setSection("loans")}
            className={cn(
              "relative z-10 flex items-center justify-center gap-1.5 rounded-xl py-2 transition-colors",
              section === "loans" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Landmark className="h-4 w-4" />
            Kreditlar
            {!loadingLoans && dueSoonCount > 0 && (
              <span className="ml-0.5 inline-flex items-center gap-0.5 rounded-full bg-warning/20 px-1.5 py-1 text-[10px] leading-none text-warning-foreground">
                <AlarmClock className="h-2.5 w-2.5" /> {dueSoonCount}
              </span>
            )}
          </button>
        </div>

        {/* === DEBTS SECTION === */}
        {/* Both sections stay mounted and are only hidden, so switching never
            blanks the content or replays mount animations. */}
        <div className="space-y-4" hidden={section !== "debts"}>
          <SkeletonMask active={loadingDebts} className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SummaryCard label="Mening qarzim" text={formatCurrencyMap(borrowedTotals)} icon={ArrowUpRight} colorClass="text-destructive" bgClass="bg-destructive/10" />
            <SummaryCard label="Menga qaytariladi" text={formatCurrencyMap(lentTotals)} icon={ArrowDownLeft} colorClass="text-success" bgClass="bg-success/10" />
            <NetCard borrowedTotals={borrowedTotals} lentTotals={lentTotals} />
          </div>

          {debtView.summary.total === 0 ? (
            <EmptyState
              icon={Handshake}
              title="Qarzlar yo'q"
              description="Kimdan qarz olganingizni yoki kimga qarz berganingizni kiriting."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => openNew("borrowed")} variant="outline" className="rounded-xl">
                    <Plus className="mr-1 h-4 w-4" /> Men oldim
                  </Button>
                  <Button onClick={() => openNew("lent")} className="rounded-xl">
                    <Plus className="mr-1 h-4 w-4" /> Men berdim
                  </Button>
                </div>
              }
            />
          ) : (
            <Tabs
              value={activeTab}
              onValueChange={(v) => {
                setActiveTab(v as "borrowed" | "lent");
                if (v === "lent") setLentSeen(true);
              }}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-2 rounded-xl">
                <TabsTrigger value="borrowed" className="rounded-lg">
                  <ArrowUpRight className="mr-1.5 h-4 w-4 shrink-0" />
                  Men oldim
                  {debtView.summary.borrowed.unpaidCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-destructive/20 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                      {debtView.summary.borrowed.unpaidCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="lent" className="rounded-lg">
                  <ArrowDownLeft className="mr-1.5 h-4 w-4 shrink-0" />
                  Men berdim
                  {debtView.summary.lent.unpaidCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-success/20 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                      {debtView.summary.lent.unpaidCount}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>

              {(["borrowed", "lent"] as const).map((dir) => {
                const { unpaid, paid } = lists[dir];
                const { unpaidCount, paidCount } = debtView.summary[dir];
                const unpaidItems = debtView[dir];
                // Paid debts wait until the open list is fully scrolled; while loading,
                // judge that from the remembered rows, as the lists hold nothing yet.
                const moreUnpaid = loadingDebts ? unpaidItems.length < unpaidCount : unpaid.hasMore;
                const emptyMsg = dir === "borrowed" ? "Hozircha qarz olganlar yo'q." : "Hozircha qarz berganlar yo'q.";
                const card = (d: Debt) => (
                  <DebtCard key={d.id} debt={d}
                    onEdit={() => { setEditing(d); setOpen(true); }}
                    onDelete={() => remove(d)}
                    onTogglePaid={() => togglePaid(d)}
                    onAddPayment={(p) => addPayment(d.id, p)} />
                );
                return (
                  <TabsContent key={dir} value={dir} forceMount className="mt-3 space-y-2 data-[state=inactive]:hidden">
                    {(dir === "borrowed" || lentSeen || activeTab === "lent") && (<>
                    {unpaidCount === 0 && paidCount === 0 ? (
                      <p className="rounded-xl border border-dashed border-border bg-card/50 p-4 text-center text-sm text-muted-foreground">{emptyMsg}</p>
                    ) : (
                      <>
                        {unpaidItems.map(card)}
                        <ListSentinel sentinelRef={loadingDebts ? noSentinel : unpaid.sentinelRef} hasMore={moreUnpaid} loadingMore={unpaid.loadingMore} />
                        {/* Paid debts wait behind the toggle until the open list is fully scrolled. */}
                        {paidCount > 0 && !moreUnpaid && (
                          <details
                            className="group"
                            open={paidOpen[dir]}
                            onToggle={(e) => {
                              const isOpen = e.currentTarget.open;
                              setPaidOpen((prev) => (prev[dir] === isOpen ? prev : { ...prev, [dir]: isOpen }));
                            }}
                          >
                            <summary className="cursor-pointer list-none py-1 text-xs text-muted-foreground hover:text-foreground">
                              <span className="group-open:hidden">▶ To'langanlarni ko'rish ({paidCount})</span>
                              <span className="hidden group-open:inline">▼ Yashirish</span>
                            </summary>
                            <div className="mt-2 space-y-2">
                              {paid.loading ? <ListLoading items={Math.min(paidCount, 3)} /> : paid.items.map(card)}
                              {paidOpen[dir] && (
                                <ListSentinel sentinelRef={paid.sentinelRef} hasMore={paid.hasMore} loadingMore={paid.loadingMore} />
                              )}
                            </div>
                          </details>
                        )}
                      </>
                    )}
                    </>)}
                  </TabsContent>
                );
              })}
            </Tabs>
          )}
          </SkeletonMask>
        </div>

        {/* === LOANS SECTION === */}
        <div className="space-y-4" hidden={section !== "loans"}>
          {(loansSeen || section === "loans") && (<>
          <SkeletonMask active={loadingLoans} className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <SummaryCard
              label="Qolgan kredit qarzi"
              text={formatCurrencyMap(loansTotals)}
              icon={Landmark}
              colorClass="text-primary"
              bgClass="bg-primary/10"
            />
            <SummaryCard
              label="Yaqin to'lovlar (1 kun ichida)"
              text={dueSoonCount === 0 ? "Yo'q" : `${dueSoonCount} ta`}
              icon={AlarmClock}
              colorClass={dueSoonCount > 0 ? "text-warning-foreground" : "text-muted-foreground"}
              bgClass={dueSoonCount > 0 ? "bg-warning/20" : "bg-muted"}
            />
          </div>

          {shownLoans.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="Kreditlar yo'q"
              description="Bank yoki muassasaga oylik bo'lib to'laydigan kreditingizni qo'shing."
              action={
                <Button onClick={() => { setEditingLoan(null); setLoanOpen(true); }} className="rounded-xl">
                  <Plus className="mr-1 h-4 w-4" /> Kredit qo'shish
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {activeLoans.map((l) => (
                <LoanCard key={l.id} loan={l}
                  onEdit={() => { setEditingLoan(l); setLoanOpen(true); }}
                  onDelete={() => removeLoan(l.id)}
                  onTogglePaid={(instId) => toggleInstallment(l.id, instId)} />
              ))}
              {finishedLoans.length > 0 && (
                <details className="group">
                  <summary className="cursor-pointer list-none py-1 text-xs text-muted-foreground hover:text-foreground">
                    <span className="group-open:hidden">▶ Yopilgan kreditlar ({finishedLoans.length})</span>
                    <span className="hidden group-open:inline">▼ Yashirish</span>
                  </summary>
                  <div className="mt-2 space-y-2">
                    {finishedLoans.map((l) => (
                      <LoanCard key={l.id} loan={l}
                        onEdit={() => { setEditingLoan(l); setLoanOpen(true); }}
                        onDelete={() => removeLoan(l.id)}
                        onTogglePaid={(instId) => toggleInstallment(l.id, instId)} />
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
          </SkeletonMask>
          </>)}
        </div>
      </div>

      <DebtDialog open={open} onOpenChange={setOpen} debt={editing} initialDirection={initialDirection} onSave={save} />
      <LoanDialog open={loanOpen} onOpenChange={setLoanOpen} loan={editingLoan} onSave={saveLoan} />
    </>
  );
}

interface SummaryCardProps {
  label: string;
  text: string;
  icon: React.ElementType;
  colorClass: string;
  bgClass: string;
}

function SummaryCard({ label, text, icon: Icon, colorClass, bgClass }: SummaryCardProps) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
      <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", bgClass, colorClass)}>
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-sm font-bold tabular-nums leading-tight", colorClass)} title={text}>
          {text}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

function NetCard({ borrowedTotals, lentTotals }: { borrowedTotals: Map<string, number>; lentTotals: Map<string, number> }) {
  const allCurrencies = new Set([...borrowedTotals.keys(), ...lentTotals.keys()]);
  const netMap = new Map<string, number>();
  allCurrencies.forEach((cur) => {
    const net = (lentTotals.get(cur) ?? 0) - (borrowedTotals.get(cur) ?? 0);
    netMap.set(cur, net);
  });

  const isPositive = Array.from(netMap.values()).every((v) => v >= 0);
  const isNegative = Array.from(netMap.values()).every((v) => v <= 0);
  const colorClass = isPositive ? "text-success" : isNegative ? "text-destructive" : "text-foreground";
  const bgClass = isPositive ? "bg-success/10" : isNegative ? "bg-destructive/10" : "bg-muted";

  const text = netMap.size === 0
    ? "0"
    : Array.from(netMap.entries()).map(([cur, val]) => {
        // A negative balance (I owe more than I am owed) must show its minus sign.
        const sign = val > 0 ? "+" : val < 0 ? "-" : "";
        const isUsd = cur === "$";
        return isUsd
          ? `${sign}$${Math.abs(val).toFixed(2)}`
          : `${sign}${Math.round(Math.abs(val)).toLocaleString()}${cur}`;
      }).join(" • ");

  return <SummaryCard label="Saldo" text={text} icon={Scale} colorClass={colorClass} bgClass={bgClass} />;
}
