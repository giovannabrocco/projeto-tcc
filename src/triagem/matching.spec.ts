import {
  calcularMatching, CelulaMatch, haversine, MembroMatch, pontuarDisponibilidade, pontuarDistancia, pontuarIdade,
} from './matching';

const hoje = new Date('2026-10-26T12:00:00Z');
const celula = (over: Partial<CelulaMatch> = {}): CelulaMatch => ({
  idCelula: 1, ativa: true, capacidadeMaxima: 20, capacidadeAtual: 10, perfilGrupo: 'JOVENS', faixaEtaria: '18-28',
  diaSemana: 'QUA', horario: '20:00', latitude: -23.5893, longitude: -46.6346, ...over,
});
const membro = (over: Partial<MembroMatch> = {}): MembroMatch => ({
  dataNascimento: '2002-05-10', genero: 'F', estadoCivil: 'SOLTEIRO', perfilInteresse: 'JOVENS',
  latitude: -23.5893, longitude: -46.6346,
  disponibilidades: [{ diaSemana: 'QUA', horarioInicio: '19:00', horarioFim: '22:00' }], ...over,
});

describe('haversine', () => {
  it('~6,5 km entre Vila Mariana e Pinheiros', () => {
    const km = haversine(-23.5893, -46.6346, -23.5662, -46.6918);
    expect(km).toBeGreaterThan(6);
    expect(km).toBeLessThan(7);
  });
  it('zero para o mesmo ponto', () => expect(haversine(-21.17, -47.81, -21.17, -47.81)).toBe(0));
});

describe('pontuações individuais', () => {
  it('distância', () => {
    expect(pontuarDistancia(0.5)).toBe(1);
    expect(pontuarDistancia(12)).toBe(0);
    expect(pontuarDistancia(6.5)).toBeCloseTo(0.5, 1);
  });
  it('idade', () => {
    expect(pontuarIdade(24, '18-28')).toBe(1);
    expect(pontuarIdade(30, '18-28')).toBeCloseTo(0.7);
    expect(pontuarIdade(60, '18-28')).toBe(0);
  });
  it('disponibilidade', () => {
    const d = [{ diaSemana: 'QUA', horarioInicio: '19:00', horarioFim: '22:00' }];
    expect(pontuarDisponibilidade(d, 'QUA', '20:00')).toBe(1);
    expect(pontuarDisponibilidade(d, 'QUA', '23:00')).toBe(0.5);
    expect(pontuarDisponibilidade(d, 'SEX', '20:00')).toBe(0);
    expect(pontuarDisponibilidade([], 'SEX', '20:00')).toBe(0.5);
  });
});

describe('calcularMatching', () => {
  it('célula ideal recebe escore 100', () => {
    expect(calcularMatching(membro(), [celula()], { hoje })[0].score).toBe(100);
  });
  it('ordena por escore e limita a 3 sugestões', () => {
    const res = calcularMatching(membro(), [
      celula({ idCelula: 1, latitude: -23.5025, longitude: -46.6251 }),
      celula({ idCelula: 2 }),
      celula({ idCelula: 3, diaSemana: 'SEX' }),
      celula({ idCelula: 4, faixaEtaria: '40-60' }),
    ], { hoje });
    expect(res).toHaveLength(3);
    expect(res[0].idCelula).toBe(2);
    expect(res[0].score).toBeGreaterThanOrEqual(res[1].score);
  });
  it('nunca sugere célula lotada (RC06) ou inativa', () => {
    expect(calcularMatching(membro(), [celula({ capacidadeAtual: 20 }), celula({ idCelula: 2, ativa: false })], { hoje })).toEqual([]);
  });
  it('exclui perfil incompatível (gênero)', () => {
    expect(calcularMatching(membro({ genero: 'M' }), [celula({ perfilGrupo: 'MULHERES', faixaEtaria: '18-60' })], { hoje })).toEqual([]);
  });
  it('empate: prefere mais vagas', () => {
    const res = calcularMatching(membro(), [celula({ idCelula: 1, capacidadeAtual: 18 }), celula({ idCelula: 2, capacidadeAtual: 5 })], { hoje });
    expect(res[0].score).toBe(res[1].score);
    expect(res[0].idCelula).toBe(2);
  });
  it('sem células disponíveis retorna lista vazia', () => expect(calcularMatching(membro(), [], { hoje })).toEqual([]));
  it('membro sem coordenadas: distância pontua 0, mas a célula ainda é sugerida', () => {
    const [r] = calcularMatching(membro({ latitude: null, longitude: null }), [celula()], { hoje });
    expect(r.criterios.distancia.pontuacao).toBe(0);
    expect(r.criterios.distancia.km).toBeNull();
    expect(r.score).toBe(60);
  });
  it('responde bem abaixo de 3 s (RC04) com 500 células', () => {
    const cels = Array.from({ length: 500 }, (_, i) => celula({ idCelula: i + 1, latitude: -23.5 - i * 0.001 }));
    const t = Date.now();
    calcularMatching(membro(), cels, { hoje });
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('exemplo do TCC (Quadro 25)', () => {
  const jovens = celula({ idCelula: 1, faixaEtaria: '18-30', latitude: -23.566817, longitude: -46.6346 });
  const casais = celula({
    idCelula: 2, perfilGrupo: 'CASAIS', faixaEtaria: '25-45', diaSemana: 'SEX', latitude: -23.578508, longitude: -46.6346,
  });
  const res = calcularMatching(membro(), [casais, jovens], { hoje });

  it('a célula de jovens a 2,5 km vence a de casais a 1,2 km', () => {
    expect(res.map((r) => r.idCelula)).toEqual([1, 2]);
  });
  it('escores de 95 e 63 com a pontuação de cada critério', () => {
    expect(res[0].score).toBe(95);
    expect(res[1].score).toBe(63);
    expect(res[0].criterios.distancia.pontuacao).toBeCloseTo(0.864, 3);
    expect(res[1].criterios.distancia.pontuacao).toBeCloseTo(0.982, 3);
    expect(res[1].criterios.idade.pontuacao).toBeCloseTo(0.85, 2);
    expect(res[1].criterios.disponibilidade.pontuacao).toBe(0);
    expect(res[1].criterios.perfil.pontuacao).toBe(0.15);
  });
});
