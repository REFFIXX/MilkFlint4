// Country, city and server pickers for a Burrow tunnel. The provider list
// comes from Burrow's cache; when that list is missing the same fields stay
// editable as codes so a tunnel can still be saved.
import { XIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Field } from '@/components/field';
import { SearchSelect, type SearchOption } from '@/components/search-select';
import { Input } from '@/components/ui/input';
import { type BurrowCountry, type BurrowRelay, getBurrowServers } from './api';

function countryName(code: string, fallback: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? fallback;
  } catch {
    return fallback;
  }
}

function locationOptions(countries: readonly BurrowCountry[]): SearchOption[] {
  const options: SearchOption[] = [];
  for (const country of countries) {
    const name = countryName(country.code, country.display_name ?? country.name ?? country.code);
    options.push({
      value: country.code,
      label: `${name} (${country.code})`,
      keywords: `${country.code} ${name}`,
    });
    for (const city of country.cities ?? []) {
      const cityName = city.name === undefined || city.name === '' ? city.code : city.name;
      options.push({
        value: city.code,
        label: `${cityName}, ${name}`,
        keywords: `${city.code} ${cityName} ${country.code} ${name}`,
      });
    }
  }
  return options;
}

function cityOptions(countries: readonly BurrowCountry[], country: string): SearchOption[] {
  const match = countries.find((c) => c.code === country);
  return (match?.cities ?? []).map((city) => ({
    value: city.code,
    label: city.name === undefined || city.name === '' ? city.code : city.name,
    keywords: city.code,
  }));
}

export function LocationListField({
  id,
  label,
  hint,
  why,
  value,
  draft,
  countries,
  onDraft,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  why?: ReactNode;
  value: readonly string[];
  draft: string | undefined;
  countries: readonly BurrowCountry[] | undefined;
  onDraft: (raw: string) => void;
  onChange: (next: string[]) => void;
}): ReactElement {
  const options = useMemo(() => (countries === undefined ? [] : locationOptions(countries)), [countries]);
  const ready = options.length > 0;
  const add = (code: string): void => {
    if (code === '' || value.includes(code)) return;
    onChange([...value, code]);
    onDraft([...value, code].join(', '));
  };
  return (
    <Field id={id} label={label} hint={hint} why={why}>
      {ready ? (
        <div className="flex flex-col gap-2">
          {value.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {value.map((code) => (
                <span key={code} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs">
                  {options.find((o) => o.value === code)?.label ?? code}
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${code}`}
                    onClick={() => {
                      const next = value.filter((item) => item !== code);
                      onChange(next);
                      onDraft(next.join(', '));
                    }}
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <SearchSelect
            id={id}
            options={options.filter((o) => !value.includes(o.value))}
            value=""
            placeholder="Add a country or city"
            onChange={add}
          />
        </div>
      ) : (
        <Input
          id={id}
          value={draft ?? value.join(', ')}
          onChange={(event) => {
            onDraft(event.target.value);
          }}
        />
      )}
    </Field>
  );
}

export function CountryCityFields({
  instance,
  country,
  city,
  countries,
  onCountry,
  onCity,
}: {
  instance: string;
  country: string;
  city: string;
  countries: readonly BurrowCountry[] | undefined;
  onCountry: (value: string | null) => void;
  onCity: (value: string | null) => void;
}): ReactElement {
  const countryOpts = useMemo(() => {
    if (countries === undefined) return [];
    return [
      { value: '', label: 'Any country' },
      ...countries.map((c) => ({
        value: c.code,
        label: `${countryName(c.code, c.display_name ?? c.name ?? c.code)} (${c.code})`,
        keywords: c.code,
      })),
    ];
  }, [countries]);
  const cities = useMemo(
    () => (countries === undefined || country === '' ? [] : cityOptions(countries, country)),
    [countries, country],
  );
  return (
    <>
      <Field
        id={`burrow-country-${instance}`}
        label="Country"
        hint="Optional country used by provider location selection. Leave empty to let Burrow pick."
      >
        {countryOpts.length > 1 ? (
          <SearchSelect
            id={`burrow-country-${instance}`}
            options={countryOpts}
            value={country}
            placeholder="Any country"
            onChange={(value) => {
              onCountry(value.length > 0 ? value : null);
              onCity(null);
            }}
          />
        ) : (
          <Input
            id={`burrow-country-${instance}`}
            maxLength={2}
            value={country}
            onChange={(event) => {
              onCountry(event.target.value.length > 0 ? event.target.value : null);
            }}
          />
        )}
      </Field>
      <Field id={`burrow-city-${instance}`} label="City" hint="Optional city in the chosen country.">
        {cities.length > 0 ? (
          <SearchSelect
            id={`burrow-city-${instance}`}
            options={[{ value: '', label: 'Any city' }, ...cities]}
            value={city}
            placeholder="Any city"
            onChange={(value) => {
              onCity(value.length > 0 ? value : null);
            }}
          />
        ) : (
          <Input
            id={`burrow-city-${instance}`}
            value={city}
            onChange={(event) => {
              onCity(event.target.value.length > 0 ? event.target.value : null);
            }}
          />
        )}
      </Field>
    </>
  );
}

export function ServerField({
  id,
  label,
  hint,
  account,
  locations,
  countries,
  hopMode,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  account: string | null;
  locations: readonly string[];
  countries: readonly BurrowCountry[] | undefined;
  hopMode: string;
  value: string;
  onChange: (value: string) => void;
}): ReactElement {
  const [loaded, setLoaded] = useState<{ key: string; relays: BurrowRelay[] }>();
  const codes = locations.length > 0 ? locations : (countries ?? []).map((c) => c.code);
  const codeKey = codes.join(',');
  const relays = loaded?.key === codeKey ? loaded.relays : undefined;

  useEffect(() => {
    if (account === null || account === '' || codeKey === '') return;
    let cancelled = false;
    void getBurrowServers(account, codeKey.split(','), hopMode)
      .then((list) => {
        if (!cancelled) setLoaded({ key: codeKey, relays: list });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: codeKey, relays: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [account, hopMode, codeKey]);

  const listed = relays !== undefined && relays.length > 0;
  const options = (relays ?? []).map((relay) => ({
    value: relay.id,
    label: relay.name === undefined || relay.name === '' ? relay.id : `${relay.name} (${relay.id})`,
    keywords: `${relay.id} ${relay.city ?? ''} ${relay.country ?? ''}`,
  }));
  if (listed && value !== '' && !options.some((o) => o.value === value)) {
    options.unshift({ value, label: `${value} (saved)`, keywords: value });
  }

  return (
    <Field id={id} label={label} hint={hint}>
      {listed ? (
        <SearchSelect id={id} options={options} value={value} placeholder="Choose a server" onChange={onChange} />
      ) : (
        <Input
          id={id}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}
