import CartaoAparelho, { marcaDoAparelho, precosComFornecedor, listaValida } from '../components/CartaoAparelho'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { lerCaixinha } from '../lib/lerCaixinha'
import { completarFotos } from '../lib/fotosCatalogo'
import { chaveVariante, memoriaDe, nomeSemMemoria } from '../lib/variantes'
import { useVoltarDeslizando } from '../lib/voltarDeslizando'

type Negociacao = {
  id: string; nome: string; telefone: string; instagram: string
  modelo: string; cor: string; valor_aparelho: number; valor_entrada: number
  parcelas: number; taxa: number; valor_parcela: number; valor_total: number
  observacoes: string; status: string; vendedor: string; created_at: string
  forma_pagamento?: string | null
  lucro?: number | null
  retorno_em?: string | null      // dia que o cliente pediu para ser chamado
  retorno_nota?: string | null
}

type Aparelho = {
  id: string; modelo: string; cores: string[]; fotos: Record<string, string[]>
  preco?: number | null; disponivel?: boolean | null
  custo?: number | null; marca?: string | null; ultima_lista?: string | null
  precos_cor?: Record<string, number> | null
  fornecedor?: string | null
  ofertas?: { dia: string; itens: { f: string; cor: string; custo: number }[] } | null
  doCatalogo?: boolean
  naLoja?: boolean
  na_loja?: boolean | null
}

type ProdutoCatalogo = {
  id: string; categoria: string; modelo: string; memoria?: string | null; cor?: string | null
  foto_url?: string | null; foto_cor?: string | null; preco?: number | null; disponivel?: boolean | null
  na_loja?: boolean | null
}

const tirarAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// Celulares e tablets cadastrados no catálogo viram aparelhos da Negociação (com as fotos de cada cor)
function aparelhosDoCatalogo(produtos: ProdutoCatalogo[], fotos: { produto_id: string; url: string; cor: string | null }[]): Aparelho[] {
  return produtos
    .filter(p => /celular|tablet|ipad/.test(tirarAcento(p.categoria || '')))
    .map(p => {
      const cores = (p.cor || '').split(/[,/;]| e /).map(c => c.trim()).filter(Boolean)
      const porCor: Record<string, string[]> = {}
      const guardar = (cor: string | null | undefined, url: string | null | undefined) => {
        if (!url) return
        const nome = cores.find(c => cor && tirarAcento(c) === tirarAcento(cor)) || cor || cores[0] || 'Padrão'
        porCor[nome] = [...(porCor[nome] || []), url]
      }
      guardar(p.foto_cor, p.foto_url)
      fotos.filter(f => f.produto_id === p.id).forEach(f => guardar(f.cor, f.url))
      const todasCores = [...new Set([...cores, ...Object.keys(porCor)])]
      // Cor sem foto própria usa a foto principal
      todasCores.forEach(c => { if (!porCor[c] && p.foto_url) porCor[c] = [p.foto_url] })
      return {
        id: `cat-${p.id}`,
        modelo: [p.modelo, p.memoria].filter(Boolean).join(' '),
        cores: todasCores, fotos: porCor,
        preco: p.preco ?? null, disponivel: p.disponivel !== false, doCatalogo: true, naLoja: !!p.na_loja,
      }
    })
}

type Entrada = {
  id: string; created_at: string; nome: string; telefone: string
  modelo: string; armazenamento: string; estado: string
  possui_defeito: boolean; defeito: string | null; bateria: number | null
  acessorios: string[] | null; status: string
  interesse?: string | null
  fotos?: { lado: string; url: string }[] | null
}

const TAXAS = [
  { label: 'À vista sem juros', parcelas: 1, taxa: 0 },
  { label: 'Débito sem juros', parcelas: 1, taxa: 0 },
  { label: 'Crédito 1x', parcelas: 1, taxa: 4.10 },
  { label: '2x', parcelas: 2, taxa: 5.37 },
  { label: '3x', parcelas: 3, taxa: 6.25 },
  { label: '4x', parcelas: 4, taxa: 7.13 },
  { label: '5x', parcelas: 5, taxa: 8.01 },
  { label: '6x', parcelas: 6, taxa: 8.89 },
  { label: '7x', parcelas: 7, taxa: 9.77 },
  { label: '8x', parcelas: 8, taxa: 10.65 },
  { label: '9x', parcelas: 9, taxa: 11.53 },
  { label: '10x', parcelas: 10, taxa: 12.41 },
  { label: '11x', parcelas: 11, taxa: 13.29 },
  { label: '12x', parcelas: 12, taxa: 14.17 },
  { label: '13x', parcelas: 13, taxa: 15.05 },
  { label: '14x', parcelas: 14, taxa: 15.93 },
  { label: '15x', parcelas: 15, taxa: 16.81 },
  { label: '16x', parcelas: 16, taxa: 17.69 },
  { label: '17x', parcelas: 17, taxa: 18.57 },
  { label: '18x', parcelas: 18, taxa: 19.45 },
]

const CORES_LISTA = [
  { nome: 'Preto', hex: '#1a1a1a' },
  { nome: 'Branco', hex: '#f0f0f0' },
  { nome: 'Vermelho (RED)', hex: '#cc0000' },
  { nome: 'Estelar', hex: '#f5e6c8' },
  { nome: 'Meia-Noite', hex: '#1c2026' },
  { nome: 'Titânio Natural', hex: '#c4b49a' },
  { nome: 'Titânio Preto', hex: '#2c2c2c' },
  { nome: 'Titânio Branco', hex: '#e8e4dc' },
  { nome: 'Titânio Desert', hex: '#c8a97a' },
  { nome: 'Titânio Rosa', hex: '#e8b4a0' },
  { nome: 'Azul', hex: '#4a90d9' },
  { nome: 'Azul Sierra', hex: '#5b7fa6' },
  { nome: 'Azul Alpino', hex: '#2d5f8a' },
  { nome: 'Verde', hex: '#5ab878' },
  { nome: 'Verde Alpino', hex: '#4a7c59' },
  { nome: 'Verde Floresta', hex: '#2d5c3a' },
  { nome: 'Rosa', hex: '#e8799e' },
  { nome: 'Roxo', hex: '#7b5ea7' },
  { nome: 'Violeta', hex: '#9b59b6' },
  { nome: 'Amarelo', hex: '#f5c842' },
  { nome: 'Coral', hex: '#ff6b5b' },
  { nome: 'Laranja', hex: '#ff8c00' },
  { nome: 'Ciano', hex: '#00bcd4' },
  { nome: 'Dourado', hex: '#c9a84c' },
  { nome: 'Prateado', hex: '#b0b8c1' },
  { nome: 'Grafite', hex: '#4a4a4a' },
  { nome: 'Azul Pacífico', hex: '#1a4a6b' },
  { nome: 'Luz das Estrelas', hex: '#f0e8d0' },
]

const CORES_HEX: Record<string, string> = {"Prata":"#c0c0c0","Lilás":"#c8a2c8","Cinza":"#7f8c8d","Preto":"#1a1a1a","Branco":"#f0f0f0","Vermelho (RED)":"#cc0000","Estelar":"#f5e6c8","Meia-Noite":"#1c2026","Titânio Natural":"#c4b49a","Titânio Preto":"#2c2c2c","Titânio Branco":"#e8e4dc","Titânio Desert":"#c8a97a","Titânio Rosa":"#e8b4a0","Azul":"#4a90d9","Azul Sierra":"#5b7fa6","Azul Alpino":"#2d5f8a","Verde":"#5ab878","Verde Alpino":"#4a7c59","Verde Floresta":"#2d5c3a","Rosa":"#e8799e","Roxo":"#7b5ea7","Violeta":"#9b59b6","Amarelo":"#f5c842","Coral":"#ff6b5b","Laranja":"#ff8c00","Ciano":"#00bcd4","Dourado":"#c9a84c","Prateado":"#b0b8c1","Grafite":"#4a4a4a","Azul Pacífico":"#1a4a6b","Luz das Estrelas":"#f0e8d0"}

const PERIODOS = [
  { k: 'hoje', l: 'Hoje' },
  { k: '7d', l: '7 dias' },
  { k: 'mes', l: 'Mês' },
  { k: 'todos', l: 'Tudo' },
] as const
type Periodo = typeof PERIODOS[number]['k']

// Texto da forma de pagamento (funciona com negociações antigas, sem forma_pagamento)
function textoPagamento(c: { forma_pagamento?: string | null; parcelas: number }) {
  if (c.forma_pagamento && c.forma_pagamento.includes('sem juros')) return c.forma_pagamento
  return c.parcelas === 1 ? 'Crédito 1x' : c.parcelas + 'x'
}

// Converte valor digitado em reais ("1.500", "1500,50", "1.234,56") para número
function parseValor(v: string) {
  const t = (v || '').replace(/[^\d.,-]/g, '').trim()
  if (!t) return 0
  if (t.includes(',')) return parseFloat(t.replace(/\./g, '').replace(',', '.')) || 0
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return parseFloat(t.replace(/\./g, '')) || 0
  return parseFloat(t) || 0
}

const fmt = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const norm = (t: string | null | undefined) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

function noPeriodo(data: string, periodo: Periodo, mesRef: Date = new Date()) {
  if (periodo === 'todos') return true
  const d = new Date(data)
  const agora = new Date()
  if (periodo === 'hoje') return d.toDateString() === agora.toDateString()
  if (periodo === '7d') return agora.getTime() - d.getTime() <= 7 * 24 * 60 * 60 * 1000
  return d.getMonth() === mesRef.getMonth() && d.getFullYear() === mesRef.getFullYear()
}

function resumoEntrada(e: Entrada) {
  return [
    `${e.modelo} ${e.armazenamento || ''}`.trim(),
    e.estado,
    e.possui_defeito ? `Defeito: ${e.defeito || 'não informado'}` : 'Sem defeito',
    e.bateria != null ? `Bateria ${e.bateria}%` : '',
    e.acessorios && e.acessorios.length ? `Acompanha: ${e.acessorios.join(', ')}` : '',
  ].filter(Boolean).join(' · ')
}

// ─── Retornos (chamar o cliente de novo depois de X dias) ───
type Retorno = {
  id: string; created_at: string; nome: string; telefone: string
  modelo: string; modelo_id: string | null; intervalo_dias: number
  proximo_contato: string; ultimo_contato: string | null; contatos: number
  aceita: boolean; observacao: string | null; ativo: boolean
  desconto_pct?: number | null; desconto_validade?: string | null; desconto_usado_em?: string | null
  ultima_compra?: string | null; ultima_compra_em?: string | null
  cupom?: string | null
}
type LinhaTroca = { id: string; modelo: string; gb: string | null; cor: string | null; bateria: string | null; valor: number | null; ordem: number }
const VALIDADES = [7, 15, 30]
// Desconto ainda vale? (tem %, não foi usado e não venceu)
const descontoAtivo = (r: Retorno, hoje: string) =>
  !!r.desconto_pct && r.desconto_pct > 0 && !r.desconto_usado_em && !!r.desconto_validade && r.desconto_validade >= hoje
const diasAte = (iso: string, hoje: string) => Math.round((new Date(iso + 'T12:00:00Z').getTime() - new Date(hoje + 'T12:00:00Z').getTime()) / 86400000)
const semAc = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
type ModeloCel = { id: string; marca: string; modelo: string }
const INTERVALOS = [15, 30, 45, 60, 90]

// Data de hoje no horário de Brasília (AAAA-MM-DD)
function hojeBR() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}
function somarDias(dataISO: string, dias: number) {
  const d = new Date(dataISO + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
// Código do cupom: NOME + % (ex: JOAO10). Se já existir, junta 2 números
function gerarCupom(nome: string, pct: number | string, existentes: string[]) {
  const base = (nome.trim().split(' ')[0] || 'CLIENTE').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) + String(pct).replace(/\D/g, '')
  let codigo = base
  while (existentes.includes(codigo)) codigo = base + Math.floor(10 + Math.random() * 90)
  return codigo
}
const limparCupom = (t: string) => t.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16)

const dataCurta = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/')

function linkWhatsApp(telefone: string, msg: string) {
  const d = telefone.replace(/\D/g, '')
  const numero = d.startsWith('55') && d.length > 11 ? d : `55${d}`
  // api.whatsapp.com em vez de wa.me: o wa.me estraga os emojis (aparece �) em alguns celulares
  return `https://api.whatsapp.com/send?phone=${numero}&text=${encodeURIComponent(msg)}`
}

// Detecta tela de celular (largura menor que 700px) e acompanha giro de tela
function useCelular() {
  const [celular, setCelular] = useState(typeof window !== 'undefined' && window.innerWidth < 700)
  useEffect(() => {
    const atualizar = () => setCelular(window.innerWidth < 700)
    window.addEventListener('resize', atualizar)
    return () => window.removeEventListener('resize', atualizar)
  }, [])
  return celular
}

// Neutraliza estilos globais do index.css/App.css que alargam a tela no celular
const AJUSTE_CELULAR = `
  html, body { width: 100%; max-width: 100%; overflow-x: hidden; margin: 0; }
  body { display: block !important; min-width: 0 !important; }
  #root { width: 100% !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; }
  *, *::before, *::after { box-sizing: border-box; }
`

