import { useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { CalendarCheck, Plus, Sprout } from "lucide-react";
import { Habit, HabitLogs } from "@/lib/types";
import { dateKey, todayKey, weekRange } from "@/lib/date";
import {
  createHabit,
  dailyCompletion,
  deleteHabit as deleteHabitApi,
  deleteHabitLog,
  fetchHabitLogs,
  fetchHabits,
  isCompleted,
  rangeCompletion,
  reorderHabits,
  setHabitLog,
  setHabitPinned,
  streak as calcStreak,
  updateHabit,
} from "@/lib/habits";
import { DateStrip } from "@/components/habits/DateStrip";
import { HabitCalendar } from "@/components/habits/HabitCalendar";
import { HabitMatrix } from "@/components/habits/HabitMatrix";
import { StatsRow } from "@/components/habits/StatsRow";
import { HabitCard } from "@/components/habits/HabitCard";
import { SortableHabitList } from "@/components/habits/SortableHabitList";
import { HabitDialog } from "@/components/habits/HabitDialog";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonMask } from "@/components/SkeletonMask";
import { recallLayout, rememberLayout } from "@/lib/layout-cache";
import { toast } from "@/lib/toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError, isSessionExpiredError } from "@/lib/api";
import { subscribeCreateItem } from "@/lib/ui-events";

/** Rows kept for the next visit's loading state: enough to fill a phone screen. */
const LAYOUT_CACHE_ROWS = 12;
const NO_LOGS: HabitLogs = {};
const PLACEHOLDER_HABITS: Habit[] = [
  { id: "placeholder-1", title: "Ertalab yugurish", time: "07:00", createdAt: "2026-01-01T00:00:00.000Z", targetDays: 30 },
  { id: "placeholder-2", title: "Kitob o'qish", createdAt: "2026-01-01T00:00:00.000Z", targetDays: 30 },
  { id: "placeholder-3", title: "Suv ichish", time: "09:00", createdAt: "2026-01-01T00:00:00.000Z", targetDays: 30 },
];

function showHabitError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;

  if (error instanceof ApiError) {
    if (error.code === "PINNED_HABIT_LOCKED") {
      toast.error("Mahkamlangan odatni o'zgartirib bo'lmaydi");
      return;
    }

    if (error.code === "FUTURE_DATE_NOT_ALLOWED") {
      toast.error("Kelajak sanasini belgilab bo'lmaydi");
      return;
    }

  }

  toast.error(fallback);
}

