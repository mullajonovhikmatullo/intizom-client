import { useEffect, useState } from "react";
import { Loan, LoanInstallment } from "@/lib/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { DatePicker, InputNumber } from "antd";
import dayjs from "dayjs";
import { useTheme } from "@/components/ThemeProvider";
import { cn } from "@/lib/utils";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { amountSchema } from "@/lib/validation";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  loan?: Loan | null;
  onSave: (data: Omit<Loan, "id" | "createdAt" | "installments"> & { id?: string }) => void | Promise<void>;
}

const wholeNumber = (label: string, min: number, max: number) =>
  yup.number().nullable().typeError(`${label} kiriting`).required(`${label} kiriting`)
    .integer("Butun son kiriting").min(min, `Kamida ${min}`).max(max, `Ko'pi bilan ${max}`);

const loanSchema = yup.object({
  title: yup.string().trim().required("Kredit nomini kiriting").max(180, "Nom juda uzun"),
  totalMonths: wholeNumber("Oylar sonini", 1, 120),
  paymentDay: wholeNumber("Kunni", 1, 31),
  monthlyPayment: amountSchema,
  startDate: yup.string().required("Sanani tanlang"),
  note: yup.string().max(1000, "Izoh juda uzun"),
});

const CURRENCIES = [
  { label: "so'm", value: " so'm" },
  { label: "$", value: "$" },
];

export function LoanDialog({ open, onOpenChange, loan, onSave }: Props) {
  const { settings } = useTheme();
  const [title, setTitle] = useState("");
  const [totalMonths, setTotalMonths] = useState<number | null>(12);
  const [monthlyPayment, setMonthlyPayment] = useState<number | null>(null);
  const [paymentDay, setPaymentDay] = useState<number | null>(5);
  const [currency, setCurrency] = useState(settings.currency);
  const [startDate, setStartDate] = useState<string>(dayjs().format("YYYY-MM-DD"));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(loanSchema, {
    title, totalMonths, paymentDay, monthlyPayment, startDate, note,
  });

  useEffect(() => {
    if (open) {
      setTitle(loan?.title ?? "");
      setTotalMonths(loan?.totalMonths ?? 12);
      setMonthlyPayment(loan?.monthlyPayment ?? null);
      setPaymentDay(loan?.paymentDay ?? 5);
      setCurrency(loan?.currency ?? settings.currency);
      setStartDate(loan?.startDate ?? dayjs().format("YYYY-MM-DD"));
      setNote(loan?.note ?? "");
      setSaving(false);
      reset();
    }
  }, [open, loan, settings.currency, reset]);

  const isUsd = currency === "$";



  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await onSave({
        id: loan?.id,
        title: title.trim(),
        totalMonths: totalMonths!,
        monthlyPayment: monthlyPayment!,
        paymentDay: paymentDay!,
        currency,
        startDate,
        note: note.trim() || undefined,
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
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{loan ? "Kreditni tahrirlash" : "Yangi kredit"}</DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-3 pt-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="space-y-2">
            <Label htmlFor="l-title" required>Nomi</Label>
            <Input
              id="l-title"
              placeholder="mas. Uzcard kredit"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={!!errors.title}
              aria-describedby="l-title-error"
            />
            <FieldError id="l-title-error" message={errors.title} className="!mt-1" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label required>Necha oyga</Label>
              <InputNumber
                min={1}
                max={120}
                value={totalMonths}
                onChange={(val) => setTotalMonths(val)}
                addonAfter="oy"
                size="large"
                style={{ width: "100%" }}
                status={errors.totalMonths ? "error" : undefined}
              />
              <FieldError message={errors.totalMonths} className="!mt-1" />
            </div>
            <div className="space-y-2 col-span-2">
              <Label required>To'lov kuni</Label>
              <InputNumber
                min={1}
                max={31}
                value={paymentDay}
                onChange={(val) => setPaymentDay(val)}
                addonBefore="har oyning"
                addonAfter="-kuni"
                size="large"
                style={{ width: "100%" }}
                status={errors.paymentDay ? "error" : undefined}
              />
              <FieldError message={errors.paymentDay} className="!mt-1" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label required>Oylik to'lov</Label>
              <div className="flex overflow-hidden rounded-lg border border-border">
                {CURRENCIES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCurrency(c.value)}
                    className={cn(
                      "w-12 py-0.5 text-xs font-medium transition-colors",
                      currency === c.value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <InputNumber
              min={0}
              value={monthlyPayment}
              onChange={(val) => setMonthlyPayment(val)}
              formatter={(val) => {
                if (!val) return "";
                return isUsd ? Number(val).toFixed(2) : Number(val).toLocaleString();
              }}
              parser={(val) => (val ? Number(val.replace(isUsd ? /[^\d.]/g : /[^\d]/g, "")) : 0)}
              inputMode={isUsd ? "decimal" : "numeric"}
              pattern={isUsd ? "[0-9.]*" : "[0-9]*"}
              placeholder={isUsd ? "0.00" : "0"}
              addonBefore={isUsd ? "$" : undefined}
              addonAfter={!isUsd ? "so'm" : undefined}
              size="large"
              style={{ width: "100%" }}
              status={errors.monthlyPayment ? "error" : undefined}
            />
            <FieldError message={errors.monthlyPayment} className="!mt-1" />
          </div>

          <div className="space-y-2">
            <Label required>Boshlanish sanasi</Label>
            <DatePicker
              value={dayjs(startDate, "YYYY-MM-DD")}
              format="DD.MM.YYYY"
              size="large"
              onChange={(val) => val && setStartDate(val.format("YYYY-MM-DD"))}
              style={{ width: "100%" }}
              allowClear={false}
              status={errors.startDate ? "error" : undefined}
            />
            <FieldError message={errors.startDate} className="!mt-1" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="l-note">Izoh</Label>
            <Input
              id="l-note"
              placeholder="mas. Telefon uchun"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={!!errors.note}
            />
            <FieldError message={errors.note} className="!mt-1" />
          </div>

          {/* Always shown (a dash until both numbers are in), so the dialog never grows as you type. */}
          <div className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Jami:{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {totalMonths && monthlyPayment
                ? isUsd
                  ? `$${(totalMonths * monthlyPayment).toFixed(2)}`
                  : `${Math.round(totalMonths * monthlyPayment).toLocaleString()}${currency}`
                : "—"}
            </span>
          </div>
          <button type="submit" hidden />
        </form>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Bekor qilish</Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saqlanmoqda..." : loan ? "Saqlash" : "Qo'shish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Helper to (re)generate installments from loan parameters, preserving prior paid statuses by index.
export function buildInstallments(
  startDate: string,
  totalMonths: number,
  paymentDay: number,
  prior?: LoanInstallment[]
): LoanInstallment[] {
  const start = dayjs(startDate, "YYYY-MM-DD");
  const out: LoanInstallment[] = [];
  for (let i = 1; i <= totalMonths; i++) {
    const monthAnchor = start.add(i - 1, "month");
    const day = Math.min(paymentDay, monthAnchor.daysInMonth());
    const due = monthAnchor.date(day).format("YYYY-MM-DD");
    const existing = prior?.find((p) => p.index === i);
    out.push({
      id: existing?.id ?? crypto.randomUUID(),
      index: i,
      dueDate: due,
      paid: existing?.paid ?? false,
      paidDate: existing?.paidDate,
    });
  }
  return out;
}
