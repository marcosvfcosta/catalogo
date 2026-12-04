import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { chaveModeloPeliculas, compararLancamentoPeliculas, compararMarcasPeliculas, marcaDaPelicula, tipoDaPelicula } from './pedidosRegras'

// Aba "Pedido" do Admin: Películas (estoque e pedir), Capas e Pedidos (dados do sistema de estoque da loja)
type Categoria = 'Capas' | 'Películas'
type Produto = { id: string; categoria: Categoria; marca: string; modelo: string; imagem_url: string | null; ativo: boolean }
type Variacao = { id: string; produto_id: string; nome: string; publico: string; quantidade: number; quantidade_comprar: number; status_pedido: string; imagem_url: string | null }
type Pedido = { id: string; categoria: string; marca: string | null; modelo: string | null; nome_produto: string | null; publico: string | null; tipo: string | null; descricao: string | null; quantidade: number; status: string; created_at: string }
type LinhaTipo = { tipo: string; estoque: number; estoqueOriginal: number; pedir: number; ids: string[] }

const TIPOS_PELICULA = ['3D', '3D Privativa', '3D Fosca', '9D', '9D Fosca', '9D Privativa', '9D Fosca Privativa']

export default function PedidosAdmin({ onSair }: { onSair: () => void }) {
  const [tela, setTela] = useState<'inicio' | Categoria | 'pedidos'>('inicio')
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [variacoes, setVariacoes] = useState<Variacao[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  // Películas
  const [marcaSel, setMarcaSel] = useState('')
  const [aberto, setAberto] = useState('') // chave do modelo aberto
  const [linhas, setLinhas] = useState<LinhaTipo[]>([])
  // Capas
  const [modeloCapa, setModeloCapa] = useState<Produto | null>(null)
  // Pedidos
  const [catPedido, setCatPedido] = useState<Categoria>('Películas')
  const [tipoPedido, setTipoPedido] = useState('')
  const [marcados, setMarcados] = useState<string[]>([])

  async function carregar() {
    setCarregando(true); setErro('')
    const [p, v, pd] = await Promise.all([
      supabase.from('estoque_produtos').select('*'),
      supabase.from('estoque_variacoes').select('*'),
      supabase.from('pedidos_manuais').select('*').order('created_at', { ascending: false }),
    ])
    if (p.error || v.error || pd.error) setErro((p.error || v.error || pd.error)!.message)
    setProdutos((p.data || []) as Produto[])
    setVariacoes((v.data || []) as Variacao[])
    setPedidos((pd.data || []) as Pedido[])
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  // ─── Películas: marcas e modelos (um por modelo, juntando cadastros repetidos) ───
  const peliculas = useMemo(() => produtos.filter(p => p.ativo !== false && p.categoria === 'Películas'), [produtos])
  const marcasPel = useMemo(() => [...new Set(peliculas.map(p => marcaDaPelicula(p as never)))].sort(compararMarcasPeliculas), [peliculas])
  const modelosPel = useMemo(() => {
    if (!marcaSel) return []
    const porChave = new Map<string, { chave: string; modelo: string; marca: string; produtos: Produto[] }>()
    for (const p of peliculas) {
      const marca = marcaDaPelicula(p as never)
      if (marca !== marcaSel) continue
      const chave = `${marca}:${chaveModeloPeliculas(p.modelo)}`
      const g = porChave.get(chave)
      if (g) g.produtos.push(p); else porChave.set(chave, { chave, modelo: p.modelo.trim(), marca, produtos: [p] })
    }
    return [...porChave.values()].sort((a, b) => compararLancamentoPeliculas(a.marca, a.modelo, b.modelo))
  }, [peliculas, marcaSel])

  function abrirModelo(chave: string) {
    if (aberto === chave) { setAberto(''); return }
    const m = modelosPel.find(x => x.chave === chave)
    if (!m) return
    const ids = new Set(m.produtos.map(p => p.id))
    const vs = variacoes.filter(v => ids.has(v.produto_id))
    const tipos = [...TIPOS_PELICULA, ...[...new Set(vs.map(v => tipoDaPelicula(v.nome)))].filter(t => !TIPOS_PELICULA.includes(t))]
    setLinhas(tipos.map(tipo => {
      const doTipo = vs.filter(v => tipoDaPelicula(v.nome) === tipo)
      const est = doTipo.reduce((t, v) => t + Number(v.quantidade || 0), 0)
      return { tipo, estoque: est, estoqueOriginal: est, pedir: 0, ids: doTipo.map(v => v.id) }
    }))
    setAberto(chave)
  }
  const mudar = (i: number, campo: 'estoque' | 'pedir', d: number) => setLinhas(l => l.map((x, k) => (k === i ? { ...x, [campo]: Math.max(0, x[campo] + d) } : x)))

  async function salvarModelo() {
    const m = modelosPel.find(x => x.chave === aberto)
    if (!m || salvando) return
    setSalvando(true)
    try {
      const produto = m.produtos[0]
      const agora = new Date().toISOString()
      for (const l of linhas) {
        if (l.estoque === l.estoqueOriginal) continue
        if (l.ids.length) {
          // o estoque do tipo fica na primeira variação; as repetidas vão a zero
          const [primeira, ...resto] = l.ids
          const r = await supabase.from('estoque_variacoes').update({ quantidade: l.estoque, updated_at: agora }).eq('id', primeira).select('id')
          if (r.error) throw r.error
          if (!r.data?.length) throw new Error('Sem permissão para mudar o estoque')
          if (resto.length) await supabase.from('estoque_variacoes').update({ quantidade: 0, updated_at: agora }).in('id', resto)
        } else {
          const r = await supabase.from('estoque_variacoes').insert({ produto_id: produto.id, nome: l.tipo, publico: 'Unissex', quantidade: l.estoque, quantidade_comprar: 0, status_pedido: 'pendente', imagem_url: null, updated_at: agora })
          if (r.error) throw r.error
        }
      }
      const novos = linhas.filter(l => l.pedir > 0).map(l => ({ categoria: 'Películas', marca: produto.marca, modelo: produto.modelo, tipo: l.tipo, quantidade: l.pedir, status: 'pendente', nome_produto: null, publico: null, descricao: null }))
      if (novos.length) {
        const r = await supabase.from('pedidos_manuais').insert(novos)
        if (r.error) throw r.error
      }
      setAberto('')
      await carregar()
    } catch (e) {
      alert('Não salvou: ' + (e instanceof Error ? e.message : JSON.stringify(e)))
    } finally {
      setSalvando(false)
    }
  }

  // ─── Capas (lista simples) ───
  const capas = useMemo(() => produtos.filter(p => p.ativo !== false && p.categoria === 'Capas')
    .map(p => ({ p, marca: marcaDaPelicula(p as never) }))
    .sort((a, b) => compararMarcasPeliculas(a.marca, b.marca) || compararLancamentoPeliculas(a.marca, a.p.modelo, b.p.modelo)), [produtos])

  // ─── Pedidos (igual ao sistema da loja) ───
  const pendentesVar = variacoes.filter(v => Number(v.quantidade_comprar) > 0 && v.status_pedido !== 'pedido_feito')
  const pendentesMan = pedidos.filter(m => m.status === 'pendente')
  const tiposPedido = [...new Set([
    ...variacoes.filter(v => produtos.find(p => p.id === v.produto_id)?.categoria === 'Películas').map(v => tipoDaPelicula(v.nome)),
    ...pendentesMan.filter(m => m.categoria === 'Películas' && m.tipo?.trim()).map(m => tipoDaPelicula(m.tipo || '')),
  ])].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
  const tipoAtivo = tiposPedido.includes(tipoPedido) ? tipoPedido : (tiposPedido[0] || '')
  const itensPedido = [
    ...pendentesVar.flatMap(v => {
      const p = produtos.find(x => x.id === v.produto_id)
      if (!p || p.categoria !== catPedido) return []
      if (p.categoria === 'Películas' && tipoDaPelicula(v.nome) !== tipoAtivo) return []
      return [{ id: 'v-' + v.id, marca: p.marca, modelo: p.modelo, detalhe: p.categoria === 'Capas' ? [v.nome, v.publico].filter(Boolean).join(' — ') : '', quantidade: Number(v.quantidade_comprar || 0) }]
    }),
    ...pendentesMan.filter(m => m.categoria === catPedido && (m.categoria !== 'Películas' || tipoDaPelicula(m.tipo || '') === tipoAtivo))
      .map(m => ({ id: 'm-' + m.id, marca: m.marca || '', modelo: m.modelo || m.nome_produto || 'Item', detalhe: m.categoria === 'Capas' ? [m.publico, m.tipo].filter(Boolean).join(' — ') : '', quantidade: Number(m.quantidade || 0) })),
  ].sort((a, b) => a.marca.localeCompare(b.marca, 'pt-BR') || a.modelo.localeCompare(b.modelo, 'pt-BR', { numeric: true }))
  const idsLista = itensPedido.map(i => i.id)
  const todosMarcados = idsLista.length > 0 && idsLista.every(id => marcados.includes(id))

  function enviarWhatsApp() {
    if (!itensPedido.length) return
    const titulo = catPedido === 'Películas' ? `PELÍCULAS ${tipoAtivo}` : 'CAPAS'
    const linhasMsg = [`*PEDIDO DE ${titulo.toUpperCase()}*`]
    let marca = ''
    for (const item of itensPedido) {
      if (item.marca !== marca) { marca = item.marca; if (marca) linhasMsg.push('', `*${marca}*`) }
      linhasMsg.push(`• ${item.modelo}${item.detalhe ? ` — ${item.detalhe}` : ''} — ${item.quantidade} un.`)
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(linhasMsg.join('\n'))}`, '_blank', 'noopener,noreferrer')
  }

  async function apagarMarcados() {
    const sel = idsLista.filter(id => marcados.includes(id))
    if (!sel.length) { alert('Marque os pedidos que quer apagar'); return }
    if (!confirm(`Apagar ${sel.length} pedido(s)? O estoque não muda.`)) return
    setSalvando(true)
    const vIds = sel.filter(i => i.startsWith('v-')).map(i => i.slice(2))
    const mIds = sel.filter(i => i.startsWith('m-')).map(i => i.slice(2))
    if (vIds.length) await supabase.from('estoque_variacoes').update({ quantidade_comprar: 0, updated_at: new Date().toISOString() }).in('id', vIds)
    if (mIds.length) await supabase.from('pedidos_manuais').delete().in('id', mIds).eq('status', 'pendente')
    setMarcados(m => m.filter(id => !sel.includes(id)))
    setSalvando(false)
    carregar()
  }

  function voltar() {
    if (modeloCapa) setModeloCapa(null)
    else if (tela !== 'inicio') { setTela('inicio'); setAberto('') }
    else onSair()
  }
  const titulo = modeloCapa ? modeloCapa.modelo : tela === 'inicio' ? 'Pedido' : tela === 'pedidos' ? 'Pedidos' : tela

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: '#0a0a0a', color: '#fff' }}>
    <div style={{ maxWidth: 640, margin: '0 auto', padding: 'calc(16px + env(safe-area-inset-top)) 14px 60px' }}>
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
            <button key={v} type="button" onClick={() => { setTela(v); setAberto(''); setModeloCapa(null) }} style={cartaoGrande}>
              <span style={{ fontSize: 30 }}>{ic}</span><span style={{ flex: 1, textAlign: 'left' }}>{t}</span><span style={{ color: '#ff6600', fontSize: 26 }}>›</span>
            </button>
          ))}
        </div>
      )}

      {/* ─── Películas ─── */}
      {!carregando && tela === 'Películas' && (
        <div>
          <p style={rotuloCampo}>1. Marca</p>
          <select value={marcaSel} onChange={e => { setMarcaSel(e.target.value); setAberto('') }} style={campo}>
            <option value="">Todas as marcas</option>
            {marcasPel.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          {marcaSel && (
            <div style={{ marginTop: 16, borderRadius: 14, overflow: 'hidden', border: '1px solid #232b38' }}>
              {modelosPel.map(m => {
                const on = aberto === m.chave
                return (
                  <div key={m.chave}>
                    <button type="button" onClick={() => abrirModelo(m.chave)} style={{ ...linhaModelo, background: on ? '#1c140c' : '#111722', color: on ? '#ff8a3d' : '#fff' }}>
                      <span style={{ flex: 1, textAlign: 'left' }}>{m.modelo}</span>
                      <span style={{ color: '#ff6600', fontSize: 18, transform: on ? 'rotate(90deg)' : 'none', transition: '.2s' }}>›</span>
                    </button>
                    {on && (
                      <div style={{ background: '#0d1219', borderBottom: '1px solid #232b38', padding: '10px 12px 14px' }}>
                        <div style={gradeTipos}><span /><b style={{ textAlign: 'center', color: '#8b95a3', fontSize: 13 }}>Estoque</b><b style={{ textAlign: 'center', color: '#ff8a3d', fontSize: 13 }}>Pedir</b></div>
                        {linhas.map((l, i) => (
                          <div key={l.tipo} style={{ ...gradeTipos, padding: '6px 2px', borderTop: '1px solid #1d2430' }}>
                            <b style={{ fontSize: 15 }}>{l.tipo}</b>
                            <Contador valor={l.estoque} cor={l.estoque ? '#fff' : '#ff6b57'} mais={() => mudar(i, 'estoque', 1)} menos={() => mudar(i, 'estoque', -1)} />
                            <Contador valor={l.pedir} cor="#ff8a3d" mais={() => mudar(i, 'pedir', 1)} menos={() => mudar(i, 'pedir', -1)} />
                          </div>
                        ))}
                        <button type="button" onClick={salvarModelo} disabled={salvando} style={btnLaranja}>{salvando ? 'Salvando...' : 'Salvar'}</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── Capas ─── */}
      {!carregando && tela === 'Capas' && !modeloCapa && (
        <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid #232b38' }}>
          {capas.length === 0 && <p style={{ color: '#888', padding: 14 }}>Nenhuma capa cadastrada.</p>}
          {capas.map(({ p, marca }) => (
            <button key={p.id} type="button" onClick={() => setModeloCapa(p)} style={{ ...linhaModelo, background: '#111722', color: '#fff' }}>
              <span style={{ flex: 1, textAlign: 'left' }}>{p.modelo}<span style={{ display: 'block', color: '#8b95a3', fontSize: 11, fontWeight: 500 }}>{marca}</span></span>
              <span style={{ color: '#ff6600', fontSize: 18 }}>›</span>
            </button>
          ))}
        </div>
      )}
      {!carregando && tela === 'Capas' && modeloCapa && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
          {variacoes.filter(v => v.produto_id === modeloCapa.id).map(v => (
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
      )}

      {/* ─── Pedidos ─── */}
      {!carregando && tela === 'pedidos' && (
        <div style={{ background: '#111722', border: '1px solid #283242', borderRadius: 18, padding: 16 }}>
          <p style={rotuloCampo}>O que você vai pedir?</p>
          <select value={catPedido} onChange={e => { setCatPedido(e.target.value as Categoria); setMarcados([]) }} style={campo}>
            <option value="Películas">Películas</option>
            <option value="Capas">Capas</option>
          </select>
          {catPedido === 'Películas' && (<>
            <p style={rotuloCampo}>Tipo de película</p>
            <select value={tipoAtivo} onChange={e => { setTipoPedido(e.target.value); setMarcados([]) }} style={campo}>
              {tiposPedido.length === 0 && <option value="">Nenhum tipo</option>}
              {tiposPedido.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </>)}
          <p style={{ textAlign: 'center', fontWeight: 800, fontSize: 19, margin: '16px 0 12px' }}>{catPedido === 'Películas' ? `Películas ${tipoAtivo} para pedir` : 'Capas para pedir'}</p>
          {itensPedido.length === 0 ? <p style={{ color: '#888', textAlign: 'center' }}>Nenhum pedido pendente aqui.</p> : (<>
            <button type="button" onClick={() => setMarcados(todosMarcados ? marcados.filter(id => !idsLista.includes(id)) : [...new Set([...marcados, ...idsLista])])}
              style={{ ...btnCinza, marginBottom: 6 }}>{todosMarcados ? 'Desmarcar todos desta lista' : 'Marcar todos desta lista'}</button>
            {itensPedido.map(item => {
              const on = marcados.includes(item.id)
              return (
                <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 2px', borderBottom: '1px solid #283242', cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} onChange={() => setMarcados(m => (on ? m.filter(x => x !== item.id) : [...m, item.id]))} style={{ width: 24, height: 24, accentColor: '#ff6600' }} />
                  <span style={{ flex: 1, textAlign: 'center', fontSize: 17 }}>{[item.marca, item.modelo].filter(Boolean).join(' ')}{item.detalhe ? ` — ${item.detalhe}` : ''}</span>
                  <b style={{ color: '#ff8a3d', fontSize: 17, whiteSpace: 'nowrap' }}>{item.quantidade} un.</b>
                </label>
              )
            })}
            <button type="button" onClick={enviarWhatsApp} style={{ ...btnLaranja, background: '#168b50', marginTop: 14 }}>📲 Enviar lista pelo WhatsApp</button>
            <button type="button" onClick={apagarMarcados} disabled={salvando} style={{ ...btnCinza, marginTop: 10, background: '#2a1517', borderColor: '#5c2a2e', color: '#ff9a9a' }}>Apagar pedido</button>
          </>)}
        </div>
      )}
    </div>
    </div>
  )
}

function Contador({ valor, cor, mais, menos }: { valor: number; cor: string; mais: () => void; menos: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <button type="button" onClick={mais} style={btnMaisMenos}>+</button>
      <b style={{ fontSize: 19, color: cor, minWidth: 30, textAlign: 'center' }}>{String(valor).padStart(2, '0')}</b>
      <button type="button" onClick={menos} style={btnMaisMenos}>−</button>
    </div>
  )
}

const cartaoGrande: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 14, background: '#111', border: '1px solid #2a2a2a', borderRadius: 18, padding: '20px 18px', color: '#fff', fontSize: 20, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
const btnVoltar: React.CSSProperties = { width: 40, height: 40, borderRadius: '50%', border: '1px solid #333', background: '#151515', color: '#fff', fontSize: 24, lineHeight: 1, cursor: 'pointer' }
const rotuloCampo: React.CSSProperties = { color: '#aab4c1', fontSize: 14, textAlign: 'center', margin: '10px 0 6px' }
const campo: React.CSSProperties = { width: '100%', height: 54, background: '#111722', color: '#fff', border: '1px solid #303744', borderRadius: 16, padding: '0 14px', fontSize: 18, fontFamily: 'inherit', boxSizing: 'border-box' }
const linhaModelo: React.CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '15px 14px', border: 'none', borderBottom: '1px solid #232b38', fontSize: 16, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
const gradeTipos: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 70px 70px', alignItems: 'center' }
const btnMaisMenos: React.CSSProperties = { width: 36, height: 28, borderRadius: 9, border: '1px solid #303744', background: '#151c27', color: '#fff', fontSize: 18, fontWeight: 800, lineHeight: 1, cursor: 'pointer' }
const btnLaranja: React.CSSProperties = { width: '100%', marginTop: 12, height: 52, border: 'none', borderRadius: 14, background: '#ff6600', color: '#fff', fontSize: 17, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
const btnCinza: React.CSSProperties = { width: '100%', height: 52, borderRadius: 14, border: '1px solid #303744', background: '#18202c', color: '#fff', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
