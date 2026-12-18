'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import FloatingPanel from '@/components/rdo/FloatingPanel';

export interface SearchOption {
  value: string;
  label: string;
  hint?: string;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/**
 * Campo de busca com sugestões: filtra enquanto digita, pela sequência de letras.
 * Ordem: começa com o texto > alguma palavra começa com o texto > contém o texto.
 */
export default function SearchSelect({
  value,
  options,
  onChange,
  placeholder,
  disabled,
  className,
  createLabel,
  onCreate,
}: {
  value: string;
  options: SearchOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  createLabel?: (texto: string) => string;
  onCreate?: (texto: string) => void;
}) {
  const selected = options.find((o) => o.value === value);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return options;
    const ranked: { o: SearchOption; rank: number }[] = [];
    options.forEach((o) => {
      const l = norm(o.label);
      let rank = -1;
      if (l.startsWith(q)) rank = 0;
      else if (l.split(/[\s\-./]+/).some((w) => w.startsWith(q))) rank = 1;
      else if (l.includes(q)) rank = 2;
      if (rank >= 0) ranked.push({ o, rank });
    });
    return ranked.sort((a, b) => a.rank - b.rank || a.o.label.localeCompare(b.o.label)).map((r) => r.o);
  }, [options, query]);

  const showCreate = Boolean(onCreate);
  const total = filtered.length + (showCreate ? 1 : 0);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (boxRef.current && !boxRef.current.contains(alvo) && !listRef.current?.contains(alvo)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (idx: number) => {
    if (idx < filtered.length) {
      onChange(filtered[idx].value);
    } else if (onCreate) {
      onCreate(query.trim());
    }
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(total - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && total > 0) {
        e.preventDefault();
        choose(active);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  // Destaca o trecho digitado no nome
  const highlight = (label: string) => {
    const q = norm(query);
    if (!q) return label;
    const i = norm(label).indexOf(q);
    if (i < 0) return label;
    return (
      <>
        {label.slice(0, i)}
        <span className="text-[#d4ff3f]">{label.slice(i, i + q.length)}</span>
        {label.slice(i + q.length)}
      </>
    );
  };

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          disabled={disabled}
          value={open ? query : selected?.label || (value && !selected ? value : '')}
          placeholder={selected?.label || placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
            setActive(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className={`${className || ''} pr-12`}
          autoComplete="off"
        />
        <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-1 text-slate-500">
          {value && !disabled && !open && (
            <button
              type="button"
              className="pointer-events-auto hover:text-rose-400"
              title="Limpar"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange('');
              }}
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown size={14} />
        </div>
      </div>

      {open && !disabled && (
        <FloatingPanel anchorRef={inputRef} panelRef={listRef}>
          {filtered.length === 0 && (
            <p className="px-3 py-2 text-xs text-slate-500">Nenhum cadastro encontrado para &quot;{query}&quot;.</p>
          )}
          {filtered.map((o, idx) => (
            <button
              key={o.value}
              type="button"
              data-idx={idx}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(idx)}
              onClick={() => choose(idx)}
              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                idx === active ? 'bg-[#2a2a2a]' : ''
              } ${o.value === value ? 'font-black text-[#d4ff3f]' : 'font-bold text-white'}`}
            >
              <span className="truncate">{highlight(o.label)}</span>
              {o.hint && <span className="shrink-0 text-[10px] font-normal text-slate-500">{o.hint}</span>}
            </button>
          ))}
          {showCreate && (
            <button
              type="button"
              data-idx={filtered.length}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(filtered.length)}
              onClick={() => choose(filtered.length)}
              className={`flex w-full items-center gap-2 border-t border-slate-800 px-3 py-2 text-left text-xs font-black text-[#d4ff3f] ${
                active === filtered.length ? 'bg-[#2a2a2a]' : ''
              }`}
            >
              <Plus size={13} /> {createLabel ? createLabel(query.trim()) : 'Cadastrar novo'}
            </button>
          )}
        </FloatingPanel>
      )}
    </div>
  );
}
