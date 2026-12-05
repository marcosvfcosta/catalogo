import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { chaveModeloPeliculas, compararLancamentoPeliculas, compararMarcasPeliculas, marcaDaPelicula, tipoDaPelicula } from './pedidosRegras'

// Aba "Pedido" do Admin: Películas (estoque e pedir), Capas (por cor) e Pedidos (enviar, conferir chegada, especiais)
type Categoria = 'Capas' | 'Películas'
type Produto = { id: string; categoria: Categoria; marca: string; modelo: string; imagem_url: string | null; ativo: boolean }
type Variacao = { id: string; produto_id: string; nome: string; publico: string; quantidade: number; quantidade_comprar: number; status_pedido: string; imagem_url: string | null }
type Pedido = { id: string; categoria: string; marca: string | null; modelo: string | null; nome_produto: string | null; publico: string | null; tipo: string | null; descricao: string | null; quantidade: number; status: string; created_at: string; enviado_em: string | null }
type Especial = { id: string; nome_cliente: string; telefone: string; modelo_aparelho: string; descricao: string; status: string; created_at: string }
type LinhaTipo = { tipo: string; estoque: number; estoqueOriginal: number; pedir: number; ids: string[] }
type ModeloLista = { chave: string; modelo: string; marca: string; produtos: Produto[] }

const TIPOS_PELICULA = ['3D', '3D Fosca', '9D', '9D Fosca', '3D Privativa', '9D Privativa', '9D Fosca Privativa']
const ehPrivativa = (t: string) => /privac|privativ/i.test(t)
const CORES_CAPA = [
  { nome: 'Preto', fundo: '#000' },
  { nome: 'Transparente', fundo: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 14px 14px' },
  { nome: 'Rosa', fundo: '#ff7eb6' },
  { nome: 'Azul', fundo: '#2d7bff' },
  { nome: 'Arco-íris', fundo: 'conic-gradient(red, orange, yellow, lime, cyan, blue, magenta, red)' },
]
const especialVazio = { nome_cliente: '', telefone: '', modelo_aparelho: '', descricao: '' }
const chaveDe = (marca: string, modelo: string) => `${marca}:${chaveModeloPeliculas(modelo)}`
const dataBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
// Guarda onde parou (tela, escolhas e números ainda não salvos) para voltar no mesmo ponto
const CHAVE_SALVO = 'pedidoTela'
function lerSalvo(): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem(CHAVE_SALVO) || '{}') } catch { return {} }
}
const msgErro = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message || JSON.stringify(e))

