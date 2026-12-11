import React, { useState } from 'react';
import { formatPhoneInput, isValidPkMobile, PHONE_ERROR, PHONE_PLACEHOLDER } from '../phone.js';

/* Phone field with the owner-requested Pakistani format: typing
   auto-formats to 03XX-XXXXXXX, a pasted +92… number converts to
   the local form, mobile gets the numeric keypad, and a clear
   validation message shows under the field once the user leaves
   it with an invalid (non-empty, or empty-when-required) number.
   The server re-validates and stores the same canonical form. */
export default function PhoneInput({ value, onChange, required = false, placeholder = PHONE_PLACEHOLDER, autoComplete = 'tel' }) {
  const [touched, setTouched] = useState(false);
  const v = String(value ?? '');
  const invalid = touched && ((required && !v.trim()) || (v.trim() !== '' && !isValidPkMobile(v)));
  return (
    <>
      <input
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={v}
        required={required}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(formatPhoneInput(e.target.value))}
        onBlur={() => setTouched(true)}
      />
      {invalid && <div className="error" style={{ marginTop: 4 }}>{PHONE_ERROR}</div>}
    </>
  );
}