// No celular, troca as grades de várias colunas por uma coluna só
function estilos(celular: boolean): Record<string, React.CSSProperties> {
  if (!celular) return base
  return {
    ...base,
    page: { ...base.page, maxWidth: '100vw' },
    header: { ...base.header, flexWrap: 'wrap', padding: '12px 14px', gap: 10, maxWidth: '100vw', boxSizing: 'border-box' },
    logoM: { ...base.logoM, fontSize: 22 },
    logoMag: { ...base.logoMag, fontSize: 11 },
    abas: { ...base.abas, width: '100%', maxWidth: 'calc(100vw - 28px)', order: 3, paddingBottom: 2, WebkitOverflowScrolling: 'touch' },
    abaAtiva: { ...base.abaAtiva, padding: '9px 14px', flexShrink: 0 },
    abaInativa: { ...base.abaInativa, padding: '9px 14px', flexShrink: 0 },
    content: { ...base.content, padding: '18px 12px', maxWidth: '100vw' },
    pageTitle: { ...base.pageTitle, fontSize: 24 },
    pageSubtitle: { ...base.pageSubtitle, marginBottom: 18 },
    section: { ...base.section, padding: 16, marginBottom: 14 },
    formGrid2: { ...base.formGrid2, gridTemplateColumns: '1fr', gap: 12 },
    formGrid3: { ...base.formGrid3, gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 },
    input: { ...base.input, fontSize: 16 },
    parcelasGrid: { ...base.parcelasGrid, gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'none', gridAutoFlow: 'row' },
    parcelaCard: { ...base.parcelaCard, padding: '12px 14px', minWidth: 0 },
    resumoFinal: { ...base.resumoFinal, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', padding: 16, gap: 14 },
    botoesRow: { ...base.botoesRow, flexDirection: 'column', alignItems: 'stretch' },
    btnPendente: { ...base.btnPendente, flex: 1, padding: '14px 12px' },
    btnFechar: { ...base.btnFechar, flex: 1, padding: '14px 12px' },
    clientesGrid: { ...base.clientesGrid, gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 },
    clienteCard: { ...base.clienteCard, padding: 16 },
    detalheContainer: { ...base.detalheContainer, padding: '18px 12px', maxWidth: '100vw' },
    detalheTitle: { ...base.detalheTitle, fontSize: 22, marginBottom: 16 },
    detalheGrid: { ...base.detalheGrid, gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 },
    detalheCard: { ...base.detalheCard, padding: 12 },
    relGrid: { ...base.relGrid, gridTemplateColumns: '1fr', gap: 12 },
    relCard: { ...base.relCard, padding: 18 },
    relNumero: { ...base.relNumero, fontSize: 40 },
    vendedorCard: { ...base.vendedorCard, padding: 14 },
    vendedorStats: { ...base.vendedorStats, gap: 12, width: '100%', justifyContent: 'space-between' },
    vendedorStat: { ...base.vendedorStat, minWidth: 0 },
    entradaBanner: { ...base.entradaBanner, flexDirection: 'column', padding: 14 },
    listaGrid: { ...base.listaGrid, gridTemplateColumns: 'minmax(0, 1fr)' },
  }
}

// ─── Notificações push ───
type EstadoAviso = 'verificando' | 'sem-suporte' | 'instalar' | 'desligado' | 'ligado' | 'negado'
const ehIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
const instalado = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
function chaveParaBytes(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const b = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(b, c => c.charCodeAt(0))
}

export default function Negociacao() {
  const celular = useCelular()
  const s = estilos(celular)
  const navigate = useNavigate()
  // Visual igual ao do catálogo (claro). Só cores e formato: contas, taxas e parcelas não mudam
  useEffect(() => {
    const raiz = document.documentElement
    raiz.classList.remove('neg-claro')
    raiz.classList.add('neg-cat')
    return () => raiz.classList.remove('neg-cat')
  }, [])
  const chaveTema = null
  const estiloTema = <style>{CSS_CATALOGO}</style>
  // Logo: volta pro catálogo guardando os dados do cliente (o celular fica livre pra trocar)
  const irProCatalogo = () => {
    try {
      localStorage.setItem('neg-rascunho', JSON.stringify({ nome: form.nome, telefone: form.telefone, instagram: form.instagram, vendedor: form.vendedor, valor_entrada: form.valor_entrada, observacoes: form.observacoes }))
    } catch { /* ok */ }
    navigate('/')
  }
  const [aba, setAba] = useState<'negociacao' | 'clientes' | 'relatorios' | 'entradas' | 'retornos' | 'tabela' | 'admin'>('negociacao')
  const [tabelaTroca, setTabelaTroca] = useState<LinhaTroca[]>([])
  const [buscaTroca, setBuscaTroca] = useState('')
  const [buscaTabela, setBuscaTabela] = useState('')
  const [retornos, setRetornos] = useState<Retorno[]>([])
  const [modelosCel, setModelosCel] = useState<ModeloCel[]>([])
  const novoRetorno = { nome: '', telefone: '', modelo: '', modelo_id: null as string | null, intervalo_dias: 30, aceita: true, observacao: '', desconto_pct: '', validade_dias: 15, ultima_compra: '', cupom: '' }
  const [formRet, setFormRet] = useState(novoRetorno)
  const [sugestoesRet, setSugestoesRet] = useState<ModeloCel[]>([])
  const [salvandoRet, setSalvandoRet] = useState(false)
  const [erroRet, setErroRet] = useState('')
  const [buscaRet, setBuscaRet] = useState('')
  const [menuAberto, setMenuAberto] = useState(false)
  const [clientes, setClientes] = useState<Negociacao[]>([])
  const [clienteSelecionado, setClienteSelecionado] = useState<Negociacao | null>(null)
  useVoltarDeslizando(clienteSelecionado ? () => { setClienteSelecionado(null); setMsgCaixa('') } : null)
  const [salvando, setSalvando] = useState(false)
  const [opcaoPagamento, setOpcaoPagamento] = useState<string | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [aparelhos, setAparelhos] = useState<Aparelho[]>([])
  const [aparelhosCatalogo, setAparelhosCatalogo] = useState<Aparelho[]>([])
  const [buscaModelo, setBuscaModelo] = useState('')
  const [filtro, setFiltro] = useState('Todos')
  const [dataRetornoCli, setDataRetornoCli] = useState('')
  const [notaRetornoCli, setNotaRetornoCli] = useState('')
  const [buscaCliente, setBuscaCliente] = useState('')
  const [periodo, setPeriodo] = useState<Periodo>('todos')
  const [mesRef, setMesRef] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [lendoCaixa, setLendoCaixa] = useState(false)
  const [msgCaixa, setMsgCaixa] = useState('')
  const [fotoProposta, setFotoProposta] = useState<File | null>(null)
  // Mesma foto em PNG: é o formato que o iPhone/iPad aceita pra copiar imagem
  const [fotoPropostaPng, setFotoPropostaPng] = useState<Blob | null>(null)
  // outros aparelhos que vão juntos na mesma proposta (cliente que compra 2 ou mais)
  const [extrasProposta, setExtrasProposta] = useState<{ modelo: string; cor: string; valor: number; foto: string | null }[]>([])
  const aparelhoRef = useRef<HTMLDivElement>(null)
  const valoresRef = useRef<HTMLDivElement>(null)
  // toca num aparelho da proposta: ele vira o aparelho de cima (pra mudar o valor) e a tela sobe até Valores
  function editarDaProposta(i: number) {
    if (i >= 0) {
      const x = extrasProposta[i]
      const atual = form.modelo.trim() && valorAparelho ? { modelo: form.modelo, cor: form.cor, valor: valorAparelho, foto: urlFotoProposta } : null
      setExtrasProposta(l => (atual ? l.map((y, k) => (k === i ? atual : y)) : l.filter((_, k) => k !== i)))
      setForm({ ...form, modelo: x.modelo, cor: x.cor, valor_aparelho: String(x.valor).replace('.', ',') })
    }
    setTimeout(() => valoresRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  // Parcelas que vão juntas na proposta do WhatsApp (escolhe várias de uma vez)
  const [simulacoes, setSimulacoes] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem('simulacoes') || 'null'); if (Array.isArray(v) && v.length) return v } catch { /* padrão */ }
    return ['À vista sem juros', '5x', '8x', '12x', '18x']
  })
  function alternarSimulacao(label: string) {
    const nova = simulacoes.includes(label) ? simulacoes.filter(x => x !== label) : [...simulacoes, label]
    setSimulacoes(nova)
    try { localStorage.setItem('simulacoes', JSON.stringify(nova)) } catch { /* sem guardar */ }
  }
  const [relAberto, setRelAberto] = useState<string | null>(null)
  const [vendedorAberto, setVendedorAberto] = useState<string | null>(null)
  const [vendedorFiltro, setVendedorFiltro] = useState<string | null>(null) // Fechadas / Andamento / Desistiram do vendedor
  const [editLucro, setEditLucro] = useState<{ id: string; lucro: string; despesa: string } | null>(null)
  const [salvandoEditLucro, setSalvandoEditLucro] = useState(false)
  const [entradas, setEntradas] = useState<Entrada[]>([])
  const [avisoEntrada, setAvisoEntrada] = useState<Entrada | null>(null)
  const [zoomFotos, setZoomFotos] = useState<{ fotos: { lado: string; url: string }[]; i: number } | null>(null)
  const idsVistos = useRef<Set<string> | null>(null)
  const [estadoAviso, setEstadoAviso] = useState<EstadoAviso>('verificando')
  const [msgAviso, setMsgAviso] = useState('')

  // Abre direto em "Entradas" quando vem da notificação
  useEffect(() => {
    try {
      const qAba = new URLSearchParams(window.location.search).get('aba')
      if (qAba === 'entradas' || qAba === 'retornos' || qAba === 'tabela' || qAba === 'clientes') setAba(qAba)
    } catch { /* ok */ }
    verificarAvisos()
  }, [])

  async function verificarAvisos() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setEstadoAviso(ehIOS && !instalado() ? 'instalar' : 'sem-suporte'); return
    }
    if (Notification.permission === 'denied') { setEstadoAviso('negado'); return }
    const reg = await navigator.serviceWorker.getRegistration('/')
    const sub = reg ? await reg.pushManager.getSubscription() : null
    setEstadoAviso(sub ? 'ligado' : 'desligado')
  }

  async function ativarAvisos() {
    setMsgAviso('')
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      await navigator.serviceWorker.ready
      const permissao = await Notification.requestPermission()
      if (permissao !== 'granted') { setEstadoAviso(permissao === 'denied' ? 'negado' : 'desligado'); return }
      const { data, error } = await supabase.functions.invoke('push', { body: { acao: 'chave' } })
      if (error || !data?.chave) throw new Error(data?.error || 'Função push não encontrada no Supabase')
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(data.chave) })
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
      const { data: u } = await supabase.auth.getUser()
      const { error: e2 } = await supabase.from('push_inscricoes').upsert([{
        endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
        email: u?.user?.email || null, aparelho: navigator.userAgent.slice(0, 180),
      }], { onConflict: 'endpoint' })
      if (e2) throw e2
      setEstadoAviso('ligado')
      setMsgAviso('✅ Avisos ativados neste aparelho!')
    } catch (e) {
      console.error(e)
      setMsgAviso('Não foi possível ativar: ' + (e instanceof Error ? e.message : 'erro'))
    }
  }

  async function testarAvisos() {
    setMsgAviso('Enviando teste...')
    const { data, error } = await supabase.functions.invoke('push', { body: { acao: 'teste' } })
    setMsgAviso(error || data?.error ? 'Erro no teste: ' + (data?.error || 'confira a função push') : `Teste enviado para ${data?.enviados ?? 0} aparelho(s). Bloqueie a tela e aguarde.`)
  }

  async function desativarAvisos() {
    const reg = await navigator.serviceWorker.getRegistration('/')
    const sub = reg ? await reg.pushManager.getSubscription() : null
    if (sub) {
      await supabase.from('push_inscricoes').delete().eq('endpoint', sub.endpoint)
      await sub.unsubscribe()
    }
    setEstadoAviso('desligado'); setMsgAviso('Avisos desligados neste aparelho.')
  }
  const [filtroEntradas, setFiltroEntradas] = useState('Nova')
  const [entradaVinculada, setEntradaVinculada] = useState<Entrada | null>(null)
  const [linkCopiado, setLinkCopiado] = useState(false)
  const [painelLucro, setPainelLucro] = useState(false)
  // Tela que pergunta o lucro logo depois de fechar a venda
  const [pedeLucro, setPedeLucro] = useState<{ id: string; nome: string; modelo: string; cor: string; valor: number; aviso: string; etapa?: string } | null>(null)
  // venda com mais de 1 aparelho: pede o lucro de um por um
  const [filaLucro, setFilaLucro] = useState<{ id: string; nome: string; modelo: string; cor: string; valor: number; etapa: string }[]>([])
  // venda com mais de 1 aparelho: uma tela só com o lucro de cada um
  const [lucroVarios, setLucroVarios] = useState<{ nome: string; aviso: string; itens: { id: string; modelo: string; cor: string; valor: number; lucro: string }[] } | null>(null)
  const [despesaVarios, setDespesaVarios] = useState('')
  const [salvandoVarios, setSalvandoVarios] = useState(false)
  const [lucroTxt, setLucroTxt] = useState('')
  const [despesaTxt, setDespesaTxt] = useState('')
  const [salvandoLucroVenda, setSalvandoLucroVenda] = useState(false)
  const [lucrosEdit, setLucrosEdit] = useState<Record<string, string>>({})
  const [salvandoLucroId, setSalvandoLucroId] = useState<string | null>(null)
  const [marcaNeg, setMarcaNeg] = useState('') // nenhuma marca aberta: lista escondida até tocar
  const [abertoNeg, setAbertoNeg] = useState<string | null>(null) // menu sanfona: qual modelo está aberto
  const [fornecedorNeg, setFornecedorNeg] = useState<string | null>(null) // trocou de fornecedor só nesta negociação
  const [manualNeg, setManualNeg] = useState(false) // modelo digitado (fora da lista)
  const [form, setForm] = useState(() => {
    const vazio = {
      nome: '', telefone: '', instagram: '',
      modelo: '', cor: '',
      valor_aparelho: '', valor_entrada: '', lucro: '',
      observacoes: '', vendedor: '',
    }
    // Voltou do catálogo: os dados do cliente continuam
    try {
      const r = localStorage.getItem('neg-rascunho')
      if (r) { localStorage.removeItem('neg-rascunho'); return { ...vazio, ...JSON.parse(r) } }
    } catch { /* ok */ }
    return vazio
  })

  const [adminModelo, setAdminModelo] = useState('')
  const [adminCoresSelecionadas, setAdminCoresSelecionadas] = useState<string[]>([])
  const [adminCorAtiva, setAdminCorAtiva] = useState<string | null>(null)
  const [adminFotos, setAdminFotos] = useState<Record<string, string[]>>({})
  const [adminSalvando, setAdminSalvando] = useState(false)
  const [aparelhoEditandoId, setAparelhoEditandoId] = useState<string | null>(null)

  useEffect(() => {
    carregarClientes() // sempre: mostra quantos clientes têm retorno hoje
    if (aba === 'negociacao' || aba === 'admin') carregarAparelhos()
    carregarEntradas()
    carregarRetornos()
    if (aba === 'negociacao' || aba === 'tabela') carregarTabela()
  }, [aba])

  // Venda fechada → cliente vai sozinho para "Retornos" com aviso em 30 dias
  // (se o mesmo WhatsApp já estiver lá, só atualiza a última compra e marca o próximo contato para daqui 30 dias)
  async function enviarParaRetornos(c: { nome: string; telefone: string; modelo?: string | null; cor?: string | null }) {
    const digitos = (c.telefone || '').replace(/\D/g, '')
    if (!c.nome?.trim() || digitos.length < 10) return 'sem-telefone'
    const comprou = [c.modelo, c.cor].filter(Boolean).join(' ').trim() || null
    const proximo = somarDias(hojeBR(), 30)
    const { data: ativos } = await supabase.from('catalogo_retornos').select('id, telefone').eq('ativo', true)
    const existente = (ativos || []).find((x: { telefone: string }) => (x.telefone || '').replace(/\D/g, '').slice(-11) === digitos.slice(-11))
    let lista = modelosCel
    if (!lista.length) {
      const { data: m } = await supabase.from('capas_modelos').select('id, marca, modelo').order('modelo')
      lista = (m || []) as ModeloCel[]; setModelosCel(lista)
    }
    const nomeModelo = (c.modelo || '').trim().toLowerCase()
    const modeloCapa = nomeModelo ? lista.find(m => m.modelo.toLowerCase() === nomeModelo || `${m.marca} ${m.modelo}`.toLowerCase() === nomeModelo) : undefined
    let erro
    if (existente) {
      ({ error: erro } = await supabase.from('catalogo_retornos').update({
        ultima_compra: comprou, ultima_compra_em: hojeBR(), intervalo_dias: 30, proximo_contato: proximo,
        ...(c.modelo ? { modelo: c.modelo.trim(), modelo_id: modeloCapa?.id || null } : {}),
      }).eq('id', (existente as { id: string }).id))
    } else {
      ({ error: erro } = await supabase.from('catalogo_retornos').insert([{
        nome: c.nome.trim(), telefone: c.telefone.trim(), modelo: (c.modelo || 'Não informado').trim(), modelo_id: modeloCapa?.id || null,
        intervalo_dias: 30, proximo_contato: proximo, aceita: true, observacao: 'Entrou automático ao fechar a venda',
        ultima_compra: comprou, ultima_compra_em: comprou ? hojeBR() : null,
      }]))
    }
    if (erro) { console.error('Retornos:', erro); return 'erro' }
    carregarRetornos()
    return existente ? 'atualizado' : 'novo'
  }

  function avisoRetorno(res: string) {
    return res === 'novo' ? '\n\n✅ Cliente foi para Retornos. Aviso em 30 dias.'
      : res === 'atualizado' ? '\n\n✅ Cliente já estava em Retornos: atualizei a última compra e o aviso para daqui 30 dias.'
      : res === 'sem-telefone' ? '\n\n⚠️ Sem WhatsApp válido: não foi para Retornos.'
      : '\n\n⚠️ Não consegui colocar em Retornos.'
  }

  // ─── Retornos ───
  async function carregarRetornos() {
    const { data } = await supabase.from('catalogo_retornos').select('*').eq('ativo', true).order('proximo_contato')
    setRetornos((data || []) as Retorno[])
    if (!modelosCel.length) {
      const { data: m } = await supabase.from('capas_modelos').select('id, marca, modelo').order('modelo')
      setModelosCel((m || []) as ModeloCel[])
    }
  }

  function digitarModeloRet(t: string) {
    const exato = modelosCel.find(m => m.modelo.toLowerCase() === t.trim().toLowerCase())
    setFormRet({ ...formRet, modelo: t, modelo_id: exato ? exato.id : null })
    const termo = t.trim().toLowerCase()
    setSugestoesRet(termo.length < 2 ? [] : modelosCel.filter(m => `${m.marca} ${m.modelo}`.toLowerCase().includes(termo)).slice(0, 6))
  }

  async function salvarRetorno() {
    setErroRet('')
    if (!formRet.nome.trim()) { setErroRet('Coloque o nome'); return }
    if (formRet.telefone.replace(/\D/g, '').length < 10) { setErroRet('WhatsApp com DDD'); return }
    if (!formRet.modelo.trim()) { setErroRet('Coloque o modelo do celular'); return }
    setSalvandoRet(true)
    const dias = Math.max(1, Number(formRet.intervalo_dias) || 30)
    const { error } = await supabase.from('catalogo_retornos').insert([{
      nome: formRet.nome.trim(), telefone: formRet.telefone.trim(), modelo: formRet.modelo.trim(), modelo_id: formRet.modelo_id,
      intervalo_dias: dias, proximo_contato: somarDias(hojeBR(), dias), aceita: formRet.aceita,
      observacao: formRet.observacao.trim() || null,
      ultima_compra: formRet.ultima_compra.trim() || null,
      ultima_compra_em: formRet.ultima_compra.trim() ? hojeBR() : null,
      ...(Number(formRet.desconto_pct.replace(',', '.')) > 0 ? {
        desconto_pct: Number(formRet.desconto_pct.replace(',', '.')),
        cupom: limparCupom(formRet.cupom) || gerarCupom(formRet.nome, formRet.desconto_pct, retornos.map(r => r.cupom || '')),
        desconto_validade: somarDias(somarDias(hojeBR(), dias), formRet.validade_dias || 15),
      } : {}),
    }])
    setSalvandoRet(false)
    if (error) { setErroRet('Erro ao salvar: ' + error.message); return }
    setFormRet(novoRetorno); setSugestoesRet([])
    carregarRetornos()
  }

  function mensagemRetorno(r: Retorno) {
    const primeiro = r.nome.trim().split(' ')[0]
    const temCupom = descontoAtivo(r, hojeBR()) && !!r.cupom
    const paramCupom = temCupom ? `cupom=${r.cupom}` : ''
    const link = r.modelo_id
      ? `${window.location.origin}/?celular=${r.modelo_id}&tipo=capa${paramCupom ? `&${paramCupom}` : ''}`
      : `${window.location.origin}/${paramCupom ? `?${paramCupom}` : 'capas'}`
    const cupom = temCupom
      ? `\n\n★ E tem presente pra você: cupom *#${r.cupom}* com *${r.desconto_pct}% de desconto* em acessórios até ${dataCurta(r.desconto_validade!)}. Ele já vem ativado no link acima!`
      : descontoAtivo(r, hojeBR()) ? `\n\n★ E você tem *${r.desconto_pct}% de desconto* em acessórios até ${dataCurta(r.desconto_validade!)}! É só mostrar essa mensagem na loja.` : ''
    return `Oi ${primeiro}! Aqui é da Marcos Magazine ✨\n\nChegaram novidades em capas e acessórios para o seu *${r.modelo}*! Dá uma olhada:\n${link}${cupom}\n\nQualquer coisa é só chamar aqui!`
  }

  async function marcarMandei(r: Retorno) {
    const proximo = somarDias(hojeBR(), r.intervalo_dias || 30)
    await supabase.from('catalogo_retornos').update({ ultimo_contato: new Date().toISOString(), contatos: (r.contatos || 0) + 1, proximo_contato: proximo }).eq('id', r.id)
    carregarRetornos()
  }

  async function mudarIntervalo(r: Retorno, dias: number) {
    const d = Math.max(1, dias || 30)
    const base = r.ultimo_contato ? r.ultimo_contato.slice(0, 10) : r.created_at.slice(0, 10)
    await supabase.from('catalogo_retornos').update({ intervalo_dias: d, proximo_contato: somarDias(base, d) }).eq('id', r.id)
    carregarRetornos()
  }

  // Cliente comprou de novo → atualiza "o que comprou por último"
  async function novaCompra(r: Retorno) {
    const t = prompt(`O que ${r.nome} comprou agora?`, '')
    if (!t || !t.trim()) return
    await supabase.from('catalogo_retornos').update({ ultima_compra: t.trim(), ultima_compra_em: hojeBR() }).eq('id', r.id)
    carregarRetornos()
  }

  async function darDesconto(r: Retorno) {
    const pct = prompt(`Desconto para ${r.nome} (em %):`, r.desconto_pct ? String(r.desconto_pct) : '10')
    if (pct === null) return
    const n = Number(pct.replace(',', '.').replace('%', ''))
    if (!(n > 0)) { alert('Coloque um número, ex: 10'); return }
    const dias = Number(prompt('Vale por quantos dias? (7, 15, 30...)', '15')) || 15
    const outros = retornos.filter(x => x.id !== r.id).map(x => x.cupom || '')
    const cupom = limparCupom(prompt('Código do cupom (pode mudar):', gerarCupom(r.nome, n, outros)) || '') || gerarCupom(r.nome, n, outros)
    await supabase.from('catalogo_retornos').update({ desconto_pct: n, cupom, desconto_validade: somarDias(hojeBR(), dias), desconto_usado_em: null }).eq('id', r.id)
    carregarRetornos()
  }

  async function usarDesconto(r: Retorno) {
    if (!confirm(`Marcar o desconto de ${r.desconto_pct}% de ${r.nome} como usado?`)) return
    await supabase.from('catalogo_retornos').update({ desconto_usado_em: new Date().toISOString() }).eq('id', r.id)
    carregarRetornos()
  }

  // ─── Tabela de troca ───
  async function carregarTabela() {
    const { data } = await supabase.from('catalogo_tabela_troca').select('*').order('ordem').order('modelo')
    setTabelaTroca((data || []) as LinhaTroca[])
  }

  async function salvarLinha(l: LinhaTroca, campo: keyof LinhaTroca, valor: string) {
    const v = campo === 'valor' ? (valor.trim() ? Number(valor.replace(/\./g, '').replace(',', '.')) || null : null) : (valor.trim() || null)
    if ((l[campo] ?? null) === v) return
    setTabelaTroca(t => t.map(x => x.id === l.id ? { ...x, [campo]: v } : x))
    await supabase.from('catalogo_tabela_troca').update({ [campo]: v }).eq('id', l.id)
  }

  async function novaLinha() {
    const ordem = tabelaTroca.reduce((m, l) => Math.max(m, l.ordem || 0), 0) + 1
    const { data } = await supabase.from('catalogo_tabela_troca').insert([{ modelo: 'iPhone ', gb: '128GB', cor: 'Todas as cores', bateria: '', valor: null, ordem }]).select().single()
    if (data) setTabelaTroca(t => [...t, data as LinhaTroca])
  }

  async function apagarLinha(l: LinhaTroca) {
    if (!confirm(`Apagar ${l.modelo} ${l.gb || ''} ${l.bateria || ''}?`)) return
    await supabase.from('catalogo_tabela_troca').delete().eq('id', l.id)
    setTabelaTroca(t => t.filter(x => x.id !== l.id))
  }

  // "15 pro" acha "iPhone 15 Pro" (e não o 15 normal se tiver "pro")
  function filtrarTabela(termo: string) {
    const palavras = semAc(termo).replace(/iphone/g, '').split(/\s+/).filter(Boolean)
    if (!palavras.length) return tabelaTroca
    return tabelaTroca.filter(l => {
      const nome = semAc(l.modelo).replace(/iphone/g, '').split(/\s+/).filter(Boolean)
      const resto = semAc(`${l.gb || ''} ${l.cor || ''} ${l.bateria || ''}`)
      return palavras.every(w => nome.includes(w) || resto.includes(w))
    })
  }

  async function removerRetorno(r: Retorno) {
    if (!confirm(`Tirar ${r.nome} da lista de retornos?`)) return
    await supabase.from('catalogo_retornos').update({ ativo: false }).eq('id', r.id)
    carregarRetornos()
  }

  async function carregarClientes() {
    const { data } = await supabase.from('negociacoes').select('*').order('created_at', { ascending: false })
    setClientes(data || [])
  }

  async function carregarAparelhos() {
    const { data } = await supabase.from('aparelhos').select('*').order('modelo')
    setAparelhos(data || [])
    // Fotos dos celulares/tablets do catálogo
    const [prod, fts] = await Promise.all([
      supabase.from('produtos_catalogo').select('*'),
      supabase.from('produto_fotos').select('produto_id, url, cor').order('ordem'),
    ])
    setAparelhosCatalogo(aparelhosDoCatalogo((prod.data || []) as ProdutoCatalogo[], (fts.data || []) as { produto_id: string; url: string; cor: string | null }[]))
  }

  // Lista usada na negociação: cadastrados aqui + do catálogo (o daqui vale primeiro; completa cores/fotos que faltarem)
  const todosAparelhos: Aparelho[] = (() => {
    const lista = aparelhos.map(a => ({ ...a, cores: [...(a.cores || [])], fotos: { ...(a.fotos || {}) } }))
    for (const c of aparelhosCatalogo) {
      const igual = lista.find(a => tirarAcento(a.modelo) === tirarAcento(c.modelo))
      if (!igual) { lista.push(c); continue }
      for (const cor of c.cores) {
        if (!igual.cores.some(x => tirarAcento(x) === tirarAcento(cor))) igual.cores.push(cor)
        if (!igual.fotos[cor]?.length && c.fotos[cor]) igual.fotos[cor] = c.fotos[cor]
      }
      if (igual.preco == null && c.preco != null) igual.preco = c.preco
      if (c.naLoja) igual.naLoja = true
    }
    // Aparelho da lista com nome diferente ("... 4GB RAM 4G") puxa a foto do mesmo modelo já cadastrado
    return completarFotos(lista, [...aparelhosCatalogo, ...lista]).sort((a, b) => a.modelo.localeCompare(b.modelo))
  })()

  async function carregarEntradas() {
    const { data } = await supabase.from('entradas').select('*').order('created_at', { ascending: false })
    const lista = (data || []) as Entrada[]
    setEntradas(lista)
    // Avisa quando chega avaliação nova (compara com as que já tinham aparecido)
    if (idsVistos.current) {
      const nova = lista.find(e => !idsVistos.current!.has(e.id) && e.status === 'Nova')
      if (nova) avisarNovaEntrada(nova)
    }
    idsVistos.current = new Set(lista.map(e => e.id))
  }

  function avisarNovaEntrada(e: Entrada) {
    setAvisoEntrada(e)
    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
      ;[0, 0.18].forEach((t, k) => {
        const o = ctx.createOscillator(); const g = ctx.createGain()
        o.frequency.value = k ? 1175 : 880; o.connect(g); g.connect(ctx.destination)
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t)
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.16)
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18)
      })
    } catch { /* sem som */ }
    try { navigator.vibrate?.(200) } catch { /* sem vibração */ }
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('📲 Nova avaliação de usado', { body: `${e.nome}: ${e.modelo} ${e.armazenamento}${e.interesse ? ` → quer ${e.interesse}` : ''}` })
      }
    } catch { /* sem notificação do sistema */ }
  }

  // Tempo real: o Supabase avisa na hora que alguém envia; e a cada 30s confere de novo (garantia)
  useEffect(() => {
    const canal = supabase.channel('entradas-novas')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'entradas' }, () => carregarEntradas())
      .subscribe()
    const t = setInterval(carregarEntradas, 30000)
    return () => { clearInterval(t); supabase.removeChannel(canal) }
  }, [])

  // Mostra a quantidade de novas no título da aba do navegador
  useEffect(() => {
    const n = entradas.filter(e => e.status === 'Nova').length
    document.title = n ? `(${n}) Negociação · Marcos Magazine` : 'Negociação · Marcos Magazine'
  }, [entradas])

  // Vendeu o celular que estava na loja: tira dos Disponíveis
  async function tirarDaLoja(a: Aparelho) {
    if (!confirm(`Tirar ${a.modelo} dos Disponíveis (já vendeu)?`)) return
    const doCat = a.id.startsWith('cat-')
    const { error } = doCat
      ? await supabase.from('produtos_catalogo').update({ na_loja: false }).eq('id', a.id.slice(4))
      : await supabase.from('aparelhos').update({ na_loja: false }).eq('id', a.id)
    if (error) { alert('Erro: ' + error.message); return }
    // Se veio do catálogo junto com um da lista, tira dos dois
    const prod = aparelhosCatalogo.find(c => c.modelo === a.modelo && c.naLoja)
    if (!doCat && prod) await supabase.from('produtos_catalogo').update({ na_loja: false }).eq('id', prod.id.slice(4))
    carregarAparelhos()
  }

  // Tocou de novo no escolhido (fechado): desmarca e zera o valor pra começar outra negociação
  function desmarcarAparelho() {
    setFornecedorNeg(null); setAbertoNeg(null)
    setForm({ ...form, modelo: '', cor: '', valor_aparelho: '' })
  }

  function selecionarAparelho(a: Aparelho, cor = '') {
    setFornecedorNeg(null); setManualNeg(false)
    // Preço de venda vem do cadastro (custo do fornecedor + lucro); com cor, o preço daquela cor
    const v = cor && a.precos_cor?.[cor] != null ? a.precos_cor[cor] : a.preco
    const valor = v != null ? String(v).replace('.', ',') : form.valor_aparelho
    setForm({ ...form, modelo: a.modelo, cor, valor_aparelho: valor })
    setErros({ ...erros, valor_aparelho: '' })
  }

  function toggleCorAdmin(nome: string) {
    setAdminCoresSelecionadas(prev =>
      prev.includes(nome) ? prev.filter(c => c !== nome) : [...prev, nome]
    )
    if (!adminCoresSelecionadas.includes(nome)) setAdminCorAtiva(nome)
  }

  async function uploadFoto(file: File, modelo: string, cor: string): Promise<string> {
    const ext = file.name.split('.').pop()
    const path = `aparelhos/${modelo.replace(/\s+/g, '_')}/${cor.replace(/\s+/g, '_')}_${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('fotos').upload(path, file)
    if (error) throw error
    const { data } = supabase.storage.from('fotos').getPublicUrl(path)
    return data.publicUrl
  }

  async function salvarAparelho() {
    if (!adminModelo.trim()) { alert('Digite o modelo!'); return }
    if (adminCoresSelecionadas.length === 0) { alert('Selecione pelo menos uma cor!'); return }
    setAdminSalvando(true)
    try {
      const fotosUrls: Record<string, string[]> = {}
      for (const cor of adminCoresSelecionadas) {
        const arquivos = adminFotos[cor] || []
        const urls: string[] = []
        for (const dataUrl of arquivos) {
          if (dataUrl.startsWith('http')) { urls.push(dataUrl); continue }
          const res = await fetch(dataUrl)
          const blob = await res.blob()
          const file = new File([blob], 'foto.jpg', { type: blob.type })
          const url = await uploadFoto(file, adminModelo, cor)
          urls.push(url)
        }
        fotosUrls[cor] = urls
      }
      const dados = { modelo: adminModelo, cores: adminCoresSelecionadas, fotos: fotosUrls }
      if (aparelhoEditandoId) {
        await supabase.from('aparelhos').update(dados).eq('id', aparelhoEditandoId)
      } else {
        await supabase.from('aparelhos').insert([dados])
      }
      alert(aparelhoEditandoId ? 'Aparelho atualizado!' : 'Aparelho cadastrado!')
      setAdminModelo(''); setAdminCoresSelecionadas([]); setAdminCorAtiva(null)
      setAdminFotos({}); setAparelhoEditandoId(null)
      carregarAparelhos()
    } catch(e: any) {
      alert('Erro: ' + e.message)
    }
    setAdminSalvando(false)
  }

  function editarAparelho(a: Aparelho) {
    setAdminModelo(a.modelo)
    setAdminCoresSelecionadas(a.cores)
    setAdminFotos(a.fotos || {})
    setAdminCorAtiva(a.cores[0] || null)
    setAparelhoEditandoId(a.id)
  }

  async function excluirAparelho(id: string) {
    if (!confirm('Excluir este aparelho?')) return
    await supabase.from('aparelhos').delete().eq('id', id)
    carregarAparelhos()
  }

  const taxaSelecionada = TAXAS.find(t => t.label === opcaoPagamento) || null
  const taxaAtual = taxaSelecionada || TAXAS[0]
  const parcelaSelecionada = taxaSelecionada ? taxaSelecionada.parcelas : null
  const valorAparelho = parseValor(form.valor_aparelho)
  const valorEntrada = parseValor(form.valor_entrada)
  const valorFinanciar = Math.max(0, valorAparelho - valorEntrada)
  const valorExtras = extrasProposta.reduce((t, x) => t + x.valor, 0)
  const totalProposta = valorAparelho + valorExtras
  const financiarProposta = Math.max(0, totalProposta - valorEntrada)
  const valorComTaxa = parcelaSelecionada ? valorFinanciar / (1 - taxaAtual.taxa / 100) : valorFinanciar
  const valorParcela = !parcelaSelecionada ? 0 : parcelaSelecionada === 1 ? valorComTaxa : valorComTaxa / parcelaSelecionada
  const valorTotal = valorComTaxa + valorEntrada

  function validar() {
    const e: Record<string, string> = {}
    if (!form.nome.trim()) e.nome = 'Nome do cliente obrigatório'
    if (!form.telefone.trim()) e.telefone = 'WhatsApp obrigatório'
    if (!form.vendedor.trim()) e.vendedor = 'Nome do vendedor obrigatório'
    if (!valorAparelho && !extrasProposta.length) e.valor_aparelho = 'Valor obrigatório'
    if (!parcelaSelecionada) e.parcelas = 'Selecione o parcelamento'
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function salvar(status: string) {
    if (!validar()) return
    if (!editandoId && extrasProposta.length) return salvarVariosAparelhos(status)
    setSalvando(true)
    const dados = {
      nome: form.nome, telefone: form.telefone, instagram: form.instagram,
      modelo: form.modelo, cor: form.cor,
      valor_aparelho: valorAparelho, valor_entrada: valorEntrada,
      parcelas: parcelaSelecionada, taxa: taxaAtual.taxa, forma_pagamento: taxaAtual.label,
      valor_parcela: valorParcela, valor_total: valorTotal,
      observacoes: form.observacoes, vendedor: form.vendedor.trim(), status,
    }
    let error
    let novoId: string | null = null
    const apVenda = apNeg
    if (editandoId) {
      const res = await supabase.from('negociacoes').update(dados).eq('id', editandoId)
      error = res.error
    } else {
      const res = await supabase.from('negociacoes').insert([dados]).select('id')
      error = res.error
      novoId = (res.data as { id: string }[] | null)?.[0]?.id || null
    }
    if (!error && entradaVinculada) {
      await supabase.from('entradas').update({ status: 'Usada' }).eq('id', entradaVinculada.id)
      carregarEntradas()
    }
    // Fechou a venda (e antes não estava fechada): vai para Retornos com aviso em 30 dias
    const jaEraFechada = !!editandoId && clientes.some(c => c.id === editandoId && c.status === 'Venda Fechada')
    const resRetorno = !error && status === 'Venda Fechada' && !jaEraFechada
      ? await enviarParaRetornos({ nome: form.nome, telefone: form.telefone, modelo: form.modelo, cor: form.cor }) : ''
    setSalvando(false)
    if (error) { alert('Erro: ' + JSON.stringify(error)); return }
    const idVenda = editandoId || novoId
    if (status === 'Venda Fechada' && !jaEraFechada && idVenda) {
      abrirPedeLucro({ id: idVenda, nome: form.nome, modelo: form.modelo, cor: form.cor, valor: valorAparelho }, resRetorno ? avisoRetorno(resRetorno) : '', apVenda)
    } else {
      alert((editandoId ? 'Negociação atualizada!' : 'Negociação salva!') + (resRetorno ? avisoRetorno(resRetorno) : ''))
    }
    limpar()
  }

  // Venda/negociação com mais de 1 aparelho: salva uma linha por aparelho (entrada e total divididos pelo valor de cada um)
  async function salvarVariosAparelhos(status: string) {
    const itens = [...extrasProposta, ...(form.modelo.trim() && valorAparelho ? [{ modelo: form.modelo, cor: form.cor, valor: valorAparelho, foto: null }] : [])]
    const soma = itens.reduce((t, x) => t + x.valor, 0)
    if (!soma) { alert('Coloque o valor dos aparelhos'); return }
    setSalvando(true)
    const resumo = `🧾 Venda com ${itens.length} aparelhos: ${itens.map(x => x.modelo + (x.cor ? ' ' + x.cor : '')).join(' + ')} · Total ${fmt(soma)}`
    const obs = [form.observacoes.trim(), resumo].filter(Boolean).join('\n')
    const linhas = itens.map(x => {
      const parte = x.valor / soma
      const entrada = valorEntrada * parte
      const financiar = Math.max(0, x.valor - entrada)
      const comTaxa = parcelaSelecionada ? financiar / (1 - taxaAtual.taxa / 100) : financiar
      return {
        nome: form.nome, telefone: form.telefone, instagram: form.instagram,
        modelo: x.modelo, cor: x.cor,
        valor_aparelho: x.valor, valor_entrada: Math.round(entrada * 100) / 100,
        parcelas: parcelaSelecionada, taxa: taxaAtual.taxa, forma_pagamento: taxaAtual.label,
        valor_parcela: !parcelaSelecionada ? 0 : parcelaSelecionada === 1 ? comTaxa : comTaxa / parcelaSelecionada,
        valor_total: comTaxa + entrada,
        observacoes: obs, vendedor: form.vendedor.trim(), status,
      }
    })
    const res = await supabase.from('negociacoes').insert(linhas).select('id, modelo, cor, valor_aparelho')
    if (res.error) { setSalvando(false); alert('Erro: ' + JSON.stringify(res.error)); return }
    if (entradaVinculada) {
      await supabase.from('entradas').update({ status: 'Usada' }).eq('id', entradaVinculada.id)
      carregarEntradas()
    }
    let resRetorno = ''
    if (status === 'Venda Fechada') {
      for (const x of itens) resRetorno = (await enviarParaRetornos({ nome: form.nome, telefone: form.telefone, modelo: x.modelo, cor: x.cor })) || resRetorno
    }
    setSalvando(false)
    const salvos = (res.data || []) as { id: string; modelo: string; cor: string | null; valor_aparelho: number }[]
    if (status === 'Venda Fechada' && salvos.length) {
      setDespesaVarios('')
      setLucroVarios({
        nome: form.nome, aviso: resRetorno ? avisoRetorno(resRetorno).trim() : '',
        itens: salvos.map(r => {
          const sug = sugerirLucro(r.modelo, r.cor || '', Number(r.valor_aparelho))
          return { id: r.id, modelo: r.modelo, cor: r.cor || '', valor: Number(r.valor_aparelho), lucro: sug != null ? String(sug) : '' }
        }),
      })
    } else {
      alert(`Negociação salva com ${itens.length} aparelhos!` + (resRetorno ? avisoRetorno(resRetorno) : ''))
    }
    limpar()
  }

  function sugerirLucro(modelo: string, cor: string, valor: number) {
    const a = todosAparelhos.find(x => x.modelo === modelo)
    if (!a || a.preco == null || a.custo == null) return null
    const base = cor && a.precos_cor?.[cor] != null ? Number(a.precos_cor[cor]) : Number(a.preco)
    return Math.round(Number(a.preco) - Number(a.custo) + (valor - base))
  }

  async function registrarLucroVarios() {
    if (!lucroVarios) return
    if (lucroVarios.itens.some(x => !x.lucro.trim())) { alert('Digite o lucro de todos os aparelhos ou toque em Depois'); return }
    setSalvandoVarios(true)
    const despesa = despesaVarios.trim() ? parseValor(despesaVarios) : 0
    const parteDespesa = despesa / lucroVarios.itens.length
    for (const x of lucroVarios.itens) {
      const dados: Record<string, unknown> = { lucro: parseValor(x.lucro) - parteDespesa }
      if (despesa > 0) {
        const atual = clientes.find(c => c.id === x.id)?.observacoes || ''
        dados.observacoes = (atual ? atual + '\n' : '') + `💸 Despesa da venda: ${fmt(despesa)} (dividida entre ${lucroVarios.itens.length} aparelhos)`
      }
      const { error } = await supabase.from('negociacoes').update(dados).eq('id', x.id)
      if (error) { setSalvandoVarios(false); alert('Erro ao salvar o lucro: ' + error.message); return }
    }
    setSalvandoVarios(false)
    setLucroVarios(null)
    carregarClientes()
  }

  function proximoLucro() {
    if (!filaLucro.length) { setPedeLucro(null); carregarClientes(); return }
    const [prox, ...resto] = filaLucro
    setFilaLucro(resto)
    abrirPedeLucro(prox, '', undefined, prox.etapa)
  }

  function limpar() {
    setMsgCaixa('')
    setExtrasProposta([])
    setForm({ nome: '', telefone: '', instagram: '', modelo: '', cor: '', valor_aparelho: '', valor_entrada: '', lucro: '', observacoes: '', vendedor: '' })
    setOpcaoPagamento(null)
    setErros({})
    setEditandoId(null)
    setBuscaModelo('')
    setEntradaVinculada(null)
  }

  function editarNegociacao(c: Negociacao) {
    setExtrasProposta([])
    setForm({
      nome: c.nome, telefone: c.telefone, instagram: c.instagram || '',
      modelo: c.modelo || '', cor: c.cor || '',
      valor_aparelho: String(c.valor_aparelho), valor_entrada: String(c.valor_entrada || 0),
      lucro: c.lucro != null ? String(c.lucro).replace('.', ',') : '',
      observacoes: c.observacoes || '', vendedor: c.vendedor || '',
    })
    setBuscaModelo(c.modelo || '')
    const opcao = TAXAS.find(t => t.label === c.forma_pagamento)
      || TAXAS.find(t => t.parcelas === c.parcelas && Number(t.taxa) === Number(c.taxa))
      || TAXAS.find(t => t.parcelas === c.parcelas)
    setOpcaoPagamento(opcao ? opcao.label : null)
    setEditandoId(c.id)
    setEntradaVinculada(null)
    setClienteSelecionado(null)
    setAba('negociacao')
  }

  function valorLucroEdit(c: Negociacao) {
    if (lucrosEdit[c.id] !== undefined) return lucrosEdit[c.id]
    return c.lucro != null ? String(c.lucro).replace('.', ',') : ''
  }

  async function salvarLucro(c: Negociacao) {
    setSalvandoLucroId(c.id)
    const txt = valorLucroEdit(c)
    const lucro = txt.trim() ? parseValor(txt) : null
    const { error } = await supabase.from('negociacoes').update({ lucro }).eq('id', c.id)
    setSalvandoLucroId(null)
    if (error) { alert('Erro ao salvar o lucro: ' + error.message); return }
    setLucrosEdit(prev => { const n = { ...prev }; delete n[c.id]; return n })
    // Fecha o painel sozinho quando não sobrar venda sem lucro no período
    const faltam = clientesPeriodo.filter(x => x.status === 'Venda Fechada' && x.id !== c.id && x.lucro == null).length
    if (faltam === 0) setPainelLucro(false)
    carregarClientes()
  }

  // ─── Retorno combinado com o cliente (ex: "me chama dia 05/11") ───
  function abrirCliente(c: Negociacao) {
    setClienteSelecionado(c)
    setDataRetornoCli(c.retorno_em || '')
    setNotaRetornoCli(c.retorno_nota || '')
  }

  async function salvarRetornoCliente(c: Negociacao) {
    if (!dataRetornoCli) { alert('Escolha o dia do retorno'); return }
    const dados = { retorno_em: dataRetornoCli, retorno_nota: notaRetornoCli.trim() || null }
    const { error } = await supabase.from('negociacoes').update(dados).eq('id', c.id)
    if (error) { alert('Erro ao salvar. Rode o SQL novo no Supabase.'); return }
    const novo = { ...c, ...dados }
    setClienteSelecionado(novo)
    setClientes(prev => prev.map(x => x.id === c.id ? novo : x))
    alert(`Lembrete criado! No dia ${dataCurta(dataRetornoCli)} você recebe o aviso de hora em hora até tocar em "Concluí o contato".`)
  }

  async function concluirContatoCliente(c: Negociacao) {
    const dados = { retorno_em: null, retorno_nota: null }
    await supabase.from('negociacoes').update({ ...dados, retorno_concluido_em: new Date().toISOString() }).eq('id', c.id)
    const novo = { ...c, ...dados }
    setClientes(prev => prev.map(x => x.id === c.id ? novo : x))
    if (clienteSelecionado?.id === c.id) { setClienteSelecionado(novo); setDataRetornoCli(''); setNotaRetornoCli('') }
  }

  function whatsAppRetornoCliente(c: Negociacao) {
    const msg = `Olá ${c.nome.trim().split(' ')[0]}! Tudo bem? ✨\n\nAqui é da Marcos Magazine, conforme combinamos estou retornando sobre o *${c.modelo}*.`
    window.open(linkWhatsApp(c.telefone, msg), '_blank')
  }

  // Lucro sugerido = lucro da lista (venda − custo) ajustado pelo desconto/acréscimo dado
  function abrirPedeLucro(v: { id: string; nome: string; modelo: string; cor: string; valor: number }, aviso: string, ap?: Aparelho, etapa?: string) {
    const a = ap || todosAparelhos.find(x => x.modelo === v.modelo)
    let sugestao: number | null = null
    if (a && a.preco != null && a.custo != null) {
      const base = v.cor && a.precos_cor?.[v.cor] != null ? Number(a.precos_cor[v.cor]) : Number(a.preco)
      sugestao = Math.round(Number(a.preco) - Number(a.custo) + (v.valor - base))
    }
    setLucroTxt(sugestao != null ? String(sugestao) : '')
    setDespesaTxt('')
    setPedeLucro({ id: v.id, nome: v.nome, modelo: v.modelo, cor: v.cor, valor: v.valor, aviso: aviso.trim(), etapa })
  }

  async function registrarLucroVenda() {
    if (!pedeLucro) return
    if (!lucroTxt.trim()) { alert('Digite o lucro ou toque em Depois'); return }
    setSalvandoLucroVenda(true)
    // Lucro total = lucro do aparelho − despesa (película, capa, frete...). A despesa fica anotada nas observações
    const despesa = despesaTxt.trim() ? parseValor(despesaTxt) : 0
    const dados: Record<string, unknown> = { lucro: parseValor(lucroTxt) - despesa }
    if (despesa > 0) {
      const atual = clientes.find(c => c.id === pedeLucro.id)?.observacoes || ''
      dados.observacoes = (atual ? atual + '\n' : '') + `💸 Despesa: ${fmt(despesa)} (lucro do aparelho ${fmt(parseValor(lucroTxt))})`
    }
    const { error } = await supabase.from('negociacoes').update(dados).eq('id', pedeLucro.id)
    setSalvandoLucroVenda(false)
    if (error) { alert('Erro ao salvar o lucro: ' + error.message); return }
    proximoLucro()
  }

  // Mesma leitura da caixinha, direto na negociação aberta (salva na hora)
  async function lerCaixaDoCliente(c: Negociacao, arquivo?: File) {
    if (!arquivo) return
    setLendoCaixa(true); setMsgCaixa('Lendo a caixinha...')
    try {
      const { imeis, serie } = await lerCaixinha(arquivo)
      if (!imeis.length && !serie) { setMsgCaixa('⚠️ Não consegui ler. Tire de perto, só da parte dos códigos de barras, sem reflexo.'); return }
      const linha = '📦 ' + [imeis[0] && 'IMEI: ' + imeis[0], imeis[1] && 'IMEI 2: ' + imeis[1], serie && 'Série: ' + serie].filter(Boolean).join(' · ')
      const resto = (c.observacoes || '').split('\n').filter(l => !l.startsWith('📦 ')).join('\n').trim()
      const observacoes = resto ? linha + '\n' + resto : linha
      const { error } = await supabase.from('negociacoes').update({ observacoes }).eq('id', c.id)
      if (error) { setMsgCaixa('⚠️ Erro ao salvar: ' + error.message); return }
      const novo = { ...c, observacoes }
      setClientes(prev => prev.map(x => x.id === c.id ? novo : x))
      setClienteSelecionado(novo)
      setMsgCaixa('✅ IMEI salvo nesta venda!')
    } catch (e) {
      setMsgCaixa('⚠️ ' + (e instanceof Error ? e.message : 'Erro ao ler'))
    } finally { setLendoCaixa(false) }
  }

  async function alterarStatus(id: string, status: string) {
    const c = clientes.find(x => x.id === id)
    const { error } = await supabase.from('negociacoes').update({ status }).eq('id', id)
    if (!error && status === 'Venda Fechada' && c && c.status !== 'Venda Fechada') {
      const res = await enviarParaRetornos(c)
      abrirPedeLucro({ id: c.id, nome: c.nome, modelo: c.modelo, cor: c.cor, valor: Number(c.valor_aparelho) || 0 }, avisoRetorno(res))
    }
    carregarClientes(); setClienteSelecionado(null)
  }

  async function excluirNegociacao(id: string) {
    if (!confirm('Excluir esta negociação?')) return
    await supabase.from('negociacoes').delete().eq('id', id)
    carregarClientes(); setClienteSelecionado(null)
  }

  function enviarWhatsApp(c: Negociacao) {
    const tel = c.telefone.replace(/\D/g, '')
    const modelo = c.modelo || ''
    const cor = c.cor ? ` ${c.cor}` : ''
    const parcelas = c.forma_pagamento && c.forma_pagamento.includes('sem juros') ? c.forma_pagamento.toLowerCase()
      : c.parcelas === 1 ? 'no crédito 1x' : `em ${c.parcelas}x de ${fmt(c.valor_parcela)}`
    const entrada = Number(c.valor_entrada) > 0 ? `\n✅ Entrada: ${fmt(Number(c.valor_entrada))}` : ''
    const msg = `Olá ${c.nome.trim()}! ✨\n\nSegue o resumo da sua negociação:\n\n📱 *${modelo}${cor}*\n✅ Valor: ${fmt(c.valor_aparelho)}\n✅ Pagamento: ${parcelas}${entrada}\n\nQualquer dúvida estou à disposição!\n\n_Marcos Magazine_`
    window.open(linkWhatsApp(tel, msg), '_blank')
  }

  // ---------- Entradas (aparelhos enviados pelo catálogo) ----------

  function usarEntrada(e: Entrada) {
    setExtrasProposta([])
    setForm({
      nome: e.nome, telefone: e.telefone, instagram: '',
      modelo: e.interesse || '', cor: '',
      valor_aparelho: '', valor_entrada: '', lucro: '',
      observacoes: `Aparelho de entrada: ${resumoEntrada(e)}`,
      vendedor: form.vendedor,
    })
    setBuscaModelo(e.interesse || '')
    setOpcaoPagamento(null)
    setErros({})
    setEditandoId(null)
    setEntradaVinculada(e)
    setAba('negociacao')
    window.scrollTo({ top: 0 })
  }

  async function alterarStatusEntrada(id: string, status: string) {
    await supabase.from('entradas').update({ status }).eq('id', id)
    carregarEntradas()
  }

  async function excluirEntrada(e: Entrada) {
    if (!confirm(`Excluir a avaliação de ${e.nome}?\n\nIsso não pode ser desfeito.`)) return
    const { error } = await supabase.from('entradas').delete().eq('id', e.id)
    if (error) { alert('Não foi possível excluir: ' + error.message); return }
    if (entradaVinculada?.id === e.id) setEntradaVinculada(null)
    carregarEntradas()
  }

  function whatsAppEntrada(e: Entrada) {
    const interesse = e.interesse ? ` na compra do *${e.interesse}*` : ''
    const msg = `Olá ${e.nome}! ✨\n\nRecebemos a avaliação do seu *${e.modelo} ${e.armazenamento}* (${e.estado}).\n\nVamos conversar sobre a proposta para usar como entrada${interesse}?\n\n_Marcos Magazine_`
    window.open(linkWhatsApp(e.telefone, msg), '_blank')
  }

  async function copiarLinkEntrada() {
    const link = `${window.location.origin}/entrada`
    try {
      await navigator.clipboard.writeText(link)
      setLinkCopiado(true)
      setTimeout(() => setLinkCopiado(false), 2000)
    } catch {
      prompt('Copie o link:', link)
    }
  }

  // ---------- Dados derivados ----------

  const aparelhoSelecionado = todosAparelhos.find(a => a.modelo === form.modelo)

  // Veio do botão "Negociar" do catálogo (iPad): já escolhe o celular, a cor e preenche o valor
  const vindoDoCatalogo = useRef(new URLSearchParams(window.location.search))
  useEffect(() => {
    const q = vindoDoCatalogo.current
    const modelo = q.get('modelo')
    if (!modelo || !aparelhos.length) return
    const base = (t: string) => tirarAcento(nomeSemMemoria(t)).replace(/\b(4g|nfc|cpo)\b/g, ' ').replace(/[^a-z0-9]/g, '')
    const mem = memoriaDe(modelo, q.get('mem'))?.valor || 0
    const iguais = todosAparelhos.filter(a => a.disponivel !== false && a.preco != null && base(a.modelo) === base(modelo) && (memoriaDe(a.modelo)?.valor || 0) === mem)
    const a = iguais.sort((x, y) => Number(x.preco) - Number(y.preco))[0]
    vindoDoCatalogo.current = new URLSearchParams()
    window.history.replaceState(null, '', window.location.pathname)
    if (!a) { alert(`Não achei o ${modelo} na lista de hoje da Negociação. Escolha na lista.`); return }
    const corPedida = q.get('cor') || ''
    const maisBarata = a.cores.filter(c => a.precos_cor?.[c] != null).sort((x, y) => Number(a.precos_cor![x]) - Number(a.precos_cor![y]))[0] || ''
    const cor = a.cores.find(c => tirarAcento(c) === tirarAcento(corPedida)) || maisBarata
    setAba('negociacao')
    // Mostra só o escolhido (fechado), sem abrir a lista da marca
    setMarcaNeg(''); setBuscaModelo(''); setAbertoNeg(null)
    selecionarAparelho(a, cor)
  }, [aparelhos])
  const coresDisponiveis = aparelhoSelecionado?.cores || []

  // Aparelho como está nesta negociação (se trocou de fornecedor, com os preços dele)
  const apNeg = aparelhoSelecionado && fornecedorNeg
    ? { ...aparelhoSelecionado, ...(precosComFornecedor(aparelhoSelecionado, fornecedorNeg) || {}) } as Aparelho
    : aparelhoSelecionado

  // Foto do celular escolhido (na cor escolhida) já preparada: o iPhone só deixa compartilhar
  // arquivo se ele estiver pronto na hora do toque
  const urlFotoProposta = (() => {
    if (!apNeg) return null
    const f = apNeg.fotos || {}
    return (form.cor && f[form.cor]?.[0]) || apNeg.cores.map(c => f[c]?.[0]).find(Boolean) || Object.values(f).flat()[0] || null
  })()
  // com 2 ou mais aparelhos, junta as fotos lado a lado numa imagem só (o WhatsApp mostra 1 foto por link)
  const fotosProposta = [...extrasProposta.map(x => x.foto), urlFotoProposta].filter((u): u is string => !!u)
  const chaveFotos = fotosProposta.join('|')
  useEffect(() => {
    setFotoProposta(null); setFotoPropostaPng(null)
    if (!chaveFotos) return
    const urls = chaveFotos.split('|')
    let cancelado = false
    ;(async () => {
      try {
        const imgs = await Promise.all(urls.map(async u => createImageBitmap(await (await fetch(u)).blob())))
        const lado = 1080, c = document.createElement('canvas')
        c.width = lado; c.height = lado
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, lado, lado) // fundo branco (PNG sem fundo fica preto no WhatsApp)
        const larg = lado / imgs.length
        imgs.forEach((img, i) => {
          const esc = Math.min((larg * 0.92) / img.width, (lado * 0.88) / img.height)
          const w = img.width * esc, h = img.height * esc
          ctx.drawImage(img, larg * i + (larg - w) / 2, (lado - h) / 2, w, h)
        })
        const jpg = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.9))
        if (jpg && !cancelado) setFotoProposta(new File([jpg], 'celular.jpg', { type: 'image/jpeg' }))
        const png = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png'))
        if (png && !cancelado) setFotoPropostaPng(png)
      } catch (e) { console.error('Foto da proposta:', e) }
    })()
    return () => { cancelado = true }
  }, [chaveFotos])

  // Valor de cada parcela numa opção de pagamento (mesma conta da lista de parcelamento)
  function simular(label: string) {
    const t = TAXAS.find(x => x.label === label)
    if (!t) return null
    const total = financiarProposta / (1 - t.taxa / 100)
    return { t, parcela: t.parcelas === 1 ? total : total / t.parcelas }
  }

  function linhaSimulacao(label: string) {
    const r = simular(label)
    if (!r) return ''
    if (r.t.taxa === 0) return `• ${r.t.label.replace(' sem juros', '')}: *${fmt(r.parcela)}*`
    if (r.t.parcelas === 1) return `• Crédito 1x: *${fmt(r.parcela)}*`
    return `• ${r.t.parcelas}x de *${fmt(r.parcela)}*`
  }

  function textoProposta() {
    const escolhidas = TAXAS.map(t => t.label).filter(l => simulacoes.includes(l))
    const todos = [...extrasProposta, ...(form.modelo.trim() && valorAparelho ? [{ modelo: form.modelo, cor: form.cor, valor: valorAparelho }] : [])]
    return `Segue a proposta:\n\n` + todos.map(x => `📱 *${x.modelo}${x.cor ? ' ' + x.cor : ''}*\n✅ Valor: ${fmt(x.valor)}`).join('\n\n')
      + (todos.length > 1 ? `\n\n💰 *Total: ${fmt(totalProposta)}*` : '')
      + (valorEntrada > 0 ? `\n✅ Entrada: ${fmt(valorEntrada)}` : '')
      + (escolhidas.length ? `\n\n💳 *Formas de pagamento*${valorEntrada > 0 ? ' (depois da entrada)' : ''}:\n` + escolhidas.map(linhaSimulacao).join('\n') : '')
      + `\n\n_Marcos Magazine_`
  }

  const digitosCliente = form.telefone.replace(/\D/g, '')

  async function enviarProposta() {
    if (!extrasProposta.length && (!form.modelo.trim() || !valorAparelho)) { alert('Escolha o celular primeiro'); return }
    const texto = textoProposta()

    // Com o número do cliente: abre direto a conversa dele com o texto pronto e deixa a foto copiada pra colar
    if (digitosCliente) {
      if (digitosCliente.length < 10) { alert('Confira o WhatsApp do cliente (com DDD)'); return }
      const link = linkWhatsApp(form.telefone, texto) // sem link da foto: a foto vai copiada pra colar
      if (fotoPropostaPng && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const copiar = navigator.clipboard.write([new ClipboardItem({ 'image/png': fotoPropostaPng })]).catch(e => console.error('Copiar foto:', e))
        // Espera a cópia terminar (rapidinho) antes de sair pro WhatsApp
        await Promise.race([copiar, new Promise(ok => setTimeout(ok, 700))])
      }
      const aba = window.open(link, '_blank')
      if (!aba) window.location.href = link // navegador bloqueou a nova aba
      return
    }

    // Sem número: compartilhar (escolhe o WhatsApp e o cliente)
    if (fotoProposta && navigator.canShare?.({ files: [fotoProposta] })) {
      try { await navigator.clipboard?.writeText(texto) } catch { /* sem copiar */ }
      try {
        await navigator.share({ files: [fotoProposta], text: texto })
        return
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return // fechou sem enviar
      }
    }
    alert('Digite o WhatsApp do cliente')
  }

  // Manda a foto já anexada (abre o compartilhar do celular: escolhe o WhatsApp e o cliente)
  async function enviarComFotoAnexada() {
    if (!extrasProposta.length && (!form.modelo.trim() || !valorAparelho)) { alert('Escolha o celular primeiro'); return }
    const texto = textoProposta()
    if (!fotoProposta) { alert('A foto desse celular ainda não carregou. Espera um segundinho e tenta de novo.'); return }
        // iPad/iPhone: o compartilhar tem que abrir NA HORA do toque (nada de esperar antes, senão o Safari bloqueia)
    navigator.clipboard?.writeText(texto).catch(() => { /* sem copiar */ })
    try {
      await navigator.share({ files: [fotoProposta], text: texto })
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return // fechou sem enviar
      // alguns aparelhos não aceitam foto + texto juntos: manda só a foto (o texto já está copiado pra colar)
      try { await navigator.share({ files: [fotoProposta] }) } catch (e2) {
        if (e2 instanceof Error && e2.name === 'AbortError') return
        alert('Não abriu o compartilhar. Toque de novo no botão.')
      }
    }
  }

  function usarFornecedorNeg(f: string) {
    if (!aparelhoSelecionado) return
    const novo = precosComFornecedor(aparelhoSelecionado, f)
    if (!novo) return
    setFornecedorNeg(f === aparelhoSelecionado.fornecedor ? null : f)
    const v = form.cor && novo.precos_cor[form.cor] != null ? novo.precos_cor[form.cor] : novo.preco
    setForm({ ...form, valor_aparelho: String(v).replace('.', ',') })
  }

  function escolherCorNegociacao(cor: string) {
    const precoCor = apNeg?.precos_cor?.[cor]
    if (precoCor != null) {
      setForm({ ...form, cor, valor_aparelho: String(precoCor).replace('.', ',') })
      setErros({ ...erros, valor_aparelho: '' })
    } else setForm({ ...form, cor })
  }

  const entradasNovas = entradas.filter(e => e.status === 'Nova').length
  const hoje = hojeBR()
  const retornosHoje = retornos.filter(r => r.aceita && r.proximo_contato <= hoje)
  const clientesRetornoHoje = clientes.filter(c => c.retorno_em && c.retorno_em <= hoje)
  // Buscando (ex: cliente chegou na loja) → procura em todos, inclusive os de hoje
  const termoRet = semAc(buscaRet.trim())
  const digitosRet = buscaRet.replace(/\D/g, '')
  const retornosFuturos = retornos
    .filter(r => termoRet ? true : !retornosHoje.includes(r))
    .filter(r => !termoRet
      || semAc(`${r.nome} ${r.modelo} ${r.cupom || ''}`).includes(termoRet.replace('#', ''))
      || (digitosRet.length >= 4 && r.telefone.replace(/\D/g, '').includes(digitosRet)))
  const clientesPeriodo = clientes.filter(c => noPeriodo(c.created_at, periodo, mesRef))

  const porVendedor = Object.values(
    clientesPeriodo.reduce((acc, c) => {
      const chave = norm(c.vendedor) || '__sem_vendedor'
      if (!acc[chave]) acc[chave] = { chave, nome: (c.vendedor || '').trim() || 'Sem vendedor', lista: [] as Negociacao[] }
      acc[chave].lista.push(c)
      return acc
    }, {} as Record<string, { chave: string; nome: string; lista: Negociacao[] }>)
  ).map(v => {
    const fechadas = v.lista.filter(c => c.status === 'Venda Fechada')
    const pendentes = v.lista.filter(c => c.status === 'Venda Pendente').length
    const desistiram = v.lista.filter(c => c.status === 'Desistiram').length
    const vendido = fechadas.reduce((soma, c) => soma + (Number(c.valor_aparelho) || 0), 0)
    const lucro = fechadas.reduce((soma, c) => soma + (Number(c.lucro) || 0), 0)
    const despesa = fechadas.reduce((soma, c) => soma + despesaDe(c), 0)
    const semLucro = fechadas.filter(c => c.lucro == null).length
    const conversao = v.lista.length ? Math.round((fechadas.length / v.lista.length) * 100) : 0
    const ticket = fechadas.length ? vendido / fechadas.length : 0
    return { ...v, fechadas: fechadas.length, pendentes, desistiram, vendido, lucro, despesa, semLucro, conversao, ticket }
  }).sort((a, b) => b.vendido - a.vendido || b.fechadas - a.fechadas || b.lista.length - a.lista.length)

  const totalVendidoPeriodo = porVendedor.reduce((soma, v) => soma + v.vendido, 0)
  const totalLucroPeriodo = porVendedor.reduce((soma, v) => soma + v.lucro, 0)
  const totalSemLucro = porVendedor.reduce((soma, v) => soma + v.semLucro, 0)

  // Despesa da venda fica anotada nas observações: "💸 Despesa: R$ 50,00 (lucro do aparelho R$ 450,00)"
  function despesaDe(c: Negociacao) {
    const m = /💸 Despesa: ([^(\n]+)/.exec(c.observacoes || '')
    return m ? parseValor(m[1]) : 0
  }

  async function salvarLucroDespesa(c: Negociacao) {
    if (!editLucro) return
    const bruto = parseValor(editLucro.lucro), despesa = parseValor(editLucro.despesa)
    const resto = (c.observacoes || '').split('\n').filter(l => !l.startsWith('💸 Despesa:')).join('\n').trim()
    const observacoes = despesa > 0 ? (resto ? resto + '\n' : '') + `💸 Despesa: ${fmt(despesa)} (lucro do aparelho ${fmt(bruto)})` : resto
    setSalvandoEditLucro(true)
    const { error } = await supabase.from('negociacoes').update({ lucro: bruto - despesa, observacoes }).eq('id', c.id)
    setSalvandoEditLucro(false)
    if (error) { alert('Erro ao salvar: ' + error.message); return }
    setClientes(prev => prev.map(x => x.id === c.id ? { ...x, lucro: bruto - despesa, observacoes } : x))
    setEditLucro(null)
  }

  // Lucro, despesa e lucro total da venda fechada (dentro do cartão)
  function blocoLucro(c: Negociacao) {
    const pare = (e: { stopPropagation: () => void }) => e.stopPropagation()
    const despesa = despesaDe(c)
    if (editLucro?.id === c.id) {
      const total = parseValor(editLucro.lucro) - parseValor(editLucro.despesa)
      const campo = { width: '100%', boxSizing: 'border-box' as const, background: '#0b0b0b', border: '1px solid #333', color: '#fff', borderRadius: 10, padding: '9px 10px', fontSize: 16, fontFamily: 'inherit', margin: '3px 0 8px' }
      return (
        <div onClick={pare} style={{ marginTop: 12, background: '#0b0b0b', borderRadius: 12, padding: 12, textAlign: 'left' }}>
          <label style={{ color: '#aaa', fontSize: 12 }}>Lucro do aparelho</label>
          <input autoFocus inputMode="decimal" placeholder="0" style={campo} value={editLucro.lucro} onChange={e => setEditLucro({ ...editLucro, lucro: e.target.value })} />
          <label style={{ color: '#aaa', fontSize: 12 }}>Despesa (película, capa, frete...)</label>
          <input inputMode="decimal" placeholder="0" style={{ ...campo, borderColor: '#ff4d4d', color: '#ff4d4d' }} value={editLucro.despesa} onChange={e => setEditLucro({ ...editLucro, despesa: e.target.value })} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '2px 0 10px' }}>
            <span style={{ color: '#ccc', fontSize: 14 }}>Lucro total</span>
            <b style={{ color: '#25D366', fontSize: 20 }}>{fmt(total)}</b>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setEditLucro(null)} style={{ flex: 1, background: 'none', border: '1px solid #333', color: '#888', borderRadius: 10, padding: 10, fontFamily: 'inherit', cursor: 'pointer' }}>Cancelar</button>
            <button type="button" onClick={() => salvarLucroDespesa(c)} disabled={salvandoEditLucro} style={{ flex: 2, background: '#25D366', border: 'none', color: '#000', fontWeight: 800, borderRadius: 10, padding: 10, fontFamily: 'inherit', cursor: 'pointer' }}>{salvandoEditLucro ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      )
    }
    const abrir = (e: { stopPropagation: () => void }) => {
      pare(e)
      const bruto = c.lucro != null ? Number(c.lucro) + despesa : null
      setEditLucro({ id: c.id, lucro: bruto != null ? String(bruto).replace('.', ',') : '', despesa: despesa ? String(despesa).replace('.', ',') : '' })
    }
    if (c.lucro == null) return (
      <button type="button" onClick={abrir} style={{ marginTop: 12, width: '100%', background: 'none', border: '1px dashed #ffc800', color: '#ffc800', borderRadius: 10, padding: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>✏️ Colocar lucro e despesa</button>
    )
    const caixa = { flex: 1, background: '#0b0b0b', borderRadius: 10, padding: '7px 4px', textAlign: 'center' as const, fontSize: 13 }
    return (
      <div onClick={abrir} style={{ marginTop: 12, display: 'flex', gap: 6, cursor: 'pointer' }}>
        <span style={caixa}><span style={{ color: '#888', fontSize: 11 }}>Lucro</span><br />{fmt(Number(c.lucro) + despesa)}</span>
        <span style={caixa}><span style={{ color: '#888', fontSize: 11 }}>Despesa</span><br /><span style={{ color: '#ff4d4d' }}>− {fmt(despesa)}</span></span>
        <span style={{ ...caixa, background: '#0f2417', border: '1px solid #25D366' }}><span style={{ color: '#888', fontSize: 11 }}>Total</span><br /><b style={{ color: '#25D366' }}>{fmt(Number(c.lucro))}</b></span>
      </div>
    )
  }

  function miniCard(c: Negociacao) {
    return (
      <div key={c.id} style={{ ...s.clienteCard, cursor: 'pointer' }} onClick={() => abrirCliente(c)}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={s.clienteNome}>{c.nome}</p>
            <p style={s.clienteModelo}>{c.modelo || '-'}{c.cor ? ' · ' + c.cor : ''}</p>
            <p style={s.clienteTel}>📱 {c.telefone || '-'}{c.vendedor ? ' · ' + c.vendedor : ''}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <p style={{ color: '#ff6600', fontWeight: 900, fontSize: 18 }}>{fmt(c.valor_parcela)}</p>
            <p style={{ color: '#888', fontSize: 12 }}>{textoPagamento(c)}</p>
            <p style={{ color: '#555', fontSize: 11 }}>{new Date(c.created_at).toLocaleDateString('pt-BR')}</p>
          </div>
        </div>
        {c.status === 'Venda Fechada' && blocoLucro(c)}
      </div>
    )
  }

  if (clienteSelecionado) return (
    <div style={{ ...s.page, flexDirection: 'column' }}>
      {celular && <style>{AJUSTE_CELULAR}</style>}
      <header style={s.header}>
        <button style={s.btnBack} onClick={() => { setClienteSelecionado(null); setMsgCaixa('') }}>← Voltar</button>
        <div style={{ ...s.logo, cursor: 'pointer' }} onClick={irProCatalogo} title="Ir para o catálogo"><span style={s.logoM}>Marcos</span><span style={s.logoMag}>Magazine</span></div>
        {chaveTema}
      </header>
      {estiloTema}
      <div style={s.detalheContainer}>
        <h2 style={s.detalheTitle}>Detalhes da Negociação</h2>
        <div style={s.detalheGrid}>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Cliente</p><p style={s.detalheValor}>{clienteSelecionado.nome}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>WhatsApp</p><p style={s.detalheValor}>{clienteSelecionado.telefone || '-'}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Instagram</p><p style={s.detalheValor}>{clienteSelecionado.instagram || '-'}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Modelo</p><p style={s.detalheValor}>{clienteSelecionado.modelo || '-'}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Cor</p><p style={s.detalheValor}>{clienteSelecionado.cor || '-'}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Vendedor</p><p style={s.detalheValor}>{clienteSelecionado.vendedor || '-'}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Valor</p><p style={s.detalheValor}>{fmt(clienteSelecionado.valor_aparelho)}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Entrada</p><p style={s.detalheValor}>{fmt(clienteSelecionado.valor_entrada || 0)}</p></div>
          <div style={s.detalheCard}><p style={s.detalheLabel}>Parcelas</p><p style={s.detalheValor}>{textoPagamento(clienteSelecionado)} ({clienteSelecionado.taxa}%)</p></div>
          <div style={{ ...s.detalheCard, background: 'rgba(255,102,0,0.1)', border: '1px solid #ff6600' }}>
            <p style={s.detalheLabel}>Parcela</p>
            <p style={{ ...s.detalheValor, color: '#ff6600', fontSize: 24, fontWeight: 900 }}>{fmt(clienteSelecionado.valor_parcela)}</p>
          </div>

          <div style={s.detalheCard}><p style={s.detalheLabel}>Data</p><p style={s.detalheValor}>{new Date(clienteSelecionado.created_at).toLocaleDateString('pt-BR')}</p></div>
        </div>
        {clienteSelecionado.observacoes && <div style={{ ...s.detalheCard, marginTop: 12 }}><p style={s.detalheLabel}>Obs</p><p style={{ ...s.detalheValor, whiteSpace: 'pre-line', wordBreak: 'break-word' }}>{clienteSelecionado.observacoes}</p></div>}
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#151515', border: '1px dashed #ff6600', color: '#ff8a3d', borderRadius: 14, padding: 14, fontSize: 16, fontWeight: 800, marginTop: 12, cursor: 'pointer', opacity: lendoCaixa ? 0.6 : 1 }}>
          📷 {lendoCaixa ? 'Lendo...' : (clienteSelecionado.observacoes || '').includes('📦 ') ? 'Ler a caixinha de novo' : 'Foto da caixinha (IMEI e série)'}
          <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={lendoCaixa}
            onChange={e => { lerCaixaDoCliente(clienteSelecionado, e.target.files?.[0]); e.target.value = '' }} />
        </label>
        {msgCaixa && <p style={{ color: msgCaixa.startsWith('✅') ? '#25D366' : '#ffc800', fontSize: 13, margin: '6px 0 0', textAlign: 'center' }}>{msgCaixa}</p>}
        <div style={{ ...s.detalheCard, marginTop: 12, border: '1px solid ' + (clienteSelecionado.retorno_em ? '#ff6600' : '#1e1e1e') }}>
          <p style={{ ...s.detalheLabel, color: '#ff8a3d' }}>📅 Retornar contato</p>
          {clienteSelecionado.retorno_em ? (
            <>
              <p style={{ ...s.detalheValor, color: '#fff' }}>
                Agendado para <b style={{ color: '#ff8a3d' }}>{dataCurta(clienteSelecionado.retorno_em)}</b>
                {clienteSelecionado.retorno_em < hojeBR() ? <span style={{ color: '#ff4444' }}> · atrasado</span> : clienteSelecionado.retorno_em === hojeBR() ? <span style={{ color: '#ffc800' }}> · é hoje!</span> : ''}
              </p>
              {clienteSelecionado.retorno_nota && <p style={{ color: '#aaa', fontSize: 14, margin: '4px 0 0' }}>📝 {clienteSelecionado.retorno_nota}</p>}
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button style={{ ...s.btnFechar, flex: 1, padding: '12px 10px' }} onClick={() => whatsAppRetornoCliente(clienteSelecionado)}>💬 Abrir WhatsApp</button>
                <button style={{ ...s.btnFechar, flex: 1, padding: '12px 10px', background: '#ff6600' }} onClick={() => concluirContatoCliente(clienteSelecionado)}>✓ Concluí o contato</button>
              </div>
              <p style={{ color: '#666', fontSize: 12, margin: '10px 0 4px' }}>Mudar o dia:</p>
            </>
          ) : (
            <p style={{ color: '#888', fontSize: 13, margin: '4px 0 10px' }}>O cliente pediu para chamar outro dia? Escolha a data e no dia você recebe o aviso de hora em hora até concluir o contato.</p>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {[3, 7, 15, 30].map(d => (
              <button key={d} style={dataRetornoCli === somarDias(hojeBR(), d) ? s.filtroBtnAtivo : s.filtroBtn}
                onClick={() => setDataRetornoCli(somarDias(hojeBR(), d))}>+{d} dias</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="date" style={{ ...s.input, width: 'auto', flex: '1 1 160px', colorScheme: 'dark' }} min={hojeBR()} value={dataRetornoCli} onChange={e => setDataRetornoCli(e.target.value)} />
            <input style={{ ...s.input, flex: '2 1 220px' }} value={notaRetornoCli} onChange={e => setNotaRetornoCli(e.target.value)} placeholder="Anotação (ex: vai receber o salário)" />
          </div>
          <button style={{ ...s.btnFechar, width: '100%', marginTop: 10, background: '#ff6600' }} onClick={() => salvarRetornoCliente(clienteSelecionado)}>
            🔔 {clienteSelecionado.retorno_em ? 'Salvar nova data' : 'Criar lembrete'}{dataRetornoCli ? ` para ${dataCurta(dataRetornoCli)}` : ''}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
          <button onClick={() => enviarWhatsApp(clienteSelecionado)} style={{ ...s.btnFechar, flex: 1, background: '#25D366' }}>📲 WhatsApp</button>
          <button onClick={() => editarNegociacao(clienteSelecionado)} style={{ ...s.btnAlterar, flex: 1 }}>✏️ Alterar</button>
          <button onClick={() => alterarStatus(clienteSelecionado.id, 'Venda Fechada')} style={{ ...s.btnFechar, flex: 1 }}>Fechada</button>
          <button onClick={() => alterarStatus(clienteSelecionado.id, 'Venda Pendente')} style={{ ...s.btnPendente, flex: 1 }}>Pendente</button>
          <button onClick={() => alterarStatus(clienteSelecionado.id, 'Desistiram')} style={{ ...s.btnDesistiram, flex: 1 }}>Desistiram</button>
          <button onClick={() => excluirNegociacao(clienteSelecionado.id)} style={{ ...s.btnExcluir, flex: 1 }}>Excluir</button>
        </div>
      </div>
    </div>
  )

  return (
    <div style={s.page}>
      {celular && <style>{AJUSTE_CELULAR}</style>}
      {pedeLucro && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 360, background: '#111', border: '1px solid #25D366', borderRadius: 20, padding: 20, textAlign: 'center' }}>
            <div style={{ fontSize: 34 }}>✅</div>
            <p style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: '4px 0 2px' }}>Venda fechada!</p>
            {pedeLucro.etapa && <p style={{ color: '#ff8a3d', fontSize: 13, fontWeight: 800, margin: '0 0 2px' }}>{pedeLucro.etapa}</p>}
            <p style={{ color: '#aaa', fontSize: 13, margin: '0 0 14px' }}>{pedeLucro.nome} · {pedeLucro.modelo}{pedeLucro.cor ? ' ' + pedeLucro.cor : ''}</p>
            <div style={{ background: '#0b0b0b', borderRadius: 12, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#aaa', marginBottom: 12 }}>
              <span>Valor de venda</span><b style={{ color: '#25D366' }}>{fmt(pedeLucro.valor)}</b>
            </div>
            <p style={{ color: '#ccc', fontSize: 14, margin: '0 0 6px', textAlign: 'left' }}>Lucro do aparelho</p>
            <div style={{ display: 'flex', alignItems: 'center', background: '#0b0b0b', border: '2px solid #ff6600', borderRadius: 12, padding: '10px 14px', marginBottom: 6 }}>
              <span style={{ color: '#888', fontSize: 18, marginRight: 6 }}>R$</span>
              <input autoFocus inputMode="decimal" value={lucroTxt} onChange={e => setLucroTxt(e.target.value)} placeholder="0"
                style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none', color: '#fff', fontSize: 24, fontWeight: 800, fontFamily: 'inherit' }} />
            </div>
            <p style={{ color: '#777', fontSize: 11, margin: '0 0 12px', textAlign: 'left' }}>Já vem com o lucro da lista (venda − custo). Mude se deu desconto.</p>
            <p style={{ color: '#ccc', fontSize: 14, margin: '0 0 6px', textAlign: 'left' }}>Despesa desse aparelho <span style={{ color: '#777', fontSize: 12 }}>(película, capa, frete...)</span></p>
            <div style={{ display: 'flex', alignItems: 'center', background: '#0b0b0b', border: '1px solid #ff4d4d', borderRadius: 12, padding: '8px 14px', marginBottom: 12 }}>
              <span style={{ color: '#ff4d4d', fontSize: 16, marginRight: 6 }}>− R$</span>
              <input inputMode="decimal" value={despesaTxt} onChange={e => setDespesaTxt(e.target.value)} placeholder="0"
                style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none', color: '#ff4d4d', fontSize: 20, fontWeight: 800, fontFamily: 'inherit' }} />
            </div>
            <div style={{ background: '#0f2417', border: '1px solid #25D366', borderRadius: 12, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ color: '#ccc', fontSize: 14 }}>Lucro total</span>
              <b style={{ color: '#25D366', fontSize: 24 }}>{fmt((lucroTxt.trim() ? parseValor(lucroTxt) : 0) - (despesaTxt.trim() ? parseValor(despesaTxt) : 0))}</b>
            </div>
            {pedeLucro.aviso && <p style={{ color: '#888', fontSize: 12, margin: '0 0 12px', whiteSpace: 'pre-line' }}>{pedeLucro.aviso}</p>}
            <button type="button" onClick={registrarLucroVenda} disabled={salvandoLucroVenda}
              style={{ width: '100%', background: '#25D366', color: '#000', border: 'none', borderRadius: 12, padding: 13, fontSize: 16, fontWeight: 800, marginBottom: 8, cursor: 'pointer', fontFamily: 'inherit' }}>{salvandoLucroVenda ? 'Salvando...' : 'Registrar lucro'}</button>
            <button type="button" onClick={proximoLucro}
              style={{ width: '100%', background: 'none', color: '#888', border: '1px solid #333', borderRadius: 12, padding: 11, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Depois</button>
          </div>
        </div>
      )}
      {lucroVarios && (() => {
        const soma = lucroVarios.itens.reduce((t, x) => t + (x.lucro.trim() ? parseValor(x.lucro) : 0), 0)
        const desp = despesaVarios.trim() ? parseValor(despesaVarios) : 0
        const totalVenda = lucroVarios.itens.reduce((t, x) => t + x.valor, 0)
        return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
          <div style={{ width: '100%', maxWidth: 420, background: '#111', border: '1px solid #25D366', borderRadius: 20, padding: 20, textAlign: 'center', maxHeight: '94vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 34 }}>✅</div>
            <p style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: '4px 0 2px' }}>Venda fechada!</p>
            <p style={{ color: '#aaa', fontSize: 13, margin: '0 0 14px' }}>{lucroVarios.nome} · {lucroVarios.itens.length} aparelhos</p>
            {lucroVarios.itens.map((x, i) => (
              <div key={x.id} style={{ background: '#0b0b0b', border: '1px solid #222', borderRadius: 14, padding: 12, marginBottom: 10, textAlign: 'left' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <b style={{ color: '#fff', fontSize: 14 }}>{x.modelo}{x.cor ? ' ' + x.cor : ''}</b>
                  <span style={{ color: '#25D366', fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap' }}>{fmt(x.valor)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: '#aaa', fontSize: 13, flex: 1 }}>Lucro</span>
                  <div style={{ display: 'flex', alignItems: 'center', background: '#0b0b0b', border: '2px solid #ff6600', borderRadius: 10, padding: '6px 10px', width: 150 }}>
                    <span style={{ color: '#888', marginRight: 6 }}>R$</span>
                    <input inputMode="decimal" value={x.lucro} placeholder="0" autoFocus={i === 0}
                      onChange={e => setLucroVarios(v => v && ({ ...v, itens: v.itens.map((y, k) => (k === i ? { ...y, lucro: e.target.value } : y)) }))}
                      style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none', color: '#fff', fontSize: 18, fontWeight: 800, fontFamily: 'inherit' }} />
                  </div>
                </div>
              </div>
            ))}
            <p style={{ color: '#777', fontSize: 11, margin: '0 0 12px', textAlign: 'left' }}>Já vem com o lucro da lista (venda − custo). Mude se deu desconto.</p>
            <div style={{ background: '#0b0b0b', borderRadius: 12, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#aaa', marginBottom: 12 }}>
              <span>Valor total da venda</span><b style={{ color: '#25D366' }}>{fmt(totalVenda)}</b>
            </div>
            <p style={{ color: '#ccc', fontSize: 14, margin: '0 0 6px', textAlign: 'left' }}>Despesa da venda <span style={{ color: '#777', fontSize: 12 }}>(película, capa, frete...)</span></p>
            <div style={{ display: 'flex', alignItems: 'center', background: '#0b0b0b', border: '1px solid #ff4d4d', borderRadius: 12, padding: '8px 14px', marginBottom: 12 }}>
              <span style={{ color: '#ff4d4d', fontSize: 16, marginRight: 6 }}>− R$</span>
              <input inputMode="decimal" value={despesaVarios} onChange={e => setDespesaVarios(e.target.value)} placeholder="0"
                style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none', color: '#ff4d4d', fontSize: 20, fontWeight: 800, fontFamily: 'inherit' }} />
            </div>
            <div style={{ background: '#0f2417', border: '1px solid #25D366', borderRadius: 12, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ color: '#ccc', fontSize: 14 }}>Lucro total</span>
              <b style={{ color: '#25D366', fontSize: 24 }}>{fmt(soma - desp)}</b>
            </div>
            {lucroVarios.aviso && <p style={{ color: '#888', fontSize: 12, margin: '0 0 12px', whiteSpace: 'pre-line' }}>{lucroVarios.aviso}</p>}
            <button type="button" onClick={registrarLucroVarios} disabled={salvandoVarios}
              style={{ width: '100%', background: '#25D366', color: '#000', border: 'none', borderRadius: 12, padding: 13, fontSize: 16, fontWeight: 800, marginBottom: 8, cursor: 'pointer', fontFamily: 'inherit' }}>{salvandoVarios ? 'Salvando...' : 'Registrar lucro'}</button>
            <button type="button" onClick={() => { setLucroVarios(null); carregarClientes() }}
              style={{ width: '100%', background: 'none', color: '#888', border: '1px solid #333', borderRadius: 12, padding: 11, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Depois</button>
          </div>
        </div>
        )
      })()}
      <style>{`@keyframes mmDesce { from { transform: translate(-50%, -140%) } to { transform: translate(-50%, 0) } }`}</style>
      {avisoEntrada && (
        <div style={s.avisoEntrada}>
          <div style={{ fontSize: 28 }}>📲</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontWeight: 800, color: '#fff', fontSize: 15 }}>Nova avaliação de usado!</p>
            <p style={{ margin: '2px 0 0', color: '#ffd2b3', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {avisoEntrada.nome} · {avisoEntrada.modelo} {avisoEntrada.armazenamento}{avisoEntrada.interesse ? ` → ${avisoEntrada.interesse}` : ''}
            </p>
          </div>
          <button style={s.avisoVer} onClick={() => { setAba('entradas'); setFiltroEntradas('Nova'); setAvisoEntrada(null) }}>Ver</button>
          <button style={s.avisoFechar} onClick={() => setAvisoEntrada(null)}>✕</button>
        </div>
      )}
      {zoomFotos && (
        <div style={s.zoomFundo} onClick={() => setZoomFotos(null)}>
          <img src={zoomFotos.fotos[zoomFotos.i].url} alt="" style={{ maxWidth: '94vw', maxHeight: '78vh', objectFit: 'contain', borderRadius: 12 }} onClick={ev => ev.stopPropagation()} />
          <p style={{ color: '#fff', fontWeight: 700, margin: '12px 0 0' }}>{zoomFotos.fotos[zoomFotos.i].lado} · {zoomFotos.i + 1}/{zoomFotos.fotos.length}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }} onClick={ev => ev.stopPropagation()}>
            <button style={s.zoomBtn} onClick={() => setZoomFotos({ ...zoomFotos, i: (zoomFotos.i + zoomFotos.fotos.length - 1) % zoomFotos.fotos.length })}>‹ Anterior</button>
            <button style={s.zoomBtn} onClick={() => setZoomFotos({ ...zoomFotos, i: (zoomFotos.i + 1) % zoomFotos.fotos.length })}>Próxima ›</button>
            <button style={s.zoomBtn} onClick={() => setZoomFotos(null)}>Fechar</button>
          </div>
        </div>
      )}
      {menuAberto && <div style={s.overlay} onClick={() => setMenuAberto(false)} />}
      <aside style={{ ...s.sidebar, left: menuAberto ? 0 : -280 }}>
        <div style={s.sidebarLogo}><span style={s.logoM}>Marcos</span><span style={s.logoMag}>Magazine</span></div>
        <nav>
          <p style={{ ...s.navItem, ...(aba === 'negociacao' ? s.navAtivo : {}) }} onClick={() => { setAba('negociacao'); setMenuAberto(false) }}>Negociação</p>
          <p style={{ ...s.navItem, ...(aba === 'clientes' ? s.navAtivo : {}) }} onClick={() => { setAba('clientes'); setMenuAberto(false) }}>
            Em negociação {clientesRetornoHoje.length > 0 && <span style={s.badgeNovas}>{clientesRetornoHoje.length}</span>}
          </p>
          <p style={{ ...s.navItem, ...(aba === 'relatorios' ? s.navAtivo : {}) }} onClick={() => { setAba('relatorios'); setMenuAberto(false) }}>Relatórios</p>
          <p style={{ ...s.navItem, ...(aba === 'entradas' ? s.navAtivo : {}) }} onClick={() => { setAba('entradas'); setMenuAberto(false) }}>
            Entradas {entradasNovas > 0 && <span style={s.badgeNovas}>{entradasNovas}</span>}
          </p>
          <p style={{ ...s.navItem, ...(aba === 'retornos' ? s.navAtivo : {}) }} onClick={() => { setAba('retornos'); setMenuAberto(false) }}>
            Retornos {retornosHoje.length > 0 && <span style={s.badgeNovas}>{retornosHoje.length}</span>}
          </p>
          <p style={{ ...s.navItem, ...(aba === 'tabela' ? s.navAtivo : {}) }} onClick={() => { setAba('tabela'); setMenuAberto(false) }}>Tabela de troca</p>
        </nav>
      </aside>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, maxWidth: '100%' }}>
        <header style={s.header}>
          <button style={s.hamburger} onClick={() => setMenuAberto(!menuAberto)}>☰</button>
          <div style={{ ...s.logo, cursor: 'pointer' }} onClick={irProCatalogo} title="Ir para o catálogo"><span style={s.logoM}>Marcos</span><span style={s.logoMag}>Magazine</span></div>
          {chaveTema}
          {estiloTema}
          <div style={s.abas}>
            <button style={aba === 'negociacao' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('negociacao')}>{editandoId ? '✏️' : 'Negociação'}</button>
            <button style={aba === 'clientes' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('clientes')}>
              Clientes{clientesRetornoHoje.length > 0 && <span style={{ ...s.badgeNovas, background: aba === 'clientes' ? 'white' : '#ff6600', color: aba === 'clientes' ? '#ff6600' : 'white' }}>{clientesRetornoHoje.length}</span>}
            </button>
            <button style={aba === 'relatorios' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('relatorios')}>Relatórios</button>
            <button style={aba === 'entradas' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('entradas')}>
              Entradas{entradasNovas > 0 && <span style={{ ...s.badgeNovas, background: aba === 'entradas' ? 'white' : '#ff6600', color: aba === 'entradas' ? '#ff6600' : 'white' }}>{entradasNovas}</span>}
            </button>
            <button style={aba === 'retornos' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('retornos')}>
              Retornos{retornosHoje.length > 0 && <span style={{ ...s.badgeNovas, background: aba === 'retornos' ? 'white' : '#ff6600', color: aba === 'retornos' ? '#ff6600' : 'white' }}>{retornosHoje.length}</span>}
            </button>
            <button style={aba === 'tabela' ? s.abaAtiva : s.abaInativa} onClick={() => setAba('tabela')}>Tabela</button>
          </div>
        </header>
        {aba === 'negociacao' && (
          <div style={s.content}>
            <h1 style={s.pageTitle}>{editandoId ? 'Alterar Negociação' : 'Nova Negociação'}</h1>
            <p style={s.pageSubtitle}>{editandoId ? 'Edite os dados e salve para atualizar' : 'Cadastre os dados e calcule o valor da venda'}</p>
            {entradaVinculada && (
              <div style={s.entradaBanner}>
                <div style={{ flex: 1 }}>
                  {entradaVinculada.interesse && <p style={{ color: 'white', fontSize: 14, marginBottom: 8 }}>Quer comprar: <b style={{ color: '#ff6600' }}>{entradaVinculada.interesse}</b></p>}
                  <p style={{ color: '#ff6600', fontWeight: 700, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 }}>Aparelho de entrada do cliente</p>
                  <p style={{ color: 'white', fontSize: 15, marginTop: 4 }}>{entradaVinculada.modelo} {entradaVinculada.armazenamento} · {entradaVinculada.estado} · {entradaVinculada.bateria != null ? `Bateria ${entradaVinculada.bateria}%` : ''}</p>
                  {entradaVinculada.possui_defeito
                    ? <p style={{ color: '#ff4444', fontWeight: 700, fontSize: 14, marginTop: 4 }}>⚠ Defeito: {entradaVinculada.defeito}</p>
                    : <p style={{ color: '#25D366', fontSize: 13, marginTop: 4 }}>Sem defeito informado</p>}
                  <p style={{ color: '#888', fontSize: 12, marginTop: 6 }}>Coloque o valor que a loja paga no campo "Entrada". Ao salvar, a entrada é marcada como usada.</p>
                </div>
                <button style={{ ...s.btnLimpar, padding: '8px 14px', fontSize: 13 }} onClick={() => setEntradaVinculada(null)}>Desvincular</button>
              </div>
            )}
            <div style={s.section}>
              <h3 style={s.sectionTitle}>Cliente</h3>
              <div style={s.formGrid3}>
                <div>
                  <label style={s.label}>Nome do Cliente *</label>
                  <input style={{ ...s.input, borderColor: erros.nome ? '#ff4444' : '#2a2a2a' }} value={form.nome} onChange={e => { setForm({ ...form, nome: e.target.value }); setErros({...erros, nome: ''}) }} placeholder="Nome completo" />
                  {erros.nome && <p style={s.erro}>{erros.nome}</p>}
                </div>
                <div>
                  <label style={s.label}>WhatsApp *</label>
                  <input style={{ ...s.input, borderColor: erros.telefone ? '#ff4444' : '#2a2a2a' }} value={form.telefone} onChange={e => { setForm({ ...form, telefone: e.target.value }); setErros({...erros, telefone: ''}) }} placeholder="(64) 9 9999-9999" />
                  {erros.telefone && <p style={s.erro}>{erros.telefone}</p>}
                </div>
                <div>
                  <label style={s.label}>Instagram</label>
                  <input style={s.input} value={form.instagram} onChange={e => setForm({ ...form, instagram: e.target.value })} placeholder="@usuario" />
                </div>
              </div>
            </div>
            <div style={s.section} ref={aparelhoRef}>
              <h3 style={s.sectionTitle}>Aparelho</h3>
              {manualNeg && !aparelhoSelecionado ? (
                <div style={{ marginBottom: 16 }}>
                  <label style={s.label}>Modelo (digitado)</label>
                  <input style={s.input} value={form.modelo} onChange={e => setForm({ ...form, modelo: e.target.value })} placeholder="Ex: iPhone 13 128GB" />
                  <button type="button" onClick={() => { setManualNeg(false); setForm({ ...form, modelo: '', cor: '' }) }}
                    style={{ background: 'none', border: 'none', color: '#ff8a3d', fontSize: 13, marginTop: 8, cursor: 'pointer', fontFamily: 'inherit' }}>← Escolher da lista</button>
                </div>
              ) : (() => {
                // Escolher o celular: busca + marcas + cartões com foto, cores e valor
                const disponiveis = todosAparelhos.filter(a => a.disponivel !== false && a.preco != null
                  // da lista: some às 10h do dia seguinte (menos os da loja)
                  && (!a.ultima_lista || a.naLoja || a.na_loja || listaValida(a.ultima_lista)))
                const marcas = Array.from(new Set(disponiveis.map(marcaDoAparelho))).sort((a, b) => a.localeCompare(b, 'pt-BR'))
                const termo = tirarAcento(buscaModelo.trim())
                const mostrar = !!marcaNeg || !!termo || !!aparelhoSelecionado
                let lista = !(marcaNeg || termo) ? [] : disponiveis
                  .filter(a => termo || (marcaNeg === 'Disponíveis' ? (a.naLoja || a.na_loja) : marcaDoAparelho(a) === marcaNeg))
                  .filter(a => !termo || tirarAcento(a.modelo).includes(termo))
                  .sort((a, b) => marcaDoAparelho(a).localeCompare(marcaDoAparelho(b), 'pt-BR') || a.modelo.localeCompare(b.modelo, 'pt-BR', { numeric: true }))
                // O escolhido aparece sempre (ex: ao editar uma negociação)
                if (aparelhoSelecionado && !lista.some(a => a.id === aparelhoSelecionado.id)) lista = [aparelhoSelecionado, ...lista]
                // os outros aparelhos já escolhidos (venda com mais de 1) também aparecem marcados
                const extrasAps = extrasProposta.map(x => todosAparelhos.find(a => a.modelo === x.modelo)).filter((a): a is Aparelho => !!a)
                for (const ea of extrasAps) if (!lista.some(a => a.id === ea.id)) lista = [ea, ...lista]
                // tocar em outro modelo com um já escolhido: os dois ficam (soma em Valores)
                const somarAparelho = (a: Aparelho) => {
                  if (aparelhoSelecionado && form.modelo.trim() && valorAparelho && aparelhoSelecionado.id !== a.id)
                    setExtrasProposta(l => [...l, { modelo: form.modelo, cor: form.cor, valor: valorAparelho, foto: urlFotoProposta }])
                  selecionarAparelho(a, corMaisBarata(a)); setAbertoNeg(a.id)
                }
                // Tocar no modelo já escolhe (cor mais barata) e preenche o valor; a seta ▴ só minimiza
                const corMaisBarata = (a: Aparelho) => a.cores.filter(c => a.precos_cor?.[c] != null)
                  .sort((x, y) => Number(a.precos_cor![x]) - Number(a.precos_cor![y]))[0] || a.cores[0] || ''
                return (
                  <div style={{ marginBottom: 8 }}>
                    <input style={s.input} value={buscaModelo} onChange={e => setBuscaModelo(e.target.value)} placeholder="🔍 Buscar modelo..." />
                    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '10px 0 4px' }}>
                      {['Disponíveis', ...marcas].map(m => {
                        const verde = m === 'Disponíveis', on = marcaNeg === m, cor = verde ? '#25D366' : '#ff6600'
                        return (
                        <button key={m} type="button" onClick={() => { setMarcaNeg(marcaNeg === m ? '' : m); setAbertoNeg(null) }}
                          style={{ flex: '0 0 auto', background: on ? cor : '#151515', color: on ? (verde ? '#000' : '#fff') : verde ? '#25D366' : '#ccc', border: '1px solid ' + (on || verde ? cor : '#333'), borderRadius: 20, padding: '8px 15px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {verde ? `✓ Disponíveis (${disponiveis.filter(a => a.naLoja || a.na_loja).length})` : m}</button>
                      )})}
                    </div>
                    {!mostrar && <p style={{ color: '#888', fontSize: 13, textAlign: 'center', margin: '12px 0 4px' }}>Toque numa marca ou busque o modelo</p>}
                    {mostrar && lista.length === 0 && (
                      <div style={{ textAlign: 'center', padding: '16px 0' }}>
                        <p style={{ color: '#777', fontSize: 13, margin: '0 0 10px' }}>Nenhum celular encontrado.</p>
                        {buscaModelo.trim() && (
                          <button type="button" onClick={() => { setManualNeg(true); setForm({ ...form, modelo: buscaModelo.trim(), cor: '' }) }}
                            style={{ background: 'none', border: '1px solid #ff6600', color: '#ff8a3d', borderRadius: 12, padding: '9px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                            Usar "{buscaModelo.trim()}" mesmo assim
                          </button>
                        )}
                      </div>
                    )}
                    {(() => {
                      // Agrupa por marca; cada grupo é um bloco com as linhas da sanfona
                      const grupos: { marca: string; itens: Aparelho[] }[] = []
                      for (const a of lista) {
                        const m = marcaDoAparelho(a)
                        const g = grupos[grupos.length - 1]
                        if (g && g.marca === m) g.itens.push(a); else grupos.push({ marca: m, itens: [a] })
                      }
                      return grupos.map(g => (
                        <div key={g.marca}>
                          <p style={{ color: '#ff6600', fontWeight: 800, letterSpacing: 2, fontSize: 13, textAlign: 'center', margin: '16px 0 8px', textTransform: 'uppercase' }}>{g.marca}</p>
                          <div style={{ border: '1px solid #222', borderRadius: 16, overflow: 'hidden' }}>
                            {(() => {
                              // Mesmo modelo com GB diferente: uma linha só (escolhe a memória dentro)
                              const linhas: Aparelho[][] = []
                              const porChave = new Map<string, Aparelho[]>()
                              for (const a of g.itens) {
                                const ch = chaveVariante(marcaDoAparelho(a), a.modelo)
                                const l = porChave.get(ch)
                                if (l) l.push(a); else { const nova = [a]; porChave.set(ch, nova); linhas.push(nova) }
                              }
                              for (const l of linhas) l.sort((x, y) => (memoriaDe(x.modelo)?.valor || 0) - (memoriaDe(y.modelo)?.valor || 0))
                              return linhas.map(l => {
                                const escolhido = l.find(x => x.id === aparelhoSelecionado?.id) || l.find(x => extrasProposta.some(e => e.modelo === x.modelo))
                                const comPreco = l.filter(x => x.preco != null)
                                return escolhido || (comPreco.length ? comPreco.reduce((x, y) => Number(y.preco) < Number(x.preco) ? y : x) : l[0])
                              }).map((a, k, todos) => {
                                const linha = linhas.find(l => l.some(x => x.id === a.id))!
                                const memorias = linha.length > 1 ? linha.map(x => ({ id: x.id, rotulo: memoriaDe(x.modelo)?.rotulo || x.modelo, preco: x.preco != null ? Number(x.preco) : null })) : undefined
                                const escolherMem = (id: string) => { const v = linha.find(x => x.id === id); if (v) { selecionarAparelho(v, form.cor && v.cores.includes(form.cor) ? form.cor : corMaisBarata(v)); setAbertoNeg(v.id) } }
                                const ultimo = k === todos.length - 1
                                return a.id === aparelhoSelecionado?.id
                                ? <CartaoAparelho key={a.id} ap={{ ...apNeg!, na_loja: !!(apNeg!.naLoja || apNeg!.na_loja) }} custoEscondido selecionado corEscolhida={form.cor || undefined}
                                    onAlternarNaLoja={apNeg!.naLoja || apNeg!.na_loja ? () => tirarDaLoja(a) : undefined}
                                    fornecedorUsado={fornecedorNeg} onUsarFornecedor={usarFornecedorNeg}
                                    memorias={memorias} onEscolherMemoria={escolherMem}
                                    sanfona={{ aberto: abertoNeg === a.id, alternar: () => abertoNeg === a.id ? setAbertoNeg(null) : desmarcarAparelho(), ultimo }}
                                    onEscolherCor={escolherCorNegociacao} />
                                : (() => {
                                    const iExtra = extrasProposta.findIndex(e => e.modelo === a.modelo)
                                    if (iExtra >= 0) {
                                      const ex = extrasProposta[iExtra]
                                      // já escolhido antes: aparece marcado; tocar tira da venda
                                      return <CartaoAparelho key={a.id} ap={a} custoEscondido selecionado corEscolhida={ex.cor || undefined}
                                        sanfona={{ aberto: false, alternar: () => setExtrasProposta(l => l.filter((_, k2) => k2 !== iExtra)), ultimo }} />
                                    }
                                    return <CartaoAparelho key={a.id} ap={a} custoEscondido memorias={memorias}
                                      sanfona={{ aberto: false, alternar: () => somarAparelho(a), ultimo }} />
                                  })()
                              })
                            })()}
                          </div>
                        </div>
                      ))
                    })()}
                  </div>
                )
              })()}
              {manualNeg && coresDisponiveis.length === 0 && (
                <div>
                  <label style={s.label}>Cor</label>
                  <input style={s.input} value={form.cor} onChange={e => setForm({ ...form, cor: e.target.value })} placeholder="Ex: Preto Titânio" />
                </div>
              )}
            </div>
            <div style={s.section} ref={valoresRef}>
              <h3 style={s.sectionTitle}>Valores</h3>
              <div style={s.formGrid3}>
                <div>
                  <label style={s.label}>{extrasProposta.length && form.modelo ? `Valor do ${form.modelo}` : 'Valor do Aparelho *'}</label>
                  <div style={s.inputPrefix}><span style={s.prefix}>R$</span><input style={{ ...s.input, borderRadius: '0 10px 10px 0', borderColor: erros.valor_aparelho ? '#ff4444' : '#2a2a2a' }} value={form.valor_aparelho} onChange={e => { setForm({ ...form, valor_aparelho: e.target.value }); setErros({...erros, valor_aparelho: ''}) }} placeholder="0,00" /></div>
                  {erros.valor_aparelho && <p style={s.erro}>{erros.valor_aparelho}</p>}
                </div>
                <div>
                  <label style={s.label}>Entrada{entradaVinculada ? ' (aparelho do cliente)' : ''}</label>
                  <div style={{ ...s.inputPrefix, borderColor: entradaVinculada ? '#ff6600' : '#2a2a2a' }}><span style={s.prefix}>R$</span><input style={{ ...s.input, borderRadius: '0 10px 10px 0' }} value={form.valor_entrada} onChange={e => setForm({ ...form, valor_entrada: e.target.value })} placeholder="0,00" /></div>
                </div>
                <div style={s.resumoBox}><p style={s.resumoLabel}>A Financiar</p><p style={s.resumoValor}>{fmt(financiarProposta)}</p></div>
              </div>
              {(extrasProposta.length > 0 || (form.modelo.trim() && valorAparelho > 0)) && (() => {
                const campoValor = { width: 96, background: 'transparent', border: '1px solid #2a2a2a', borderRadius: 8, padding: '5px 8px', color: '#fff', fontWeight: 800, fontSize: 14, textAlign: 'right' as const, fontFamily: 'inherit' }
                const botaoX = { width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#3a1512', color: '#ff6b57', fontSize: 15, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }
                const qtd = extrasProposta.length + (form.modelo.trim() && valorAparelho > 0 ? 1 : 0)
                return (
                  <div style={{ marginTop: 14, border: '1.5px solid #25D366', borderRadius: 14, padding: '6px 12px' }}>
                    <p style={{ color: '#25D366', fontSize: 12, fontWeight: 800, letterSpacing: 0.5, margin: '6px 2px' }}>APARELHOS ESCOLHIDOS ({qtd})</p>
                    {extrasProposta.map((x, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 2px', borderTop: '1px solid #222' }}>
                        <div style={{ flex: 1, minWidth: 0 }}><p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{x.modelo}</p>{x.cor && <p style={{ margin: 0, color: '#888', fontSize: 12 }}>{x.cor}</p>}</div>
                        <input inputMode="decimal" style={campoValor} defaultValue={String(x.valor).replace('.', ',')} key={x.modelo + x.valor}
                          onBlur={e => { const v = parseValor(e.target.value); setExtrasProposta(l => l.map((y, k) => (k === i ? { ...y, valor: v } : y))) }} />
                        <button type="button" aria-label="Apagar" style={botaoX} onClick={() => setExtrasProposta(l => l.filter((_, k) => k !== i))}>✕</button>
                      </div>
                    ))}
                    {form.modelo.trim() && valorAparelho > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 2px', borderTop: '1px solid #222' }}>
                        <div style={{ flex: 1, minWidth: 0 }}><p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{form.modelo}</p>{form.cor && <p style={{ margin: 0, color: '#888', fontSize: 12 }}>{form.cor}</p>}</div>
                        <b style={{ color: '#fff', fontSize: 14 }}>{fmt(valorAparelho)}</b>
                        <button type="button" aria-label="Apagar" style={botaoX} onClick={() => {
                          // tira o de cima; se tiver outro escolhido, ele passa a ser o principal
                          if (extrasProposta.length) {
                            const ult = extrasProposta[extrasProposta.length - 1]
                            setExtrasProposta(l => l.slice(0, -1))
                            setForm({ ...form, modelo: ult.modelo, cor: ult.cor, valor_aparelho: String(ult.valor).replace('.', ',') })
                          } else desmarcarAparelho()
                        }}>✕</button>
                      </div>
                    )}
                    {qtd > 1 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1.5px dashed #2f5a3c', padding: '10px 2px 6px', color: '#fff' }}>
                        <span style={{ fontWeight: 700 }}>Total</span><b style={{ color: '#25D366', fontSize: 20 }}>{fmt(totalProposta)}</b>
                      </div>
                    )}
                  </div>
                )
              })()}
              <div style={{ marginTop: 16 }}>
                <label style={s.label}>🔍 Buscar na tabela de troca</label>
                <input style={s.input} value={buscaTroca} onChange={e => setBuscaTroca(e.target.value)} placeholder="Modelo do aparelho do cliente — ex: 15 pro" />
                {buscaTroca.trim() && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, maxHeight: 320, overflowY: 'auto' }}>
                    {filtrarTabela(buscaTroca).length === 0 && <p style={{ color: '#666', fontSize: 13, margin: 0 }}>Não está na tabela. Cadastre no menu "Tabela de troca".</p>}
                    {filtrarTabela(buscaTroca).map(l => (
                      <div key={l.id} onClick={() => { if (l.valor != null) { setForm({ ...form, valor_entrada: String(l.valor).replace('.', ',') }); setBuscaTroca('') } }}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: '#151515', border: '1px solid #2a2a2a', cursor: l.valor != null ? 'pointer' : 'default' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{l.modelo} · {l.gb}</p>
                          <p style={{ margin: 0, color: '#888', fontSize: 12 }}>{[l.cor, l.bateria && `🔋 ${l.bateria}`].filter(Boolean).join(' · ')}</p>
                        </div>
                        <span style={{ color: l.valor != null ? '#25D366' : '#666', fontWeight: 800, whiteSpace: 'nowrap' }}>{l.valor != null ? fmt(Number(l.valor)) : 'sem valor'}</span>
                        {l.valor != null && <span style={{ color: '#ff8a3d', fontSize: 12, fontWeight: 700 }}>Usar ›</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div style={s.section}>
              <h3 style={s.sectionTitle}>Parcelamento {erros.parcelas && <span style={{ color: '#ff4444', fontSize: 13, fontWeight: 400, marginLeft: 8 }}>{erros.parcelas}</span>}</h3>
              <div style={s.parcelasGrid}>
                {TAXAS.map(t => {
                  const vC = financiarProposta / (1 - t.taxa / 100)
                  const vP = t.parcelas === 1 ? vC : vC / t.parcelas
                  const ativo = opcaoPagamento === t.label
                  const semJuros = t.taxa === 0
                  return (
                    <div key={t.label} onClick={() => { setOpcaoPagamento(t.label); setErros({...erros, parcelas: ''}) }} style={{ ...s.parcelaCard, border: ativo ? '1px solid #ff6600' : erros.parcelas ? '1px solid #ff4444' : '1px solid #1e1e1e', ...(ativo ? s.parcelaAtiva : {}) }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid ' + (ativo ? '#ff6600' : '#555'), background: ativo ? '#ff6600' : 'transparent', flexShrink: 0 }} />
                          <span style={{ fontWeight: 700, color: ativo ? '#ff6600' : '#fff' }}>{t.label}</span>
                          {semJuros
                            ? <span style={{ color: '#25D366', fontSize: 11, fontWeight: 700, border: '1px solid #25D366', borderRadius: 10, padding: '1px 8px' }}>0%</span>
                            : <span style={{ color: '#888', fontSize: 12 }}>{t.taxa}%</span>}
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <p style={{ color: ativo ? '#ff6600' : '#fff', fontWeight: 700, margin: 0 }}>{fmt(vP)}</p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
            {parcelaSelecionada && (
              <div style={s.resumoFinal}>
                <div style={s.resumoItem}><span style={s.resumoItemLabel}>Parcelas</span><span style={s.resumoItemValor}>{taxaAtual.taxa === 0 ? taxaAtual.label : parcelaSelecionada === 1 ? 'Crédito 1x' : parcelaSelecionada + 'x'}</span></div>
                <div style={s.resumoItem}><span style={s.resumoItemLabel}>Taxa</span><span style={s.resumoItemValor}>{taxaAtual.taxa}%</span></div>
                <div style={s.resumoItem}><span style={s.resumoItemLabel}>Parcela</span><span style={{ ...s.resumoItemValor, color: '#ff6600', fontSize: celular ? 20 : 26, fontWeight: 900, whiteSpace: 'nowrap' }}>{fmt(valorParcela)}</span></div>
                <div style={s.resumoItem}><span style={s.resumoItemLabel}>Total no cartão</span><span style={{ ...s.resumoItemValor, whiteSpace: 'nowrap' }}>{fmt(valorComTaxa)}</span></div>
              </div>
            )}
            <div style={s.section}>
              <h3 style={s.sectionTitle}>Observações</h3>
              <textarea style={{ ...s.input, height: 80, resize: 'none' }} value={form.observacoes} onChange={e => setForm({ ...form, observacoes: e.target.value })} placeholder="Anotações sobre a negociação..." />
            </div>
            <div style={{ ...s.section, border: '1px solid #25D366' }}>
              <h3 style={{ ...s.sectionTitle, color: '#25D366' }}>📲 Proposta no WhatsApp</h3>
              <p style={{ color: '#888', fontSize: 13, margin: '0 0 8px' }}>Aparelhos na proposta:</p>
              {[...extrasProposta.map((x, i) => ({ ...x, i })), ...(form.modelo && valorAparelho > 0 ? [{ modelo: form.modelo, cor: form.cor, valor: valorAparelho, foto: urlFotoProposta, i: -1 }] : [])].map(x => (
                <div key={x.i} onClick={() => editarDaProposta(x.i)} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#151515', border: '1px solid #2a2a2a', borderRadius: 12, padding: 8, marginBottom: 8, cursor: 'pointer' }}>
                  <div style={{ width: 44, height: 54, borderRadius: 8, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                    {x.foto ? <img src={x.foto} alt="" style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }} /> : '📱'}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{x.modelo}</p>
                    <p style={{ margin: '2px 0 0', color: '#aaa', fontSize: 13 }}>{x.cor ? x.cor + ' · ' : ''}{fmt(x.valor)}</p>
                  </div>
                  {x.i >= 0 && <button type="button" onClick={e => { e.stopPropagation(); setExtrasProposta(l => l.filter((_, k) => k !== x.i)) }}
                    style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#262626', color: '#fff', fontSize: 15, cursor: 'pointer' }}>✕</button>}
                </div>
              ))}
              <button type="button" onClick={() => {
                  if (!form.modelo.trim() || !valorAparelho) { alert('Escolha o celular e o valor primeiro'); return }
                  setExtrasProposta(l => [...l, { modelo: form.modelo, cor: form.cor, valor: valorAparelho, foto: urlFotoProposta }])
                  setForm({ ...form, modelo: '', cor: '', valor_aparelho: '' })
                  setTimeout(() => aparelhoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
                }}
                style={{ width: '100%', margin: '2px 0 12px', height: 44, border: '2px dashed #25D366', background: 'transparent', color: '#25D366', borderRadius: 12, fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                + Adicionar outro aparelho
              </button>
              {extrasProposta.length > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px dashed #333', padding: '10px 0 12px', color: '#fff' }}><span>Total da proposta</span><b style={{ fontSize: 20 }}>{fmt(totalProposta)}</b></div>}
              <p style={{ color: '#888', fontSize: 13, margin: '0 0 10px' }}>Marque as parcelas que vão juntas na mensagem:</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {TAXAS.filter(t => t.label !== 'Débito sem juros').map(t => {
                  const on = simulacoes.includes(t.label)
                  const sim = simular(t.label)
                  return (
                    <button key={t.label} type="button" onClick={() => alternarSimulacao(t.label)}
                      style={{ background: on ? '#25D366' : '#151515', color: on ? '#000' : '#ccc', border: '1px solid ' + (on ? '#25D366' : '#333'), borderRadius: 12, padding: '8px 12px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center', lineHeight: 1.2 }}>
                      {on ? '✓ ' : ''}{t.label === 'À vista sem juros' ? 'À vista' : t.label}
                      {totalProposta > 0 && sim && <span style={{ display: 'block', fontSize: 11, fontWeight: 400, opacity: 0.8 }}>{fmt(sim.parcela)}</span>}
                    </button>
                  )
                })}
              </div>
              {!extrasProposta.length && (!form.modelo || valorAparelho <= 0) && <p style={{ color: '#ffc800', fontSize: 13, margin: '0 0 10px', textAlign: 'center' }}>Escolha o celular e o valor pra enviar</p>}
              <div>
                <button type="button" onClick={() => { if (digitosCliente.length < 10 && fotoProposta && navigator.canShare?.({ files: [fotoProposta] })) enviarComFotoAnexada(); else enviarProposta() }}
                  style={{ width: '100%', background: '#25D366', color: '#000', border: 'none', borderRadius: 14, padding: 15, fontSize: 17, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                  📲 Enviar proposta no WhatsApp{fotoProposta ? ' (com foto)' : ''}
                </button>
                {digitosCliente.length >= 10
                  ? <p style={{ color: '#888', fontSize: 12, margin: '6px 0 0', textAlign: 'center' }}>Abre direto a conversa de {form.telefone} com o texto pronto.{fotoProposta ? ' A foto fica copiada: segure na caixa de mensagem e toque em Colar.' : ''}</p>
                  : fotoProposta && <p style={{ color: '#888', fontSize: 12, margin: '6px 0 0', textAlign: 'center' }}>Escolha o WhatsApp e o cliente. Se o texto não for junto, é só colar: ele já fica copiado.</p>}
              </div>
            </div>
            <div style={s.botoesRow}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flex: 1 }}>
                <div style={{ flex: 1 }}>
                  <input style={{ ...s.input, borderColor: erros.vendedor ? '#ff4444' : '#2a2a2a' }} value={form.vendedor} onChange={e => { setForm({ ...form, vendedor: e.target.value }); setErros({...erros, vendedor: ''}) }} placeholder="Nome do vendedor" />
                  {erros.vendedor && <p style={s.erro}>{erros.vendedor}</p>}
                </div>
                <button style={s.btnLimpar} onClick={limpar}>Limpar</button>
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
                <button style={s.btnPendente} onClick={() => salvar('Venda Pendente')} disabled={salvando}>{salvando ? '...' : 'Em Negociação'}</button>
                <button style={s.btnFechar} onClick={() => salvar('Venda Fechada')} disabled={salvando}>{salvando ? '...' : editandoId ? 'Salvar Alteração' : extrasProposta.length ? `Fechar Venda (${extrasProposta.length + (form.modelo.trim() && valorAparelho ? 1 : 0)} aparelhos)` : 'Fechar Venda'}</button>
              </div>
            </div>
          </div>
        )}
        {aba === 'clientes' && (
          <div style={s.content}>
            <h1 style={s.pageTitle}>Clientes</h1>
            {clientesRetornoHoje.length > 0 && (
              <div style={{ ...s.section, borderColor: '#ff6600' }}>
                <h3 style={s.sectionTitle}>🔔 Retornar contato hoje ({clientesRetornoHoje.length})</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {clientesRetornoHoje.map(c => (
                    <div key={c.id} style={{ background: '#151515', border: '1px solid #2a2a2a', borderRadius: 14, padding: 14 }}>
                      <div onClick={() => abrirCliente(c)} style={{ cursor: 'pointer' }}>
                        <p style={{ margin: 0, color: '#fff', fontWeight: 800, fontSize: 16 }}>{c.nome}</p>
                        <p style={{ margin: '2px 0 0', color: '#ff8a3d', fontSize: 14 }}>📱 {c.modelo || '-'} · {fmt(c.valor_aparelho)}</p>
                        <p style={{ margin: '2px 0 0', color: '#777', fontSize: 12 }}>
                          Combinado para {dataCurta(c.retorno_em!)}{c.retorno_em! < hojeBR() ? ' · atrasado' : ''}
                        </p>
                        {c.retorno_nota && <p style={{ margin: '4px 0 0', color: '#aaa', fontSize: 13 }}>📝 {c.retorno_nota}</p>}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        <button style={{ ...s.btnFechar, flex: 2, padding: '12px 10px' }} onClick={() => whatsAppRetornoCliente(c)}>💬 Abrir WhatsApp</button>
                        <button style={{ ...s.btnFechar, flex: 1, padding: '12px 10px', background: '#ff6600' }} onClick={() => concluirContatoCliente(c)}>✓ Concluí o contato</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div style={{ position: 'relative', marginBottom: 16 }}>
              <span style={s.buscaIcone}>🔍</span>
              <input style={{ ...s.input, paddingLeft: 42, paddingRight: 42 }} value={buscaCliente} onChange={e => setBuscaCliente(e.target.value)} placeholder="Buscar por nome ou telefone..." />
              {buscaCliente && <button style={s.buscaLimpar} onClick={() => setBuscaCliente('')}>×</button>}
            </div>
            <div style={s.filtrosRow}>
              {['Todos', 'Em Andamento', 'Venda Fechada', 'Desistiram', 'Agendados'].map(f => (
                <button key={f} style={filtro === f ? s.filtroBtnAtivo : s.filtroBtn} onClick={() => setFiltro(f)}>{f}</button>
              ))}
            </div>
            {(() => {
              const porStatus = filtro === 'Todos' ? clientes
                : filtro === 'Agendados' ? clientes.filter(c => c.retorno_em).sort((a, b) => a.retorno_em!.localeCompare(b.retorno_em!))
                : filtro === 'Em Andamento' ? clientes.filter(c => c.status === 'Venda Pendente')
                : clientes.filter(c => c.status === filtro)
              const termo = norm(buscaCliente)
              const digitos = buscaCliente.replace(/\D/g, '')
              const lista = !termo ? porStatus : porStatus.filter(c =>
                norm(c.nome).includes(termo) ||
                (digitos.length >= 3 && (c.telefone || '').replace(/\D/g, '').includes(digitos))
              )
              return (
                <>
                  {termo && <p style={{ color: '#888', fontSize: 13, marginBottom: 12 }}>{lista.length} resultado(s) para "{buscaCliente}"</p>}
                  {lista.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 60, color: '#666' }}><p style={{ fontSize: 48 }}>📋</p><p>Nenhuma negociação encontrada</p></div>
                  ) : (
                    <div style={s.clientesGrid}>
                      {lista.map(c => (
                        <div key={c.id} style={{ ...s.clienteCard, ...(c.retorno_em && c.retorno_em <= hojeBR() ? { border: '1px solid #ff6600' } : {}) }} onClick={() => abrirCliente(c)}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <div>
                              <p style={s.clienteNome}>{c.nome}</p>
                              <p style={s.clienteModelo}>{c.modelo || '-'}{c.cor ? ' · ' + c.cor : ''}</p>
                              <p style={s.clienteTel}>📱 {c.telefone || '-'}</p>
                              {c.vendedor && <p style={s.clienteTel}>{c.vendedor}</p>}
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <span style={{ ...s.statusBadge, background: c.status === 'Venda Fechada' ? 'rgba(37,211,102,0.15)' : c.status === 'Desistiram' ? 'rgba(255,51,51,0.15)' : 'rgba(255,200,0,0.15)', color: c.status === 'Venda Fechada' ? '#25D366' : c.status === 'Desistiram' ? '#ff3333' : '#ffc800', border: '1px solid ' + (c.status === 'Venda Fechada' ? '#25D366' : c.status === 'Desistiram' ? '#ff3333' : '#ffc800') }}>{c.status === 'Venda Fechada' ? 'Fechada' : c.status === 'Desistiram' ? 'Desistiram' : 'Pendente'}</span>
                              <p style={{ color: '#ff6600', fontWeight: 900, fontSize: 18, marginTop: 8 }}>{fmt(c.valor_parcela)}</p>
                              <p style={{ color: '#888', fontSize: 12 }}>{textoPagamento(c)}</p>
                            </div>
                          </div>
                          <p style={{ color: '#555', fontSize: 11, marginTop: 8 }}>
                            {new Date(c.created_at).toLocaleDateString('pt-BR')}
                            {c.retorno_em && <span style={{ color: c.retorno_em <= hojeBR() ? '#ff6600' : '#ff8a3d', fontWeight: 700, marginLeft: 8 }}>📅 retornar {dataCurta(c.retorno_em)}</span>}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        )}
        {aba === 'relatorios' && (
          <div style={s.content}>
            <h1 style={s.pageTitle}>Relatórios</h1>
            <p style={s.pageSubtitle}>Clique em um card para ver os clientes</p>
            <div style={s.filtrosRow}>
              {PERIODOS.map(p => (
                <button key={p.k} style={periodo === p.k ? s.filtroBtnAtivo : s.filtroBtn} onClick={() => { setPeriodo(p.k); setRelAberto(null); setVendedorAberto(null) }}>{p.l}</button>
              ))}
            </div>
            {periodo === 'mes' && (() => {
              const hoje = new Date()
              const ehAtual = mesRef.getFullYear() === hoje.getFullYear() && mesRef.getMonth() === hoje.getMonth()
              const mudar = (n: number) => { setMesRef(new Date(mesRef.getFullYear(), mesRef.getMonth() + n, 1)); setRelAberto(null); setVendedorAberto(null) }
              const seta = { background: '#151515', border: '1px solid #333', color: '#ff6600', borderRadius: 12, width: 44, height: 40, fontSize: 22, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' } as const
              return (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, margin: '4px 0 16px' }}>
                  <button type="button" style={seta} onClick={() => mudar(-1)}>‹</button>
                  <span style={{ color: '#fff', fontSize: 18, fontWeight: 800, minWidth: 170, textAlign: 'center' }}>{MESES[mesRef.getMonth()]} {mesRef.getFullYear()}</span>
                  <button type="button" style={{ ...seta, opacity: ehAtual ? 0.3 : 1 }} disabled={ehAtual} onClick={() => mudar(1)}>›</button>
                </div>
              )
            })()}
            <div style={s.relGrid}>
              {[
                { label: 'Vendas Fechadas', status: 'Venda Fechada', icon: '✅', cor: '#25D366', rgb: '37,211,102' },
                { label: 'Em Andamento', status: 'Venda Pendente', icon: '⏳', cor: '#ffc800', rgb: '255,200,0' },
                { label: 'Desistiram', status: 'Desistiram', icon: '❌', cor: '#ff3333', rgb: '255,51,51' },
              ].map(({ label, status, icon, cor, rgb }) => {
                const lista = clientesPeriodo.filter(c => c.status === status)
                const aberto = relAberto === status
                return (
                  <div key={status}>
                    <div style={{ ...s.relCard, border: `1px solid ${cor}`, cursor: 'pointer', background: aberto ? `rgba(${rgb},0.08)` : '#0f0f0f' }} onClick={() => setRelAberto(aberto ? null : status)}>
                      <p style={s.relIcon}>{icon}</p>
                      <p style={{ ...s.relNumero, color: cor }}>{lista.length}</p>
                      <p style={s.relLabel}>{label}</p>
                      <p style={{ color: '#555', fontSize: 12, marginTop: 8 }}>{aberto ? '▲ fechar' : '▼ ver lista'}</p>
                    </div>
                    {aberto && lista.length > 0 && (
                      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {lista.map(c => miniCard(c))}
                      </div>
                    )}
                    {aberto && lista.length === 0 && (
                      <div style={{ textAlign: 'center', padding: 20, color: '#555' }}>Nenhum cliente nesta categoria</div>
                    )}
                  </div>
                )
              })}
            </div>
            <div style={{ ...s.relCard, border: '1px solid #ff6600', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 32px', marginTop: 0 }}>
              <p style={{ ...s.relLabel, fontSize: 16 }}>Total de Negociações</p>
              <p style={{ ...s.relNumero, color: '#ff6600', fontSize: 48, margin: 0 }}>{clientesPeriodo.length}</p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 36, marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ ...s.pageTitle, fontSize: 22 }}>Por Vendedor</h2>
                <p style={{ color: '#666', fontSize: 13 }}>Ordenado pelo valor vendido (vendas fechadas)</p>
              </div>
              <div style={{ display: 'flex', gap: 20, textAlign: 'right', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <div>
                  <p style={{ color: '#666', fontSize: 12, textTransform: 'uppercase' }}>Vendido no período</p>
                  <p style={{ color: '#ff6600', fontWeight: 900, fontSize: 22 }}>{fmt(totalVendidoPeriodo)}</p>
                </div>
                <div>
                  <p style={{ color: '#666', fontSize: 12, textTransform: 'uppercase' }}>💰 Lucro no período</p>
                  <p style={{ color: '#25D366', fontWeight: 900, fontSize: 22 }}>{fmt(totalLucroPeriodo)}</p>
                  {totalSemLucro > 0 && <p style={{ color: '#ffc800', fontSize: 11 }}>{totalSemLucro} venda(s) sem lucro preenchido</p>}
                  <button onClick={() => setPainelLucro(!painelLucro)}
                    style={{ marginTop: 6, background: painelLucro ? '#25D366' : 'rgba(37,211,102,0.12)', border: '1px solid #25D366', color: painelLucro ? 'white' : '#25D366', fontWeight: 700, borderRadius: 10, padding: '7px 12px', cursor: 'pointer', fontSize: 13 }}>
                    {painelLucro ? '✓ Fechar' : '✏️ Preencher lucro'}
                  </button>
                </div>
              </div>
            </div>

            {painelLucro && (() => {
              const fechadas = clientesPeriodo.filter(c => c.status === 'Venda Fechada')
                .sort((a, b) => (a.lucro == null ? 0 : 1) - (b.lucro == null ? 0 : 1))
              return (
                <div style={{ background: '#0f0f0f', border: '1px solid #1f5c37', borderRadius: 14, padding: 14, marginBottom: 20 }}>
                  <p style={{ color: '#25D366', fontWeight: 800, fontSize: 15, marginBottom: 4 }}>💰 Lucro das vendas fechadas</p>
                  <p style={{ color: '#777', fontSize: 12, marginBottom: 12 }}>Preencha e toque em Salvar. O total soma no "Lucro no período".</p>
                  {fechadas.length === 0 ? (
                    <p style={{ color: '#555', textAlign: 'center', padding: 16 }}>Nenhuma venda fechada no período</p>
                  ) : fechadas.map(c => (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid #1a1a1a', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 150 }}>
                        <p style={{ color: 'white', fontWeight: 700, fontSize: 14 }}>{c.nome}</p>
                        <p style={{ color: '#888', fontSize: 12 }}>{c.modelo || '-'} · {fmt(c.valor_aparelho)} · {new Date(c.created_at).toLocaleDateString('pt-BR')}{c.vendedor ? ' · ' + c.vendedor : ''}</p>
                        {c.lucro == null && <p style={{ color: '#ffc800', fontSize: 11 }}>sem lucro</p>}
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <div style={{ ...s.inputPrefix, borderColor: '#1f5c37', width: 150 }}>
                          <span style={{ ...s.prefix, color: '#25D366', padding: '10px 10px' }}>R$</span>
                          <input style={{ ...s.input, borderRadius: '0 10px 10px 0', padding: '10px', fontSize: 16 }} inputMode="decimal" placeholder="0,00"
                            value={valorLucroEdit(c)} onChange={e => setLucrosEdit(prev => ({ ...prev, [c.id]: e.target.value }))}
                            onKeyDown={e => e.key === 'Enter' && salvarLucro(c)} />
                        </div>
                        <button onClick={() => salvarLucro(c)} disabled={salvandoLucroId === c.id}
                          style={{ background: '#25D366', border: 'none', color: 'white', fontWeight: 700, borderRadius: 10, padding: '11px 14px', cursor: 'pointer', fontSize: 13 }}>
                          {salvandoLucroId === c.id ? '...' : 'Salvar'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            })()}
            {porVendedor.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 30, color: '#555' }}>Nenhuma negociação no período</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {porVendedor.map((v, i) => {
                  const aberto = vendedorAberto === v.chave
                  return (
                    <div key={v.chave}>
                      <div style={{ ...s.vendedorCard, border: aberto ? '1px solid #ff6600' : '1px solid #1e1e1e' }} onClick={() => { setVendedorAberto(aberto ? null : v.chave); setVendedorFiltro(null) }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 180, flex: 1 }}>
                          <div style={{ ...s.vendedorPos, background: i === 0 && v.vendido > 0 ? '#ff6600' : '#1a1a1a', color: i === 0 && v.vendido > 0 ? 'white' : '#888' }}>{i + 1}º</div>
                          <div>
                            <p style={{ color: 'white', fontWeight: 700, fontSize: 17 }}>{v.nome}</p>
                            <p style={{ color: '#666', fontSize: 12 }}>{v.fechadas} venda(s) fechada(s) · {aberto ? '▲ fechar' : '▼ ver vendas'}</p>
                          </div>
                        </div>
                        <div style={s.vendedorStats}>
                          {[
                            { st: 'Venda Fechada', n: v.fechadas, l: 'Fechadas', cor: '#25D366' },
                            { st: 'Venda Pendente', n: v.pendentes, l: 'Andamento', cor: '#ffc800' },
                            { st: 'Desistiram', n: v.desistiram, l: 'Desistiram', cor: '#ff3333' },
                          ].map(x => {
                            const on = aberto && (vendedorFiltro || 'Venda Fechada') === x.st
                            return (
                              <div key={x.st} onClick={e => { e.stopPropagation(); setVendedorAberto(v.chave); setVendedorFiltro(on ? null : x.st) }}
                                style={{ ...s.vendedorStat, cursor: 'pointer', borderRadius: 12, padding: '6px 10px', border: '1px solid ' + x.cor, background: on ? x.cor : 'transparent' }}>
                                <span style={{ ...s.vendedorStatNum, color: on ? '#000' : x.cor }}>{x.n}</span>
                                <span style={{ ...s.vendedorStatLabel, color: on ? '#000' : undefined }}>{x.l}</span>
                              </div>
                            )
                          })}
                          <div style={s.vendedorStat}><span style={s.vendedorStatNum}>{v.conversao}%</span><span style={s.vendedorStatLabel}>Conversão</span></div>
                          <div style={{ ...s.vendedorStat, minWidth: 110 }}><span style={{ ...s.vendedorStatNum, color: '#ff6600' }}>{fmt(v.vendido)}</span><span style={s.vendedorStatLabel}>Vendido</span></div>
                          <div style={{ ...s.vendedorStat, minWidth: 100 }}><span style={{ ...s.vendedorStatNum, color: '#25D366' }}>{fmt(v.lucro)}</span><span style={s.vendedorStatLabel}>Lucro total</span></div>
                          <div style={{ ...s.vendedorStat, minWidth: 90 }}><span style={{ ...s.vendedorStatNum, color: '#ff4d4d', fontSize: 15 }}>{fmt(v.despesa)}</span><span style={s.vendedorStatLabel}>Despesas</span></div>
                          <div style={{ ...s.vendedorStat, minWidth: 100 }}><span style={{ ...s.vendedorStatNum, fontSize: 15 }}>{fmt(v.ticket)}</span><span style={s.vendedorStatLabel}>Ticket médio</span></div>
                        </div>
                      </div>
                      {aberto && (() => {
                        // clicando no nome: só as vendas fechadas (os outros números mostram andamento/desistiram)
                        const filtroAtual = vendedorFiltro || 'Venda Fechada'
                        const itens = v.lista.filter(c => c.status === filtroAtual)
                        return (
                          <>
                            <p style={{ color: '#888', fontSize: 13, margin: '10px 0 0' }}>Mostrando: <b style={{ color: '#fff' }}>{filtroAtual === 'Venda Fechada' ? 'Vendas fechadas' : filtroAtual === 'Venda Pendente' ? 'Em andamento' : 'Desistiram'}</b>{filtroAtual !== 'Venda Fechada' && <> · <span onClick={() => setVendedorFiltro(null)} style={{ color: '#ff8a3d', cursor: 'pointer' }}>voltar pras fechadas</span></>}</p>
                            {itens.length === 0
                              ? <p style={{ color: '#555', textAlign: 'center', padding: 16 }}>Nenhuma negociação aqui</p>
                              : <div style={{ ...s.listaGrid, marginTop: 10 }}>{itens.map(c => miniCard(c))}</div>}
                          </>
                        )
                      })()}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {aba === 'entradas' && (
          <div style={s.content}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h1 style={s.pageTitle}>Entradas</h1>
                <p style={s.pageSubtitle}>Aparelhos que os clientes enviaram pelo catálogo</p>
              </div>
              <div style={s.caixaAvisos}>
                {estadoAviso === 'ligado' ? (
                  <>
                    <p style={{ margin: 0, color: '#25D366', fontWeight: 800, fontSize: 14 }}>🔔 Avisos ligados neste aparelho</p>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <button style={{ ...s.btnFechar, padding: '8px 12px', fontSize: 13 }} onClick={testarAvisos}>Enviar teste</button>
                      <button style={{ ...s.btnLimpar, padding: '8px 12px', fontSize: 13 }} onClick={desativarAvisos}>Desligar</button>
                    </div>
                  </>
                ) : estadoAviso === 'instalar' ? (
                  <p style={{ margin: 0, color: '#ffb27a', fontSize: 13, lineHeight: 1.5 }}>🔔 Para receber avisos com a tela apagada: no Safari, toque em <b>Compartilhar → Adicionar à Tela de Início</b> e abra a Negociação por esse ícone.</p>
                ) : estadoAviso === 'negado' ? (
                  <p style={{ margin: 0, color: '#ff8a8a', fontSize: 13, lineHeight: 1.5 }}>🔕 As notificações foram bloqueadas. Libere em Ajustes → Notificações → Marcos Magazine.</p>
                ) : estadoAviso === 'sem-suporte' ? (
                  <p style={{ margin: 0, color: '#888', fontSize: 13 }}>Este navegador não aceita notificações.</p>
                ) : (
                  <button style={{ ...s.btnAlterar, padding: '12px 16px', fontSize: 14, width: '100%' }} onClick={ativarAvisos} disabled={estadoAviso === 'verificando'}>
                    🔔 Ativar avisos neste aparelho
                  </button>
                )}
                {msgAviso && <p style={{ margin: '8px 0 0', color: '#ccc', fontSize: 12 }}>{msgAviso}</p>}
              </div>
              <button style={{ ...s.btnAlterar, padding: '10px 18px', fontSize: 14 }} onClick={copiarLinkEntrada}>{linkCopiado ? '✓ Link copiado' : '🔗 Copiar link'}</button>
            </div>
            <div style={s.filtrosRow}>
              {[
                { k: 'Nova', l: `Novas (${entradas.filter(e => e.status === 'Nova').length})` },
                { k: 'Usada', l: 'Usadas' },
                { k: 'Arquivada', l: 'Arquivadas' },
                { k: 'Todas', l: 'Todas' },
              ].map(f => (
                <button key={f.k} style={filtroEntradas === f.k ? s.filtroBtnAtivo : s.filtroBtn} onClick={() => setFiltroEntradas(f.k)}>{f.l}</button>
              ))}
            </div>
            {(() => {
              const lista = filtroEntradas === 'Todas' ? entradas : entradas.filter(e => e.status === filtroEntradas)
              if (lista.length === 0) return (
                <div style={{ textAlign: 'center', padding: 60, color: '#666' }}><p style={{ fontSize: 48 }}>📲</p><p>Nenhuma entrada aqui</p></div>
              )
              return (
                <div style={s.clientesGrid}>
                  {lista.map(e => (
                    <div key={e.id} style={{ ...s.clienteCard, cursor: 'default', border: e.status === 'Nova' ? '1px solid #ff6600' : '1px solid #1e1e1e' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <p style={s.clienteNome}>{e.nome}</p>
                          <p style={s.clienteTel}>📱 {e.telefone}</p>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ ...s.statusBadge, background: e.status === 'Nova' ? 'rgba(255,102,0,0.15)' : e.status === 'Usada' ? 'rgba(37,211,102,0.15)' : 'rgba(136,136,136,0.15)', color: e.status === 'Nova' ? '#ff6600' : e.status === 'Usada' ? '#25D366' : '#888', border: '1px solid ' + (e.status === 'Nova' ? '#ff6600' : e.status === 'Usada' ? '#25D366' : '#444') }}>{e.status}</span>
                          <p style={{ color: '#555', fontSize: 11, marginTop: 6 }}>{new Date(e.created_at).toLocaleDateString('pt-BR')} {new Date(e.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                      </div>
                      {e.interesse && (
                        <div style={s.interesseBox}>
                          <span style={{ color: '#888', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}>Quer comprar</span>
                          <span style={{ color: '#ff6600', fontWeight: 800, fontSize: 16 }}>{e.interesse}</span>
                        </div>
                      )}
                      <p style={{ color: '#888', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 12 }}>Aparelho de entrada</p>
                      <p style={{ color: 'white', fontWeight: 700, fontSize: 16, marginTop: 2 }}>{e.modelo} {e.armazenamento}</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <span style={s.tagEntrada}>{e.estado}</span>
                        {e.bateria != null && <span style={{ ...s.tagEntrada, color: e.bateria < 80 ? '#ffc800' : '#ccc' }}>🔋 {e.bateria}%</span>}
                        {e.possui_defeito
                          ? <span style={{ ...s.tagEntrada, background: 'rgba(255,51,51,0.15)', color: '#ff4444', border: '1px solid #ff3333' }}>Com defeito</span>
                          : <span style={{ ...s.tagEntrada, color: '#25D366' }}>Sem defeito</span>}
                      </div>
                      {e.possui_defeito && e.defeito && <p style={{ color: '#ff6666', fontSize: 14, marginTop: 8 }}>⚠ {e.defeito}</p>}
                      {e.acessorios && e.acessorios.length > 0 && <p style={{ color: '#888', fontSize: 13, marginTop: 8 }}>Acompanha: {e.acessorios.join(', ')}</p>}
                      {e.fotos && e.fotos.length > 0 && (
                        <>
                          <p style={{ color: '#888', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 12, marginBottom: 6 }}>📷 Fotos do aparelho ({e.fotos.length})</p>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
                            {e.fotos.map((f, i) => (
                              <div key={i} onClick={() => setZoomFotos({ fotos: e.fotos!, i })} style={{ cursor: 'pointer', textAlign: 'center' }}>
                                <img src={f.url} alt={f.lado} style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 8, border: '1px solid #2a2a2a', display: 'block' }} />
                                <span style={{ color: '#777', fontSize: 9 }}>{f.lado}</span>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                        <button style={{ ...s.btnAlterar, padding: '10px 14px', fontSize: 13, flex: 2 }} onClick={() => usarEntrada(e)}>Usar na negociação</button>
                        <button style={{ ...s.btnFechar, padding: '10px 14px', fontSize: 13, flex: 1 }} onClick={() => whatsAppEntrada(e)}>WhatsApp</button>
                        {e.status === 'Arquivada'
                          ? <button style={{ ...s.btnLimpar, padding: '10px 14px', fontSize: 13 }} onClick={() => alterarStatusEntrada(e.id, 'Nova')}>Reabrir</button>
                          : <button style={{ ...s.btnLimpar, padding: '10px 14px', fontSize: 13 }} onClick={() => alterarStatusEntrada(e.id, 'Arquivada')}>Arquivar</button>}
                        <button style={{ ...s.btnExcluir, padding: '10px 14px', fontSize: 13 }} onClick={() => excluirEntrada(e)} aria-label="Excluir avaliação">🗑️ Excluir</button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            })()}
          </div>
        )}
        {aba === 'retornos' && (
          <div style={s.content}>
            <h1 style={s.pageTitle}>Retornos</h1>
            <p style={s.pageSubtitle}>Cliente que veio na loja → no dia certo você recebe o aviso para chamar no WhatsApp</p>

            <div style={{ ...s.section, borderColor: retornosHoje.length ? '#ff6600' : '#1e1e1e' }}>
              <h3 style={s.sectionTitle}>🔔 Para chamar hoje ({retornosHoje.length})</h3>
              {retornosHoje.length === 0 ? (
                <p style={{ color: '#666', margin: 0 }}>Ninguém para chamar hoje. 👍</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {retornosHoje.map(r => (
                    <div key={r.id} style={{ background: '#151515', border: '1px solid #2a2a2a', borderRadius: 14, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div>
                          <p style={{ margin: 0, color: '#fff', fontWeight: 800, fontSize: 16 }}>{r.nome}</p>
                          <p style={{ margin: '2px 0 0', color: '#ff8a3d', fontSize: 14 }}>📱 {r.modelo}</p>
                          <p style={{ margin: '2px 0 0', color: '#777', fontSize: 12 }}>
                            {r.contatos ? `${r.contatos}º contato · último em ${dataCurta(r.ultimo_contato!.slice(0, 10))}` : 'Primeiro contato'}
                            {r.proximo_contato < hoje ? ` · atrasado desde ${dataCurta(r.proximo_contato)}` : ''}
                          </p>
                          {r.ultima_compra && <p style={{ margin: '4px 0 0', color: '#ccc', fontSize: 13 }}>🛍 Última compra: <b>{r.ultima_compra}</b>{r.ultima_compra_em ? ` (${dataCurta(r.ultima_compra_em)})` : ''}</p>}
                          {r.observacao && <p style={{ margin: '4px 0 0', color: '#aaa', fontSize: 13 }}>📝 {r.observacao}</p>}
                          {descontoAtivo(r, hoje) && <p style={{ margin: '4px 0 0', color: '#25D366', fontSize: 13, fontWeight: 700 }}>🎟 {r.cupom ? `#${r.cupom} · ` : ''}{r.desconto_pct}% até {dataCurta(r.desconto_validade!)} — vai na mensagem</p>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        <button style={{ ...s.btnFechar, flex: 2, padding: '12px 10px' }} onClick={() => window.open(linkWhatsApp(r.telefone, mensagemRetorno(r)), '_blank')}>💬 Abrir WhatsApp</button>
                        <button style={{ ...s.btnFechar, flex: 1, padding: '12px 10px', background: '#ff6600' }} onClick={() => marcarMandei(r)}>✓ Mandei</button>
                      </div>
                      <p style={{ color: '#666', fontSize: 12, margin: '8px 0 0' }}>Ao tocar em "Mandei", volta para a lista em {r.intervalo_dias} dias e o aviso para.</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={s.section}>
              <h3 style={s.sectionTitle}>➕ Cadastrar cliente</h3>
              <div style={{ display: 'grid', gridTemplateColumns: celular ? '1fr' : '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={s.label}>Nome *</label>
                  <input style={s.input} value={formRet.nome} onChange={e => setFormRet({ ...formRet, nome: e.target.value })} placeholder="Nome do cliente" />
                </div>
                <div>
                  <label style={s.label}>WhatsApp *</label>
                  <input style={s.input} inputMode="tel" value={formRet.telefone} onChange={e => setFormRet({ ...formRet, telefone: e.target.value })} placeholder="(64) 99999-9999" />
                </div>
                <div style={{ position: 'relative' }}>
                  <label style={s.label}>Celular do cliente *</label>
                  <input style={s.input} value={formRet.modelo} onChange={e => digitarModeloRet(e.target.value)} onBlur={() => setTimeout(() => setSugestoesRet([]), 200)} placeholder="Ex: iPhone 13" />
                  {formRet.modelo_id && <p style={{ color: '#25D366', fontSize: 12, margin: '4px 0 0' }}>✓ O link vai abrir as capas desse modelo</p>}
                  {sugestoesRet.length > 0 && (
                    <div style={s.sugestoesBox}>
                      {sugestoesRet.map(m => (
                        <div key={m.id} style={s.sugestaoItem} onMouseDown={e => e.preventDefault()}
                          onClick={() => { setFormRet({ ...formRet, modelo: m.modelo, modelo_id: m.id }); setSugestoesRet([]) }}>
                          <span style={{ color: 'white', fontWeight: 600 }}>{m.modelo}</span>
                          <span style={{ color: '#666', fontSize: 12 }}>{m.marca}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label style={s.label}>Chamar de novo a cada</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {INTERVALOS.map(d => (
                      <button key={d} style={formRet.intervalo_dias === d ? s.filtroBtnAtivo : s.filtroBtn} onClick={() => setFormRet({ ...formRet, intervalo_dias: d })}>{d} dias</button>
                    ))}
                    <input style={{ ...s.input, width: 80, padding: '8px 10px' }} inputMode="numeric" value={formRet.intervalo_dias}
                      onChange={e => setFormRet({ ...formRet, intervalo_dias: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                  </div>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#ccc', fontSize: 14, marginTop: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={formRet.aceita} onChange={e => setFormRet({ ...formRet, aceita: e.target.checked })} style={{ width: 18, height: 18 }} />
                Cliente aceitou receber novidades pelo WhatsApp
              </label>
              <div style={{ marginTop: 14 }}>
                <label style={s.label}>🛍 O que comprou</label>
                <input style={s.input} value={formRet.ultima_compra} onChange={e => setFormRet({ ...formRet, ultima_compra: e.target.value })}
                  placeholder="Ex: iPhone 13 128GB + capa transparente + película 3D" />
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 14 }}>
                <div style={{ width: 130 }}>
                  <label style={s.label}>🎟 Desconto (%)</label>
                  <input style={s.input} inputMode="decimal" value={formRet.desconto_pct} onChange={e => setFormRet({ ...formRet, desconto_pct: e.target.value.replace(/[^\d,.]/g, '') })} placeholder="Ex: 10" />
                </div>
                {(
                  <div style={{ width: 170 }}>
                    <label style={s.label}>🏷 Cupom</label>
                    <input style={{ ...s.input, textTransform: 'uppercase', color: '#ff8a3d', fontWeight: 800 }} value={formRet.cupom}
                      onChange={e => setFormRet({ ...formRet, cupom: limparCupom(e.target.value) })}
                      placeholder={gerarCupom(formRet.nome || 'CLIENTE', formRet.desconto_pct, [])} />
                  </div>
                )}
                {(
                  <div>
                    <label style={s.label}>Vale por</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {VALIDADES.map(d => (
                        <button key={d} style={formRet.validade_dias === d ? s.filtroBtnAtivo : s.filtroBtn} onClick={() => setFormRet({ ...formRet, validade_dias: d })}>{d} dias</button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {formRet.desconto_pct && <p style={{ color: '#888', fontSize: 12, margin: '6px 0 0' }}>O cupom vai na mensagem e já abre ativado no catálogo (o desconto aparece sozinho nos acessórios). Deixe o código em branco para gerar automático.</p>}
              <input style={{ ...s.input, marginTop: 12 }} value={formRet.observacao} onChange={e => setFormRet({ ...formRet, observacao: e.target.value })} placeholder="Observação (opcional) — ex: gosta de capa transparente" />
              {erroRet && <p style={{ color: '#ff4444', fontSize: 13, margin: '10px 0 0' }}>{erroRet}</p>}
              <button style={{ ...s.btnFechar, width: '100%', marginTop: 14, background: '#ff6600' }} disabled={salvandoRet} onClick={salvarRetorno}>
                {salvandoRet ? 'Salvando...' : `✅ Salvar — avisar em ${formRet.intervalo_dias || 30} dias`}
              </button>
            </div>

            <div style={s.section}>
              <h3 style={s.sectionTitle}>{termoRet ? `🔍 Encontrados (${retornosFuturos.length})` : `📅 Próximos (${retornosFuturos.length})`}</h3>
              <input style={{ ...s.input, marginBottom: 12 }} value={buscaRet} onChange={e => setBuscaRet(e.target.value)} placeholder="Cliente chegou? Busque pelo WhatsApp ou nome para ver o desconto" />
              {retornosFuturos.length === 0 ? <p style={{ color: '#666', margin: 0 }}>Nenhum cliente cadastrado ainda.</p> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {retornosFuturos.map(r => (
                    <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', background: '#0a0a0a', border: '1px solid #1e1e1e', borderRadius: 12 }}>
                      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                        <p style={{ margin: 0, color: '#fff', fontWeight: 700 }}>{r.nome} {!r.aceita && <span style={{ color: '#ff4444', fontSize: 11 }}>· não aceita</span>}</p>
                        <p style={{ margin: 0, color: '#888', fontSize: 13 }}>{r.modelo} · chamar em <b style={{ color: '#ff8a3d' }}>{dataCurta(r.proximo_contato)}</b></p>
                        {r.ultima_compra && <p style={{ margin: '4px 0 0', color: '#ccc', fontSize: 13 }}>🛍 Última compra: <b>{r.ultima_compra}</b>{r.ultima_compra_em ? ` (${dataCurta(r.ultima_compra_em)})` : ''}</p>}
                        {descontoAtivo(r, hoje) && (
                          <p style={{ margin: '2px 0 0', color: '#25D366', fontSize: 13, fontWeight: 700 }}>
                            🎟 {r.cupom ? `#${r.cupom} · ` : ''}{r.desconto_pct}% · {diasAte(r.desconto_validade!, hoje) === 0 ? 'vence hoje' : `faltam ${diasAte(r.desconto_validade!, hoje)} dias`}
                          </p>
                        )}
                      </div>
                      {descontoAtivo(r, hoje)
                        ? <button style={{ ...s.btnFechar, padding: '8px 10px', fontSize: 13 }} onClick={() => usarDesconto(r)}>✓ Usou</button>
                        : <button style={{ ...s.btnLimpar, padding: '8px 10px', fontSize: 13, color: '#ff8a3d', borderColor: '#ff6600' }} onClick={() => darDesconto(r)}>🎟 Desconto</button>}
                      <select value={r.intervalo_dias} onChange={e => mudarIntervalo(r, Number(e.target.value))}
                        style={{ ...s.input, width: 'auto', padding: '8px 10px', fontSize: 13 }}>
                        {[...new Set([...INTERVALOS, r.intervalo_dias])].sort((a, b) => a - b).map(d => <option key={d} value={d}>a cada {d} dias</option>)}
                      </select>
                      <button style={{ ...s.btnLimpar, padding: '8px 10px', fontSize: 13 }} onClick={() => novaCompra(r)}>🛍 Comprou</button>
                      <button style={{ ...s.btnLimpar, padding: '8px 10px', fontSize: 13 }} onClick={() => removerRetorno(r)}>Tirar</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {aba === 'tabela' && (
          <div style={s.content}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h1 style={s.pageTitle}>Tabela de troca</h1>
                <p style={s.pageSubtitle}>Quanto cada aparelho vale como entrada. Toque no campo, altere e pronto — salva sozinho.</p>
              </div>
              <button style={{ ...s.btnFechar, background: '#ff6600' }} onClick={novaLinha}>＋ Nova linha</button>
            </div>
            <input style={{ ...s.input, margin: '8px 0 14px' }} value={buscaTabela} onChange={e => setBuscaTabela(e.target.value)} placeholder="Buscar modelo — ex: 16 pro" />
            {!celular && (
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.7fr 1.2fr 1fr 0.9fr 40px', gap: 8, padding: '0 4px 6px', color: '#777', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                <span>Modelo</span><span>Memória</span><span>Cor</span><span>Bateria</span><span>Valor (R$)</span><span />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filtrarTabela(buscaTabela).map(l => {
                const campo = (k: 'modelo' | 'gb' | 'cor' | 'bateria' | 'valor', ph: string) => (
                  <input key={`${l.id}-${k}-${l[k] ?? ''}`} style={{ ...s.input, padding: '9px 10px', fontSize: 14, ...(k === 'valor' ? { color: '#25D366', fontWeight: 700 } : {}) }}
                    defaultValue={k === 'valor' ? (l.valor != null ? String(l.valor).replace('.', ',') : '') : (l[k] ?? '') as string}
                    inputMode={k === 'valor' ? 'decimal' : undefined} placeholder={ph}
                    onBlur={e => salvarLinha(l, k, e.target.value)} />
                )
                return (
                  <div key={l.id} style={celular
                    ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, padding: 10, background: '#0f0f0f', border: '1px solid #1e1e1e', borderRadius: 12 }
                    : { display: 'grid', gridTemplateColumns: '1.4fr 0.7fr 1.2fr 1fr 0.9fr 40px', gap: 8, alignItems: 'center' }}>
                    {campo('modelo', 'Modelo')}{campo('gb', 'GB')}{campo('cor', 'Cor')}{campo('bateria', 'Bateria')}{campo('valor', 'Valor')}
                    <button onClick={() => apagarLinha(l)} title="Apagar" style={{ ...s.btnLimpar, padding: '8px 0', color: '#ff4444', borderColor: '#3a1a1a' }}>✕</button>
                  </div>
                )
              })}
            </div>
            {tabelaTroca.length === 0 && <p style={{ color: '#666' }}>Tabela vazia. Rode o SQL que preenche ou toque em "Nova linha".</p>}
          </div>
        )}
        {aba === 'admin' && (
          <div style={s.content}>
            <h1 style={s.pageTitle}>Admin — Aparelhos</h1>
            <p style={s.pageSubtitle}>Cadastre modelos com cores disponíveis</p>
            <div style={s.section}>
              <h3 style={s.sectionTitle}>{aparelhoEditandoId ? '✏️ Editando Aparelho' : '➕ Novo Aparelho'}</h3>
              <div style={{ marginBottom: 20 }}>
                <label style={s.label}>Modelo</label>
                <input style={s.input} value={adminModelo} onChange={e => setAdminModelo(e.target.value)} placeholder="Ex: iPhone 17 128GB" />
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={s.label}>Cores disponíveis — toque para selecionar</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
                  {CORES_LISTA.map(c => {
                    const sel = adminCoresSelecionadas.includes(c.nome)
                    const ativa = adminCorAtiva === c.nome
                    const temFoto = (adminFotos[c.nome] || []).length > 0
                    return (
                      <div key={c.nome} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                        onClick={() => { toggleCorAdmin(c.nome); setAdminCorAtiva(c.nome) }}>
                        <div style={{ position: 'relative', width: 40, height: 40 }}>
                          <div style={{ width: 40, height: 40, borderRadius: '50%', background: c.hex, border: ativa ? '3px solid #ff6600' : sel ? '3px solid #25D366' : '3px solid transparent', outline: c.nome === 'Branco' ? '1px solid #444' : 'none', boxShadow: ativa ? '0 0 0 2px rgba(255,102,0,0.3)' : 'none', transition: 'all 0.2s' }} />
                          {temFoto && (
                            <div style={{ position: 'absolute', bottom: -2, right: -2, width: 14, height: 14, borderRadius: '50%', background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: 'white', fontWeight: 700 }}>✓</div>
                          )}
                        </div>
                        <span style={{ fontSize: 10, color: ativa ? '#ff6600' : sel ? '#25D366' : '#555', textAlign: 'center', maxWidth: 56 }}>{c.nome}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
              {adminCorAtiva && adminCoresSelecionadas.includes(adminCorAtiva) && (
                <div style={{ background: '#0a0a0a', border: '1px solid #2a2a2a', borderRadius: 12, padding: 20, marginBottom: 20 }}>
                  <p style={{ color: '#ff6600', fontWeight: 700, marginBottom: 12 }}>📷 Fotos — {adminCorAtiva}</p>
                  <label style={{ display: 'block', border: '2px dashed #333', borderRadius: 10, padding: '20px', textAlign: 'center', cursor: 'pointer', color: '#666', marginBottom: 12 }}>
                    Toque para adicionar fotos
                    <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => {
                      const files = Array.from(e.target.files || [])
                      files.forEach(f => {
                        const reader = new FileReader()
                        reader.onload = ev => {
                          setAdminFotos(prev => ({ ...prev, [adminCorAtiva!]: [...(prev[adminCorAtiva!] || []), ev.target!.result as string] }))
                        }
                        reader.readAsDataURL(f)
                      })
                      e.target.value = ''
                    }} />
                  </label>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {(adminFotos[adminCorAtiva] || []).map((src, i) => (
                      <div key={i} style={{ position: 'relative' }}>
                        <img src={src} style={{ width: 80, height: 80, borderRadius: 10, objectFit: 'cover', border: '2px solid #333' }} />
                        <button onClick={() => setAdminFotos(prev => ({ ...prev, [adminCorAtiva!]: prev[adminCorAtiva!].filter((_, j) => j !== i) }))}
                          style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', background: '#ff3333', border: 'none', color: 'white', fontSize: 11, cursor: 'pointer', fontWeight: 700 }}>×</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 12 }}>
                {aparelhoEditandoId && (
                  <button onClick={() => { setAdminModelo(''); setAdminCoresSelecionadas([]); setAdminCorAtiva(null); setAdminFotos({}); setAparelhoEditandoId(null) }}
                    style={{ ...s.btnLimpar, flex: 1 }}>Cancelar</button>
                )}
                <button onClick={salvarAparelho} disabled={adminSalvando}
                  style={{ ...s.btnFechar, flex: 2, padding: 16, fontSize: 16 }}>
                  {adminSalvando ? 'Salvando...' : aparelhoEditandoId ? '✅ Atualizar' : '✅ Salvar Aparelho'}
                </button>
              </div>
            </div>
            <div style={s.section}>
              <h3 style={s.sectionTitle}>Aparelhos Cadastrados ({aparelhos.length})</h3>
              {aparelhosCatalogo.length > 0 && (
                <p style={{ color: '#ff8a3d', fontSize: 13, margin: '0 0 12px' }}>
                  📱 + {aparelhosCatalogo.length} celulares/tablets do catálogo entram automático na negociação, com as fotos de cada cor.
                </p>
              )}
              {aparelhos.length === 0 ? (
                <p style={{ color: '#555', textAlign: 'center', padding: 20 }}>Nenhum aparelho cadastrado ainda</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {aparelhos.map(a => (
                    <div key={a.id} style={{ background: '#0a0a0a', border: '1px solid #2a2a2a', borderRadius: 12, padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                        <p style={{ color: 'white', fontWeight: 700, fontSize: 16 }}>{a.modelo}</p>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button onClick={() => editarAparelho(a)} style={{ ...s.btnAlterar, padding: '8px 14px', fontSize: 13 }}>✏️ Editar</button>
                          <button onClick={() => excluirAparelho(a.id)} style={{ ...s.btnExcluir, padding: '8px 14px', fontSize: 13 }}>🗑️</button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {a.cores.map((cor: string) => (
                          <div key={cor} style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#1a1a1a', borderRadius: 20, padding: '4px 10px' }}>
                            <div className="sem-inverter" style={{ width: 14, height: 14, borderRadius: '50%', background: CORES_HEX[cor] || '#888', border: cor === 'Branco' ? '1px solid #555' : 'none', flexShrink: 0 }} />
                            <span style={{ color: '#aaa', fontSize: 12 }}>{cor}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}


const ESCUROS = ['5, 5, 5', '8, 8, 8', '10, 10, 10', '11, 11, 11', '13, 13, 13', '15, 15, 15', '17, 17, 17', '20, 20, 20', '21, 21, 21', '24, 24, 24', '26, 26, 26', '28, 28, 28', '30, 30, 30', '34, 34, 34', '42, 42, 42']
const BORDAS = ['26, 26, 26', '30, 30, 30', '34, 34, 34', '42, 42, 42', '51, 51, 51', '58, 42, 28', '68, 68, 68', '85, 85, 85']
// Tudo que ainda tem cor escura escrita direto na tela vira o claro do catálogo (só aparência)
const CSS_CATALOGO = `
html.neg-cat, html.neg-cat body { background: #fff; }
${ESCUROS.map(c => `html.neg-cat [style*="background: rgb(${c})"]`).join(', ')} { background: #f5f5f7 !important; }
${BORDAS.map(c => `html.neg-cat [style*="solid rgb(${c})"]`).join(', ')} { border-color: #ececf0 !important; }
html.neg-cat [style*="background: rgb(15, 36, 23)"] { background: #e9f9ef !important; }
html.neg-cat [style*="background: rgb(42, 26, 14)"], html.neg-cat [style*="background: rgb(26, 15, 5)"] { background: #fff4ec !important; }
html.neg-cat [style*="background: rgb(58, 0, 0)"], html.neg-cat [style*="background: rgb(42, 10, 10)"] { background: #fdecea !important; }
html.neg-cat :is([style^="color: white"], [style*=" color: white"], [style^="color: rgb(255, 255, 255)"], [style*=" color: rgb(255, 255, 255)"], [style^="color: rgb(204, 204, 204)"], [style*=" color: rgb(204, 204, 204)"], [style^="color: rgb(221, 221, 221)"], [style*=" color: rgb(221, 221, 221)"]):not([style*="background: rgb(255, 102, 0)"]):not([style*="background: rgb(37, 211, 102)"]):not([style*="background: rgb(29, 29, 31)"]):not([style*="background: rgb(229, 51, 42)"]):not([style*="background: rgb(122, 17, 17)"]):not([style*="background: rgb(192, 57, 43)"]):not([style*="background: linear-gradient"]):not([style*="background: rgb(255, 68, 68)"]):not([style*="background: rgba(0, 0, 0"]) { color: #1d1d1f !important; }
html.neg-cat :is([style^="color: rgb(170, 170, 170)"], [style*=" color: rgb(170, 170, 170)"]) { color: #6e6e73 !important; }
html.neg-cat :is([style^="color: rgb(37, 211, 102)"], [style*=" color: rgb(37, 211, 102)"]):not([style*="background: rgb(15, 36, 23)"]) { color: #1a9a4f !important; }
html.neg-cat :is([style^="color: rgb(255, 200, 0)"], [style*=" color: rgb(255, 200, 0)"]) { color: #b58300 !important; }
html.neg-cat input, html.neg-cat textarea, html.neg-cat select { color: #1d1d1f; }
html.neg-cat input::placeholder, html.neg-cat textarea::placeholder { color: #a1a1a6; }
`

const base: Record<string, React.CSSProperties> = {
  listaGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
  page: { minHeight: '100vh', background: '#fff', color: '#1d1d1f', fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Poppins, sans-serif", display: 'flex', overflowX: 'hidden', width: '100%', boxSizing: 'border-box' },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 150 },
  sidebar: { position: 'fixed', top: 0, width: 260, height: '100vh', background: '#fff', borderRight: '1px solid #ececf0', zIndex: 200, padding: '30px 0', transition: 'left 0.3s ease' },
  sidebarLogo: { padding: '0 20px 25px', borderBottom: '1px solid #ececf0', marginBottom: 10 },
  navItem: { padding: '14px 20px', cursor: 'pointer', fontSize: 16, color: '#1d1d1f' },
  navAtivo: { color: '#ff6600', fontWeight: 700, background: 'rgba(255,102,0,0.07)' },
  header: { display: 'flex', alignItems: 'center', gap: 16, padding: '14px 24px', background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', borderBottom: '1px solid #ececf0', position: 'sticky', top: 0, zIndex: 100 },
  hamburger: { border: 'none', background: 'none', color: '#ff6600', fontSize: 28, cursor: 'pointer' },
  logo: { lineHeight: 1, marginRight: 'auto' },
  logoM: { color: '#ff6600', fontSize: 28, fontWeight: 800, letterSpacing: -0.5, fontFamily: 'Nunito, sans-serif', display: 'block' },
  logoMag: { color: '#ff6600', fontSize: 13, fontWeight: 700, fontFamily: 'Nunito, sans-serif', display: 'block', textAlign: 'right', opacity: 0.85 },
  abas: { display: 'flex', gap: 8, overflowX: 'auto' },
  abaAtiva: { padding: '10px 18px', borderRadius: 20, border: 'none', background: '#1d1d1f', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: 15, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 },
  abaInativa: { padding: '10px 18px', borderRadius: 20, border: 'none', background: '#f5f5f7', color: '#1d1d1f', fontWeight: 600, cursor: 'pointer', fontSize: 15, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 },
  caixaAvisos: { background: '#f5f5f7', border: '1px solid #ececf0', borderRadius: 14, padding: 12, minWidth: 0, flex: '1 1 260px', maxWidth: 420 },
  avisoEntrada: { position: 'fixed', top: 12, left: '50%', transform: 'translate(-50%, 0)', zIndex: 3000, width: 'min(560px, calc(100vw - 24px))', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px 12px 16px', borderRadius: 18, background: 'linear-gradient(135deg, #ff6600, #e04e00)', boxShadow: '0 14px 40px rgba(255,102,0,0.35)', animation: 'mmDesce .35s ease' },
  avisoVer: { padding: '10px 16px', borderRadius: 12, border: 'none', background: '#fff', color: '#ff6600', fontWeight: 800, fontSize: 14, cursor: 'pointer' },
  avisoFechar: { width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.2)', color: '#fff', cursor: 'pointer' },
  zoomFundo: { position: 'fixed', inset: 0, zIndex: 3100, background: 'rgba(0,0,0,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 16 },
  zoomBtn: { padding: '10px 16px', borderRadius: 12, border: '1px solid #444', background: '#1d1d1f', color: '#fff', fontSize: 14, cursor: 'pointer' },
  badgeNovas: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 20, height: 20, padding: '0 6px', borderRadius: 10, background: '#ff6600', color: 'white', fontSize: 11, fontWeight: 800, marginLeft: 6 },
  content: { padding: '28px 20px', maxWidth: 1100, width: '100%', margin: '0 auto', boxSizing: 'border-box' },
  pageTitle: { fontSize: 30, fontWeight: 800, color: '#1d1d1f', letterSpacing: -0.6, marginBottom: 4 },
  pageSubtitle: { color: '#6e6e73', fontSize: 15, marginBottom: 22 },
  section: { background: '#fff', border: '1px solid #ececf0', borderRadius: 22, padding: 22, marginBottom: 16 },
  sectionTitle: { fontSize: 19, fontWeight: 800, color: '#1d1d1f', marginBottom: 14, borderLeft: '5px solid #ff6600', paddingLeft: 10, lineHeight: 1.1, textAlign: 'left' },
  formGrid2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 },
  formGrid3: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 },
  label: { display: 'block', color: '#6e6e73', fontSize: 13, fontWeight: 600, marginBottom: 6 },
  input: { width: '100%', padding: '14px 16px', borderRadius: 14, border: '1px solid #f5f5f7', background: '#f5f5f7', color: '#1d1d1f', fontSize: 16, outline: 'none', boxSizing: 'border-box' },
  inputPrefix: { display: 'flex', alignItems: 'center', border: '1px solid #f5f5f7', borderRadius: 14, overflow: 'hidden', background: '#f5f5f7' },
  prefix: { padding: '13px 4px 13px 16px', color: '#1d1d1f', fontWeight: 700, background: '#f5f5f7', whiteSpace: 'nowrap' },
  resumoBox: { background: '#fff4ec', border: 'none', borderRadius: 18, padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'center' },
  resumoLabel: { color: '#ff6600', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4, textAlign: 'center' },
  resumoValor: { color: '#1d1d1f', fontSize: 26, fontWeight: 800, textAlign: 'center' },
  // Duas colunas em sequência: desce a da esquerda e continua na da direita (À vista, Débito, 1x, 2x, 3x...)
  parcelasGrid: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gridTemplateRows: `repeat(${Math.ceil(TAXAS.length / 2)}, auto)`, gridAutoFlow: 'column', gap: 10 },
  parcelaCard: { background: '#f5f5f7', borderRadius: 14, padding: '12px 16px', cursor: 'pointer' },
  parcelaAtiva: { background: '#fff4ec' },
  resumoFinal: { background: '#fff', border: '1px solid #ececf0', borderRadius: 22, padding: 24, marginBottom: 20, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20, alignItems: 'center' },
  resumoItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 4 },
  resumoItemLabel: { color: '#6e6e73', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  resumoItemValor: { color: '#1d1d1f', fontSize: 18, fontWeight: 800 },
  botoesRow: { display: 'flex', gap: 16, alignItems: 'flex-start', marginTop: 8, marginBottom: 40, flexWrap: 'wrap' },
  btnLimpar: { padding: '13px 20px', borderRadius: 26, border: '1px solid #ececf0', background: '#fff', color: '#6e6e73', cursor: 'pointer', fontSize: 15, whiteSpace: 'nowrap' },
  btnPendente: { padding: '14px 28px', borderRadius: 26, border: '2px solid #1d1d1f', background: '#fff', color: '#1d1d1f', fontWeight: 800, cursor: 'pointer', fontSize: 15 },
  btnFechar: { padding: '14px 28px', borderRadius: 26, border: 'none', background: '#1d1d1f', color: 'white', fontWeight: 800, cursor: 'pointer', fontSize: 15 },
  btnAlterar: { padding: '14px 28px', borderRadius: 26, border: 'none', background: '#ff6600', color: 'white', fontWeight: 700, cursor: 'pointer', fontSize: 15 },
  btnDesistiram: { padding: '14px 24px', borderRadius: 26, border: '1px solid #e5332a', background: '#fff', color: '#e5332a', fontWeight: 700, cursor: 'pointer', fontSize: 15 },
  btnBack: { padding: '10px 18px', borderRadius: 20, border: 'none', background: '#f5f5f7', color: '#1d1d1f', cursor: 'pointer', fontSize: 14 },
  btnExcluir: { padding: '14px 24px', borderRadius: 26, border: 'none', background: '#e5332a', color: 'white', fontWeight: 700, cursor: 'pointer', fontSize: 15 },
  erro: { color: '#ff4444', fontSize: 12, marginTop: 4 },
  filtrosRow: { display: 'flex', gap: 10, marginBottom: 24, flexWrap: 'wrap' },
  filtroBtn: { padding: '8px 18px', borderRadius: 20, border: 'none', background: '#f5f5f7', color: '#1d1d1f', cursor: 'pointer', fontSize: 14 },
  filtroBtnAtivo: { padding: '8px 18px', borderRadius: 20, border: '1px solid #1d1d1f', background: '#1d1d1f', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700 },
  buscaIcone: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 16, pointerEvents: 'none' },
  buscaLimpar: { position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', width: 28, height: 28, borderRadius: '50%', border: 'none', background: '#e5e5ea', color: '#6e6e73', fontSize: 18, cursor: 'pointer', lineHeight: 1 },
  clientesGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 },
  clienteCard: { background: '#fff', border: '1px solid #ececf0', borderRadius: 20, padding: 20, cursor: 'pointer' },
  clienteNome: { fontSize: 18, fontWeight: 800, color: '#1d1d1f', marginBottom: 4 },
  clienteModelo: { fontSize: 14, color: '#6e6e73', marginBottom: 4 },
  clienteTel: { fontSize: 13, color: '#6e6e73' },
  statusBadge: { padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 },
  interesseBox: { display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12, padding: '10px 12px', borderRadius: 14, background: '#fff4ec', border: 'none' },
  tagEntrada: { padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: '#f5f5f7', color: '#1d1d1f', border: 'none' },
  entradaBanner: { display: 'flex', alignItems: 'flex-start', gap: 16, background: '#fff4ec', border: '1px solid #ffd2b0', borderRadius: 20, padding: 18, marginBottom: 20 },
  detalheContainer: { padding: '28px 20px', maxWidth: 900, margin: '0 auto', boxSizing: 'border-box' },
  detalheTitle: { fontSize: 28, fontWeight: 800, color: '#1d1d1f', letterSpacing: -0.5, marginBottom: 20 },
  detalheGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 },
  detalheCard: { background: '#f5f5f7', border: 'none', borderRadius: 16, padding: 16 },
  detalheLabel: { color: '#6e6e73', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  detalheValor: { color: '#1d1d1f', fontSize: 16, fontWeight: 700 },
  sugestoesBox: { position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #ececf0', borderRadius: 14, zIndex: 50, overflow: 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' },
  sugestaoItem: { padding: '12px 16px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #ececf0' },
  relGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20, marginBottom: 20 },
  relCard: { background: '#f5f5f7', borderRadius: 22, padding: 28, textAlign: 'center' },
  relIcon: { fontSize: 40, marginBottom: 12 },
  relNumero: { fontSize: 56, fontWeight: 800, color: '#1d1d1f', lineHeight: 1, marginBottom: 8 },
  relLabel: { color: '#6e6e73', fontSize: 14, fontWeight: 600 },
  vendedorCard: { background: '#f5f5f7', borderRadius: 20, padding: '18px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  vendedorPos: { width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 14, flexShrink: 0 },
  vendedorStats: { display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' },
  vendedorStat: { display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 64 },
  vendedorStatNum: { color: '#1d1d1f', fontWeight: 900, fontSize: 18 },
  vendedorStatLabel: { color: '#6e6e73', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.3 },
}
