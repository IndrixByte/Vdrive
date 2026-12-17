import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Globe2, Search } from "lucide-react";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";

import countryNames from "./countryNames.json";
const countries = getCountries()
  .map((iso) => ({ iso, name: countryNames[iso as keyof typeof countryNames] ?? iso, code: getCountryCallingCode(iso) }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export function localCountry() {
  const region = (navigator.languages ?? [navigator.language])
    .map((language) => language.match(/-([A-Z]{2})(?:-|$)/)?.[1])
    .find((code) => countries.some((country) => country.iso === code));
  return countries.find((country) => country.iso === region)?.iso;
}

export function normalizePhone(value: string, region: CountryCode | undefined) {
  const number = parsePhoneNumberFromString(value.trim(), { defaultCountry: region, extract: false });
  return number?.isPossible() && !number.ext ? number.number : undefined;
}

export function PhoneField({ region, onRegion, value, onValue, invalid }: {
  region: CountryCode | undefined;
  onRegion: (region: CountryCode) => void;
  value: string;
  onValue: (value: string) => void;
  invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const searchInput = useRef<HTMLInputElement>(null);
  const countryButton = useRef<HTMLButtonElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const chosen = countries.find((country) => country.iso === region);
  const term = search.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const digits = term.replace(/^\+\s*/, "");
  const matches = countries.filter((country) =>
    /^\d+$/.test(digits)
      ? country.code.startsWith(digits)
      : country.name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").includes(term) || country.iso.toLowerCase() === term,
  );

  useEffect(() => {
    if (open) searchInput.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`country-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function choose(country: (typeof countries)[number]) {
    onRegion(country.iso);
    setOpen(false);
    phoneInput.current?.focus();
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      countryButton.current?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const offset = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.max(0, Math.min(matches.length - 1, active + offset)));
    } else if (event.key === "Enter") {
      if (matches[active]) choose(matches[active]);
    } else {
      return;
    }
    event.preventDefault();
  }

  return (
    <div className="vd-field">
      <label htmlFor="vd-phone">Phone number</label>
      <div className="vd-phone-fields">
        <div className="vd-region" onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}>
          <button className="vd-control vd-region-button" type="button" ref={countryButton}
            aria-label={chosen ? `Country code, ${chosen.name} +${chosen.code}` : "Choose country code"}
            aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? "country-options" : undefined}
            onClick={() => {
              setSearch("");
              setActive(0);
              setOpen(!open);
            }}>
            <Globe2 size={16} />
            {chosen ? `+${chosen.code}` : "Code"}
            <ChevronDown size={14} />
          </button>
          {open && (
            <div className="vd-country-menu">
              <div className="vd-country-search">
                <Search size={16} />
                <input ref={searchInput} className="vd-input" placeholder="Country or code"
                  role="combobox" aria-label="Search country or calling code" aria-expanded="true"
                  aria-controls="country-options" aria-autocomplete="list"
                  aria-activedescendant={matches[active] ? `country-option-${active}` : undefined}
                  value={search} autoComplete="off" onKeyDown={onSearchKey} onChange={(event) => {
                    setSearch(event.target.value);
                    setActive(0);
                  }} />
              </div>
              <ul id="country-options" role="listbox" aria-label="Countries and calling codes">
                {matches.map((country, index) => (
                  <li key={country.iso} id={`country-option-${index}`} role="option"
                    aria-selected={chosen?.iso === country.iso} className={active === index ? "is-active" : ""}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => choose(country)}>
                    <span>{country.name}</span><b>+{country.code}</b>
                  </li>
                ))}
              </ul>
              {matches.length === 0 && <p role="status">No countries found.</p>}
            </div>
          )}
        </div>
        <input id="vd-phone" ref={phoneInput} className="vd-input" required type="tel"
          autoComplete="tel" value={value} aria-invalid={invalid || undefined}
          aria-describedby="vd-phone-hint" placeholder={chosen ? "Your phone number" : "+ country code and number"}
          onChange={(event) => onValue(event.target.value)} />
      </div>
      <small id="vd-phone-hint" className={invalid ? "vd-field-error" : undefined}>
        {invalid ? "Enter a valid number or paste the full international number."
          : chosen ? chosen.name : "Choose a country or paste a number beginning with +."}
      </small>
    </div>
  );
}
