import * as XLSX from 'xlsx';
import { FUNCOES_TABELA_HH, chaveNome } from '@/lib/rdo';

/**
 * Lê a planilha de valores no formato "VALORES_2027.xlsx":
 *  - aba HH: clientes nas linhas; funções nas colunas (Hora / 0,5 / 1)
 *  - aba FERRAMENTAS: NOME, R$/DIA, R$/QUINZENA, R$/MÊS
 *  - aba INSUMOS: NOME, UN, VALOR
 *  - aba ANDAIMES: COMPRIMENTO, LARGURA, ALTURA, R$/DIA, R$/QUINZENA, R$/MÊS
 */

export interface ImportacaoValores {
  hh: { cliente_nome: string; funcao: string; valor_hora: number }[];
  locacao: { nome: string; categoria: 'ferramenta' | 'andaime'; valor_dia: number; valor_quinzena: number | null; valor_mes: number | null }[];
  insumos: { nome: string; unidade: string; valor: number }[];
  avisos: string[];
}

type Linha = (string | number | null | undefined)[];

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  const n = Number(txt(v).replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const chave = (v: unknown) => chaveNome(txt(v)).toLowerCase();
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Nome como está na planilha, em maiúsculas (mantém acentos). */
const nomeUp = (v: unknown) => txt(v).toLocaleUpperCase('pt-BR');

function funcaoDoCabecalho(cab: string): string | null {
  const c = chave(cab);
  if (!c) return null;
  if (c.includes('encarregado')) return 'Encarregado';
  if (c.includes('oficial')) return 'Oficial';
  if (c.includes('ajudante') || c.includes('servente')) return 'Ajudante';
  if (c.includes('serralheiro') || c.includes('telhadista')) return 'Serralheiro / Telhadista';
  if (c.includes('seguranca') || c.includes('tec. seg') || c.includes('tst')) return 'Téc. Segurança';
  if (c.includes('alpinista') && /n\s*1|nivel 1/.test(c)) return 'Alpinista N1';
  if (c.includes('alpinista') && /n\s*2|nivel 2/.test(c)) return 'Alpinista N2';
  return null;
}

const aba = (wb: XLSX.WorkBook, nome: string) => {
  const real = wb.SheetNames.find((n) => chave(n) === chave(nome));
  return real ? (XLSX.utils.sheet_to_json(wb.Sheets[real], { header: 1, raw: true, defval: null }) as Linha[]) : null;
};

export function lerPlanilhaValores(buffer: ArrayBuffer): ImportacaoValores {
  const wb = XLSX.read(buffer, { type: 'array' });
  const out: ImportacaoValores = { hh: [], locacao: [], insumos: [], avisos: [] };

  // --- HH
  const hh = aba(wb, 'HH');
  if (!hh) out.avisos.push('Aba "HH" não encontrada.');
  else {
    const iCab = hh.findIndex((l) => l.some((c) => funcaoDoCabecalho(txt(c)) === 'Encarregado'));
    if (iCab < 0) out.avisos.push('Na aba HH não achei a linha com os nomes das funções.');
    else {
      const colunas: { col: number; funcao: string }[] = [];
      hh[iCab].forEach((c, col) => {
        const f = funcaoDoCabecalho(txt(c));
        if (f && !colunas.some((x) => x.funcao === f)) colunas.push({ col, funcao: f });
      });
      for (let i = iCab + 1; i < hh.length; i++) {
        const cliente = txt(hh[i][0]);
        if (!cliente) continue;
        const k = chave(cliente);
        if (k.startsWith('adicional') || k.startsWith('sabado') || k.startsWith('domingo') || k === 'hora') continue;
        colunas.forEach(({ col, funcao }) => {
          const v = num(hh[i][col]);
          if (Number.isFinite(v) && v > 0) out.hh.push({ cliente_nome: nomeUp(cliente), funcao, valor_hora: r2(v) });
        });
      }
      const faltam = FUNCOES_TABELA_HH.filter((f) => !colunas.some((c) => c.funcao === f));
      if (faltam.length) out.avisos.push(`Funções não encontradas na aba HH: ${faltam.join(', ')}.`);
    }
  }

  // --- FERRAMENTAS
  const fer = aba(wb, 'FERRAMENTAS');
  if (fer) {
    const iCab = fer.findIndex((l) => chave(l[0]) === 'nome');
    for (let i = iCab + 1; iCab >= 0 && i < fer.length; i++) {
      const nome = txt(fer[i][0]);
      const dia = num(fer[i][1]);
      if (!nome || !(dia > 0)) continue;
      const q = num(fer[i][2]);
      const m = num(fer[i][3]);
      out.locacao.push({ nome: nomeUp(nome), categoria: 'ferramenta', valor_dia: r2(dia), valor_quinzena: q > 0 ? r2(q) : null, valor_mes: m > 0 ? r2(m) : null });
    }
  }

  // --- ANDAIMES
  const and = aba(wb, 'ANDAIMES');
  if (and) {
    const iCab = and.findIndex((l) => chave(l[0]).startsWith('comprimento'));
    for (let i = iCab + 1; iCab >= 0 && i < and.length; i++) {
      const [c, l, a, d, q, m] = and[i].map(num);
      if (!(c > 0) || !(d > 0)) break;
      const f = (x: number) => x.toLocaleString('pt-BR');
      out.locacao.push({
        nome: `ANDAIME MULTIDIRECIONAL ${f(c)} X ${f(l)} X ${f(a)} M`,
        categoria: 'andaime',
        valor_dia: r2(d),
        valor_quinzena: q > 0 ? r2(q) : null,
        valor_mes: m > 0 ? r2(m) : null,
      });
    }
  }

  // --- INSUMOS
  const ins = aba(wb, 'INSUMOS');
  if (ins) {
    const iCab = ins.findIndex((l) => chave(l[0]) === 'nome');
    for (let i = iCab + 1; iCab >= 0 && i < ins.length; i++) {
      const nome = txt(ins[i][0]);
      const v = num(ins[i][2]);
      if (!nome || !(v > 0)) continue;
      out.insumos.push({ nome: nomeUp(nome), unidade: nomeUp(txt(ins[i][1]) || 'UN'), valor: r2(v) });
    }
  }

  return out;
}
