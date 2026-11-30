"use client";

import { useState } from "react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import { CITY_OPTIONS, isKnownCity } from "@/lib/constants/cities";
import { Input, Select } from "@/components/ui/input";

const OTHER_CITY_VALUE = "__OTHER__";

export function CitySelect({
  id,
  value,
  onChange,
  locale,
  t,
  required = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  locale: Locale;
  t: Dictionary;
  required?: boolean;
}) {
  // Tracks the moment the user picks "Other city" before typing a custom value.
  const [otherSelected, setOtherSelected] = useState(false);

  const hasCustomValue = Boolean(value) && !isKnownCity(value);
  const isCustom = hasCustomValue || (otherSelected && value === "");

  return (
    <div className="flex flex-col gap-2">
      <Select
        id={id}
        value={isCustom ? OTHER_CITY_VALUE : value}
        required={required}
        onChange={(event) => {
          const next = event.target.value;
          if (next === OTHER_CITY_VALUE) {
            setOtherSelected(true);
            onChange("");
            return;
          }
          setOtherSelected(false);
          onChange(next);
        }}
      >
        <option value="" disabled>
          —
        </option>
        {CITY_OPTIONS.map((city) => (
          <option key={city.value} value={city.value}>
            {locale === "uz" ? city.uz : city.ru}
          </option>
        ))}
        <option value={OTHER_CITY_VALUE}>{t.common.otherCity}</option>
      </Select>

      {isCustom ? (
        <Input
          id={`${id}-custom`}
          value={value}
          required={required}
          maxLength={120}
          placeholder={t.common.cityCustomPlaceholder}
          aria-label={t.auth.city}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : null}
    </div>
  );
}