export default function HabitsPage() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLogs>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Date>(new Date());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);

  useEffect(
    () =>
      subscribeCreateItem(() => {
        setEditing(null);
        setDialogOpen(true);
      }),
    []
  );

  useEffect(() => {
    let alive = true;

    const loadHabits = async () => {
      try {
        const [remoteHabits, remoteLogs] = await Promise.all([fetchHabits(), fetchHabitLogs()]);
        if (!alive) return;
        setHabits(remoteHabits);
        setLogs(remoteLogs);
      } catch (error) {
        if (alive) showHabitError(error, "Odatlarni yuklab bo'lmadi");
      } finally {
        if (alive) setLoading(false);
      }
    };

    void loadHabits();

    return () => {
      alive = false;
    };
  }, []);

  const todayPct = useMemo(() => dailyCompletion(habits, logs, todayKey()), [habits, logs]);
  const weekPct = useMemo(() => {
    const { from, to } = weekRange();
    return rangeCompletion(habits, logs, from, to);
  }, [habits, logs]);
  const streak = useMemo(() => calcStreak(habits, logs), [habits, logs]);

  const sortPinned = (a: Habit, b: Habit) => Number(!!b.pinned) - Number(!!a.pinned);
  const sortedHabits = [...habits].sort(sortPinned);

  // While loading, the page draws the habits it showed last time under a skeleton
  // mask, so the layout is already the loaded one. First visit: a few placeholders.
  const [cachedHabits] = useState(() => recallLayout<Habit[]>("habits") ?? PLACEHOLDER_HABITS);
  useEffect(() => {
    if (!loading) rememberLayout("habits", sortedHabits.slice(0, LAYOUT_CACHE_ROWS));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, habits]);
  const shownHabits = loading ? cachedHabits : sortedHabits;
  const shownLogs = loading ? NO_LOGS : logs;

  const reorder = async (next: Habit[]) => {
    const previousHabits = habits;
    setHabits(next);
    try {
      await reorderHabits(next.map((h) => h.id));
    } catch (error) {
      setHabits(previousHabits);
      showHabitError(error, "Tartibni saqlab bo'lmadi");
    }
  };

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (h: Habit) => {
    if (h.pinned) {
      toast.error("Mahkamlangan odatni tahrirlab bo'lmaydi");
      return;
    }
    setEditing(h);
    setDialogOpen(true);
  };

  const saveHabit = async (data: Omit<Habit, "id" | "createdAt"> & { id?: string }) => {
    if (data.id) {
      try {
        const updated = await updateHabit(data.id, data);
        setHabits((arr) => arr.map((h) => (h.id === updated.id ? updated : h)));
        toast.success("Odat yangilandi");
      } catch (error) {
        showHabitError(error, "Odatni yangilab bo'lmadi");
        throw error;
      }
      return;
    }

    try {
      const created = await createHabit(data);
      setHabits((arr) => [created, ...arr]);
      toast.success("Odat yaratildi");
    } catch (error) {
      showHabitError(error, "Odatni yaratib bo'lmadi");
      throw error;
    }
  };

  const deleteHabit = async (id: string) => {
    const h = habits.find((x) => x.id === id);
    if (h?.pinned) {
      toast.error("Mahkamlangan odatni o'chirib bo'lmaydi");
      return;
    }
    const previousHabits = habits;
    const previousLogs = logs;
    setHabits((arr) => arr.filter((h) => h.id !== id));
    setLogs((l) => {
      const next = { ...l };
      delete next[id];
      return next;
    });
    try {
      await deleteHabitApi(id);
      toast.success("Odat o'chirildi");
    } catch (error) {
      setHabits(previousHabits);
      setLogs(previousLogs);
      showHabitError(error, "Odatni o'chirib bo'lmadi");
    }
  };

  const togglePin = async (id: string) => {
    const current = habits.find((x) => x.id === id);
    if (!current) return;
    const nextPinned = !current.pinned;
    const previousHabits = habits;
    setHabits((arr) => arr.map((h) => (h.id === id ? { ...h, pinned: !h.pinned } : h)));
    try {
      const updated = await setHabitPinned(id, nextPinned);
      setHabits((arr) => arr.map((h) => (h.id === id ? updated : h)));
      toast.success(current.pinned ? "Mahkamlash bekor qilindi" : "Odat mahkamlandi");
    } catch (error) {
      setHabits(previousHabits);
      showHabitError(error, "Odat mahkamlash holatini o'zgartirib bo'lmadi");
    }
  };

  const toggleAt = async (id: string, key: string) => {
    if (key > todayKey()) return;
    const previousLogs = logs;
    const checked = isCompleted(logs, id, key);
    setLogs((l) => {
      const day = { ...(l[id] || {}) };
      if (day[key]) delete day[key];
      else day[key] = true;
      return { ...l, [id]: day };
    });
    try {
      if (checked) {
        await deleteHabitLog(id, key);
      } else {
        await setHabitLog(id, key);
      }
    } catch (error) {
      setLogs(previousLogs);
      showHabitError(error, "Odat holatini saqlab bo'lmadi");
    }
  };

  const toggle = (id: string) => toggleAt(id, dateKey(selected));


  return (
    <>
      <AppHeader title="Odatlar" />

      <div className="space-y-5 px-4 pt-4">
        <Tabs defaultValue="strip" className="w-full">
          <TabsList className="grid w-full grid-cols-3 rounded-xl">
            <TabsTrigger value="strip" className="rounded-lg">So'nggi</TabsTrigger>
            <TabsTrigger value="calendar" className="rounded-lg">Taqvim</TabsTrigger>
            <TabsTrigger value="matrix" className="rounded-lg">Batafsil</TabsTrigger>
          </TabsList>
          <TabsContent value="strip" className="mt-3">
            <DateStrip selected={selected} onSelect={setSelected} />
          </TabsContent>
          <TabsContent value="calendar" className="mt-3">
            <SkeletonMask active={loading}>
              <HabitCalendar habits={shownHabits} logs={shownLogs} selected={selected} onSelect={setSelected} />
            </SkeletonMask>
          </TabsContent>
          <TabsContent value="matrix" className="mt-3">
            <SkeletonMask active={loading}>
              <HabitMatrix habits={shownHabits} logs={shownLogs} onToggle={toggleAt} />
            </SkeletonMask>
          </TabsContent>
        </Tabs>

        <SkeletonMask active={loading}>
          <StatsRow streak={streak} todayPct={todayPct} weekPct={weekPct} />
        </SkeletonMask>

        <SkeletonMask active={loading}>
        {shownHabits.length === 0 ? (
          <EmptyState
            icon={Sprout}
            title="Odatlaringizni kuzatishni boshlang"
            description="Shakllantirmoqchi yoki tark etmoqchi bo'lgan odatlaringizni qo'shing, mas. «Energetik ichmaslik». Har kuni kichik qadamlar."
            action={
              <Button onClick={openNew} className="rounded-xl">
                <Plus className="mr-1 h-4 w-4" /> Odat qo'shish
              </Button>
            }
          />
        ) : (
          <Section title="Odatlar" icon={<CalendarCheck className="h-5 w-5 text-primary" />} onAdd={openNew}>
            <SortableHabitList
              habits={shownHabits}
              onReorder={reorder}
              renderItem={(h, handle, isDragging) => (
                <HabitCard habit={h} logs={shownLogs} selectedDate={selected} dragHandle={handle} isDragging={isDragging}
                  onToggle={() => toggle(h.id)} onEdit={() => openEdit(h)} onDelete={() => deleteHabit(h.id)} onTogglePin={() => togglePin(h.id)} />
              )}
            />
          </Section>
        )}
        </SkeletonMask>
      </div>

      <HabitDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        habit={editing}
        onSave={saveHabit}
      />
    </>
  );
}

function Section({ title, icon, onAdd, children }: { title: string; icon: React.ReactNode; onAdd: () => void; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          {icon}{title}
        </h2>
        <Button size="sm" variant="ghost" className="h-7 rounded-lg px-2 text-xs" onClick={onAdd}>
          <Plus className="mr-1 h-3.5 w-3.5" /> Qo'shish
        </Button>
      </div>
      {children}
    </section>
  );
}
