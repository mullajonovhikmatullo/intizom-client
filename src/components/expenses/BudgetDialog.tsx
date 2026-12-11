import { useEffect, useState } from "react";
import { getDaysInMonth } from "date-fns";
import { InputNumber } from "antd";
import { ExpenseBudget } from "@/lib/types";
import { formatMoney, monthlyFromWeekly } from "@/lib/budget";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTheme } from "@/components/ThemeProvider";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { amountSchema } from "@/lib/validation";

const budgetSchema = yup.object({ amount: amountSchema });

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  budget: ExpenseBudget | null;
  onSave: (data: ExpenseBudget) => Promise<void>;
  onDelete: () => Promise<void>;
}

const CURRENCIES = [
  { label: "so'm", value: " so'm" },
  { label: "$", value: "$" },
];

export function BudgetDialog({ open, onOpenChange, budget, onSave, onDelete }: Props) {
  const { settings } = useTheme();
  const [amount, setAmount] = useState<number | null>(null);
  const [currency, setCurrency] = useState(settings.currency);
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(budgetSchema, { amount });

  useEffect(() => {
    if (open) {
      setAmount(budget?.weeklyAmount ?? null);
      setCurrency(budget?.currency ?? settings.currency);
      setSaving(false);
      reset();
    }
  }, [open, budget, settings.currency, reset]);

  const isUsd = currency === "$";
  const valid = !!amount && amount > 0;
  const save = () => {
    if (!validate() || amount === null) return;
    void run(() => onSave({ weeklyAmount: amount, currency }));
  };

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
      onOpenChange(false);
    } catch {
      // The page-level handler shows the relevant toast and keeps the dialog open.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Haftalik limit</DialogTitle>
          <DialogDescription>Bir haftada ko'pi bilan qancha sarflamoqchisiz?</DialogDescription>
        </DialogHeader>
        <form noValidate className="space-y-3 pt-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label required>Limit miqdori</Label>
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
              value={amount}
              onChange={(val) => setAmount(val)}
              formatter={(val) => (val ? Number(val).toLocaleString() : "")}
              parser={(val) => (val ? Number(val.replace(/[^\d]/g, "")) : 0)}
              placeholder="0"
              addonBefore={isUsd ? "$" : undefined}
              addonAfter={!isUsd ? "so'm" : undefined}
              size="large"
              style={{ width: "100%" }}
              status={errors.amount ? "error" : undefined}
            />
            <FieldError message={errors.amount} className="!mt-1" />
          </div>

          {/* Always shown (dashes until an amount is in), so the dialog never grows as you type. */}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-secondary/60 px-2 py-2">
                <div className="text-[11px] text-muted-foreground">Kunlik</div>
                <div className="text-sm font-bold tabular-nums">{valid ? formatMoney(amount / 7, currency) : "—"}</div>
              </div>
              <div className="rounded-xl bg-secondary/60 px-2 py-2">
                <div className="text-[11px] text-muted-foreground">Oylik (shu oy, {getDaysInMonth(new Date())} kun)</div>
                <div className="text-sm font-bold tabular-nums">{valid ? formatMoney(monthlyFromWeekly(amount), currency) : "—"}</div>
              </div>
            </div>
          <p className="text-xs text-muted-foreground">
            Faqat shu valyutadagi xarajatlar limitga hisoblanadi.
          </p>
          <button type="submit" hidden />
        </form>
        <DialogFooter className="gap-2 sm:gap-2">
          {budget && (
            <Button variant="ghost" className="text-destructive hover:text-destructive sm:mr-auto" disabled={saving}
              onClick={() => run(onDelete)}>
              O'chirish
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Bekor qilish</Button>
          <Button disabled={saving} onClick={save}>
            {saving ? "Saqlanmoqda..." : "Saqlash"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
