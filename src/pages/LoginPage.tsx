import { FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { isAuthenticated, login } from "@/lib/auth";
import { BrandLogo } from "@/components/BrandLogo";
import * as yup from "yup";
import { FieldError } from "@/components/ui/field-error";
import { useFormValidation } from "@/hooks/use-form-validation";
import { emailSchema } from "@/lib/validation";

const loginSchema = yup.object({
  email: emailSchema,
  password: yup.string().required("Parolni kiriting"),
});

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // The server's answer for a wrong email or password, shown under the password.
  const [credentialsError, setCredentialsError] = useState<string>();
  const { errors, validate } = useFormValidation(loginSchema, { email, password });

  if (isAuthenticated()) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      const user = await login(email.trim(), password, rememberMe);
      toast.success(`Xush kelibsiz, ${user.name}!`);
      navigate("/", { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_CREDENTIALS") {
        setCredentialsError("Email yoki parol noto'g'ri");
        return;
      }

      toast.error(error instanceof Error ? error.message : "Kirish muvaffaqiyatsiz");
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
            Davom etish uchun hisobingizga kiring
          </p>
        </div>

        <Card className="p-6">
          <form noValidate onSubmit={onSubmit} className="space-y-1">
            <div className="space-y-2">
              <Label htmlFor="email" required>Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="demo@discip.uz"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setCredentialsError(undefined); }}
                autoComplete="email"
                aria-invalid={!!errors.email}
                aria-describedby="email-error"
              />
              <FieldError id="email-error" message={errors.email} className="!mt-1" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" required>Parol</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setCredentialsError(undefined); }}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={!!(errors.password ?? credentialsError)}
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
              <FieldError id="password-error" message={errors.password ?? credentialsError} className="!mt-1" />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="remember-me"
                checked={rememberMe}
                onCheckedChange={(checked) => setRememberMe(checked === true)}
              />
              <Label htmlFor="remember-me" className="cursor-pointer text-sm font-normal">
                Meni eslab qol
              </Label>
            </div>
            <Button type="submit" className="!mt-4 w-full" disabled={loading}>
              {loading ? "Kirilmoqda..." : "Kirish"}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Hisobingiz yo'qmi?{" "}
          <Link to="/register" className="font-medium text-primary hover:underline">
            Ro'yxatdan o'tish
          </Link>
        </p>
      </div>
    </div>
  );
}
