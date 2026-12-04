// Copiado do sistema de estoque (marcos-magazine) para manter a mesma ordem e agrupamento
import type { ProdutoEstoque as Produto, VariacaoEstoque as Variacao } from './pedidosTipos'
export function normalizar(valor: string) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Ordem de exibição definida pela lista enviada pela loja. Para modelos novos
// ainda não mapeados, o comparador natural funciona como alternativa.
export const ORDEM_MARCAS_PELICULAS = ["Apple", "Samsung", "Xiaomi", "Realme", "Poco", "Motorola"];

export const ORDEM_MODELOS_PELICULAS: Record<string, string> = {
  Apple: `7/8 branco|7/8 preto|7/8 plus branco|7/8 plus preto|xs|xs max/11pm|xr/11|12mini|12/12pro|12pro max|13mini|13/13pro/14|13 pro max|14 pro|14 pro max|15/15 pro|15 pro max|16|16 pro|16 pro max|17/17 pro|17 pm`,
  Samsung: `a01core|a01|a02/a02s|a03/a03s|a04/a04s/a04e|a05|a05s|a06/a07|a06s|a10/a10s|a11|a12|a13|a14|a15|a16/a17|a20/30/50|a20s|a21s|a22 4g|a23|a24|a25|a26|a31|a32 4g/m22|a33|a34|a35|a36|a37|a51|a52|a53|a54|a55|a56|a70|a71|a72|a73|s20|s20fe|s21|s21 fe|s21 plus|s21 ultra|s22|s22 plus|s22ultra|s23|s23fe|s23 plus|s23 ultra|s24|s24 plus|s24 ultra|s24 fe|s25|s25 plus|s25 ultra|s26|s26 plus|s26 ultra`,
  Xiaomi: `a1|a2|a3|note 7|mi 8 pro|redmi 8a|note 8|note 8t|note 8pro|mi 8 lite|redmi 9|9a/9c|note 9t|note 9|note 9s/pro|9 lite|10a|10c/12c|redmi 10|note 10|note 11|note 11 pro|redmi 12|note 12|note 12s|note 12 pro|redmi 13|redmi 13c|note 13|note 13 pro|14c|note 14|redmi 14|note 14 pro|rm 15|rm 15c|note 15|note 15 pro`,
  Realme: `realme c51|realme c55|realme note 60/60x|realme c63/53|realme c65/c67/c75|realme c71|realme c85`,
  Poco: `m3|m3 pro|x3/x3pro|c3|m4|m4 pro 4g|m4 pro 5g|x4 pro|x4 gt|f3|f4 gt|f5|m5|m5 pro|x5|x5 pro|m6 pro|x6/x6 pro|x7|x7 pro|pc f5 pro|x8 pro|x8 pro max`,
  Motorola: `g05/g15|g5s plus|g5s|g6|g06|g6 plus|g7|g7 play|g7 power|g8|g8play|g8plus|g8power|g8 power lite|g9/g9 play|g9plus|g9power|g10/20/30|g10play|g10power|g13/g23/g53|g14|g15|g22/e32|g23|g24/g04|g31/41|g32|g34|g35|g42|g50|g51|g52/g82|g53|g54|g55|g56|g60|g60s|g62|g71|g71s|g72|g73|g75|g84|g86|g100|e5 play|e5plus|e6play|e6s|e6i|e6plus|e7/e7 power|e7 plus|e13|e20|e22|e32|e40|edge 30|edge 60`,
};

export function chaveModeloPeliculas(nome: string): string {
  return normalizar(nome)
    .replace(/\b(iphone|galaxy|samsung|motorola|moto|xiaomi|realme|poco)\b/g, "")
    .replace(/pro\s+max/g, "pm")
    .replace(/[^a-z0-9]/g, "");
}

export function marcaDaPelicula(produto: Produto): string {
  const marca = normalizar(produto.marca);
  if (marca.includes("apple") || marca.includes("iphone")) return "Apple";
  if (marca.includes("samsung")) return "Samsung";
  if (marca.includes("realme")) return "Realme";
  if (marca.includes("motorola") || marca === "moto") return "Motorola";
  if (marca.includes("poco")) return "Poco";
  if (normalizar(produto.modelo).startsWith("poco ")) return "Poco";
  if (marca.includes("xiaomi") || marca.includes("redmi")) return "Xiaomi";
  return produto.marca.trim() || "Outros";
}

