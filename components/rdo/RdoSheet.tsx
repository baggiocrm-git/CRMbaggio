'use client';

import React from 'react';
import {
  FUNCOES_PADRAO,
  OpcaoClima,
  Rdo,
  diaDaSemana,
  equipePartes,
  formatData,
  funcaoPadraoDe,
  formatMinutos,
  hhmm,
  iconeClima,
  materialParcial,
  materialTaxa,
  materialTotal,
  minutosTrabalhados,
  rdoTotais,
  cpfOculto,
} from '@/lib/rdo';
import { Assinaturas, Paper, SelosAssinatura } from '@/components/rdo/RdoPaper';

const n2 = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v: number) => `R$${n2(v)}`;
const qtd = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

interface Props {
  rdo: Rdo;
  clima: OpcaoClima[];
  responsavelCargo?: string;
}

/** Folha A4 do RDO diário, no layout do modelo R2140-26. */
export default function RdoSheet({ rdo, clima, responsavelCargo }: Props) {
  const totais = rdoTotais(rdo);
  const colunaDe = (funcao: string) => funcaoPadraoDe(funcao) || funcao;
  const funcoesExtras = rdo.equipe.map((e) => e.funcao).filter((f) => f && !funcaoPadraoDe(f));
  const colunas = [...FUNCOES_PADRAO, ...Array.from(new Set(funcoesExtras))];
  const qtdPorFuncao = (coluna: string) =>
    rdo.equipe.filter((e) => colunaDe(e.funcao) === coluna).reduce((acc, e) => acc + (Number(e.quantidade) || 0), 0);
  const atividades = rdo.atividades.length ? rdo.atividades : [''];

  // RDO antigo (assinado no modelo de desenho, antes do fluxo de selos)
  const legado = !rdo.assinatura_elab_em && Boolean(rdo.assinatura_empresa_img);
  const assinadoCliente = rdo.status === 'assinado';
  const selos = [
    {
      etapa: 'Elaborado por',
      nome: rdo.assinatura_elab_nome,
      cargo: rdo.assinatura_elab_cargo,
      em: rdo.assinatura_elab_em,
      codigo: rdo.assinatura_elab_codigo,
    },
    {
      etapa: 'Engenheiro responsável',
      nome: rdo.assinatura_resp_nome,
      cargo: rdo.assinatura_resp_cargo,
      em: rdo.assinatura_resp_em,
      codigo: rdo.assinatura_resp_codigo,
    },
    {
      etapa: 'Cliente · aceite do serviço',
      nome: assinadoCliente ? rdo.assinatura_cliente_nome : null,
      cargo: assinadoCliente ? rdo.cliente_nome : null,
      extra: assinadoCliente && rdo.assinatura_cliente_cpf ? `CPF ${cpfOculto(rdo.assinatura_cliente_cpf)}` : null,
      em: assinadoCliente ? rdo.assinatura_cliente_em : null,
      codigo: assinadoCliente ? rdo.assinatura_cliente_codigo : null,
      pendente: rdo.status === 'contestado' ? 'contestado pelo cliente' : `aguardando ${rdo.solicitante_nome || 'o cliente'}`,
    },
  ];

  return (
    <Paper>
      {/* A moldura repete os selos de assinatura no rodapé de cada página impressa */}
      <table className="rdo-frame">
        {!legado && (
          <tfoot>
            <tr>
              <td>
                <SelosAssinatura selos={selos} />
              </td>
            </tr>
          </tfoot>
        )}
        <tbody>
          <tr>
            <td>
      <h1>RELATÓRIO DIÁRIO DE OBRA (RDO)</h1>
      <table>
        <tbody>
          <tr>
            <td className="lbl">Cliente</td>
            <td>{rdo.cliente_nome}</td>
            <td className="lbl">Relatório nº</td>
            <td className="c" style={{ width: '28mm' }}>{rdo.numero}</td>
          </tr>
          <tr>
            <td className="lbl">Solicitante</td>
            <td>{rdo.solicitante_nome}</td>
            <td className="lbl">Data do relatório</td>
            <td className="c">{formatData(rdo.data)}</td>
          </tr>
          <tr>
            <td className="lbl">Local</td>
            <td>{rdo.local}</td>
            <td className="lbl">Dia da semana</td>
            <td className="c">
              {diaDaSemana(rdo.data)}
              {rdo.feriado ? ' (feriado)' : ''}
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: 'flex', gap: '12mm' }}>
        <table style={{ flex: 1.1 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Horário de trabalho</th>
              <th>Início</th>
              <th>Fim</th>
              <th>Horas Trab.</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Diurno</td>
              <td className="c">{hhmm(rdo.hora_entrada)}</td>
              <td className="c">{hhmm(rdo.hora_saida)}</td>
              <td className="c" rowSpan={3}>
                {formatMinutos(minutosTrabalhados(rdo))}
              </td>
            </tr>
            <tr>
              <td>Intervalo</td>
              <td className="c">{hhmm(rdo.intervalo_inicio)}</td>
              <td className="c">{hhmm(rdo.intervalo_fim)}</td>
            </tr>
            <tr>
              <td>Noturno</td>
              <td className="c">{hhmm(rdo.noturno_inicio)}</td>
              <td className="c">{hhmm(rdo.noturno_fim)}</td>
            </tr>
          </tbody>
        </table>
        <table style={{ flex: 1 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Condição climática</th>
              <th>Tempo</th>
              <th>Condição</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Manhã</td>
              <td className="c">
                {iconeClima(clima, 'tempo', rdo.clima_manha_tempo)} {rdo.clima_manha_tempo}
              </td>
              <td className="c">{rdo.clima_manha_condicao}</td>
            </tr>
            <tr>
              <td>Tarde</td>
              <td className="c">
                {iconeClima(clima, 'tempo', rdo.clima_tarde_tempo)} {rdo.clima_tarde_tempo}
              </td>
              <td className="c">{rdo.clima_tarde_condicao}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={colunas.length}>
              Mão de obra
            </td>
          </tr>
          <tr>
            {colunas.map((c) => (
              <td key={c} className="c">
                {c}
              </td>
            ))}
          </tr>
          <tr>
            {colunas.map((c) => (
              <td key={c} className="c">
                {qtdPorFuncao(c) || ''}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={2}>
              1 - Atividades
            </td>
          </tr>
          {atividades.map((a, i) => (
            <tr key={i}>
              <td style={{ width: '8mm' }}>1.{i + 1}</td>
              <td>{a}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec">2 - Comentários</td>
          </tr>
          <tr>
            <td style={{ height: '5mm', whiteSpace: 'pre-wrap' }}>{rdo.comentarios}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={7}>
              3 - Valores Homem Hora
            </td>
          </tr>
          <tr>
            <td className="c">Função</td>
            <td className="c">Quant.</td>
            <td className="c">Unid.</td>
            <td className="c">Horas trab.</td>
            <td className="c">Total horas</td>
            <td className="c">Valor Unitario</td>
            <td className="c">Valor Total</td>
          </tr>
          {rdo.equipe.flatMap((e, i) =>
            equipePartes(e).map((p) => (
              <tr key={`${i}-${p.tipo}`}>
                <td>
                  {e.funcao}
                  {p.tipo === 'extra' && ` - hora extra (+${Math.round(((e.fator_extra ?? 1) - 1) * 100)}%)`}
                  {p.tipo === 'noturno' && ` - noturno (+${Math.round(((e.fator_noturno ?? 1) - 1) * 100)}%)`}
                </td>
                <td className="c">{qtd(e.quantidade)}</td>
                <td className="c">h</td>
                <td className="c">{n2(p.horas)}</td>
                <td className="r">{n2((Number(e.quantidade) || 0) * p.horas)}</td>
                <td className="r">{n2(p.valor_unit)}</td>
                <td className="r">{n2(p.total)}</td>
              </tr>
            ))
          )}
          <tr>
            <td colSpan={6} className="c">
              Total Mão de Obra
            </td>
            <td className="r">{brl(totais.maoObra)}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={8}>
              4 - Valores Materiais / Equipamentos
            </td>
          </tr>
          <tr>
            <td className="c" colSpan={2}>
              Descrição dos materiais / equipamentos
            </td>
            <td className="c">Quant.</td>
            <td className="c">Unid.</td>
            <td className="c">Unit.</td>
            <td className="c">Parcial</td>
            <td className="c">tx adm</td>
            <td className="c">Valor Total</td>
          </tr>
          {rdo.materiais.map((m, i) => (
            <tr key={i}>
              <td style={{ width: '8mm' }}>4.{i + 1}</td>
              <td>
                {m.descricao}
                {m.nota_fiscal ? ` (NF ${m.nota_fiscal})` : ''}
              </td>
              <td className="r">{n2(m.quantidade)}</td>
              <td className="c">{m.unidade}</td>
              <td className="r">{n2(m.valor_unit)}</td>
              <td className="r">{n2(materialParcial(m))}</td>
              <td className="r">{n2(materialTaxa(m, rdo.taxa_adm_percent))}</td>
              <td className="r">{n2(materialTotal(m, rdo.taxa_adm_percent))}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={7} className="c">
              Total Materiais / Equipamentos
            </td>
            <td className="r">{brl(totais.materiais)}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <tbody>
          <tr>
            <td className="sec" colSpan={2}>
              5 - Valores totais
            </td>
          </tr>
          {rdo.periculosidade && (
            <tr>
              <td className="c" colSpan={2} style={{ fontStyle: 'italic' }}>
                Serviço em área com periculosidade (adicional cobrado no fechamento mensal)
              </td>
            </tr>
          )}
          <tr>
            <td className="c">Total Geral para Mão de Obra, Materiais e Equipamentos</td>
            <td className="r b" style={{ width: '28mm' }}>
              {brl(totais.geral)}
            </td>
          </tr>
        </tbody>
      </table>

      <table style={{ marginBottom: 0 }}>
        <tbody>
          <tr>
            <td className="sec">6 - Fotos</td>
          </tr>
        </tbody>
      </table>
      <div className="fotos">
        {rdo.fotos.length === 0 && <div style={{ gridColumn: '1 / -1', height: '10mm' }} />}
        {rdo.fotos.map((url, i) =>
          /\.(mp4|mov|webm)$/i.test(url) ? (
            <div key={i} className="c" style={{ height: '20mm', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              Vídeo anexado ({i + 1})
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={url} alt={`Foto ${i + 1}`} referrerPolicy="no-referrer" />
          )
        )}
      </div>

      {legado && (
        <Assinaturas
          empresa={{ nome: rdo.assinatura_empresa_nome, img: rdo.assinatura_empresa_img, em: rdo.assinatura_empresa_em, cargo: responsavelCargo }}
          cliente={{
            nome: rdo.assinatura_cliente_nome || rdo.solicitante_nome,
            img: rdo.status === 'assinado' ? rdo.assinatura_cliente_img : null,
            em: rdo.status === 'assinado' ? rdo.assinatura_cliente_em : null,
            pendente: rdo.status === 'contestado' ? 'contestado pelo cliente' : undefined,
          }}
        />
      )}
            </td>
          </tr>
        </tbody>
      </table>
    </Paper>
  );
}
