import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { compararLancamentoPeliculas, compararMarcasPeliculas, marcaDaPelicula, montarLinhasPeliculas, normalizar, tipoDaPelicula } from './pedidosRegras'

// Aba "Pedido" do Admin: Películas, Capas e Pedidos (dados do sistema de estoque da loja)
type Categoria = 'Capas' | 'Películas'
type Produto = { id: string; categoria: Categoria; marca: string; modelo: string; imagem_url: string | null; ativo: boolean }
type Variacao = { id: string; produto_id: string; nome: string; publico: string; quantidade: number; quantidade_comprar: number; status_pedido: string; imagem_url: string | null }
type Pedido = { id: string; categoria: string; marca: string | null; modelo: string | null; nome_produto: string | null; publico: string | null; tipo: string | null; descricao: string | null; quantidade: number; status: string; created_at: string }


export default function PedidosAdmin({ onSair }: { onSair: () => void }) {
  const [tela, setTela] = useState<'inicio' | Categoria | 'pedidos'>('inicio')
  const [modelo, setModelo] = useState<Produto | null>(null)
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [variacoes, setVariacoes] = useState<Variacao[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [marcaSel, setMarcaSel] = useState('Todas')
  const [tipoSel, setTipoSel] = useState('')

  async function carregar() {
    setCarregando(true); setErro('')
    const [p, v, pd] = await Promise.all([
      supabase.from('estoque_produtos').select('*'),
      supabase.from('estoque_variacoes').select('*'),
      supabase.from('pedidos_manuais').select('*').order('created_at', { ascending: false }),
    ])
    if (p.error || v.error) setErro((p.error || v.error)!.message)
    setProdutos((p.data || []) as Produto[])
    setVariacoes((v.data || []) as Variacao[])
    setPedidos((pd.data || []) as Pedido[])
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  const daModelo = useMemo(() => (modelo ? variacoes.filter(v => v.produto_id === modelo.id) : []), [variacoes, modelo])

  const ativosDoTipo = produtos.filter(p => p.ativo !== false && p.categoria === tela)
  const marcasSel = [...new Set(ativosDoTipo.map(p => marcaDaPelicula(p as never)))].sort(compararMarcasPeliculas)
  const tiposPel = (() => {
    const ids = new Set(ativosDoTipo.map(p => p.id))
    const t = new Set(variacoes.filter(v => ids.has(v.produto_id)).map(v => tipoDaPelicula(v.nome)))
    const pref = ['3D', '3D Privativa', '3D Fosca', '9D', '9D Fosca', '9D Privativa', '9D Fosca Privativa', 'Película Traseira']
    return [...t].sort((a, b) => { const ia = pref.indexOf(a), ib = pref.indexOf(b); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b, 'pt-BR') })
  })()
  const tipoAtivo = tiposPel.includes(tipoSel) ? tipoSel : (tiposPel[0] || '')
  const buscaN = normalizar(busca).replace(/[^a-z0-9]/g, '')
  const casaBusca = (m: string, mo: string) => normalizar(`${m} ${mo}`).replace(/[^a-z0-9]/g, '').includes(buscaN)
  const linhasPel = tela === 'Películas'
    ? montarLinhasPeliculas(produtos as never, variacoes as never, marcaSel, tipoAtivo).filter(l => casaBusca(l.marca, l.modelo))
    : []
  const linhasCapas = tela === 'Capas'
    ? ativosDoTipo.map(p => ({ p, marca: marcaDaPelicula(p as never), qtd: variacoes.filter(v => v.produto_id === p.id).reduce((t, v) => t + Number(v.quantidade || 0), 0) }))
        .filter(l => (marcaSel === 'Todas' || l.marca === marcaSel) && casaBusca(l.marca, l.p.modelo))
        .sort((a, b) => compararMarcasPeliculas(a.marca, b.marca) || compararLancamentoPeliculas(a.marca, a.p.modelo, b.p.modelo))
    : []

  function voltar() {
    if (modelo) setModelo(null)
    else if (tela !== 'inicio') setTela('inicio')
    else onSair()
  }

  const titulo = modelo ? modelo.modelo : tela === 'inicio' ? 'Pedido' : tela === 'pedidos' ? 'Pedidos' : tela

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: '#0a0a0a', color: '#fff' }}>
    <div style={{ maxWidth: 700, margin: '0 auto', padding: 'calc(16px + env(safe-area-inset-top)) 16px 60px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <button type="button" onClick={voltar} style={btnVoltar} aria-label="Voltar">‹</button>
        <h2 style={{ color: '#ff6600', fontSize: 24, fontWeight: 900, margin: 0, flex: 1 }}>{titulo}</h2>
        {tela !== 'inicio' && <button type="button" onClick={onSair} style={{ ...btnVoltar, width: 'auto', borderRadius: 20, padding: '0 14px', fontSize: 14 }}>Fechar</button>}
      </div>

      {carregando && <p style={{ color: '#888', textAlign: 'center' }}>Carregando...</p>}
      {erro && <p style={{ color: '#ff6b57', textAlign: 'center' }}>Não carregou: {erro}</p>}

      {!carregando && tela === 'inicio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {([['Películas', '🛡️', 'Películas'], ['Capas', '📱', 'Capas'], ['pedidos', '📦', 'Pedidos']] as const).map(([v, ic, t]) => (
            <button key={v} type="button" onClick={() => { setTela(v); setMarcaSel('Todas'); setBusca(''); setModelo(null) }} style={cartaoGrande}>
              <span style={{ fontSize: 30 }}>{ic}</span><span style={{ flex: 1, textAlign: 'left' }}>{t}</span><span style={{ color: '#ff6600', fontSize: 26 }}>›</span>
            </button>
          ))}
        </div>
      )}

      {!carregando && (tela === 'Capas' || tela === 'Películas') && !modelo && (
        <div>
          <div style={{ background: '#111722', border: '1px solid #283242', borderRadius: 16, padding: 14, marginBottom: 14 }}>
            <p style={rotuloCampo}>{tela === 'Películas' ? 'Pesquisar película' : 'Pesquisar capa'}</p>
            <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder={tela === 'Películas' ? '🔎 Buscar modelo: iPhone 13, Note 17...' : '🔎 Buscar modelo de celular...'} style={campo} />
            <p style={rotuloCampo}>1. Marca</p>
            <select value={marcaSel} onChange={e => setMarcaSel(e.target.value)} style={campo}>
              <option value="Todas">Todas as marcas</option>
              {marcasSel.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            {tela === 'Películas' && (<>
              <p style={rotuloCampo}>2. Tipo de película</p>
              <select value={tipoAtivo} onChange={e => setTipoSel(e.target.value)} style={campo}>
                {tiposPel.length === 0 && <option value="">Nenhum tipo cadastrado</option>}
                {tiposPel.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </>)}
          </div>
          <p style={{ color: '#fff', fontWeight: 800, margin: '4px 2px 10px' }}>{tela === 'Películas' ? (tipoAtivo ? `Película ${tipoAtivo}` : 'Películas') : marcaSel === 'Todas' ? 'Capas' : `Capas ${marcaSel}`}</p>
          {(tela === 'Películas' ? linhasPel.length : linhasCapas.length) === 0 && <p style={{ color: '#888', background: '#111722', borderRadius: 12, padding: 14 }}>Nenhum modelo para estes filtros.</p>}
          <div style={{ borderRadius: 12, overflow: 'hidden' }}>
            {tela === 'Películas' && linhasPel.map((l, i) => (
              <button key={l.chave} type="button" onClick={() => setModelo(l.produto as never)} style={{ ...linhaTabela, background: i % 2 ? '#151c27' : '#111722' }}>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <b style={{ fontSize: 15 }}>{l.modelo}</b>
                  {marcaSel === 'Todas' && <span style={{ display: 'block', color: '#aab4c1', fontSize: 11 }}>{l.marca}</span>}
                  {l.semTipo && <span style={{ display: 'block', color: '#f0bf74', fontSize: 12 }}>Falta cadastrar tipo e quantidade</span>}
                </div>
                <b style={{ color: l.quantidade <= 0 ? '#ff7777' : '#ff6600', fontSize: 17 }}>{l.semTipo ? '—' : `${String(Math.max(0, Math.round(l.quantidade))).padStart(2, '0')}${l.quantidade <= 0 ? '🆘' : ''}`}</b>
              </button>
            ))}
            {tela === 'Capas' && linhasCapas.map((l, i) => (
              <button key={l.p.id} type="button" onClick={() => setModelo(l.p)} style={{ ...linhaTabela, background: i % 2 ? '#151c27' : '#111722' }}>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <b style={{ fontSize: 15 }}>{l.p.modelo}</b>
                  {marcaSel === 'Todas' && <span style={{ display: 'block', color: '#aab4c1', fontSize: 11 }}>{l.marca}</span>}
                </div>
                <b style={{ color: l.qtd <= 0 ? '#ff7777' : '#ff6600', fontSize: 17 }}>{String(l.qtd).padStart(2, '0')}{l.qtd <= 0 ? '🆘' : ''}</b>
                <span style={{ color: '#ff6600', fontSize: 20 }}>›</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!carregando && modelo && (
        <div>
          {daModelo.length === 0 && <p style={{ color: '#888', textAlign: 'center' }}>Nenhum item nesse modelo.</p>}
          {tela === 'Películas' ? (
            <div style={{ borderRadius: 12, overflow: 'hidden' }}>
              {daModelo.map((v, i) => (
                <div key={v.id} style={{ ...linhaTabela, cursor: 'default', background: i % 2 ? '#151c27' : '#111722' }}>
                  <b style={{ flex: 1, textAlign: 'left' }}>{tipoDaPelicula(v.nome)}</b>
                  <b style={{ color: v.quantidade <= 0 ? '#ff7777' : '#ff6600', fontSize: 17 }}>{String(Math.max(0, v.quantidade)).padStart(2, '0')}{v.quantidade <= 0 ? '🆘' : ''}</b>
                </div>
              ))}
            </div>
          ) : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
            {daModelo.map(v => (
              <div key={v.id} style={{ background: '#111', border: '1px solid #222', borderRadius: 14, overflow: 'hidden' }}>
                <div style={{ aspectRatio: '3 / 4', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {v.imagem_url ? <img src={v.imagem_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ color: '#999', fontSize: 12 }}>sem foto</span>}
                </div>
                <div style={{ padding: '8px 10px' }}>
                  <p style={{ margin: 0, color: '#ccc', fontSize: 12 }}>{v.publico}</p>
                  <p style={{ margin: '2px 0 0', color: v.quantidade > 0 ? '#25D366' : '#ff6b57', fontWeight: 800, fontSize: 14 }}>{v.quantidade > 0 ? `${v.quantidade} na loja` : 'Acabou'}</p>
                </div>
              </div>
            ))}
          </div>}
        </div>
      )}

      {!carregando && tela === 'pedidos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pedidos.length === 0 && <p style={{ color: '#888', textAlign: 'center' }}>Nenhum pedido.</p>}
          {pedidos.map(p => (
            <div key={p.id} style={{ ...linha, cursor: 'default', alignItems: 'flex-start' }}>
              <div style={{ flex: 1, textAlign: 'left' }}>
                <p style={{ margin: 0, color: '#fff', fontWeight: 700 }}>{[p.categoria, p.marca, p.modelo].filter(Boolean).join(' · ')}</p>
                <p style={{ margin: '3px 0 0', color: '#888', fontSize: 13 }}>{[p.nome_produto, p.tipo, p.publico, p.descricao].filter(Boolean).join(' · ')}</p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ margin: 0, color: '#fff', fontWeight: 800 }}>{p.quantidade}x</p>
                <p style={{ margin: '3px 0 0', fontSize: 12, fontWeight: 700, color: p.status === 'recebido' ? '#25D366' : '#ffb340' }}>{p.status === 'recebido' ? 'Recebido' : p.status === 'pedido_feito' ? 'Pedido feito' : 'Pendente'}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
    </div>
  )
}

const cartaoGrande: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 14, background: '#111', border: '1px solid #2a2a2a', borderRadius: 18, padding: '20px 18px', color: '#fff', fontSize: 20, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
const linha: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, background: '#111', border: '1px solid #222', borderRadius: 14, padding: '14px 16px', color: '#fff', fontSize: 16, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }
const btnVoltar: React.CSSProperties = { width: 40, height: 40, borderRadius: '50%', border: '1px solid #333', background: '#151515', color: '#fff', fontSize: 24, lineHeight: 1, cursor: 'pointer' }
const rotuloCampo: React.CSSProperties = { color: '#aab4c1', fontSize: 14, textAlign: 'center', margin: '10px 0 6px' }
const campo: React.CSSProperties = { width: '100%', height: 52, background: '#111722', color: '#fff', border: '1px solid #303744', borderRadius: 14, padding: '0 14px', fontSize: 17, fontFamily: 'inherit', boxSizing: 'border-box' }
const linhaTabela: React.CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '13px 12px', border: 'none', borderBottom: '1px solid #303744', color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }
