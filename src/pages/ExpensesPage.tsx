import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Plus, Wallet } from "lucide-react";
import { Expense, ExpenseBudget } from "@/lib/types";
import { ExpenseItem } from "@/components/expenses/ExpenseItem";
import { ExpenseDialog } from "@/components/expenses/ExpenseDialog";
import { ExpenseCalendar } from "@/components/expenses/ExpenseCalendar";
import { BudgetCard } from "@/components/expenses/BudgetCard";
import { BudgetDialog } from "@/components/expenses/BudgetDialog";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonMask } from "@/components/SkeletonMask";
import { recallLayout, rememberLayout } from "@/lib/layout-cache";
import { format, parseISO, isToday, isThisWeek, isThisMonth, startOfMonth, endOfMonth, startOfWeek, min as minDate } from "date-fns";
import { toast } from "@/lib/toast";
import { ApiError, isSessionExpiredError } from "@/lib/api";
import { subscribeCreateItem } from "@/lib/ui-events";
import {
  createExpense,
  deleteExpense as deleteExpenseApi,
  deleteExpenseBudget,
  fetchExpenseBudget,
  fetchExpenseCount,
  fetchExpensesInRange,
  saveExpenseBudget,
  updateExpense,
} from "@/lib/expenses";

interface ExpenseLayout {
  expenses: Expense[];
  budget: ExpenseBudget | null;
  count: number;
}

/** First-visit stand-in: three of today's expenses, no budget. */
function placeholderLayout(): ExpenseLayout {
  const date = format(new Date(), "yyyy-MM-dd");
  const row = (id: string, title: string, amount: number): Expense => ({
    id, title, amount, currency: " so'm", category: "food", date, createdAt: `${date}T00:00:00.000Z`,
  });
  return {
    expenses: [row("placeholder-1", "Tushlik", 45000), row("placeholder-2", "Taksi", 20000), row("placeholder-3", "Internet", 99000)],
    budget: null,
    count: 3,
  };
}

function showExpenseError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;

  if (error instanceof ApiError) {
    if (error.code === "FUTURE_DATE_NOT_ALLOWED") {
      toast.error("Kelajak sanasiga xarajat kiritib bo'lmaydi");
      return;
    }

    if (error.code === "VALIDATION_ERROR") {
      toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
      return;
    }
  }

  toast.error(fallback);
}

function sumByCurrency(items: Expense[]): Map<string, number> {
  const map = new Map<string, number>();
  items.forEach((e) => {
    const cur = e.currency ?? " so'm";
    map.set(cur, (map.get(cur) ?? 0) + e.amount);
  });
  return map;
}

