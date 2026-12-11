// 4-digit numeric OTP field: digits only, mobile number pad, keeps leading zeros.
export default function OtpInput({ value, onChange, placeholder = '4-digit OTP', className = '', autoFocus = false }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{4}"
      title="Enter the 4-digit code"
      maxLength={4}
      required
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      placeholder={placeholder}
      className={`min-w-0 font-mono tracking-[0.3em] placeholder:tracking-normal placeholder:font-sans ${className}`}
    />
  );
}
