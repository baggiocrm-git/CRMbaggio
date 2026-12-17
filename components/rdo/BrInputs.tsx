'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

/*
 * Campos de data e hora no padrão brasileiro, independentes do idioma do navegador.
 * (O <input type="date"/"time"> nativo segue o idioma do Windows/Chrome e
 *  aparece como mm/dd/aaaa e AM/PM em sistemas em inglês.)
 */

const isoParaBr = (iso: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

const brParaIso = (br: string) => {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d));
  if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(mo) - 1 || dt.getDate() !== Number(d)) return null;
  return `${y}-${mo}-${d}`;
};

const mascaraData = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

/** Data dd/mm/aaaa. `value` e `onChange` usam o formato do banco (aaaa-mm-dd). */
export function DateInputBR({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [texto, setTexto] = useState(isoParaBr(value));
  const [invalida, setInvalida] = useState(false);
  const nativo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTexto(isoParaBr(value));
    setInvalida(false);
  }, [value]);

  const mudar = (v: string) => {
    const m = mascaraData(v);
    setTexto(m);
    if (m.length === 10) {
      const iso = brParaIso(m);
      setInvalida(!iso);
      if (iso) onChange(iso);
    } else {
      setInvalida(false);
    }
  };

  return (
    <div className="relative">
      <input
        disabled={disabled}
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        value={texto}
        onChange={(e) => mudar(e.target.value)}
        onBlur={() => {
          if (texto.length !== 10 || !brParaIso(texto)) {
            setTexto(isoParaBr(value));
            setInvalida(false);
          }
        }}
        className={`${className || ''} pr-8 ${invalida ? 'ring-1 ring-rose-500' : ''}`}
      />
      <button
        type="button"
        disabled={disabled}
        tabIndex={-1}
        title="Abrir calendário"
        onClick={() => {
          const el = nativo.current;
          if (!el) return;
          try {
            (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
          } catch {
            el.focus();
          }
        }}
        className="absolute inset-y-0 right-2 flex items-center text-slate-500 hover:text-[#d4ff3f] disabled:opacity-40"
      >
        <Calendar size={14} />
      </button>
      {/* calendário nativo invisível, só para escolher a data clicando */}
      <input
        ref={nativo}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ''}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
      />
    </div>
  );
}

const mascaraHora = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}:${d.slice(2)}`;
};

const horaValida = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** Hora 24h (HH:MM), sem AM/PM. Vazio = em branco. */
export function TimeInput24({
  value,
  onChange,
  disabled,
  className,
  placeholder = '--:--',
}: {
  value: string | null | undefined;
  onChange: (hhmm: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const atual = (value || '').slice(0, 5);
  const [texto, setTexto] = useState(atual);
  const [invalida, setInvalida] = useState(false);

  useEffect(() => {
    setTexto((value || '').slice(0, 5));
    setInvalida(false);
  }, [value]);

  const mudar = (v: string) => {
    const m = mascaraHora(v);
    setTexto(m);
    if (m === '') {
      setInvalida(false);
      onChange('');
    } else if (m.length === 5) {
      const ok = horaValida(m);
      setInvalida(!ok);
      if (ok) onChange(m);
    }
  };

  return (
    <input
      disabled={disabled}
      inputMode="numeric"
      placeholder={placeholder}
      value={texto}
      onChange={(e) => mudar(e.target.value)}
      onBlur={() => {
        if (texto.length === 1 || texto.length === 2) {
          // "7" → 07:00, "13" → 13:00
          const h = Number(texto);
          if (h >= 0 && h <= 23) {
            const v = `${String(h).padStart(2, '0')}:00`;
            setTexto(v);
            onChange(v);
            return;
          }
        }
        if (texto && !horaValida(texto)) {
          setTexto(atual);
          setInvalida(false);
        }
      }}
      className={`${className || ''} text-center tabular-nums ${invalida ? 'ring-1 ring-rose-500' : ''}`}
    />
  );
}
