export type ProdutoEstoque = { id: string; categoria: 'Capas' | 'Películas' | 'Outros'; marca: string; modelo: string; imagem_url: string | null; ativo: boolean }
export type VariacaoEstoque = { id: string; produto_id: string; nome: string; publico: string; quantidade: number; quantidade_comprar: number; status_pedido: string; imagem_url: string | null }
