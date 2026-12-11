import { FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { isAuthenticated, register } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { BrandLogo } from "@/components/BrandLogo";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { emailSchema } from "@/lib/validation";

const registerSchema = yup.object({
  name: yup.string().trim().required("Ismingizni kiriting").max(120, "Ism juda uzun"),
  email: emailSchema,
  password: yup.string().required("Parolni kiriting")
    .min(8, "Kamida 8 ta belgi bo'lishi kerak").max(128, "Ko'pi bilan 128 ta belgi"),
});

export default function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // The server's answer for an email that is taken, shown under the field.
  const [emailTaken, setEmailTaken] = useState<string>();
  const { errors, validate } = useFormValidation(registerSchema, { name, email, password });

  if (isAuthenticated()) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!validate()) return;

    setLoading(true);
    try {
      const user = await register(trimmedName, trimmedEmail, password);
      toast.success(`Xush kelibsiz, ${user.name}!`);
      navigate("/", { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMAIL_ALREADY_EXISTS") {
        setEmailTaken("Bu email bilan hisob allaqachon mavjud");
        return;
      }

      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
        return;
      }

      toast.error(error instanceof Error ? error.message : "Ro'yxatdan o'tish muvaffaqiyatsiz");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="flex justify-center">
            <BrandLogo size="lg" />
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Yangi hisob yaratib davom eting
          </p>
        </div>

        <Card className="p-6">
          <form noValidate onSubmit={onSubmit} className="space-y-1">
            <div className="space-y-2">
              <Label htmlFor="name" required>Ism</Label>
              <Input
                id="name"
                type="text"
                placeholder="Ismingiz"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                aria-invalid={!!errors.name}
                aria-describedby="name-error"
              />
              <FieldError id="name-error" message={errors.name} className="!mt-1" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" required>Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setEmailTaken(undefined); }}
                autoComplete="email"
                aria-invalid={!!(errors.email ?? emailTaken)}
                aria-describedby="email-error"
              />
              <FieldError id="email-error" message={errors.email ?? emailTaken} className="!mt-1" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" required>Parol</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Kamida 8 ta belgi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className="pr-10"
                  aria-invalid={!!errors.password}
                  aria-describedby="password-error"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <FieldError id="password-error" message={errors.password} className="!mt-1" />
            </div>
            <Button type="submit" className="!mt-3 w-full" disabled={loading}>
              {loading ? "Yaratilmoqda..." : "Ro'yxatdan o'tish"}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Hisobingiz bormi?{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Kirish
          </Link>
        </p>
      </div>
    </div>
  );
}
