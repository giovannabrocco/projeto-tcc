/** Planos do Conectus (TCC, seção 3.3 e Figura 13). `null` = ilimitado. São gravados em tb_plano na subida da API. */
export const PLANOS_PADRAO = [
  {
    id_plano: 'ESSENCIAL',
    nome: 'Essencial',
    descricao: 'Para igrejas de pequeno porte: até 150 membros, 10 células e 15 usuários.',
    valor: 49,
    limite_membros: 150,
    limite_celulas: 10,
    limite_usuarios: 15,
    historico_meses: 12,
  },
  {
    id_plano: 'INTERMEDIARIO',
    nome: 'Intermediário',
    descricao: 'Para igrejas em crescimento: até 600 membros, 40 células e 60 usuários.',
    valor: 119,
    limite_membros: 600,
    limite_celulas: 40,
    limite_usuarios: 60,
    historico_meses: 24,
  },
  {
    id_plano: 'PREMIUM',
    nome: 'Premium',
    descricao: 'Para grandes instituições: cadastros ilimitados e histórico completo.',
    valor: 229,
    limite_membros: null,
    limite_celulas: null,
    limite_usuarios: null,
    historico_meses: null,
  },
];

export type Recurso = 'membros' | 'celulas' | 'usuarios';
