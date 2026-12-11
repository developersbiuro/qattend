import React, { useEffect, useRef, useState } from 'react';
import { formatPhoneInput, isValidPkMobile, PHONE_ERROR, PHONE_PLACEHOLDER } from '../phone.js';

/* Phone field with the owner-requested Pakistani format: typing
   auto-formats to 03XX-XXXXXXX, a pasted +92… number converts to
   the local form, mobile gets the numeric keypad, and the server
   re-validates and stores the same canonical form.

   Validation message timing (owner bug report 2026-12-11 — a red
   error sat under the EMPTY, untouched register field): the error
   shows only after the user leaves the field WITH (invalid)
   content, or after a submit attempt. Blurring an empty field,
   clearing the field, and a form reset after a successful save
   never show it. */
export default function PhoneInput({ value, onChange, required = false, placeholder = PHONE_PLACEHOLDER, autoComplete = 'tel' }) {
  const [blurredWithContent, setBlurredWithContent] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const v = String(value ?? '');
  const empty = v.trim() === '';
  const badFormat = !empty && !isValidPkMobile(v);

  /* Empty means "not started / cleared / just reset" — forget any
     earlier interaction so a fresh form never opens with an error.
     (A submit attempt on the empty field sets submitAttempted
     without changing the value, so this does not hide that.) */
  useEffect(() => {
    if (empty) { setBlurredWithContent(false); setSubmitAttempted(false); }
  }, [empty]);

  /* Native 'invalid' listener (the event does not bubble, so do not
     rely on React's synthetic onInvalid): a submit attempt flags the
     field and suppresses the browser bubble in favour of our message. */
  const inputRef = useRef(null);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    const onInvalid = (e) => { e.preventDefault(); setSubmitAttempted(true); };
    el.addEventListener('invalid', onInvalid);
    return () => el.removeEventListener('invalid', onInvalid);
  }, []);

  const invalid = (blurredWithContent && badFormat)
    || (submitAttempted && ((required && empty) || badFormat));
  return (
    <>
      <input
        ref={inputRef}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={v}
        required={required}
        pattern="03[0-9]{2}-[0-9]{7}"
        title={PHONE_ERROR}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(formatPhoneInput(e.target.value))}
        onBlur={() => { if (!empty) setBlurredWithContent(true); }}
      />
      {invalid && <div className="error" style={{ marginTop: 4 }}>{PHONE_ERROR}</div>}
    </>
  );
}