export default function PedidosAdmin({ onSair }: { onSair: () => void }) {
  const [salvo] = useState(lerSalvo)
  const ini = <T,>(k: string, padrao: T): T => (salvo[k] !== undefined ? (salvo[k] as T) : padrao)
  const [tela, setTela] = useState<'inicio' | Categoria | 'pedidos'>(() => ini('tela', 'inicio'))
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [variacoes, setVariacoes] = useState<Variacao[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [especiais, setEspeciais] = useState<Especial[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  // Películas
  const [marcaSel, setMarcaSel] = useState(() => ini('marcaSel', ''))
  const [aberto, setAberto] = useState(() => ini('aberto', ''))
  const [linhas, setLinhas] = useState<LinhaTipo[]>(() => ini('linhas', []))
  // Capas
  const [corSel, setCorSel] = useState(() => ini('corSel', ''))
  const [marcaCapa, setMarcaCapa] = useState(() => ini('marcaCapa', ''))
  const [abertosCapa, setAbertosCapa] = useState<string[]>(() => ini('abertosCapa', []))
  const [rascunho, setRascunho] = useState<Record<string, { marca: string; modelo: string; qtd: number }>>(() => ini('rascunho', {}))
  // Pedidos
  const [catPedido, setCatPedido] = useState<Categoria | 'Especiais'>(() => ini('catPedido', 'Películas'))
  const [tipoPedido, setTipoPedido] = useState(() => ini('tipoPedido', ''))
  const [marcados, setMarcados] = useState<string[]>([])
  const [loteAberto, setLoteAberto] = useState(() => ini('loteAberto', ''))
  const [chegou, setChegou] = useState<string[]>(() => ini('chegou', []))
  const [coresFora, setCoresFora] = useState<string[]>([])
  const [formEsp, setFormEsp] = useState<typeof especialVazio | null>(() => ini('formEsp', null))
  const rolagem = useRef<HTMLDivElement>(null)
  const scrollSalvo = useRef(ini('scroll', 0))
  const toque = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_SALVO, JSON.stringify({ tela, marcaSel, aberto, linhas, corSel, marcaCapa, abertosCapa, rascunho, catPedido, tipoPedido, loteAberto, chegou, formEsp, scroll: scrollSalvo.current }))
    } catch { /* sem armazenamento */ }
  }, [tela, marcaSel, aberto, linhas, corSel, marcaCapa, abertosCapa, rascunho, catPedido, tipoPedido, loteAberto, chegou, formEsp])
  function guardarRolagem() {
    scrollSalvo.current = rolagem.current?.scrollTop || 0
    try {
      const atual = lerSalvo()
      localStorage.setItem(CHAVE_SALVO, JSON.stringify({ ...atual, scroll: scrollSalvo.current }))
    } catch { /* sem armazenamento */ }
  }

  async function carregar() {
    setCarregando(true); setErro('')
    const [p, v, pd, es] = await Promise.all([
      supabase.from('estoque_produtos').select('*'),
      supabase.from('estoque_variacoes').select('*'),
      supabase.from('pedidos_manuais').select('*').order('created_at', { ascending: false }),
      supabase.from('pedidos_especiais').select('*').order('created_at', { ascending: false }),
    ])
    const e = p.error || v.error || pd.error || es.error
    if (e) setErro(e.message)
    setProdutos((p.data || []) as Produto[])
    setVariacoes((v.data || []) as Variacao[])
    setPedidos((pd.data || []) as Pedido[])
    setEspeciais((es.data || []) as Especial[])
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])
  const rolagemRestaurada = useRef(false)
  useEffect(() => {
    if (carregando || rolagemRestaurada.current) return
    rolagemRestaurada.current = true
    requestAnimationFrame(() => { if (rolagem.current) rolagem.current.scrollTop = scrollSalvo.current })
  }, [carregando])

  // ─── Películas ───
  const peliculas = useMemo(() => produtos.filter(p => p.ativo !== false && p.categoria === 'Películas'), [produtos])
  const marcasPel = useMemo(() => [...new Set(peliculas.map(p => marcaDaPelicula(p as never)))].sort(compararMarcasPeliculas), [peliculas])
  const modelosPel = useMemo(() => {
    if (!marcaSel) return []
    const porChave = new Map<string, ModeloLista>()
    for (const p of peliculas) {
      const marca = marcaDaPelicula(p as never)
      if (marca !== marcaSel) continue
      const chave = chaveDe(marca, p.modelo)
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
    // Sem privacidade em cima, privativas embaixo
    const tipos = [...TIPOS_PELICULA, ...[...new Set(vs.map(v => tipoDaPelicula(v.nome)))].filter(t => !TIPOS_PELICULA.includes(t))]
      .sort((a, b) => Number(ehPrivativa(a)) - Number(ehPrivativa(b)))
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
      const novos = linhas.filter(l => l.pedir > 0).map(l => ({ categoria: 'Películas', marca: produto.marca, modelo: produto.modelo, tipo: l.tipo, quantidade: l.pedir, status: 'pendente' }))
      if (novos.length) {
        const r = await supabase.from('pedidos_manuais').insert(novos)
        if (r.error) throw r.error
      }
      setAberto('')
      await carregar()
    } catch (e) {
      alert('Não salvou: ' + msgErro(e))
    } finally {
      setSalvando(false)
    }
  }

  // ─── Capas: modelos das capas cadastradas + modelos das películas separados ("A20/A30/A50" → A20, A30, A50) ───
  const modelosCapa = useMemo(() => {
    const porChave = new Map<string, { chave: string; marca: string; modelo: string }>()
    const add = (marca: string, modelo: string, sobrescreve: boolean) => {
      const nome = modelo.trim()
      if (!nome) return
      const chave = chaveDe(marca, nome)
      if (!chaveModeloPeliculas(nome)) return
      if (sobrescreve || !porChave.has(chave)) porChave.set(chave, { chave, marca, modelo: nome })
    }
    for (const p of produtos) {
      if (p.ativo === false || p.categoria !== 'Películas') continue
      const marca = marcaDaPelicula(p as never)
      const partes = p.modelo.split('/').map(s => s.trim()).filter(Boolean)
      const prefixo = /^iphone\s/i.test(partes[0] || '') ? 'iPhone ' : ''
      for (const parte of partes) add(marca, prefixo && !/^iphone/i.test(parte) ? prefixo + parte : parte, false)
    }
    for (const p of produtos) if (p.ativo !== false && p.categoria === 'Capas') add(marcaDaPelicula(p as never), p.modelo, true)
    return [...porChave.values()]
  }, [produtos])
  const marcasCapa = useMemo(() => [...new Set(modelosCapa.map(m => m.marca))].sort(compararMarcasPeliculas), [modelosCapa])
  const listaCapa = useMemo(() => modelosCapa.filter(m => m.marca === marcaCapa).sort((a, b) => compararLancamentoPeliculas(a.marca, a.modelo, b.modelo)), [modelosCapa, marcaCapa])
  const capasPendentes = pedidos.filter(p => p.categoria === 'Capas' && p.status === 'pendente')

  function escolherCor(cor: string) {
    setCorSel(cor); setAbertosCapa([])
    const r: typeof rascunho = {}
    for (const p of capasPendentes.filter(p => (p.tipo || '') === cor)) {
      const marca = marcaDaPelicula({ marca: p.marca || '', modelo: p.modelo || '' } as never)
      const chave = chaveDe(marca, p.modelo || '')
      r[chave] = { marca: p.marca || marca, modelo: p.modelo || '', qtd: (r[chave]?.qtd || 0) + Number(p.quantidade || 0) }
    }
    setRascunho(r)
  }
  function mudarCapa(m: { chave: string; marca: string; modelo: string }, d: number) {
    setRascunho(r => {
      const qtd = Math.max(0, (r[m.chave]?.qtd || 0) + d)
      const novo = { ...r }
      if (qtd) novo[m.chave] = { marca: m.marca, modelo: m.modelo, qtd }; else delete novo[m.chave]
      return novo
    })
  }
  async function salvarCor() {
    if (!corSel || salvando) return
    setSalvando(true)
    try {
      const velhos = capasPendentes.filter(p => (p.tipo || '') === corSel).map(p => p.id)
      if (velhos.length) {
        const r = await supabase.from('pedidos_manuais').delete().in('id', velhos)
        if (r.error) throw r.error
      }
      const novos = Object.values(rascunho).map(x => ({ categoria: 'Capas', marca: x.marca, modelo: x.modelo, tipo: corSel, quantidade: x.qtd, status: 'pendente' }))
      if (novos.length) {
        const r = await supabase.from('pedidos_manuais').insert(novos)
        if (r.error) throw r.error
      }
      setCorSel(''); setMarcaCapa(''); setAbertosCapa([]); setRascunho({})
      irParaTopo()
      await carregar()
    } catch (e) {
      alert('Não salvou: ' + msgErro(e))
    } finally {
      setSalvando(false)
    }
  }

  // ─── Pedidos: películas pendentes ───
  const pendentesVar = variacoes.filter(v => Number(v.quantidade_comprar) > 0 && v.status_pedido !== 'pedido_feito')
  const pendentesMan = pedidos.filter(m => m.status === 'pendente')
  const tiposPedido = [...new Set([
    ...variacoes.filter(v => produtos.find(p => p.id === v.produto_id)?.categoria === 'Películas').map(v => tipoDaPelicula(v.nome)),
    ...pendentesMan.filter(m => m.categoria === 'Películas' && m.tipo?.trim()).map(m => tipoDaPelicula(m.tipo || '')),
  ])].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
  const tipoAtivo = tiposPedido.includes(tipoPedido) ? tipoPedido : (tiposPedido[0] || '')
  const itensPel = [
    ...pendentesVar.flatMap(v => {
      const p = produtos.find(x => x.id === v.produto_id)
      if (!p || p.categoria !== 'Películas' || tipoDaPelicula(v.nome) !== tipoAtivo) return []
      return [{ id: 'v-' + v.id, marca: p.marca, modelo: p.modelo, tipo: tipoAtivo, quantidade: Number(v.quantidade_comprar || 0) }]
    }),
    ...pendentesMan.filter(m => m.categoria === 'Películas' && tipoDaPelicula(m.tipo || '') === tipoAtivo)
      .map(m => ({ id: 'm-' + m.id, marca: m.marca || '', modelo: m.modelo || m.nome_produto || 'Item', tipo: tipoAtivo, quantidade: Number(m.quantidade || 0) })),
  ].sort((a, b) => a.marca.localeCompare(b.marca, 'pt-BR') || a.modelo.localeCompare(b.modelo, 'pt-BR', { numeric: true }))
  const idsLista = itensPel.map(i => i.id)
  const todosMarcados = idsLista.length > 0 && idsLista.every(id => marcados.includes(id))

  // ─── Pedidos: capas pendentes agrupadas por cor ───
  const capasPorCor = useMemo(() => {
    const g = new Map<string, { cor: string; itens: { marca: string; modelo: string; qtd: number; ids: string[] }[] }>()
    for (const p of capasPendentes) {
      const cor = p.tipo || 'Sem cor'
      const grupo = g.get(cor) || { cor, itens: [] }
      const marca = marcaDaPelicula({ marca: p.marca || '', modelo: p.modelo || '' } as never)
      const modelo = p.modelo || p.nome_produto || 'Item'
      const ja = grupo.itens.find(i => i.marca === marca && chaveModeloPeliculas(i.modelo) === chaveModeloPeliculas(modelo))
      if (ja) { ja.qtd += Number(p.quantidade || 0); ja.ids.push(p.id) } else grupo.itens.push({ marca, modelo, qtd: Number(p.quantidade || 0), ids: [p.id] })
      g.set(cor, grupo)
    }
    const ordemCor = (c: string) => { const i = CORES_CAPA.findIndex(x => x.nome === c); return i < 0 ? 99 : i }
    return [...g.values()].sort((a, b) => ordemCor(a.cor) - ordemCor(b.cor))
      .map(x => ({ ...x, itens: x.itens.sort((a, b) => compararMarcasPeliculas(a.marca, b.marca) || compararLancamentoPeliculas(a.marca, a.modelo, b.modelo)) }))
  }, [capasPendentes])
  const coresEnviar = capasPorCor.filter(c => !coresFora.includes(c.cor))

  // ─── Pedidos enviados (aguardando chegar), agrupados por data ───
  const lotes = useMemo(() => {
    const g = new Map<string, { chave: string; data: string; categoria: string; itens: Pedido[]; ordem: number }>()
    for (const p of pedidos) {
      if (p.status !== 'pedido_feito' || (p.categoria !== 'Películas' && p.categoria !== 'Capas')) continue
      const quando = p.enviado_em || p.created_at
      const data = dataBR(quando)
      const chave = `${data}|${p.categoria}`
      const l = g.get(chave) || { chave, data, categoria: p.categoria, itens: [], ordem: new Date(quando).getTime() }
      l.itens.push(p)
      l.ordem = Math.max(l.ordem, new Date(quando).getTime())
      g.set(chave, l)
    }
    return [...g.values()].sort((a, b) => b.ordem - a.ordem).map(l => ({
      ...l,
      itens: l.itens.sort((a, b) => (a.marca || '').localeCompare(b.marca || '', 'pt-BR') || (a.tipo || '').localeCompare(b.tipo || '', 'pt-BR') || (a.modelo || '').localeCompare(b.modelo || '', 'pt-BR', { numeric: true })),
    }))
  }, [pedidos])

  const especiaisPendentes = especiais.filter(e => e.status !== 'recebido')

  async function marcarComoEnviado(itens: { id: string; marca: string; modelo: string; tipo: string; quantidade: number }[], categoria: Categoria) {
    const agora = new Date().toISOString()
    const vIds = itens.filter(i => i.id.startsWith('v-'))
    const mIds = itens.filter(i => i.id.startsWith('m-')).map(i => i.id.slice(2))
    try {
      if (mIds.length) {
        const r = await supabase.from('pedidos_manuais').update({ status: 'pedido_feito', enviado_em: agora }).in('id', mIds)
        if (r.error) throw r.error
      }
      if (vIds.length) {
        const r = await supabase.from('pedidos_manuais').insert(vIds.map(i => ({ categoria, marca: i.marca, modelo: i.modelo, tipo: i.tipo, quantidade: i.quantidade, status: 'pedido_feito', enviado_em: agora })))
        if (r.error) throw r.error
        await supabase.from('estoque_variacoes').update({ quantidade_comprar: 0, updated_at: agora }).in('id', vIds.map(i => i.id.slice(2)))
      }
    } catch (e) {
      alert('O WhatsApp abriu, mas o pedido não foi marcado como enviado: ' + msgErro(e))
    }
    setMarcados([])
    carregar()
  }

  function enviarPeliculas() {
    if (!itensPel.length) return
    const msg = [`*PEDIDO DE PELÍCULAS ${tipoAtivo.toUpperCase()}*`]
    let marca = ''
    for (const item of itensPel) {
      if (item.marca !== marca) { marca = item.marca; if (marca) msg.push('', `*${marca}*`) }
      msg.push(`• ${item.modelo} — ${item.quantidade} un.`)
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(msg.join('\n'))}`, '_blank', 'noopener,noreferrer')
    marcarComoEnviado(itensPel, 'Películas')
  }

  function enviarCapas() {
    if (!coresEnviar.length) { alert('Marque a cor que vai enviar'); return }
    // quantidade afastada do modelo para não confundir
    const maior = Math.max(0, ...coresEnviar.flatMap(c => c.itens.map(i => i.modelo.length)))
    const msg = coresEnviar.map(c => `*${c.cor}*\n\n` + c.itens.map(i => `${i.modelo}${' '.repeat(maior - i.modelo.length + 6)}*${i.qtd}*`).join('\n')).join('\n\n')
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
    const ids = new Set(coresEnviar.flatMap(c => c.itens.flatMap(i => i.ids)))
    marcarComoEnviado(capasPendentes.filter(p => ids.has(p.id)).map(p => ({ id: 'm-' + p.id, marca: p.marca || '', modelo: p.modelo || '', tipo: p.tipo || '', quantidade: p.quantidade })), 'Capas')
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
    setMarcados([])
    setSalvando(false)
    carregar()
  }

  async function apagarCapas() {
    if (!coresEnviar.length) { alert('Marque a cor que quer apagar'); return }
    if (!confirm(`Apagar o pedido de ${coresEnviar.map(c => c.cor).join(', ')}?`)) return
    setSalvando(true)
    await supabase.from('pedidos_manuais').delete().in('id', coresEnviar.flatMap(c => c.itens.flatMap(i => i.ids))).eq('status', 'pendente')
    setSalvando(false)
    carregar()
  }

  function abrirLote(chave: string) {
    setLoteAberto(l => (l === chave ? '' : chave))
    setChegou([])
  }

  // Marcadas = chegaram (saem do pedido; películas entram no estoque). Não marcadas voltam para "para pedir".
  async function concluirLote(lote: { categoria: string; itens: Pedido[] }) {
    const chegaram = lote.itens.filter(i => chegou.includes(i.id))
    const faltaram = lote.itens.filter(i => !chegou.includes(i.id))
    const aviso = `${chegaram.length} chegaram${lote.categoria === 'Películas' ? ' (entram no estoque)' : ''}.` + (faltaram.length ? `\n${faltaram.length} não chegaram e voltam para pedir de novo.` : '')
    if (!confirm('Concluir pedido?\n\n' + aviso)) return
    setSalvando(true)
    try {
      const agora = new Date().toISOString()
      if (lote.categoria === 'Películas') {
        const qtdAtual = new Map(variacoes.map(v => [v.id, Number(v.quantidade || 0)]))
        const produtosLocais = [...produtos]
        for (const item of chegaram) {
          const marca = marcaDaPelicula({ marca: item.marca || '', modelo: item.modelo || '' } as never)
          const chave = chaveDe(marca, item.modelo || '')
          const tipo = tipoDaPelicula(item.tipo || '')
          const doModelo = produtosLocais.filter(p => p.categoria === 'Películas' && chaveDe(marcaDaPelicula(p as never), p.modelo) === chave)
          const ids = new Set(doModelo.map(p => p.id))
          const vari = variacoes.find(v => ids.has(v.produto_id) && tipoDaPelicula(v.nome) === tipo)
          if (vari) {
            const nova = (qtdAtual.get(vari.id) || 0) + Number(item.quantidade || 0)
            const r = await supabase.from('estoque_variacoes').update({ quantidade: nova, updated_at: agora }).eq('id', vari.id)
            if (r.error) throw r.error
            qtdAtual.set(vari.id, nova)
          } else {
            let produtoId = doModelo[0]?.id
            if (!produtoId) {
              const r = await supabase.from('estoque_produtos').insert({ categoria: 'Películas', marca: item.marca || marca, modelo: item.modelo || '', imagem_url: null, ativo: true }).select('*').single()
              if (r.error) throw r.error
              produtoId = r.data.id
              produtosLocais.push(r.data as Produto)
            }
            const r = await supabase.from('estoque_variacoes').insert({ produto_id: produtoId, nome: item.tipo || tipo, publico: 'Unissex', quantidade: item.quantidade, quantidade_comprar: 0, status_pedido: 'pendente', imagem_url: null, updated_at: agora }).select('*').single()
            if (r.error) throw r.error
            variacoes.push(r.data as Variacao)
            qtdAtual.set(r.data.id, Number(item.quantidade || 0))
          }
        }
      }
      if (chegaram.length) {
        const r = await supabase.from('pedidos_manuais').update({ status: 'recebido' }).in('id', chegaram.map(i => i.id))
        if (r.error) throw r.error
      }
      if (faltaram.length) {
        const r = await supabase.from('pedidos_manuais').update({ status: 'pendente', enviado_em: null }).in('id', faltaram.map(i => i.id))
        if (r.error) throw r.error
      }
      setLoteAberto(''); setChegou([])
    } catch (e) {
      alert('Não concluiu: ' + msgErro(e))
    } finally {
      setSalvando(false)
      carregar()
    }
  }

  // ─── Pedidos especiais ───
  async function salvarEspecial() {
    if (!formEsp || salvando) return
    if (Object.values(formEsp).some(v => !v.trim())) { alert('Preencha todos os campos.'); return }
    setSalvando(true)
    const r = await supabase.from('pedidos_especiais').insert({ ...formEsp, status: 'pendente' }).select('id')
    setSalvando(false)
    if (r.error || !r.data?.length) { alert('Não salvou: ' + (r.error?.message || 'sem permissão')); return }
    setFormEsp(null)
    carregar()
  }
  async function mudarStatusEspecial(e: Especial) {
    const status = e.status === 'recebido' ? 'pendente' : 'recebido'
    setEspeciais(l => l.map(x => (x.id === e.id ? { ...x, status } : x)))
    const r = await supabase.from('pedidos_especiais').update({ status }).eq('id', e.id).select('id')
    if (r.error || !r.data?.length) { alert('Não mudou: ' + (r.error?.message || 'sem permissão')); carregar() }
  }
  async function apagarEspecial(e: Especial) {
    if (!confirm(`Apagar o pedido de ${e.nome_cliente}?`)) return
    const r = await supabase.from('pedidos_especiais').delete().eq('id', e.id).select('id')
    if (r.error || !r.data?.length) alert('Não apagou: ' + (r.error?.message || 'sem permissão'))
    carregar()
  }

  function irParaTopo() { if (rolagem.current) rolagem.current.scrollTop = 0; scrollSalvo.current = 0 }
  // Arrastar o dedo da esquerda para a direita = voltar
  function inicioToque(e: React.TouchEvent) { const t = e.touches[0]; toque.current = { x: t.clientX, y: t.clientY } }
  function fimToque(e: React.TouchEvent) {
    const ini = toque.current; toque.current = null
    if (!ini) return
    const t = e.changedTouches[0]
    const dx = t.clientX - ini.x, dy = Math.abs(t.clientY - ini.y)
    if (dx > 80 && dx > dy * 2 && tela !== 'inicio') voltar()
  }

  function voltar() {
    if (formEsp) setFormEsp(null)
    else if (tela === 'Capas' && corSel) { setCorSel(''); setMarcaCapa(''); setRascunho({}) }
    else if (tela !== 'inicio') { setTela('inicio'); setAberto(''); irParaTopo() }
    else onSair()
  }
  const titulo = tela === 'inicio' ? 'Pedido' : tela === 'pedidos' ? 'Pedidos' : tela

  const lembreteEspeciais = especiaisPendentes.length > 0 && (
    <button type="button" onClick={() => setCatPedido('Especiais')} style={{ width: '100%', marginTop: 14, padding: '12px 14px', borderRadius: 14, border: '1px solid #7a2a2a', background: '#2a1214', color: '#ff9a9a', fontSize: 15, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer' }}>
      ⚠️ Lembrete: tem pedido especial pendente em Pedidos especiais ›
    </button>
  )

  const lotesDaCategoria = lotes.filter(l => l.categoria === catPedido)

  return (
    <div ref={rolagem} onScroll={guardarRolagem} onTouchStart={inicioToque} onTouchEnd={fimToque}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: '#0a0a0a', color: '#fff' }}>
    <div style={{ maxWidth: 640, margin: '0 auto', padding: `calc(16px + env(safe-area-inset-top)) 14px ${tela === 'Capas' && corSel ? 200 : 120}px` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <button type="button" onClick={voltar} style={btnVoltar} aria-label="Voltar">‹</button>
        <h2 style={{ color: '#ff6600', fontSize: 24, fontWeight: 900, margin: 0, flex: 1, textAlign: 'center' }}>{titulo}</h2>
        {tela !== 'inicio' ? <button type="button" onClick={onSair} style={{ ...btnVoltar, width: 'auto', borderRadius: 20, padding: '0 14px', fontSize: 14 }}>Fechar</button> : <span style={{ width: 40 }} />}
      </div>

      {carregando && <p style={{ color: '#888', textAlign: 'center' }}>Carregando...</p>}
      {erro && <p style={{ color: '#ff6b57', textAlign: 'center' }}>Não carregou: {erro}</p>}

      {!carregando && tela === 'inicio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {([['Películas', '🛡️', 'Películas'], ['Capas', '📱', 'Capas'], ['pedidos', '📦', 'Pedidos']] as const).map(([v, ic, t]) => (
            <button key={v} type="button" onClick={() => { setTela(v); setAberto(''); irParaTopo() }} style={cartaoGrande}>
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
            <div style={caixaLista}>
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
                          <div key={l.tipo}>
                          {ehPrivativa(l.tipo) && !ehPrivativa(linhas[i - 1]?.tipo || '') && (
                            <p style={{ margin: '10px 0 2px', paddingTop: 8, borderTop: '2px solid #2d3a4d', color: '#8b95a3', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>Privativas</p>
                          )}
                          <div style={{ ...gradeTipos, padding: '6px 2px', borderTop: '1px solid #1d2430' }}>
                            <b style={{ fontSize: 15 }}>{l.tipo}</b>
                            <Contador valor={l.estoque} cor={l.estoque ? '#fff' : '#ff6b57'} mais={() => mudar(i, 'estoque', 1)} menos={() => mudar(i, 'estoque', -1)} />
                            <Contador valor={l.pedir} cor="#ff8a3d" mais={() => mudar(i, 'pedir', 1)} menos={() => mudar(i, 'pedir', -1)} />
                          </div>
                          </div>
                        ))}
                        <div style={barraFixa}>
                          <button type="button" onClick={salvarModelo} disabled={salvando} style={{ ...btnLaranja, maxWidth: 612, display: 'block', margin: '0 auto' }}>{salvando ? 'Salvando...' : `Salvar ${m.modelo}`}</button>
                        </div>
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
      {!carregando && tela === 'Capas' && (
        <div>
          <p style={rotuloCampo}>1. Cor</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
            {CORES_CAPA.map(c => {
              const on = corSel === c.nome
              const tem = capasPendentes.some(p => p.tipo === c.nome)
              return (
                <button key={c.nome} type="button" onClick={() => escolherCor(c.nome)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: on ? '#ff8a3d' : '#ccc', fontWeight: on ? 800 : 500, fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}>
                  <span style={{ width: 52, height: 52, borderRadius: '50%', background: c.fundo, border: `3px solid ${on ? '#ff6600' : '#2a2a2a'}`, transform: on ? 'scale(1.1)' : 'none', boxShadow: on ? '0 0 0 3px #ff660033' : 'none', transition: '.15s' }} />
                  {c.nome}
                  {tem && <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#25D366', marginTop: -2 }} />}
                </button>
              )
            })}
          </div>
          {corSel && (<>
            <p style={rotuloCampo}>2. Marca</p>
            <select value={marcaCapa} onChange={e => { setMarcaCapa(e.target.value); setAbertosCapa([]) }} style={campo}>
              <option value="">Escolha a marca</option>
              {marcasCapa.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </>)}
          {corSel && marcaCapa && (<>
            <div style={caixaLista}>
              {listaCapa.map(m => {
                const on = abertosCapa.includes(m.chave)
                const q = rascunho[m.chave]?.qtd || 0
                return (
                  <div key={m.chave}>
                    <button type="button" onClick={() => setAbertosCapa(l => (on ? l.filter(x => x !== m.chave) : [...l, m.chave]))} style={{ ...linhaModelo, background: on ? '#1c140c' : '#111722', color: on ? '#ff8a3d' : '#fff' }}>
                      <span style={{ flex: 1, textAlign: 'left' }}>{m.modelo}</span>
                      {q > 0 && <span style={{ color: '#ff8a3d', fontSize: 14 }}>{q}</span>}
                      <span style={{ color: '#ff6600', fontSize: 18, transform: on ? 'rotate(90deg)' : 'none', transition: '.2s' }}>›</span>
                    </button>
                    {on && (
                      <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 14px', background: '#0d1219', borderBottom: '1px solid #232b38' }}>
                        <Contador valor={q} cor="#ff8a3d" mais={() => mudarCapa(m, 1)} menos={() => mudarCapa(m, -1)} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>)}
          <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: '10px 14px calc(14px + env(safe-area-inset-bottom))', background: 'linear-gradient(transparent, #0a0a0a 30%)' }}>
            {corSel && <button type="button" onClick={salvarCor} disabled={salvando} style={{ ...btnLaranja, maxWidth: 612, display: 'block', margin: '0 auto 10px' }}>{salvando ? 'Salvando...' : `Salvar ${corSel}`}</button>}
            <button type="button" onClick={() => { setTela('pedidos'); setCatPedido('Capas'); irParaTopo() }} style={{ ...btnLaranja, background: '#168b50', maxWidth: 612, display: 'block', margin: '0 auto' }}>Fechar pedido</button>
          </div>
        </div>
      )}

      {/* ─── Pedidos ─── */}
      {!carregando && tela === 'pedidos' && !formEsp && (<>
        <div style={painel}>
          <p style={rotuloCampo}>O que você vai pedir?</p>
          <select value={catPedido} onChange={e => { setCatPedido(e.target.value as Categoria | 'Especiais'); setMarcados([]); setLoteAberto('') }} style={campo}>
            <option value="Películas">Películas</option>
            <option value="Capas">Capas</option>
            <option value="Especiais">Pedidos especiais</option>
          </select>

          {catPedido === 'Películas' && (<>
            <p style={rotuloCampo}>Tipo de película</p>
            <select value={tipoAtivo} onChange={e => { setTipoPedido(e.target.value); setMarcados([]) }} style={campo}>
              {tiposPedido.length === 0 && <option value="">Nenhum tipo</option>}
              {tiposPedido.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <p style={tituloLista}>Películas {tipoAtivo} para pedir</p>
            {itensPel.length === 0 ? <p style={vazio}>Nenhum pedido pendente aqui.</p> : (<>
              <button type="button" onClick={() => setMarcados(todosMarcados ? [] : idsLista)} style={{ ...btnCinza, marginBottom: 6 }}>{todosMarcados ? 'Desmarcar todos desta lista' : 'Marcar todos desta lista'}</button>
              {itensPel.map(item => {
                const on = marcados.includes(item.id)
                return (
                  <label key={item.id} style={linhaCheck}>
                    <input type="checkbox" checked={on} onChange={() => setMarcados(m => (on ? m.filter(x => x !== item.id) : [...m, item.id]))} style={check} />
                    <span style={{ flex: 1, textAlign: 'center', fontSize: 17 }}>{item.marca} {item.modelo}</span>
                    <b style={{ color: '#ff8a3d', fontSize: 17, whiteSpace: 'nowrap' }}>{item.quantidade} un.</b>
                  </label>
                )
              })}
              {lembreteEspeciais}
              <button type="button" onClick={enviarPeliculas} style={{ ...btnLaranja, background: '#168b50', marginTop: 14 }}>📲 Enviar lista pelo WhatsApp</button>
              <button type="button" onClick={apagarMarcados} disabled={salvando} style={{ ...btnCinza, ...btnApagar }}>Apagar pedido</button>
            </>)}
          </>)}

          {catPedido === 'Capas' && (<>
            <p style={tituloLista}>Capas para pedir</p>
            {capasPorCor.length === 0 ? <p style={vazio}>Nenhum pedido pendente aqui.</p> : (<>
              <p style={{ ...vazio, marginTop: -6, fontSize: 13 }}>Marque só a cor que vai enviar agora</p>
              {capasPorCor.map(c => {
                const on = !coresFora.includes(c.cor)
                const fundo = CORES_CAPA.find(x => x.nome === c.cor)?.fundo || '#555'
                return (
                  <div key={c.cor} style={{ marginTop: 12, border: '1px solid #283242', borderRadius: 14, overflow: 'hidden', opacity: on ? 1 : 0.55 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', background: '#151c27', cursor: 'pointer' }}>
                      <input type="checkbox" checked={on} onChange={() => setCoresFora(f => (on ? [...f, c.cor] : f.filter(x => x !== c.cor)))} style={check} />
                      <span style={{ width: 22, height: 22, borderRadius: '50%', background: fundo, border: '2px solid #333' }} />
                      <b style={{ flex: 1, fontSize: 18 }}>{c.cor}</b>
                    </label>
                    {c.itens.map(i => (
                      <div key={i.ids[0]} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderTop: '1px solid #1d2430', fontSize: 16 }}>
                        <span>{i.modelo}</span><b style={{ color: '#ff8a3d' }}>{i.qtd}</b>
                      </div>
                    ))}
                  </div>
                )
              })}
              {lembreteEspeciais}
              <button type="button" onClick={enviarCapas} style={{ ...btnLaranja, background: '#168b50', marginTop: 14 }}>📲 Enviar pelo WhatsApp</button>
              <button type="button" onClick={apagarCapas} disabled={salvando} style={{ ...btnCinza, ...btnApagar }}>Apagar pedido</button>
            </>)}
          </>)}

          {catPedido === 'Especiais' && (<>
            <p style={tituloLista}>Pedidos especiais</p>
            <p style={{ ...vazio, marginTop: -6 }}>Encomendas específicas dos clientes.</p>
            <button type="button" onClick={() => setFormEsp({ ...especialVazio })} style={btnLaranja}>+ Novo pedido especial</button>
            {especiais.length === 0 && <p style={vazio}>Nenhum pedido especial.</p>}
            {especiais.map(e => {
              const ok = e.status === 'recebido'
              return (
                <div key={e.id} style={{ marginTop: 12, padding: 14, borderRadius: 14, background: '#0d1219', border: `1px solid ${ok ? '#1d6b40' : '#7a2a2a'}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b style={{ flex: 1, fontSize: 17 }}>{e.nome_cliente}</b>
                    <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 800, background: ok ? '#123d26' : '#3d1214', color: ok ? '#4ade80' : '#ff6b6b' }}>{ok ? 'Chegou' : 'Pendente'}</span>
                  </div>
                  <p style={{ margin: '6px 0 0', color: '#ccc', fontSize: 14 }}>📱 {e.modelo_aparelho} · {e.telefone}</p>
                  <p style={{ margin: '6px 0 0', color: '#aab4c1', fontSize: 14, whiteSpace: 'pre-wrap' }}>{e.descricao}</p>
                  <p style={{ margin: '6px 0 0', color: '#666', fontSize: 12 }}>{dataBR(e.created_at)}</p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button type="button" onClick={() => mudarStatusEspecial(e)} style={{ ...btnCinza, height: 42, fontSize: 14, flex: 1, background: ok ? '#18202c' : '#168b50', borderColor: ok ? '#303744' : '#168b50' }}>{ok ? 'Voltar para pendente' : '✓ Chegou'}</button>
                    <button type="button" onClick={() => apagarEspecial(e)} style={{ ...btnCinza, ...btnApagar, marginTop: 0, height: 42, width: 90, fontSize: 14 }}>Apagar</button>
                  </div>
                </div>
              )
            })}
          </>)}
        </div>

        {/* Pedidos enviados, esperando chegar */}
        {catPedido !== 'Especiais' && lotesDaCategoria.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <p style={{ ...rotuloCampo, textAlign: 'left', margin: '0 0 8px 4px' }}>Pedidos enviados — confira quando chegar</p>
            {lotesDaCategoria.map(l => {
              const on = loteAberto === l.chave
              return (
                <div key={l.chave} style={{ ...caixaLista, marginTop: 10 }}>
                  <button type="button" onClick={() => abrirLote(l.chave)} style={{ ...linhaModelo, background: on ? '#1c140c' : '#111722', color: on ? '#ff8a3d' : '#fff' }}>
                    <span style={{ flex: 1, textAlign: 'left' }}>{l.data} — {l.categoria}</span>
                    <span style={{ color: '#ff6600', fontSize: 18, transform: on ? 'rotate(90deg)' : 'none', transition: '.2s' }}>›</span>
                  </button>
                  {on && (
                    <div style={{ background: '#0d1219', padding: '4px 12px 14px' }}>
                      {l.itens.map(i => {
                        const ok = chegou.includes(i.id)
                        return (
                          <label key={i.id} style={linhaCheck}>
                            <input type="checkbox" checked={ok} onChange={() => setChegou(c => (ok ? c.filter(x => x !== i.id) : [...c, i.id]))} style={check} />
                            <span style={{ flex: 1, fontSize: 16 }}>{l.categoria === 'Películas' ? `${i.marca || ''} ${i.modelo || ''} — ${i.tipo || ''}` : `${i.modelo || i.nome_produto || ''} — ${i.tipo || ''}`}</span>
                            <b style={{ color: '#ff8a3d', fontSize: 16, whiteSpace: 'nowrap' }}>{i.quantidade} un.</b>
                          </label>
                        )
                      })}
                      <button type="button" onClick={() => setChegou(c => (c.length === l.itens.length ? [] : l.itens.map(i => i.id)))} style={{ ...btnCinza, marginTop: 12, height: 44, fontSize: 14 }}>{chegou.length === l.itens.length ? 'Desmarcar todos' : 'Marcar todos'}</button>
                      <button type="button" onClick={() => concluirLote(l)} disabled={salvando} style={btnLaranja}>{salvando ? 'Salvando...' : 'Pedido concluído'}</button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </>)}

      {/* ─── Novo pedido especial ─── */}
      {!carregando && tela === 'pedidos' && formEsp && (
        <div style={painel}>
          <p style={{ ...tituloLista, fontSize: 22 }}>Novo pedido especial</p>
          {([['nome_cliente', 'Nome do cliente'], ['telefone', 'Telefone'], ['modelo_aparelho', 'Modelo do aparelho']] as const).map(([k, rot]) => (
            <div key={k}>
              <p style={rotuloCampo}>{rot}</p>
              <input value={formEsp[k]} onChange={e => setFormEsp({ ...formEsp, [k]: e.target.value })} inputMode={k === 'telefone' ? 'tel' : undefined} style={campo} />
            </div>
          ))}
          <p style={rotuloCampo}>Descrição</p>
          <textarea value={formEsp.descricao} onChange={e => setFormEsp({ ...formEsp, descricao: e.target.value })} rows={5} style={{ ...campo, height: 'auto', padding: 14, resize: 'vertical' }} />
          <button type="button" onClick={salvarEspecial} disabled={salvando} style={{ ...btnLaranja, marginTop: 18 }}>{salvando ? 'Salvando...' : 'Salvar pedido'}</button>
          <button type="button" onClick={() => setFormEsp(null)} style={{ ...btnCinza, marginTop: 10 }}>Cancelar</button>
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
const rotuloCampo: React.CSSProperties = { color: '#aab4c1', fontSize: 14, textAlign: 'center', margin: '14px 0 6px' }
const campo: React.CSSProperties = { width: '100%', height: 54, background: '#111722', color: '#fff', border: '1px solid #303744', borderRadius: 16, padding: '0 14px', fontSize: 18, fontFamily: 'inherit', boxSizing: 'border-box' }
const caixaLista: React.CSSProperties = { marginTop: 16, borderRadius: 14, overflow: 'hidden', border: '1px solid #232b38' }
const linhaModelo: React.CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '15px 14px', border: 'none', borderBottom: '1px solid #232b38', fontSize: 16, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
const gradeTipos: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 70px 70px', alignItems: 'center' }
const btnMaisMenos: React.CSSProperties = { width: 36, height: 28, borderRadius: 9, border: '1px solid #303744', background: '#151c27', color: '#fff', fontSize: 18, fontWeight: 800, lineHeight: 1, cursor: 'pointer' }
const btnLaranja: React.CSSProperties = { width: '100%', marginTop: 12, height: 52, border: 'none', borderRadius: 14, background: '#ff6600', color: '#fff', fontSize: 17, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
const btnCinza: React.CSSProperties = { width: '100%', height: 52, borderRadius: 14, border: '1px solid #303744', background: '#18202c', color: '#fff', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
const btnApagar: React.CSSProperties = { marginTop: 10, background: '#2a1517', borderColor: '#5c2a2e', color: '#ff9a9a' }
const barraFixa: React.CSSProperties = { position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 5, padding: '10px 14px calc(14px + env(safe-area-inset-bottom))', background: 'linear-gradient(transparent, #0a0a0a 30%)' }
const painel: React.CSSProperties = { background: '#111722', border: '1px solid #283242', borderRadius: 18, padding: 16 }
const tituloLista: React.CSSProperties = { textAlign: 'center', fontWeight: 800, fontSize: 19, margin: '16px 0 12px' }
const vazio: React.CSSProperties = { color: '#888', textAlign: 'center' }
const linhaCheck: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 2px', borderBottom: '1px solid #283242', cursor: 'pointer' }
const check: React.CSSProperties = { width: 24, height: 24, accentColor: '#ff6600', flexShrink: 0 }
