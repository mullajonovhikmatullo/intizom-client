import { FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, isSessionExpiredError } from "@/lib/api";
import { changePassword } from "@/lib/auth";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

const passwordSchema = yup.object({
  currentPassword: yup.string().required("Joriy parolni kiriting"),
  newPassword: yup
    .string()
    .required("Yangi parolni kiriting")
    .min(MIN_LENGTH, `Kamida ${MIN_LENGTH} ta belgi bo'lishi kerak`)
    .max(MAX_LENGTH, `Ko'pi bilan ${MAX_LENGTH} ta belgi`)
    .test("differs", "Yangi parol joriy paroldan farq qilishi kerak",
      (value, ctx) => !value || value !== ctx.parent.currentPassword),
  confirmPassword: yup
    .string()
    .required("Yangi parolni qayta kiriting")
    .oneOf([yup.ref("newPassword")], "Parollar mos kelmadi"),
});

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  visible: boolean;
  onToggleVisible: () => void;
  error?: string;
}

function PasswordField({ id, label, value, onChange, autoComplete, visible, onToggleVisible, error }: PasswordFieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          maxLength={MAX_LENGTH}
          className="pr-10"
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
        />
        <button
          type="button"
          onClick={onToggleVisible}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          aria-label={visible ? "Parolni yashirish" : "Parolni ko'rsatish"}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      <FieldError id={`${id}-error`} message={error} className="!mt-1" />
    </div>
  );
}

export function ChangePasswordDialog({ open, onOpenChange }: Props) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [currentError, setCurrentError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(passwordSchema, {
    currentPassword, newPassword, confirmPassword,
  });

  useEffect(() => {
    if (open) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswords(false);
      setCurrentError(undefined);
      setSaving(false);
      reset();
    }
  }, [open, reset]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !validate()) return;

    setSaving(true);
    setCurrentError(undefined);
    try {
      await changePassword(currentPassword, newPassword);
      toast.success("Parol muvaffaqiyatli o'zgartirildi");
      onOpenChange(false);
    } catch (error) {
      if (isSessionExpiredError(error)) return;

      if (error instanceof ApiError && error.code === "INVALID_CURRENT_PASSWORD") {
        setCurrentError("Joriy parol noto'g'ri");
        return;
      }

      if (error instanceof ApiError && error.code === "RATE_LIMITED") {
        toast.error("Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring");
        return;
      }

      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
        return;
      }

      toast.error(error instanceof Error ? error.message : "Parolni o'zgartirib bo'lmadi");
    } finally {
      setSaving(false);
    }
  };

  const toggleVisible = () => setShowPasswords((v) => !v);

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Parolni o'zgartirish</DialogTitle>
          <DialogDescription>Joriy parolingizni va yangi parolni kiriting.</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={handleSubmit} className="space-y-1 pt-2">
          <PasswordField
            id="current-password"
            label="Joriy parol"
            value={currentPassword}
            onChange={(v) => {
              setCurrentPassword(v);
              setCurrentError(undefined);
            }}
            autoComplete="current-password"
            visible={showPasswords}
            onToggleVisible={toggleVisible}
            error={errors.currentPassword ?? currentError}
          />
          <PasswordField
            id="new-password"
            label="Yangi parol"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            visible={showPasswords}
            onToggleVisible={toggleVisible}
            error={errors.newPassword}
          />
          <PasswordField
            id="confirm-password"
            label="Yangi parolni tasdiqlang"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            visible={showPasswords}
            onToggleVisible={toggleVisible}
            error={errors.confirmPassword}
          />
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saqlanmoqda..." : "Saqlash"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
