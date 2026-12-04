import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'

// Aba "Pedido" do Admin: Películas, Capas e Pedidos (dados do sistema de estoque da loja)
type Categoria = 'Capas' | 'Películas'
type Produto = { id: string; categoria: Categoria; marca: string; modelo: string; imagem_url: string | null; ativo: boolean }
type Variacao = { id: string; produto_id: string; nome: string; publico: string; quantidade: number; quantidade_comprar: number; status_pedido: string; imagem_url: string | null }
type Pedido = { id: string; categoria: string; marca: string | null; modelo: string | null; nome_produto: string | null; publico: string | null; tipo: string | null; descricao: string | null; quantidade: number; status: string; created_at: string }

const ORDEM_MARCAS = ['Apple', 'Samsung', 'Xiaomi', 'Motorola', 'Realme', 'Poco']

// Ordem dos modelos: do mais antigo pro mais novo (iPhone Xr, 11 … 18 Pro Max; A01 … A73; etc.)
function chaveModelo(modelo: string) {
  const m = modelo.toLowerCase().replace(/iphone|redmi|rm-?|galaxy/g, ' ').replace(/\s+/g, ' ').trim()
  const letra = /\d/.test(m) ? m.match(/^[a-z]+(?=\s?\d)/)?.[0] || '' : '' // iPhone X/Xr (sem número) ficam antes do 11
  const num = Number(m.match(/\d+/)?.[0] ?? -1)
  const variante = /pro ?max|promax/.test(m) ? 4 : /ultra/.test(m) ? 4 : /pro/.test(m) ? 3 : /plus|\+/.test(m) ? 2 : /mini/.test(m) ? 0 : /lite|core/.test(m) ? 0.5 : 1
  return { letra, num, variante }
}
function compararModelos(a: string, b: string) {
  const x = chaveModelo(a), y = chaveModelo(b)
  return x.letra.localeCompare(y.letra) || x.num - y.num || x.variante - y.variante || a.localeCompare(b, 'pt-BR', { numeric: true })
}
function compararMarcas(a: string, b: string) {
  const ia = ORDEM_MARCAS.indexOf(a), ib = ORDEM_MARCAS.indexOf(b)
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pt-BR')
}

export default function PedidosAdmin({ onSair }: { onSair: () => void }) {
  const [tela, setTela] = useState<'inicio' | Categoria | 'pedidos'>('inicio')
  const [marca, setMarca] = useState('')
  const [modelo, setModelo] = useState<Produto | null>(null)
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [variacoes, setVariacoes] = useState<Variacao[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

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

  const doTipo = useMemo(() => (tela === 'Capas' || tela === 'Películas' ? produtos.filter(p => p.categoria === tela && p.ativo !== false) : []), [produtos, tela])
  const marcas = useMemo(() => Array.from(new Set(doTipo.map(p => p.marca))).sort(compararMarcas), [doTipo])
  const modelos = useMemo(() => doTipo.filter(p => p.marca === marca).sort((a, b) => compararModelos(a.modelo, b.modelo)), [doTipo, marca])
  const daModelo = useMemo(() => (modelo ? variacoes.filter(v => v.produto_id === modelo.id) : []), [variacoes, modelo])

  function voltar() {
    if (modelo) setModelo(null)
    else if (marca) setMarca('')
    else if (tela !== 'inicio') setTela('inicio')
    else onSair()
  }

  const titulo = modelo ? modelo.modelo : marca ? `${tela} · ${marca}` : tela === 'inicio' ? 'Pedido' : tela === 'pedidos' ? 'Pedidos' : tela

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
            <button key={v} type="button" onClick={() => { setTela(v); setMarca(''); setModelo(null) }} style={cartaoGrande}>
              <span style={{ fontSize: 30 }}>{ic}</span><span style={{ flex: 1, textAlign: 'left' }}>{t}</span><span style={{ color: '#ff6600', fontSize: 26 }}>›</span>
            </button>
          ))}
        </div>
      )}

      {!carregando && (tela === 'Capas' || tela === 'Películas') && !marca && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={rotulo}>MARCA</p>
          {marcas.length === 0 && <p style={{ color: '#888' }}>Nada cadastrado ainda.</p>}
          {marcas.map(m => (
            <button key={m} type="button" onClick={() => setMarca(m)} style={linha}><span style={{ flex: 1, textAlign: 'left' }}>{m}</span><span style={{ color: '#ff6600' }}>›</span></button>
          ))}
        </div>
      )}

      {!carregando && (tela === 'Capas' || tela === 'Películas') && marca && !modelo && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={rotulo}>MODELO</p>
          {modelos.map(p => (
            <button key={p.id} type="button" onClick={() => setModelo(p)} style={linha}>
              {p.imagem_url && <img src={p.imagem_url} alt="" style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 6, background: '#fff' }} />}
              <span style={{ flex: 1, textAlign: 'left' }}>{p.modelo}</span><span style={{ color: '#ff6600' }}>›</span>
            </button>
          ))}
        </div>
      )}

      {!carregando && modelo && (
        <div>
          {daModelo.length === 0 && <p style={{ color: '#888', textAlign: 'center' }}>Nenhum item nesse modelo.</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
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
          </div>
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
const rotulo: React.CSSProperties = { color: '#888', fontSize: 12, fontWeight: 800, letterSpacing: 2, margin: '0 0 4px', textAlign: 'center' }
const btnVoltar: React.CSSProperties = { width: 40, height: 40, borderRadius: '50%', border: '1px solid #333', background: '#151515', color: '#fff', fontSize: 24, lineHeight: 1, cursor: 'pointer' }
