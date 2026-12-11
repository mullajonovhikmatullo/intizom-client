import { useEffect, useMemo, useState } from "react";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { ListSentinel } from "@/components/ListSentinel";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RequiredMark } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonMask } from "@/components/SkeletonMask";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { recallLayout, rememberLayout } from "@/lib/layout-cache";
import { StatCard } from "@/components/StatCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Hourglass, Trash2, Pencil, Flag, CircleCheckBig, ListTodo, PartyPopper, CalendarClock } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DatePicker } from "antd";
import dayjs from "dayjs";
import { ApiError, isSessionExpiredError } from "@/lib/api";
import { subscribeCreateItem } from "@/lib/ui-events";
import {
  createTodo,
  deleteTodo as deleteTodoApi,
  fetchTodoPage,
  setTodoDone,
  Todo,
  TodoPriority,
  updateTodo,
} from "@/lib/todos";

function showTodoError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;

  if (error instanceof ApiError) {
    if (error.code === "VALIDATION_ERROR") {
      toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
      return;
    }
  }

  toast.error(fallback);
}

const PRIORITY_LABEL: Record<TodoPriority, string> = {
  low: "Past",
  medium: "O'rta",
  high: "Yuqori",
};

const PRIORITY_CLASS: Record<TodoPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-primary/10 text-primary",
  high: "bg-destructive/10 text-destructive",
};