export function tipoDaPelicula(nome: string): string {
  const limpo = normalizar(nome).replace(/\s+/g, " ");
  // Agrupa descrições equivalentes sem alterar nem excluir os cadastros do Supabase.
  if (/^3\s*d/.test(limpo)) {
    if (limpo.includes("priv")) return "3D Privativa";
    if (limpo.includes("fosca")) return "3D Fosca";
    return "3D";
  }
  if (/^9\s*d/.test(limpo)) {
    if (limpo.includes("priv") && limpo.includes("fosc")) return "9D Fosca Privativa";
    if (limpo.includes("priv")) return "9D Privativa";
    if (limpo.includes("fosc")) return "9D Fosca";
    return "9D";
  }
  if (limpo.includes("traseira")) return "Película Traseira";
  return nome.trim() || "Sem tipo";
}

export function compararMarcasPeliculas(a: string, b: string): number {
  const ia = ORDEM_MARCAS_PELICULAS.indexOf(a);
  const ib = ORDEM_MARCAS_PELICULAS.indexOf(b);
  if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

export function indiceLancamentoPeliculas(marca: string, modelo: string): number {
  const chave = chaveModeloPeliculas(modelo);
  const catalogo = (ORDEM_MODELOS_PELICULAS[marca] || "").split("|");
  for (let i = 0; i < catalogo.length; i++) {
    const entrada = catalogo[i];
    // Também encontra iPhone 11 em XR/11 e iPhone 13 Pro em 13/13 Pro/14.
    if (chaveModeloPeliculas(entrada) === chave ||
        entrada.split("/").some(parte => chaveModeloPeliculas(parte) === chave)) return i;
  }
  // Modelos novos ficam após os da sequência cadastrada e usam ordem natural.
  return 9999;
}

export function ordemIPhonePelicula(modelo: string): number {
  const primeiro = chaveModeloPeliculas(modelo.split("/")[0]);
  if (primeiro.startsWith("se")) return 10.7;
  if (primeiro === "x") return 10;
  if (primeiro === "xr") return 10.1;
  if (primeiro === "xs") return 10.2;
  if (primeiro === "xsmax") return 10.3;
  const match = primeiro.match(/^(\d+)(.*)$/);
  if (!match) return 9999;
  const variacao = match[2];
  const ordem = variacao.includes("mini") ? 0 : variacao.startsWith("pm") ? 5 :
    variacao.startsWith("pro") ? 4 : variacao.startsWith("plus") ? 3 :
    variacao.startsWith("air") ? 2 : 1;
  return Number(match[1]) + ordem / 10;
}

export function compararLancamentoPeliculas(marca: string, a: string, b: string): number {
  if (marca === "Apple") {
    return ordemIPhonePelicula(a) - ordemIPhonePelicula(b) ||
      chaveModeloPeliculas(a).localeCompare(chaveModeloPeliculas(b), "pt-BR", { numeric: true });
  }
  const ia = indiceLancamentoPeliculas(marca, a);
  const ib = indiceLancamentoPeliculas(marca, b);
  if (ia !== ib) return ia - ib;
  return a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
}

export type LinhaPelicula = { chave: string; modelo: string; marca: string; quantidade: number; produto: Produto; semTipo?: boolean };

// Modelos sem variações continuam acessíveis para concluir o cadastro.
export function montarLinhasPeliculas(produtos: Produto[], variacoes: Variacao[], marcaFiltro: string, tipoFiltro: string): LinhaPelicula[] {
  const resultado = new Map<string, LinhaPelicula>();
  for (const produto of produtos) {
    if (!produto.ativo || produto.categoria !== "Películas") continue;
    const marca = marcaDaPelicula(produto);
    if (marcaFiltro !== "Todas" && marcaFiltro !== marca) continue;
    const itens = variacoes.filter(v => v.produto_id === produto.id);
    const correspondentes = itens.filter(v => tipoDaPelicula(v.nome) === tipoFiltro);
    if (itens.length && !correspondentes.length) continue;
    const chave = `${marca}:${chaveModeloPeliculas(produto.modelo)}`;
    const quantidade = correspondentes.reduce((total, v) => total + Number(v.quantidade || 0), 0);
    const existente = resultado.get(chave);
    if (existente) {
      existente.quantidade += quantidade;
      if (correspondentes.length && existente.semTipo) {
        existente.produto = produto;
        existente.semTipo = false;
      }
    } else {
      resultado.set(chave, { chave, marca, modelo: produto.modelo.trim(), quantidade, produto, semTipo: !itens.length });
    }
  }
  return [...resultado.values()].sort((a, b) => compararMarcasPeliculas(a.marca, b.marca) || compararLancamentoPeliculas(a.marca, a.modelo, b.modelo));
}
