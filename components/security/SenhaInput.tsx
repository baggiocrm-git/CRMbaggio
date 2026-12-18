'use client';

import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Campo de senha com o "olho" para mostrar/ocultar o que foi digitado. */
export default function SenhaInput({
  value,
  onChange,
  className = '',
  placeholder = '••••••••',
  icon,
  autoComplete,
  autoFocus,
  required,
  minLength,
  name,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  icon?: React.ReactNode;
  autoComplete?: string;
  autoFocus?: boolean;
  required?: boolean;
  minLength?: number;
  name?: string;
}) {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative group">
      {icon}
      <input
        type={ver ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} pr-12`}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required={required}
        minLength={minLength}
        name={name}
      />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition-colors hover:text-[#d4ff3f]"
        title={ver ? 'Ocultar senha' : 'Ver senha'}
        aria-label={ver ? 'Ocultar senha' : 'Ver senha'}
        tabIndex={-1}
      >
        {ver ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
