'use client';

import React from 'react';
import { OpcaoClima, Rdo, RdoFechamento, diaDaSemana, equipeTotalHoras, formatData, funcaoPadraoDe, iconeClima, mesAno } from '@/lib/rdo';
import { Assinaturas, Paper } from '@/components/rdo/RdoPaper';

const n2 = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v: number) => `R$${n2(v)}`;

interface Props {
  fechamento: Pick<RdoFechamento, 'numero' | 'cliente_nome' | 'solicitante_nome' | 'setor' | 'competencia'> &
    Partial<Pick<RdoFechamento, 'status' | 'decidido_por_nome' | 'decidido_em' | 'assinatura_img' | 'adicional_periculosidade'>>;
  rdos: Rdo[];
  clima: OpcaoClima[];
  empresa?: { nome?: string; cargo?: string };
}

/** Resumo mensal dos RDOs (página 2 do modelo). */
export default function FechamentoSheet({ fechamento, rdos, clima, empresa }: Props) {
  const ordenados = [...rdos].sort((a, b) => a.data.localeCompare(b.data) || a.numero.localeCompare(b.numero));
  const primeiro = ordenados[0]?.data;
  const ultimo = ordenados[ordenados.length - 1]?.data;

  // Horas totais por função
  const horas = new Map<string, number>();
  ordenados.forEach((r) =>
    r.equipe.forEach((e) => {
      const nome = funcaoPadraoDe(e.funcao) || e.funcao;
      horas.set(nome, (horas.get(nome) || 0) + equipeTotalHoras(e));
    })
  );
  const horasLista = Array.from(horas.entries());
  const horasLinhas: [string, number][][] = [];
  for (let i = 0; i < horasLista.length; i += 2) horasLinhas.push(horasLista.slice(i, i + 2));

  // Resumo do clima: quantos dias com cada tempo, manhã e tarde
  const tempos = new Map<string, { manha: number; tarde: number }>();
  ordenados.forEach((r) => {
    if (r.clima_manha_tempo) {
      const t = tempos.get(r.clima_manha_tempo) || { manha: 0, tarde: 0 };
      t.manha += 1;
      tempos.set(r.clima_manha_tempo, t);
    }
    if (r.clima_tarde_tempo) {
      const t = tempos.get(r.clima_tarde_tempo) || { manha: 0, tarde: 0 };
      t.tarde += 1;
      tempos.set(r.clima_tarde_tempo, t);
    }
  });

  const totalRdos = ordenados.reduce((acc, r) => acc + Number(r.total_geral || 0), 0);
  const totalMaoObra = ordenados.reduce((acc, r) => acc + Number(r.total_mao_obra || 0), 0);
  const pctPeric = Number(fechamento.adicional_periculosidade ?? 30);
  const temPeric = ordenados.some((r) => r.periculosidade);
  const periculosidade = temPeric ? Math.round(totalMaoObra * pctPeric) / 100 : 0;
  const total = totalRdos + periculosidade;
  const aprovado = fechamento.status === 'aprovado';

  return (
    <Paper page="Resumo mensal">
      <h1>RESUMO RELATÓRIOS RDO&apos;s</h1>
      <table>
        <tbody>
          <tr>
            <td className="lbl">Cliente</td>
            <td>{fechamento.cliente_nome}</td>
            <td className="lbl">Relatório nº</td>
            <td className="c" colSpan={3}>
              {fechamento.numero}
            </td>
          </tr>
          <tr>
            <td className="lbl">Solicitante</td>
            <td>{fechamento.solicitante_nome || 'Todos'}</td>
            <td className="lbl">Período</td>
            <td className="c" colSpan={3}>
              {primeiro ? (primeiro === ultimo ? formatData(primeiro) : `${formatData(primeiro)} a ${formatData(ultimo)}`) : mesAno(fechamento.competencia)}
            </td>
          </tr>
          <tr>
            <td className="lbl">Setor</td>
            <td>{fechamento.setor}</td>
            <td className="lbl">Dia</td>
            <td className="c">{diaDaSemana(primeiro)}</td>
            <td className="c" style={{ width: '4mm' }}>
              /
            </td>
            <td className="c">{diaDaSemana(ultimo)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: 'flex', gap: '25mm', alignItems: 'flex-start' }}>
        <table style={{ flex: 1.3 }}>
          <tbody>
            <tr>
              <td className="sec c" colSpan={4}>
                Horas Totais Trabalhadas
              </td>
            </tr>
            {horasLinhas.length === 0 && (
              <tr>
                <td colSpan={4}>&nbsp;</td>
              </tr>
            )}
            {horasLinhas.map((linha, i) => (
              <tr key={i}>
                {linha.map(([funcao, h]) => (
                  <React.Fragment key={funcao}>
                    <td>{funcao}</td>
                    <td className="c">{n2(h)}</td>
                  </React.Fragment>
                ))}
                {linha.length === 1 && (
                  <>
                    <td />
                    <td />
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <table style={{ flex: 1 }}>
          <tbody>
            <tr>
              <td className="sec">Resumo Clima</td>
              <td className="sec c">Manhã</td>
              <td className="sec c">Tarde</td>
            </tr>
            {Array.from(tempos.entries()).map(([nome, t]) => (
              <tr key={nome}>
                <td className="c">
                  {iconeClima(clima, 'tempo', nome)} {nome}
                </td>
                <td className="c">{t.manha || ''}</td>
                <td className="c">{t.tarde || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={5}>
              1 - Relatórios gerados durante o mês
            </td>
          </tr>
          <tr>
            <td className="c" colSpan={2}>
              Data de relatório
            </td>
            <td className="c">Relatório N°</td>
            <td className="c">Descrição dos relatório</td>
            <td className="c">Valor Total</td>
          </tr>
          {ordenados.map((r, i) => (
            <tr key={r.id}>
              <td style={{ width: '8mm' }}>1.{i + 1}</td>
              <td className="c">{formatData(r.data)}</td>
              <td className="c">{r.numero}</td>
              <td>{r.atividades.filter(Boolean).join('; ')}</td>
              <td className="r">{n2(r.total_geral)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={4} className="c">
              Valor Total de Relatório Gerados
            </td>
            <td className="r">{brl(totalRdos)}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={2}>
              2 - Valores totais
            </td>
          </tr>
          {temPeric && (
            <>
              <tr>
                <td className="c">Relatórios gerados no mês</td>
                <td className="r">{brl(totalRdos)}</td>
              </tr>
              <tr>
                <td className="c">
                  Adicional de periculosidade ({pctPeric.toLocaleString('pt-BR')}% sobre a mão de obra do mês: {brl(totalMaoObra)})
                </td>
                <td className="r">{brl(periculosidade)}</td>
              </tr>
            </>
          )}
          <tr>
            <td className="c">Valor Total de Relatório Gerados no Mês de {mesAno(fechamento.competencia)}</td>
            <td className="r b" style={{ width: '28mm' }}>
              {brl(total)}
            </td>
          </tr>
        </tbody>
      </table>

      <Assinaturas
        empresa={{ nome: empresa?.nome, cargo: empresa?.cargo }}
        cliente={{
          nome: fechamento.decidido_por_nome || fechamento.solicitante_nome,
          img: aprovado ? fechamento.assinatura_img : null,
          em: aprovado ? fechamento.decidido_em : null,
          pendente: fechamento.status === 'recusado' ? 'recusado pelo cliente' : 'aguardando aprovação do cliente',
        }}
      />
    </Paper>
  );
}