function formatByCurrency(map: Map<string, number>, fallback = "0 so'm"): string {
  if (map.size === 0) return fallback;
  return Array.from(map.entries())
    .map(([cur, sum]) => (cur === "$" ? `$${sum.toFixed(0)}` : `${Math.round(sum).toLocaleString()}${cur}`))
    .join(" · ");
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [filterDate, setFilterDate] = useState<Date>(new Date());
  const [budget, setBudget] = useState<ExpenseBudget | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  /** All of the user's expenses, not only the loaded ones: decides the empty state. */
  const [expenseCount, setExpenseCount] = useState(0);
  // Months ("yyyy-MM") whose expenses are fully held, so each is fetched once. The
  // current month comes with the first load, so the calendar must not fetch it again.
  const loadedMonths = useRef(new Set<string>([format(new Date(), "yyyy-MM")]));

  /** Adds fetched expenses, replacing any already held. */
  const merge = useCallback((incoming: Expense[]) => {
    setExpenses((held) => {
      const byId = new Map(held.map((e) => [e.id, e]));
      incoming.forEach((e) => byId.set(e.id, e));
      return Array.from(byId.values());
    });
  }, []);

  /** Loads the month the calendar switched to, unless it is already held or in the future. */
  const loadMonth = useCallback(
    async (month: Date) => {
      const key = format(month, "yyyy-MM");
      const today = new Date();
      if (loadedMonths.current.has(key) || month > today) return;
      loadedMonths.current.add(key);
      try {
        const to = minDate([endOfMonth(month), today]);
        merge(await fetchExpensesInRange(format(month, "yyyy-MM-dd"), format(to, "yyyy-MM-dd")));
      } catch (error) {
        loadedMonths.current.delete(key);
        showExpenseError(error, "Xarajatlarni yuklab bo'lmadi");
      }
    },
    [merge]
  );

  useEffect(
    () =>
      subscribeCreateItem(() => {
        setEditing(null);
        setOpen(true);
      }),
    []
  );

  useEffect(() => {
    let alive = true;

    const loadExpenses = async () => {
      try {
        // Only what this page shows at first: the current week and month (for the
        // totals and the budget) and the calendar's month. Other months load when
        // the calendar is switched to them.
        const today = new Date();
        const monthStart = startOfMonth(today);
        const periodStart = minDate([monthStart, startOfWeek(today, { weekStartsOn: 1 })]);
        const [remoteExpenses, remoteCount, remoteBudget] = await Promise.all([
          fetchExpensesInRange(format(periodStart, "yyyy-MM-dd"), format(today, "yyyy-MM-dd")),
          fetchExpenseCount(),
          // A missing budget shouldn't block the expense list.
          fetchExpenseBudget().catch(() => null),
        ]);
        if (!alive) return;
        setExpenses(remoteExpenses);
        setExpenseCount(remoteCount);
        setBudget(remoteBudget);
      } catch (error) {
        if (alive) showExpenseError(error, "Xarajatlarni yuklab bo'lmadi");
      } finally {
        if (alive) setLoading(false);
      }
    };

    void loadExpenses();

    return () => {
      alive = false;
    };
  }, []);

  // While loading, the page draws what it showed last time under a skeleton mask,
  // so the loading state already has the loaded layout. First visit: placeholders.
  const [cached] = useState(() => recallLayout<ExpenseLayout>("expenses") ?? placeholderLayout());
  useEffect(() => {
    if (loading) return;
    // Only the current week and month: what the summary, budget and calendar show first.
    const since = format(minDate([startOfMonth(new Date()), startOfWeek(new Date(), { weekStartsOn: 1 })]), "yyyy-MM-dd");
    rememberLayout<ExpenseLayout>("expenses", { expenses: expenses.filter((e) => e.date >= since), budget, count: expenseCount });
  }, [loading, expenses, budget, expenseCount]);
  const shownExpenses = loading ? cached.expenses : expenses;
  const shownBudget = loading ? cached.budget : budget;
  const shownCount = loading ? cached.count : expenseCount;

  const sorted = useMemo(
    () => [...shownExpenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt.localeCompare(a.createdAt))),
    [shownExpenses]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, Expense[]>();
    const filterKey = format(filterDate, "yyyy-MM-dd");
    sorted.forEach((e) => {
      if (e.date !== filterKey) return;
      const arr = map.get(e.date) || [];
      arr.push(e);
      map.set(e.date, arr);
    });
    return Array.from(map.entries());
  }, [sorted, filterDate]);

  const todayByCur = useMemo(() => sumByCurrency(shownExpenses.filter((e) => isToday(parseISO(e.date)))), [shownExpenses]);
  const weekByCur = useMemo(() => sumByCurrency(shownExpenses.filter((e) => isThisWeek(parseISO(e.date), { weekStartsOn: 1 }))), [shownExpenses]);
  const monthByCur = useMemo(() => sumByCurrency(shownExpenses.filter((e) => isThisMonth(parseISO(e.date)))), [shownExpenses]);

  const save = async (data: Omit<Expense, "id" | "createdAt"> & { id?: string }) => {
    if (data.id) {
      try {
        const updated = await updateExpense(data.id, data);
        setExpenses((arr) => arr.map((e) => (e.id === updated.id ? updated : e)));
        toast.success("Xarajat yangilandi");
      } catch (error) {
        showExpenseError(error, "Xarajatni yangilab bo'lmadi");
        throw error;
      }
      return;
    }

    try {
      const created = await createExpense(data);
      setExpenses((arr) => [created, ...arr]);
      setExpenseCount((n) => n + 1);
      toast.success("Xarajat qo'shildi");
    } catch (error) {
      showExpenseError(error, "Xarajatni qo'shib bo'lmadi");
      throw error;
    }
  };

  const saveBudget = async (data: ExpenseBudget) => {
    try {
      setBudget(await saveExpenseBudget(data));
      toast.success("Haftalik limit saqlandi");
    } catch (error) {
      showExpenseError(error, "Limitni saqlab bo'lmadi");
      throw error;
    }
  };

  const removeBudget = async () => {
    try {
      await deleteExpenseBudget();
      setBudget(null);
      toast.success("Haftalik limit o'chirildi");
    } catch (error) {
      showExpenseError(error, "Limitni o'chirib bo'lmadi");
      throw error;
    }
  };

  const remove = async (id: string) => {
    const previousExpenses = expenses;
    setExpenses((arr) => arr.filter((e) => e.id !== id));
    try {
      await deleteExpenseApi(id);
      setExpenseCount((n) => Math.max(0, n - 1));
      toast.success("Xarajat o'chirildi");
    } catch (error) {
      setExpenses(previousExpenses);
      showExpenseError(error, "Xarajatni o'chirib bo'lmadi");
    }
  };

  const todayLines = todayByCur.size === 0
    ? [{ key: "empty", text: "0 so'm" }]
    : Array.from(todayByCur.entries()).map(([cur, sum]) => ({
        key: cur,
        text: cur === "$" ? `$${sum.toFixed(0)}` : `${Math.round(sum).toLocaleString()}${cur}`,
      }));

  return (
    <>
      <AppHeader title="Xarajatlar" />

      <div className="space-y-5 px-4 pt-4">
        <SkeletonMask active={loading} className="space-y-5">
        {/* Compact summary */}
        <div className="rounded-2xl gradient-primary px-4 py-3 text-primary-foreground shadow-glow">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] uppercase tracking-wide opacity-80">Bugun</div>
              <div className="mt-0.5 truncate text-xl font-bold leading-tight tabular-nums">
                {todayLines.map((l) => l.text).join(" · ")}
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-1 text-right text-xs">
              <div className="flex items-center justify-end gap-1.5 rounded-lg bg-white/15 px-2 py-0.5 backdrop-blur">
                <span className="opacity-80">Hafta</span>
                <span className="font-semibold tabular-nums">{formatByCurrency(weekByCur)}</span>
              </div>
              <div className="flex items-center justify-end gap-1.5 rounded-lg bg-white/15 px-2 py-0.5 backdrop-blur">
                <span className="opacity-80">Oy</span>
                <span className="font-semibold tabular-nums">{formatByCurrency(monthByCur)}</span>
              </div>
            </div>
          </div>
        </div>

        <BudgetCard budget={shownBudget} expenses={shownExpenses} onEdit={() => setBudgetOpen(true)} />

        {shownCount === 0 ? (
          <EmptyState
            icon={Wallet}
            title="Xarajatlar yo'q"
            description="Birinchi xarajatingizni kiriting, shunda u shu yerda ko'rinadi."
            action={
              <Button onClick={() => { setEditing(null); setOpen(true); }} className="rounded-xl">
                <Plus className="mr-1 h-4 w-4" /> Xarajat qo'shish
              </Button>
            }
          />
        ) : (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-muted-foreground">Taqvim</h2>
                {format(filterDate, "yyyy-MM-dd") !== format(new Date(), "yyyy-MM-dd") && (
                  <Button size="sm" variant="ghost" className="h-7 rounded-lg px-2 text-xs"
                    onClick={() => setFilterDate(new Date())}>
                    Bugunga qaytish
                  </Button>
                )}
              </div>
              <ExpenseCalendar
                expenses={shownExpenses}
                selected={filterDate}
                onSelect={(d) => setFilterDate(d ?? new Date())}
                onMonthChange={loadMonth}
              />
            </section>
          <div className="space-y-5">
            {grouped.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-card/50 p-4 text-center text-sm text-muted-foreground">
                Bu kunda xarajatlar yo'q.
              </p>
            ) : grouped.map(([date, items]) => {
              const groupByCur = sumByCurrency(items);
              return (
                <section key={date} className="space-y-2">
                  <div className="flex items-baseline justify-between px-1">
                    <h2 className="text-sm font-semibold text-muted-foreground">
                      {format(parseISO(date), "EEEE, MMM d")}
                    </h2>
                    <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                      {formatByCurrency(groupByCur)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {items.map((e) => (
                      <ExpenseItem key={e.id} expense={e}
                        onEdit={() => { setEditing(e); setOpen(true); }} onDelete={() => remove(e.id)} />
                    ))}
                  </div>
                </section>
              );
            })}
            </div>
          </>
        )}
        </SkeletonMask>
      </div>

      <ExpenseDialog open={open} onOpenChange={setOpen} expense={editing} defaultDate={format(filterDate, "yyyy-MM-dd")} onSave={save} />
      <BudgetDialog open={budgetOpen} onOpenChange={setBudgetOpen} budget={budget} onSave={saveBudget} onDelete={removeBudget} />
    </>
  );
}
