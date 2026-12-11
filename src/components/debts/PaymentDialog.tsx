import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { InputNumber } from "antd";
import { Debt, DebtPayment } from "@/lib/types";
import { todayKey } from "@/lib/date";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { amountSchema } from "@/lib/validation";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  debt: Debt;
  remaining: number;
  onSave: (payment: Omit<DebtPayment, "id">) => void | Promise<void>;
}

export function PaymentDialog({ open, onOpenChange, debt, remaining, onSave }: Props) {
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const isUsd = debt.currency === "$";
  const fmt = (val: number) =>
    isUsd ? `$${val.toFixed(2)}` : `${Math.round(val).toLocaleString()}${debt.currency}`;

  const schema = useMemo(
    () => yup.object({
      amount: amountSchema.max(remaining, `Qoldiqdan oshmasin: ${fmt(remaining)}`),
      note: yup.string().max(1000, "Izoh juda uzun"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [remaining, isUsd]
  );
  const validation = useFormValidation(schema, { amount, note });
  const { errors } = validation;
  const reset = () => { setAmount(null); setNote(""); setSaving(false); validation.reset(); };

  const handleOpenChange = (o: boolean) => {
    onOpenChange(o);
    if (!o) reset();
  };

  const submit = async () => {
    if (!validation.validate() || amount === null) return;
    setSaving(true);
    try {
      await onSave({
        amount,
        date: todayKey(),
        note: note.trim() || undefined,
      });
      reset();
      onOpenChange(false);
    } catch {
      // The page-level save handler shows the relevant toast and keeps the dialog open.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>To'lov qo'shish</DialogTitle>
        </DialogHeader>

        <form noValidate className="space-y-3 pt-1" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {/* Info strip */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
            <span className="min-w-0 truncate font-medium">{debt.person}</span>
            <span className="shrink-0 text-muted-foreground">
              Qoldi: <span className="break-all font-semibold text-foreground tabular-nums">{fmt(remaining)}</span>
            </span>
          </div>

          {/* Quick fill buttons */}
          <div className="flex gap-2">
            {[0.25, 0.5, 1].map((ratio) => {
              const val = Math.round(remaining * ratio * (isUsd ? 100 : 1)) / (isUsd ? 100 : 1);
              return (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAmount(val)}
                  className="flex min-w-0 flex-1 flex-col items-center rounded-lg border border-border px-1 py-1.5 text-xs font-medium hover:bg-muted transition-colors"
                >
                  <span>{ratio === 1 ? "To'liq" : `${ratio * 100}%`}</span>
                  <span className="w-full truncate text-center text-[10px] text-muted-foreground tabular-nums">{fmt(val)}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <Label required>To'lov miqdori</Label>
            <InputNumber
              min={0}
              value={amount}
              onChange={(val) => setAmount(val)}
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
              status={errors.amount ? "error" : undefined}
            />
            <FieldError message={errors.amount} className="!mt-1" />
          </div>

          <div className="space-y-2">
            <Label>Izoh</Label>
            <Input
              placeholder="mas. Aprel oyi uchun"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={!!errors.note}
            />
            <FieldError message={errors.note} className="!mt-1" />
          </div>
          <button type="submit" hidden />
        </form>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Bekor qilish</Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saqlanmoqda..." : "To'lovni saqlash"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