/** The server's order for open todos: nearest due date first, undated last, then newest. */
function compareActive(a: Todo, b: Todo) {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

/** The server's order for done todos: most recently completed first. */
function compareDone(a: Todo, b: Todo) {
  if (a.completedAt !== b.completedAt) {
    if (!a.completedAt) return 1;
    if (!b.completedAt) return -1;
    return b.completedAt.localeCompare(a.completedAt);
  }
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

interface TodoLayout {
  active: Todo[];
  done: Todo[];
  activeTotal: number;
  doneTotal: number;
}

/** Rows kept for the next visit's loading state: one page, enough to fill a screen. */
const LAYOUT_CACHE_ROWS = 20;
const placeholderTodo = (id: string, title: string, dueDate?: string): Todo => ({
  id, title, dueDate, priority: "medium", isDone: false, createdAt: "2026-01-01T00:00:00.000Z",
});
const PLACEHOLDER_LAYOUT: TodoLayout = {
  active: [
    placeholderTodo("placeholder-1", "Hisobotni tayyorlash", "2026-01-01"),
    placeholderTodo("placeholder-2", "Kitob sotib olish"),
    placeholderTodo("placeholder-3", "Shifokor qabuliga yozilish"),
  ],
  done: [],
  activeTotal: 3,
  doneTotal: 0,
};

const todoSchema = yup.object({
  title: yup.string().trim().required("Sarlavhani kiriting").max(180, "Sarlavha juda uzun"),
  note: yup.string().max(1000, "Izoh juda uzun"),
});

/** While the skeleton shows, the sentinel only holds its place and loads nothing. */
const noSentinel = () => {};

const fetchActivePage = (offset: number, limit: number) => fetchTodoPage(false, offset, limit);
const fetchDonePage = (offset: number, limit: number) => fetchTodoPage(true, offset, limit);
const onLoadError = (error: unknown) => showTodoError(error, "Rejalarni yuklab bo'lmadi");

export default function TodoPage() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);

  // Each tab is its own server-paginated list that loads more as it is scrolled.
  const active = useInfiniteList({ fetchPage: fetchActivePage, compare: compareActive, onError: onLoadError });
  const done = useInfiniteList({ fetchPage: fetchDonePage, compare: compareDone, onError: onLoadError });
  const loading = active.loading || done.loading;
  const [tab, setTab] = useState("active");
  const [doneSeen, setDoneSeen] = useState(false);
  const openTab = (value: string) => {
    setTab(value);
    if (value === "done") setDoneSeen(true);
  };

  // While loading, the page draws what it showed last time under a skeleton mask,
  // so the loading state already has the loaded layout. First visit: placeholders.
  const [cached] = useState(() => recallLayout<TodoLayout>("todos") ?? PLACEHOLDER_LAYOUT);
  useEffect(() => {
    if (loading) return;
    rememberLayout<TodoLayout>("todos", {
      active: active.items.slice(0, LAYOUT_CACHE_ROWS),
      done: done.items.slice(0, LAYOUT_CACHE_ROWS),
      activeTotal: active.total,
      doneTotal: done.total,
    });
  }, [loading, active.items, done.items, active.total, done.total]);
  const view = loading
    ? cached
    : { active: active.items, done: done.items, activeTotal: active.total, doneTotal: done.total };

  useEffect(
    () =>
      subscribeCreateItem(() => {
        setEditing(null);
        setOpen(true);
      }),
    []
  );

  const save = async (data: Omit<Todo, "id" | "createdAt" | "isDone" | "completedAt"> & { id?: string }) => {
    if (data.id) {
      try {
        const updated = await updateTodo(data.id, data);
        (updated.isDone ? done : active).update(updated);
        toast.success("Reja yangilandi");
      } catch (error) {
        showTodoError(error, "Rejani yangilab bo'lmadi");
        throw error;
      }
      return;
    }

    try {
      const created = await createTodo(data);
      active.insert(created);
      toast.success("Reja qo'shildi");
    } catch (error) {
      showTodoError(error, "Rejani qo'shib bo'lmadi");
      throw error;
    }
  };

  const remove = async (todo: Todo) => {
    const list = todo.isDone ? done : active;
    const saved = list.snapshot();
    list.remove(todo.id);
    try {
      await deleteTodoApi(todo.id);
      toast.success("Reja o'chirildi");
    } catch (error) {
      list.restore(saved);
      showTodoError(error, "Rejani o'chirib bo'lmadi");
    }
  };

  /** Moves the todo to the other tab right away; puts it back if the server refuses. */
  const toggle = async (todo: Todo) => {
    const nextDone = !todo.isDone;
    const [from, to] = nextDone ? [active, done] : [done, active];
    const savedFrom = from.snapshot();
    const savedTo = to.snapshot();
    from.remove(todo.id);
    to.insert({ ...todo, isDone: nextDone, completedAt: nextDone ? new Date().toISOString() : undefined });
    try {
      const updated = await setTodoDone(todo.id, nextDone);
      to.update(updated);
    } catch (error) {
      from.restore(savedFrom);
      to.restore(savedTo);
      showTodoError(error, "Reja holatini saqlab bo'lmadi");
    }
  };

  return (
    <>
      <AppHeader title="Rejalar" />

      <div className="space-y-4 px-4 pt-4">
        <SkeletonMask active={loading} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Bajarilmagan" value={view.activeTotal} icon={Hourglass} colorClass="text-primary" bgClass="bg-primary/10" />
          <StatCard label="Bajarildi" value={view.doneTotal} icon={CircleCheckBig} colorClass="text-success" bgClass="bg-success/10" />
        </div>

        {view.activeTotal + view.doneTotal === 0 ? (
          <EmptyState
            icon={ListTodo}
            title="Hali rejalar yo'q"
            description="Kelajakda bajarmoqchi bo'lgan ishlaringizni va maqsadlaringizni yozing."
            action={
              <Button onClick={() => { setEditing(null); setOpen(true); }} className="rounded-xl">
                <Plus className="mr-1 h-4 w-4" /> Yangi reja
              </Button>
            }
          />
        ) : (
          <Tabs value={tab} onValueChange={openTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 rounded-xl">
              <TabsTrigger value="active" className="rounded-lg">
                <Hourglass className="mr-1.5 h-4 w-4 shrink-0" />
                Bajarilmagan
                {view.activeTotal > 0 && (
                  <span className="ml-1.5 rounded-full bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {view.activeTotal}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="done" className="rounded-lg">
                <CircleCheckBig className="mr-1.5 h-4 w-4 shrink-0" />
                Bajarildi
                {view.doneTotal > 0 && (
                  <span className="ml-1.5 rounded-full bg-success/20 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                    {view.doneTotal}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="active" forceMount className="mt-3 space-y-2 data-[state=inactive]:hidden">
              {view.active.length === 0 ? (
                <p className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-card/50 p-4 text-center text-sm text-muted-foreground">
                  Bajarilmagan rejalar yo'q.
                  <PartyPopper className="h-4 w-4 shrink-0 text-primary" />
                </p>
              ) : (
                view.active.map((t) => (
                  <TodoItem
                    key={t.id}
                    todo={t}
                    onToggle={() => toggle(t)}
                    onEdit={() => { setEditing(t); setOpen(true); }}
                    onDelete={() => remove(t)}
                  />
                ))
              )}
              <ListSentinel
                sentinelRef={loading ? noSentinel : active.sentinelRef}
                hasMore={loading ? view.active.length < view.activeTotal : active.hasMore}
                loadingMore={active.loadingMore}
              />
            </TabsContent>

            <TabsContent value="done" forceMount className="mt-3 space-y-2 data-[state=inactive]:hidden">
              {/* Drawn the first time it is opened, then kept: the page opens faster. */}
              {doneSeen && (
                <>
              {view.done.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-card/50 p-4 text-center text-sm text-muted-foreground">
                  Hozircha bajarilgan rejalar yo'q.
                </p>
              ) : (
                view.done.map((t) => (
                  <TodoItem
                    key={t.id}
                    todo={t}
                    onToggle={() => toggle(t)}
                    onEdit={() => { setEditing(t); setOpen(true); }}
                    onDelete={() => remove(t)}
                  />
                ))
              )}
              <ListSentinel
                sentinelRef={loading ? noSentinel : done.sentinelRef}
                hasMore={loading ? view.done.length < view.doneTotal : done.hasMore}
                loadingMore={done.loadingMore}
              />
                </>
              )}
            </TabsContent>
          </Tabs>
        )}
        </SkeletonMask>
      </div>

      <TodoDialog open={open} onOpenChange={setOpen} todo={editing} onSave={save} />
    </>
  );
}

function TodoItem({ todo, onToggle, onEdit, onDelete }: { todo: Todo; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const isOverdue = !todo.isDone && todo.dueDate && todo.dueDate < today;
  const isDueToday = !todo.isDone && todo.dueDate === today;
  const isDueSoon = !todo.isDone && todo.dueDate && todo.dueDate > today && todo.dueDate <= new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  const dueBadgeClass = isOverdue
    ? "bg-destructive/10 text-destructive"
    : isDueToday
    ? "bg-amber-500/10 text-amber-600"
    : isDueSoon
    ? "bg-primary/10 text-primary"
    : "bg-muted text-muted-foreground";

  return (
    <>
      <div className={cn(
        "flex items-start gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm transition-base",
        todo.isDone && "opacity-70",
        isOverdue && "border-destructive/30"
      )}>
        <button onClick={onToggle} className="mt-1 tap-scale" aria-label="Belgilash">
          <Checkbox checked={todo.isDone} className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className={cn("text-sm font-semibold leading-tight", todo.isDone && "line-through text-muted-foreground")}>
              {todo.title}
            </h3>
            <div className="flex shrink-0 gap-1">
              <button onClick={onEdit} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Tahrirlash">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setConfirm(true)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="O'chirish">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {todo.note && <p className="mt-1 text-xs text-muted-foreground">{todo.note}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", PRIORITY_CLASS[todo.priority])}>
              <Flag className="h-2.5 w-2.5" />
              {PRIORITY_LABEL[todo.priority]}
            </span>
            {todo.dueDate && (
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", dueBadgeClass)}>
                <CalendarClock className="h-2.5 w-2.5" />
                {isOverdue ? "Kechikdi · " : isDueToday ? "Bugun · " : ""}{todo.dueDate}
              </span>
            )}
          </div>
        </div>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Bu rejani o'chirishni xohlaysizmi?</AlertDialogTitle>
            <AlertDialogDescription>"{todo.title}" o'chiriladi va qayta tiklab bo'lmaydi.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Bekor qilish</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              O'chirish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TodoDialog({
  open,
  onOpenChange,
  todo,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  todo: Todo | null;
  onSave: (
    data: Omit<Todo, "id" | "createdAt" | "isDone" | "completedAt"> & { id?: string },
  ) => void | Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);

  // sync when opening
  const { errors, validate, reset } = useFormValidation(todoSchema, { title, note });

  useEffect(() => {
    if (open) {
      setTitle(todo?.title ?? "");
      setNote(todo?.note ?? "");
      setPriority(todo?.priority ?? "medium");
      setDueDate(todo?.dueDate ?? "");
      setSaving(false);
      reset();
    }
  }, [open, todo, reset]);

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await onSave({
        id: todo?.id,
        title: title.trim(),
        note: note.trim() || undefined,
        priority,
        dueDate: dueDate || undefined,
      });
      onOpenChange(false);
    } catch {
      // The page-level save handler shows the relevant toast and keeps the dialog open.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl">
        <DialogHeader>
          <DialogTitle>{todo ? "Rejani tahrirlash" : "Yangi reja"}</DialogTitle>
        </DialogHeader>

        <form noValidate className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div>
            <label htmlFor="t-title" className="mb-1 block text-xs font-medium text-muted-foreground">Sarlavha<RequiredMark /></label>
            <Input id="t-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Masalan: Kitob o'qish"
              aria-invalid={!!errors.title} aria-describedby="t-title-error" />
            <FieldError id="t-title-error" message={errors.title} />
          </div>

          <div>
            <label htmlFor="t-note" className="mb-1 block text-xs font-medium text-muted-foreground">Izoh</label>
            <Textarea id="t-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qo'shimcha tafsilotlar..."
              aria-invalid={!!errors.note} />
            <FieldError message={errors.note} />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Muhimlik<RequiredMark /></label>
            <div className="grid grid-cols-3 gap-2">
              {(["low", "medium", "high"] as TodoPriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-medium transition-base",
                    priority === p
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Muddat</label>
            <DatePicker
              value={dueDate ? dayjs(dueDate, "YYYY-MM-DD") : null}
              format="DD.MM.YYYY"
              size="large"
              onChange={(val) => setDueDate(val ? val.format("YYYY-MM-DD") : "")}
              placeholder="Sanani tanlang"
              style={{ width: "100%" }}
            />
          </div>
          <button type="submit" hidden />
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl" disabled={saving}>Bekor qilish</Button>
          <Button onClick={submit} className="rounded-xl" disabled={saving}>
            {saving ? "Saqlanmoqda..." : "Saqlash"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
