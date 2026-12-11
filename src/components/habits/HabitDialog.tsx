import { useEffect, useState } from "react";
import { Habit } from "@/lib/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { InputNumber } from "antd";
import { HabitTimeField } from "./HabitTimeField";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";

const DEFAULT_TARGET_DAYS = 30;

const habitSchema = yup.object({
  title: yup.string().trim().required("Odat nomini kiriting").max(180, "Nom juda uzun"),
  targetDays: yup.number().typeError("Kunlar sonini kiriting").required("Kunlar sonini kiriting")
    .integer("Butun son kiriting").min(1, "Kamida 1 kun").max(3650, "Ko'pi bilan 3650 kun"),
});

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  habit?: Habit | null;
  onSave: (data: Omit<Habit, "id" | "createdAt"> & { id?: string }) => void | Promise<void>;
}

export function HabitDialog({ open, onOpenChange, habit, onSave }: Props) {
  const [title, setTitle] = useState("");
  const [time, setTime] = useState<string | undefined>(undefined);
  const [targetDays, setTargetDays] = useState<number | null>(DEFAULT_TARGET_DAYS);
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(habitSchema, { title, targetDays });

  useEffect(() => {
    if (open) {
      setTitle(habit?.title ?? "");
      setTime(habit?.time || undefined);
      setTargetDays(habit?.targetDays ?? DEFAULT_TARGET_DAYS);
      setSaving(false);
      reset();
    }
  }, [open, habit, reset]);

  const submit = async () => {
    if (!validate() || targetDays === null) return;
    setSaving(true);
    try {
      await onSave({ id: habit?.id, title: title.trim(), time: time || undefined, targetDays });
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
          <DialogTitle>{habit ? "Odatni tahrirlash" : "Yangi odat"}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-1 pt-2"
          onSubmit={(e) => { e.preventDefault(); void submit(); }}
        >
          <div className="space-y-2">
            <Label htmlFor="h-title" required>Nomi</Label>
            <Input id="h-title" placeholder="mas. 20 daqiqa o'qish" value={title} onChange={(e) => setTitle(e.target.value)}
              aria-invalid={!!errors.title} aria-describedby="h-title-error" />
            <FieldError id="h-title-error" message={errors.title} className="!mt-1" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="h-time">Vaqt</Label>
              <HabitTimeField id="h-time" value={time} onChange={setTime} />
              <FieldError className="!mt-1" />
            </div>
            <div className="space-y-2">
              <Label required>Maqsad muddati</Label>
              <InputNumber
                min={1}
                max={3650}
                value={targetDays}
                onChange={(val) => setTargetDays(val === null ? null : Number(val))}
                size="large"
                addonAfter="kun"
                style={{ width: "100%" }}
                status={errors.targetDays ? "error" : undefined}
              />
              <FieldError message={errors.targetDays} className="!mt-1" />
            </div>
          </div>
          {/* Lets Enter submit; the visible buttons are in the footer. */}
          <button type="submit" hidden />
        </form>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Bekor qilish</Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saqlanmoqda..." : habit ? "Saqlash" : "Yaratish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
