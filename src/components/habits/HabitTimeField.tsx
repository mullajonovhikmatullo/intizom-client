import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

interface Props {
  id?: string;
  value?: string; // HH:mm, or undefined for "no time"
  onChange: (value: string | undefined) => void;
}

/** Shows digits as typed, adding the colon after the hour: "073" -> "07:3". */
function format(digits: string) {
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/** A complete, in-range time, or null. "7" and "07" mean 07:00; "730" means 07:30. */
function parse(digits: string): string | null {
  if (!digits) return null;
  const padded = digits.length <= 2 ? `${digits.padStart(2, "0")}00` : digits.padStart(4, "0");
  const h = Number(padded.slice(0, 2));
  const m = Number(padded.slice(2, 4));
  if (h > 23 || m > 59) return null;
  return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`;
}

/** A plain, editable HH:mm field. Empty means the habit has no set time. */
export function HabitTimeField({ id, value, onChange }: Props) {
  const [text, setText] = useState(value ?? "");
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value ?? "");
    setInvalid(false);
  }, [value]);

  const handleChange = (raw: string) => {
    let digits = raw.replace(/\D/g, "").slice(0, 4);
    // An hour can't start with 3-9, so "7" is taken as "07" and the next digit is a minute.
    if (/^[3-9]/.test(digits)) digits = `0${digits}`.slice(0, 4);
    setText(format(digits));
    setInvalid(false);
    if (!digits) onChange(undefined);
    else if (digits.length === 4) {
      const parsed = parse(digits);
      setInvalid(!parsed);
      if (parsed) onChange(parsed);
    }
  };

  // Finish a short entry ("7", "730") on blur; drop an impossible one back to the saved value.
  const handleBlur = () => {
    const digits = text.replace(/\D/g, "");
    if (!digits) return onChange(undefined);
    const parsed = parse(digits);
    if (parsed) {
      setText(parsed);
      setInvalid(false);
      onChange(parsed);
    } else {
      setText(value ?? "");
      setInvalid(false);
    }
  };

  return (
    <Input
      id={id}
      value={text}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      inputMode="numeric"
      autoComplete="off"
      placeholder="hh:mm"
      maxLength={5}
      aria-invalid={invalid}
      className={invalid ? "tabular-nums border-destructive focus-visible:ring-destructive" : "tabular-nums"}
    />
  );
}
