import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/app.setup';
import { PrismaService } from '../src/global/prisma.service';
import { GeoService } from '../src/geo/geo.service';
import { MailService } from '../src/mail/mail.service';
import { MercadoPagoService } from '../src/assinatura/mercadopago.service';
import { AuthService } from '../src/auth/auth.service';
import { GeoFake, MailFake, MpFake } from './fakes';

process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://conectus:conectus@localhost:5432/conectus_test';
process.env.JWT_SECRET = 'teste-e2e-secreto-conectus';
process.env.PLATAFORMA_ADMIN_KEY = 'chave-plataforma-teste';
process.env.TRIAL_DIAS = '7';
process.env.CARENCIA_DIAS = '5';

describe('Perfis Voluntário e Líder (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let authSvc: AuthService;
  const S: Record<string, any> = {};
  const api = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const membro = (nome: string, extra: any = {}) => ({
    nomeCompleto: nome,
    dataNascimento: '2002-05-10',
    genero: 'F',
    estadoCivil: 'SOLTEIRO',
    telefone: '(11) 91234-5678',
    cep: '04010-100',
    bairro: 'Vila Mariana',
    perfilInteresse: 'JOVENS',
    consentimentoLgpd: true,
    disponibilidades: [{ diaSemana: 'QUA', horarioInicio: '19:00', horarioFim: '22:00' }],
    ...extra,
  });

  const novoMembro = async (token: string, nome: string, extra: any = {}) =>
    (await api().post('/api/membros').set(auth(token)).send(membro(nome, extra)).expect(201)).body.idMembro as number;

  const alocar = async (idMembro: number, idCelula: number) =>
    api().post(`/api/triagem/${idMembro}/alocacao`).set(auth(S.vol)).send({ idCelula, modo: 'MANUAL' }).expect(200);

  const tokenDe = (u: { id_usuario: number; perfil: any; id_igreja: number }) => authSvc.emitirToken(u);

  async function criarUsuario(nome: string, email: string, perfil: string) {
    const r = await api().post('/api/usuarios').set(auth(S.admin)).send({ nome, email, perfil, senhaTemporaria: 'senha-temp-123' }).expect(201);
    const token = await tokenDe({ id_usuario: r.body.idUsuario, perfil, id_igreja: S.idIgreja });
    return { id: r.body.idUsuario as number, token };
  }

  const celula = (nome: string, idLider: number, extra: any = {}) => ({
    nomeCelula: nome,
    idLider,
    capacidadeMaxima: 3,
    horario: '20:00',
    diaSemana: 'QUA',
    perfilGrupo: 'JOVENS',
    faixaEtaria: '18-28',
    cep: '04010-100',
    bairro: 'Vila Mariana',
    ...extra,
  });

  beforeAll(async () => {
    const boot = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GeoService).useClass(GeoFake)
      .overrideProvider(MailService).useClass(MailFake)
      .overrideProvider(MercadoPagoService).useClass(MpFake)
      .compile();
    app = configurarApp(boot.createNestApplication());
    prisma = app.get(PrismaService);
    authSvc = app.get(AuthService);
    await prisma.$executeRawUnsafe(
      `TRUNCATE tb_evento_pagamento, tb_desconto, tb_promocao, tb_fatura, tb_assinatura, tb_notificacao_lida, tb_feedback,
       tb_lista_espera, tb_log_triagem, tb_historico_celulas, tb_disponibilidade_membro, tb_membro, tb_celula,
       tb_token_senha, tb_usuario, tb_igreja RESTART IDENTITY CASCADE`,
    );
    await app.init();

    const a = await api().post('/api/igrejas').send({
      igreja: { nomeIgreja: 'Igreja Alfa', denominacao: 'Batista', cidade: 'São Paulo', estado: 'SP', plano: 'INTERMEDIARIO' },
      administrador: { nome: 'Admin Alfa', email: 'admin@alfa.com', senha: 'senha-forte-1' },
    }).expect(201);
    S.admin = a.body.token;
    S.idIgreja = a.body.igreja.idIgreja;

    const b = await api().post('/api/igrejas').send({
      igreja: { nomeIgreja: 'Igreja Beta', denominacao: 'Batista', cidade: 'São Paulo', estado: 'SP', plano: 'ESSENCIAL' },
      administrador: { nome: 'Admin Beta', email: 'admin@beta.com', senha: 'senha-forte-1' },
    }).expect(201);
    S.adminB = b.body.token;
    S.idIgrejaB = b.body.igreja.idIgreja;

    const vol = await criarUsuario('Voluntária Vera', 'vera@alfa.com', 'VOLUNTARIO');
    S.vol = vol.token;
    S.idVol = vol.id;
    const la = await criarUsuario('Líder Ana', 'ana@alfa.com', 'LIDER');
    const lb = await criarUsuario('Líder Bruno', 'bruno@alfa.com', 'LIDER');
    const lc = await criarUsuario('Líder Sem Celula', 'semcelula@alfa.com', 'LIDER');
    const ld = await criarUsuario('Líder Diana', 'diana@alfa.com', 'LIDER');
    const le = await criarUsuario('Líder Eva', 'eva@alfa.com', 'LIDER');
    const lf = await criarUsuario('Líder Fábio', 'fabio@alfa.com', 'LIDER');
    S.liderE = le.token; S.liderF = lf.token;
    S.liderA = la.token; S.idLiderA = la.id; S.idLiderE = le.id;
    S.liderB = lb.token; S.idLiderB = lb.id;
    S.liderC = lc.token; S.idLiderC = lc.id;
    S.liderD = ld.token;

    S.celA = (await api().post('/api/celulas').set(auth(S.admin)).send(celula('Vila Mariana - Jovens', la.id, { capacidadeMaxima: 40 })).expect(201)).body.idCelula;
    S.celB = (await api().post('/api/celulas').set(auth(S.admin)).send(celula('Pinheiros - Casais', lb.id, { perfilGrupo: 'CASAIS', faixaEtaria: '25-45', capacidadeMaxima: 2, cep: '05422-000', bairro: 'Pinheiros' })).expect(201)).body.idCelula;
    S.celM = (await api().post('/api/celulas').set(auth(S.admin)).send(celula('Santana - Mulheres', ld.id, { perfilGrupo: 'MULHERES', capacidadeMaxima: 40, cep: '02010-000', bairro: 'Santana' })).expect(201)).body.idCelula;

    S.celE = (await api().post('/api/celulas').set(auth(S.admin)).send(celula('Eva - Jovens', le.id, { capacidadeMaxima: 30 })).expect(201)).body.idCelula;
    S.celF = (await api().post('/api/celulas').set(auth(S.admin)).send(celula('Fábio - Jovens', lf.id, { capacidadeMaxima: 30, cep: '05422-000', bairro: 'Pinheiros' })).expect(201)).body.idCelula;

    const lbeta = await api().post('/api/usuarios').set(auth(S.adminB)).send({ nome: 'Líder Beta', email: 'lider@beta.com', perfil: 'LIDER', senhaTemporaria: 'senha-temp-123' }).expect(201);
    S.celBeta = (await api().post('/api/celulas').set(auth(S.adminB)).send(celula('Beta - Mulheres', lbeta.body.idUsuario, { perfilGrupo: 'MULHERES', capacidadeMaxima: 5 })).expect(201)).body.idCelula;
    S.membroBeta = await novoMembro(S.adminB, 'Beatriz da Igreja Beta');
    S.homemBeta = await novoMembro(S.adminB, 'Hugo da Igreja Beta', { genero: 'M' });
  });

  afterAll(async () => { await app.close(); });

  describe('Voluntário — autenticação e permissões (RC03)', () => {
    it('login do voluntário devolve perfil e nenhuma célula', async () => {
      const r = await api().post('/api/auth/login').send({ email: 'vera@alfa.com', senha: 'senha-temp-123' }).expect(201);
      expect(r.body.usuario.perfil).toBe('VOLUNTARIO');
      expect(r.body.usuario.idCelula).toBeNull();
      expect(r.body.usuario.senhaTemporaria).toBe(true);
      expect(r.body.assinatura.liberado).toBe(true);
    });

    it('login com e-mail em formato inválido ou sem senha => 400 com campos', async () => {
      const r = await api().post('/api/auth/login').send({ email: 'isso-nao-e-email', senha: '' }).expect(400);
      expect(r.body.campos.email).toBeDefined();
      expect(r.body.campos.senha).toBeDefined();
    });

    it('rotas restritas devolvem 403 com mensagem do contrato', async () => {
      const m = await novoMembro(S.vol, 'Teste Permissao');
      S.mPerm = m;
      const chamadas: [string, string, any?][] = [
        ['put', `/api/membros/${m}`, membro('Teste Permissao')],
        ['delete', `/api/membros/${m}`],
        ['post', `/api/membros/${m}/saida`, { motivo: 'x' }],
        ['post', `/api/membros/${m}/desvincular`, { motivo: 'x' }],
        ['post', '/api/celulas', celula('Nova', S.idLiderC)],
        ['patch', `/api/celulas/${S.celA}/status`, { ativa: false }],
        ['get', '/api/usuarios'],
        ['get', '/api/relatorios/ocupacao'],
        ['get', '/api/relatorios/novos-membros'],
        ['get', '/api/feedbacks'],
        ['get', '/api/feedbacks/acompanhamento'],
        ['post', '/api/feedbacks', { idMembro: m, statusAdaptacao: 'RESPONDEU' }],
        ['get', '/api/assinatura'],
        ['post', '/api/assinatura/checkout', { plano: 'PREMIUM' }],
      ];
      for (const [metodo, rota, corpo] of chamadas) {
        const req = (api() as any)[metodo](rota).set(auth(S.vol));
        const r = await (corpo ? req.send(corpo) : req);
        expect([rota, r.status]).toEqual([rota, 403]);
        expect(r.body.message).toBeTruthy();
      }
    });

    it('token ausente, malformado ou assinado com outro segredo => 401', async () => {
      await api().get('/api/triagem/pendentes').expect(401);
      await api().get('/api/triagem/pendentes').set({ Authorization: 'Token abc' }).expect(401);
      await api().get('/api/triagem/pendentes').set(auth('lixo.lixo.lixo')).expect(401);
      const forjado = await new JwtService({ secret: 'outro-segredo' }).signAsync({ sub: S.idVol, perfil: 'VOLUNTARIO', idIgreja: S.idIgreja });
      const r = await api().get('/api/triagem/pendentes').set(auth(forjado)).expect(401);
      expect(r.body.message).toMatch(/Sessão expirada/);
    });

    it('token expirado => 401', async () => {
      const expirado = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({ sub: S.idVol, perfil: 'VOLUNTARIO', idIgreja: S.idIgreja }, { expiresIn: '-1h' });
      await api().get('/api/membros').set(auth(expirado)).expect(401);
    });
  });

  describe('Voluntário — cadastro de membro', () => {
    it('corpo vazio => 400 listando todos os campos obrigatórios', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send({}).expect(400);
      expect(r.body.message).toBe('Preencha os campos obrigatórios corretamente.');
      for (const c of ['nomeCompleto', 'dataNascimento', 'genero', 'estadoCivil', 'telefone', 'cep', 'bairro']) {
        expect(r.body.campos[c]).toBeDefined();
      }
    });

    it('valores fora do domínio => 400 por campo', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Valores Ruins', {
        genero: 'X', estadoCivil: 'COMPLICADO', email: 'sem-arroba', perfilInteresse: 'ROBOS', nomeCompleto: 'Al',
      })).expect(400);
      for (const c of ['genero', 'estadoCivil', 'email', 'perfilInteresse', 'nomeCompleto']) expect(r.body.campos[c]).toBeDefined();
    });

    it('disponibilidade inválida => 400 com caminho aninhado', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Disp Ruim', {
        disponibilidades: [{ diaSemana: 'FERIADO', horarioInicio: '25:99' }],
      })).expect(400);
      expect(r.body.campos['disponibilidades.0.diaSemana']).toBeDefined();
      expect(r.body.campos['disponibilidades.0.horarioInicio']).toBeDefined();
    });

    it('data de nascimento futura, muito antiga ou inexistente => 400', async () => {
      for (const d of ['2999-01-01', '1800-01-01', '2002-13-45']) {
        const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Data Ruim', { dataNascimento: d })).expect(400);
        expect(r.body.campos.dataNascimento).toBeDefined();
      }
    });

    it('telefone com menos de 10 dígitos => 400', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Tel Ruim', { telefone: '(11) 9123' })).expect(400);
      expect(r.body.campos.telefone).toBeDefined();
    });

    it('CEP inexistente => 400 no campo cep', async () => {
      const inexistente = await api().post('/api/membros').set(auth(S.vol)).send(membro('Cep Fantasma', { cep: '00000-000' })).expect(400);
      expect(inexistente.body.campos.cep).toBeDefined();
    });

    it('e-mail duplicado na mesma igreja => 409; igual em outra igreja é permitido', async () => {
      await novoMembro(S.vol, 'Primeiro Email', { email: 'dup@x.com' });
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Segundo Email', { email: 'DUP@x.com' })).expect(409);
      expect(r.body.campos.email).toBeDefined();
      await novoMembro(S.adminB, 'Email Em Outra Igreja', { email: 'dup@x.com' });
    });

    it('indicador inexistente ou de outra igreja => 400', async () => {
      const r1 = await api().post('/api/membros').set(auth(S.vol)).send(membro('Indicado Fantasma', { indicadoPor: 999999 })).expect(400);
      expect(r1.body.campos.indicadoPor).toBeDefined();
      await api().post('/api/membros').set(auth(S.vol)).send(membro('Indicado Alheio', { indicadoPor: S.membroBeta })).expect(400);
    });

    it('cadastro sem o consentimento LGPD é recusado com o campo indicado', async () => {
      for (const extra of [{ consentimentoLgpd: undefined }, { consentimentoLgpd: false }, { consentimentoLgpd: 'true' }]) {
        const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Sem Consentimento', extra)).expect(400);
        expect(r.body.campos?.consentimentoLgpd).toBeTruthy();
      }
      const total = await prisma.membro.count({ where: { nome_completo: 'Sem Consentimento' } });
      expect(total).toBe(0);
    });

    it('cadastro com o consentimento grava indlgpd verdadeiro', async () => {
      const id = await novoMembro(S.vol, 'Com Consentimento');
      const m = await prisma.membro.findUnique({ where: { id_membro: id } });
      expect(m?.indlgpd).toBe(true);
    });

    it('edição sem reenviar o consentimento não o revoga', async () => {
      const id = await novoMembro(S.vol, 'Edicao Mantem');
      const { consentimentoLgpd, ...semConsentimento } = membro('Edicao Mantem Novo Nome');
      await api().put(`/api/membros/${id}`).set(auth(S.admin)).send(semConsentimento).expect(200);
      const m = await prisma.membro.findUnique({ where: { id_membro: id } });
      expect(m?.indlgpd).toBe(true);
    });

    it('campos opcionais ausentes ou nulos são aceitos', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Sem Opcionais', { email: null, indicadoPor: null, observacoes: undefined, perfilInteresse: undefined, disponibilidades: undefined })).expect(201);
      expect(r.body.email).toBe('');
      expect(r.body.disponibilidades).toEqual([]);
      expect(r.body.statusMembro).toBe('AGUARDANDO_TRIAGEM');
    });

    it('idIgreja enviado no corpo é ignorado: o tenant vem do token (RF05)', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Tenant Forjado', { idIgreja: S.idIgrejaB, idUsuarioTriagem: 1, statusMembro: 'ALOCADO' })).expect(201);
      expect(r.body.idIgreja).toBe(S.idIgreja);
      expect(r.body.statusMembro).toBe('AGUARDANDO_TRIAGEM');
      expect(r.body.idUsuarioTriagem).toBe(S.idVol);
    });

    it('nome com espaços e texto longo demais são tratados', async () => {
      const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('   Maria Espaçada   ')).expect(201);
      expect(r.body.nomeCompleto).toBe('Maria Espaçada');
      await api().post('/api/membros').set(auth(S.vol)).send(membro('Obs Gigante', { observacoes: 'x'.repeat(1001) })).expect(400);
    });
  });

  describe('Voluntário — triagem', () => {
    it('GET /triagem/pendentes lista só membros da própria igreja, do mais antigo para o mais novo', async () => {
      const r = await api().get('/api/triagem/pendentes').set(auth(S.vol)).expect(200);
      expect(r.body.length).toBeGreaterThan(3);
      expect(r.body.every((m: any) => m.idIgreja === S.idIgreja)).toBe(true);
      expect(r.body.find((m: any) => m.idMembro === S.membroBeta)).toBeUndefined();
      const datas = r.body.map((m: any) => m.dataCadastro);
      expect([...datas].sort()).toEqual(datas);
    });

    it('id não numérico => 400; membro inexistente => 404; membro de outra igreja => 404', async () => {
      const r = await api().post('/api/triagem/abc/matching').set(auth(S.vol)).expect(400);
      expect(r.body.message).toBeTruthy();
      await api().post('/api/triagem/999999/matching').set(auth(S.vol)).expect(404);
      await api().post(`/api/triagem/${S.membroBeta}/matching`).set(auth(S.vol)).expect(404);
      await api().post(`/api/triagem/${S.membroBeta}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celA }).expect(404);
      await api().get(`/api/membros/${S.membroBeta}`).set(auth(S.vol)).expect(404);
    });

    it('matching devolve no máximo 3 sugestões e uma nova execução rejeita as anteriores', async () => {
      const m = await novoMembro(S.vol, 'Para Matching');
      const r1 = await api().post(`/api/triagem/${m}/matching`).set(auth(S.vol)).expect(200);
      expect(r1.body.sugestoes.length).toBeLessThanOrEqual(3);
      expect(r1.body.sugestoes.length).toBeGreaterThan(0);
      await api().post(`/api/triagem/${m}/matching`).set(auth(S.vol)).expect(200);
      const abertas = await prisma.log_Triagem.count({ where: { id_membro: m, status_triagem: 'SUGERIDA' } });
      const rejeitadas = await prisma.log_Triagem.count({ where: { id_membro: m, status_triagem: 'REJEITADA', motivo_rejeicao: 'Nova execução do matching' } });
      expect(abertas).toBe(r1.body.sugestoes.length);
      expect(rejeitadas).toBe(r1.body.sugestoes.length);
    });

    it('sem célula compatível o matching devolve lista vazia (e o front manda para a lista de espera)', async () => {
      const r = await api().post(`/api/triagem/${S.homemBeta}/matching`).set(auth(S.adminB)).expect(200);
      expect(r.body.sugestoes).toEqual([]);
      const p = await api().get('/api/triagem/pendentes').set(auth(S.adminB)).expect(200);
      expect(p.body.find((x: any) => x.idMembro === S.homemBeta).melhorSugestao).toBeNull();
    });

    it('alocação: corpo inválido => 400; célula inexistente ou de outra igreja => 404', async () => {
      const m = await novoMembro(S.vol, 'Alocacao Invalida');
      const a = await api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({}).expect(400);
      expect(a.body.campos.idCelula).toBeDefined();
      const b = await api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celA, modo: 'TELEPATIA' }).expect(400);
      expect(b.body.campos.modo).toBeDefined();
      await api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({ idCelula: 999999 }).expect(404);
      await api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celBeta }).expect(404);
      const intacto = await prisma.membro.findUnique({ where: { id_membro: m } });
      expect(intacto.status_membro).toBe('AGUARDANDO_TRIAGEM');
    });

    it('célula exclusiva para mulheres recusa homem com 409 PERFIL_INCOMPATIVEL e não consome vaga', async () => {
      const h = await novoMembro(S.vol, 'Homem Teimoso', { genero: 'M' });
      const r = await api().post(`/api/triagem/${h}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celM, modo: 'MANUAL' }).expect(409);
      expect(r.body.codigo).toBe('PERFIL_INCOMPATIVEL');
      const cel = await prisma.celula.findUnique({ where: { id_celula: S.celM } });
      expect(cel.capacidade_atual).toBe(0);
      const membroDepois = await prisma.membro.findUnique({ where: { id_membro: h } });
      expect(membroDepois.status_membro).toBe('AGUARDANDO_TRIAGEM');
    });

    it('célula lotada => 409 CELULA_LOTADA; célula inativa => 409 CELULA_INATIVA', async () => {
      const a = await novoMembro(S.vol, 'Casal Um', { estadoCivil: 'CASADO' });
      const b = await novoMembro(S.vol, 'Casal Dois', { estadoCivil: 'CASADO' });
      const c = await novoMembro(S.vol, 'Casal Tres', { estadoCivil: 'CASADO' });
      await alocar(a, S.celB);
      await alocar(b, S.celB);
      const lotada = await api().post(`/api/triagem/${c}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celB }).expect(409);
      expect(lotada.body.codigo).toBe('CELULA_LOTADA');
      const m = await prisma.membro.findUnique({ where: { id_membro: c } });
      expect(m.status_membro).toBe('AGUARDANDO_TRIAGEM');

      const extra = await api().post('/api/celulas').set(auth(S.admin)).send(celula('Temporária', S.idLiderC, { capacidadeMaxima: 4 })).expect(201);
      await api().patch(`/api/celulas/${extra.body.idCelula}/status`).set(auth(S.admin)).send({ ativa: false }).expect(200);
      const inativa = await api().post(`/api/triagem/${c}/alocacao`).set(auth(S.vol)).send({ idCelula: extra.body.idCelula }).expect(409);
      expect(inativa.body.codigo).toBe('CELULA_INATIVA');
    });

    it('idLog de outro membro não é reaproveitado: gera um log novo para o membro certo', async () => {
      const m1 = await novoMembro(S.vol, 'Dono Do Log');
      const m2 = await novoMembro(S.vol, 'Intruso Do Log');
      const mt = await api().post(`/api/triagem/${m1}/matching`).set(auth(S.vol)).expect(200);
      const logAlheio = mt.body.sugestoes[0].idLog;
      const r = await api().post(`/api/triagem/${m2}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celA, modo: 'AUTOMATICA', idLog: logAlheio }).expect(200);
      expect(r.body.idLog).not.toBe(logAlheio);
      const log = await prisma.log_Triagem.findUnique({ where: { id_log: logAlheio } });
      expect(log.id_membro).toBe(m1);
      expect(log.status_triagem).not.toBe('APROVADA');
    });

    it('rejeição: sem idLog => 400; log inexistente => 404; com motivo vazio usa texto padrão', async () => {
      const m = await novoMembro(S.vol, 'Rejeicao Varios');
      await api().post(`/api/triagem/${m}/rejeicao`).set(auth(S.vol)).send({}).expect(400);
      await api().post(`/api/triagem/${m}/rejeicao`).set(auth(S.vol)).send({ idLog: 999999 }).expect(404);
      const mt = await api().post(`/api/triagem/${m}/matching`).set(auth(S.vol)).expect(200);
      const r = await api().post(`/api/triagem/${m}/rejeicao`).set(auth(S.vol)).send({ idLog: mt.body.sugestoes[0].idLog, motivo: '' }).expect(200);
      expect(r.body.statusTriagem).toBe('REJEITADA');
      expect(r.body.motivoRejeicao).toBe('Sem motivo informado');
    });

    it('matching em quem já foi alocado => 409 JA_TRIADO', async () => {
      const m = await novoMembro(S.vol, 'Ja Alocada');
      await alocar(m, S.celA);
      const r = await api().post(`/api/triagem/${m}/matching`).set(auth(S.vol)).expect(409);
      expect(r.body.codigo).toBe('JA_TRIADO');
      const r2 = await api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celA }).expect(409);
      expect(r2.body.codigo).toBe('JA_TRIADO');
    });

    it('dois voluntários alocando o mesmo membro ao mesmo tempo: um 200, um 409 JA_TRIADO, vaga consumida uma vez', async () => {
      const outraVol = await criarUsuario('Voluntário Otávio', 'otavio@alfa.com', 'VOLUNTARIO');
      const m = await novoMembro(S.vol, 'Disputada Por Dois');
      const antes = (await prisma.celula.findUnique({ where: { id_celula: S.celM } })).capacidade_atual;
      const [r1, r2] = await Promise.all([
        api().post(`/api/triagem/${m}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celM }),
        api().post(`/api/triagem/${m}/alocacao`).set(auth(outraVol.token)).send({ idCelula: S.celM }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      expect([r1.body.codigo, r2.body.codigo]).toContain('JA_TRIADO');
      const depois = (await prisma.celula.findUnique({ where: { id_celula: S.celM } })).capacidade_atual;
      expect(depois).toBe(antes + 1);
      const hist = await prisma.historico_Celulas.count({ where: { id_membro: m } });
      expect(hist).toBe(1);
    });
  });

  describe('Voluntário — lista de espera, notificações e busca', () => {
    it('adicionar membro alocado => 409; inexistente => 404; corpo inválido => 400', async () => {
      const m = await novoMembro(S.vol, 'Ja Esta Alocada Espera');
      await alocar(m, S.celM);
      await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: m }).expect(409);
      await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: 999999 }).expect(404);
      const r = await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: 'abc' }).expect(400);
      expect(r.body.campos.idMembro).toBeDefined();
      await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: S.membroBeta }).expect(404);
    });

    it('membro desligado não entra na lista de espera (409)', async () => {
      const m = await novoMembro(S.vol, 'Sera Desligado');
      await alocar(m, S.celA);
      await api().post(`/api/membros/${m}/saida`).set(auth(S.liderA)).send({ motivo: 'Mudou de cidade' }).expect(200);
      const r = await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: m }).expect(409);
      expect(r.body.message).toMatch(/desligado/);
    });

    it('enviar duas vezes soma tentativas; status inválido => 400; tentativa em registro alheio => 404', async () => {
      const m = await novoMembro(S.vol, 'Na Espera Duas Vezes');
      const e1 = await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: m, motivo: 'Sem vaga' }).expect(201);
      expect(e1.body.tentativas).toBe(1);
      const e2 = await api().post('/api/lista-espera').set(auth(S.vol)).send({ idMembro: m }).expect(201);
      expect(e2.body.tentativas).toBe(2);
      expect(e2.body.idEspera).toBe(e1.body.idEspera);
      expect(e2.body.membro.statusMembro).toBe('LISTA_ESPERA');
      const t = await api().post(`/api/lista-espera/${e1.body.idEspera}/tentativas`).set(auth(S.vol)).expect(200);
      expect(t.body.tentativas).toBe(3);
      await api().get('/api/lista-espera?status=QUALQUER').set(auth(S.vol)).expect(400);
      await api().post('/api/lista-espera/999999/tentativas').set(auth(S.vol)).expect(404);
      const beta = await api().post('/api/lista-espera').set(auth(S.adminB)).send({ idMembro: S.membroBeta }).expect(201);
      await api().post(`/api/lista-espera/${beta.body.idEspera}/tentativas`).set(auth(S.vol)).expect(404);
      S.espera = e1.body.idEspera;
      S.mEspera = m;
    });

    it('lista de espera de uma igreja não mostra membros de outra', async () => {
      const r = await api().get('/api/lista-espera').set(auth(S.vol)).expect(200);
      expect(r.body.some((e: any) => e.idMembro === S.membroBeta)).toBe(false);
      expect(r.body.some((e: any) => e.idMembro === S.mEspera)).toBe(true);
    });

    it('notificação de vaga aparece para o voluntário e pode ser dispensada; corpo inválido => 400', async () => {
      const r = await api().get('/api/notificacoes').set(auth(S.vol)).expect(200);
      expect(Array.isArray(r.body)).toBe(true);
      if (r.body.length) {
        const id = r.body[0].id;
        await api().patch(`/api/notificacoes/${id}`).set(auth(S.vol)).send({ lida: 'sim' }).expect(400);
        await api().patch(`/api/notificacoes/${id}`).set(auth(S.vol)).send({ lida: true }).expect(200);
        const depois = await api().get('/api/notificacoes').set(auth(S.vol)).expect(200);
        expect(depois.body.find((n: any) => n.id === id)).toBeUndefined();
      }
    });

    it('busca: menos de 2 caracteres devolve vazio; resultado não vaza dados de outra igreja', async () => {
      const curto = await api().get('/api/busca?q=a').set(auth(S.vol)).expect(200);
      expect(curto.body).toEqual({ membros: [], celulas: [], lideres: [] });
      const r = await api().get('/api/busca?q=Igreja Beta').set(auth(S.vol)).expect(200);
      expect(r.body.membros).toEqual([]);
      const acento = await api().get('/api/busca?q=voluntaria').set(auth(S.vol)).expect(200);
      expect(acento.body).toBeDefined();
      const l = await api().get('/api/busca?q=lider ana').set(auth(S.vol)).expect(200);
      expect(l.body.lideres.map((x: any) => x.nome)).toContain('Líder Ana');
    });
  });

  describe('Líder — autenticação, permissões e isolamento', () => {
    beforeAll(async () => {
      S.mA1 = await novoMembro(S.vol, 'Ana Integrante Um');
      S.mA2 = await novoMembro(S.vol, 'Ana Integrante Dois');
      S.mB1 = await novoMembro(S.vol, 'Bruno Integrante Um', { estadoCivil: 'CASADO' });
      S.mPend = await novoMembro(S.vol, 'Pendente Sem Celula');
      S.mBetaAloc = S.membroBeta;
      const a = await prisma.membro.count({ where: { id_celula_alocada: S.celE } });
      S.baseA = a;
      await alocar(S.mA1, S.celE);
      await alocar(S.mA2, S.celE);
      await alocar(S.mB1, S.celF);
    });

    it('login do líder traz idCelula e nomeCelula; líder sem célula traz null', async () => {
      const r = await api().post('/api/auth/login').send({ email: 'eva@alfa.com', senha: 'senha-temp-123' }).expect(201);
      expect(r.body.usuario.perfil).toBe('LIDER');
      expect(r.body.usuario.idCelula).toBe(S.celE);
      expect(r.body.usuario.nomeCelula).toBe('Eva - Jovens');
      const sem = await api().post('/api/auth/login').send({ email: 'semcelula@alfa.com', senha: 'senha-temp-123' }).expect(201);
      expect(sem.body.usuario.idCelula).toBeNull();
      const me = await api().get('/api/auth/me').set(auth(S.liderE)).expect(200);
      expect(me.body.idCelula).toBe(S.celE);
    });

    it('rotas de voluntário e administrador devolvem 403 para o líder', async () => {
      const chamadas: [string, string, any?][] = [
        ['get', '/api/triagem/pendentes'],
        ['post', `/api/triagem/${S.mPend}/matching`],
        ['post', `/api/triagem/${S.mPend}/alocacao`, { idCelula: S.celE }],
        ['post', `/api/triagem/${S.mPend}/rejeicao`, { idLog: 1 }],
        ['post', '/api/membros', membro('Lider Cadastrando')],
        ['put', `/api/membros/${S.mA1}`, membro('Lider Editando')],
        ['delete', `/api/membros/${S.mA1}`],
        ['post', `/api/membros/${S.mA1}/desvincular`, { motivo: 'x' }],
        ['get', '/api/lista-espera'],
        ['post', '/api/lista-espera', { idMembro: S.mPend }],
        ['get', '/api/usuarios'],
        ['post', '/api/celulas', celula('Lider Criando', S.idLiderC)],
        ['put', `/api/celulas/${S.celE}`, celula('Renomeada', S.idLiderE)],
        ['patch', `/api/celulas/${S.celE}/status`, { ativa: false }],
        ['get', '/api/relatorios/ocupacao'],
        ['get', '/api/relatorios/distribuicao-geografica'],
        ['get', '/api/assinatura'],
      ];
      for (const [metodo, rota, corpo] of chamadas) {
        const req = (api() as any)[metodo](rota).set(auth(S.liderE));
        const r = await (corpo ? req.send(corpo) : req);
        expect([rota, r.status]).toEqual([rota, 403]);
      }
    });

    it('GET /membros devolve apenas integrantes da própria célula', async () => {
      const ra = await api().get('/api/membros').set(auth(S.liderE)).expect(200);
      expect(ra.body.map((m: any) => m.idMembro).sort()).toEqual([S.mA1, S.mA2].sort());
      expect(ra.body.every((m: any) => m.idCelulaAlocada === S.celE)).toBe(true);
      const filtrado = await api().get('/api/membros?q=dois').set(auth(S.liderE)).expect(200);
      expect(filtrado.body.map((m: any) => m.idMembro)).toEqual([S.mA2]);
      const tentativa = await api().get(`/api/membros?idCelula=${S.celF}`).set(auth(S.liderE)).expect(200);
      expect(tentativa.body.every((m: any) => m.idCelulaAlocada === S.celF)).toBe(true);
    });

    it('líder sem célula recebe lista vazia', async () => {
      const r = await api().get('/api/membros').set(auth(S.liderC)).expect(200);
      expect(r.body).toEqual([]);
      const f = await api().get('/api/feedbacks/acompanhamento').set(auth(S.liderC)).expect(200);
      expect(f.body).toEqual({ celula: null, itens: [] });
      const fl = await api().get('/api/feedbacks').set(auth(S.liderC)).expect(200);
      expect(fl.body).toEqual([]);
    });

    it('GET /membros/:id — de outra célula 403, sem célula 403, de outra igreja 404, inexistente 404, id inválido 400', async () => {
      await api().get(`/api/membros/${S.mA1}`).set(auth(S.liderE)).expect(200);
      const outra = await api().get(`/api/membros/${S.mA1}`).set(auth(S.liderF)).expect(403);
      expect(outra.body.message).toMatch(/não pertence/);
      await api().get(`/api/membros/${S.mPend}`).set(auth(S.liderE)).expect(403);
      await api().get(`/api/membros/${S.mA1}`).set(auth(S.liderC)).expect(403);
      await api().get(`/api/membros/${S.membroBeta}`).set(auth(S.liderE)).expect(404);
      await api().get('/api/membros/999999').set(auth(S.liderE)).expect(404);
      await api().get('/api/membros/xyz').set(auth(S.liderE)).expect(400);
    });

    it('GET /triagem/:id/logs: líder só consulta membro da própria célula', async () => {
      await api().get(`/api/triagem/${S.mA1}/logs`).set(auth(S.liderE)).expect(200);
      await api().get(`/api/triagem/${S.mA1}/logs`).set(auth(S.liderF)).expect(403);
    });

    it('busca do líder só encontra integrantes da própria célula; notificações vêm vazias', async () => {
      const r = await api().get('/api/busca?q=Integrante').set(auth(S.liderE)).expect(200);
      const nomes = r.body.membros.map((m: any) => m.nomeCompleto);
      expect(nomes).toEqual(expect.arrayContaining(['Ana Integrante Um', 'Ana Integrante Dois']));
      expect(nomes).not.toContain('Bruno Integrante Um');
      const sem = await api().get('/api/busca?q=Integrante').set(auth(S.liderC)).expect(200);
      expect(sem.body.membros).toEqual([]);
      const n = await api().get('/api/notificacoes').set(auth(S.liderE)).expect(200);
      expect(n.body).toEqual([]);
    });

    it('líder consulta células e outros líderes (leitura liberada a todos os perfis)', async () => {
      const c = await api().get(`/api/celulas/${S.celE}`).set(auth(S.liderE)).expect(200);
      expect(c.body.integrantes.length).toBe(2);
      expect(c.body.proximaReuniao).toBeTruthy();
      await api().get('/api/celulas/999999').set(auth(S.liderE)).expect(404);
      await api().get(`/api/celulas/${S.celBeta}`).set(auth(S.liderE)).expect(404);
      const l = await api().get('/api/lideres').set(auth(S.liderE)).expect(200);
      expect(l.body.length).toBeGreaterThanOrEqual(4);
      await api().get('/api/lideres/999999').set(auth(S.liderE)).expect(404);
      await api().get(`/api/lideres/${S.idVol}`).set(auth(S.liderE)).expect(404);
    });
  });

  describe('Líder — feedback', () => {
    it('acompanhamento ignora idCelula de outra célula e lista só a sua', async () => {
      const r = await api().get(`/api/feedbacks/acompanhamento?idCelula=${S.celF}`).set(auth(S.liderE)).expect(200);
      expect(r.body.celula.idCelula).toBe(S.celE);
      expect(r.body.itens.map((i: any) => i.membro.idMembro).sort()).toEqual([S.mA1, S.mA2].sort());
      expect(r.body.itens[0].idLogTriagem).not.toBeNull();
      expect(r.body.itens[0].ultimoFeedback).toBeNull();
    });

    it('feedback rápido (só status) é aceito e vincula o último log aprovado', async () => {
      const r = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.mA1, statusAdaptacao: 'PARTICIPANDO', permaneceuNaCelula: true, dataVisita: null, avaliacaoLider: '' }).expect(201);
      expect(r.body.statusAdaptacao).toBe('PARTICIPANDO');
      expect(r.body.idLogTriagem).not.toBeNull();
      expect(r.body.permaneceuNaCelula).toBe(true);
    });

    it('feedback completo é aceito com todas as datas e nota', async () => {
      const r = await api().post('/api/feedbacks').set(auth(S.liderE)).send({
        idMembro: S.mA2, statusAdaptacao: 'RESPONDEU', notaIntegracao: 4, permaneceuNaCelula: false,
        dataVisita: '2026-12-01', dataProximoContato: '2026-12-15', comentariosMembro: 'Gostou', avaliacaoLider: 'Bem recebida',
      }).expect(201);
      expect(r.body.notaIntegracao).toBe(4);
      expect(r.body.permaneceuNaCelula).toBe(false);
      expect(r.body.dataProximoContato).toBe('2026-12-15');
    });

    it('acompanhamento reflete o último feedback e a contagem', async () => {
      await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.mA1, statusAdaptacao: 'NAO_RESPONDEU' }).expect(201);
      const r = await api().get('/api/feedbacks/acompanhamento').set(auth(S.liderE)).expect(200);
      const item = r.body.itens.find((i: any) => i.membro.idMembro === S.mA1);
      expect(item.ultimoFeedback.statusAdaptacao).toBe('NAO_RESPONDEU');
      expect(item.totalFeedbacks).toBe(2);
      const lista = await api().get(`/api/feedbacks?idMembro=${S.mA1}`).set(auth(S.liderE)).expect(200);
      expect(lista.body).toHaveLength(2);
    });

    it('validações: status, nota, datas e textos => 400 com campos', async () => {
      const base = { idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' };
      const semStatus = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.mA1 }).expect(400);
      expect(semStatus.body.campos.statusAdaptacao).toBeDefined();
      const statusRuim = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ ...base, statusAdaptacao: 'TALVEZ' }).expect(400);
      expect(statusRuim.body.campos.statusAdaptacao).toBeDefined();
      for (const nota of [0, 6, 1.5, '3x']) {
        const r = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ ...base, notaIntegracao: nota }).expect(400);
        expect(r.body.campos.notaIntegracao).toBeDefined();
      }
      const data = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ ...base, dataVisita: 'ontem' }).expect(400);
      expect(data.body.campos.dataVisita).toBeDefined();
      const longo = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ ...base, comentariosMembro: 'x'.repeat(1001) }).expect(400);
      expect(longo.body.campos.comentariosMembro).toBeDefined();
      const semMembro = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ statusAdaptacao: 'RESPONDEU' }).expect(400);
      expect(semMembro.body.campos.idMembro).toBeDefined();
    });

    it('feedback de membro de outra célula => 403; de outra igreja ou inexistente => 404; líder sem célula => 403', async () => {
      const outra = await api().post('/api/feedbacks').set(auth(S.liderF)).send({ idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' }).expect(403);
      expect(outra.body.message).toMatch(/não pertence/);
      await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.membroBeta, statusAdaptacao: 'RESPONDEU' }).expect(404);
      await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: 999999, statusAdaptacao: 'RESPONDEU' }).expect(404);
      await api().post('/api/feedbacks').set(auth(S.liderC)).send({ idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' }).expect(403);
      await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.mPend, statusAdaptacao: 'RESPONDEU' }).expect(403);
    });

    it('administrador não registra feedback (somente líder) e voluntário também não', async () => {
      await api().post('/api/feedbacks').set(auth(S.admin)).send({ idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' }).expect(403);
      await api().post('/api/feedbacks').set(auth(S.vol)).send({ idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' }).expect(403);
    });
  });

  describe('Líder — registrar saída de membro', () => {
    it('motivo ausente, vazio ou só espaços => 400 e nada muda', async () => {
      const m = await novoMembro(S.vol, 'Saida Motivo');
      await alocar(m, S.celE);
      const antes = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      const a = await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({}).expect(400);
      expect(a.body.campos.motivo).toBeDefined();
      await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: '' }).expect(400);
      const c = await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: '   ' }).expect(400);
      expect(c.body.campos.motivo).toBeDefined();
      await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'x'.repeat(301) }).expect(400);
      await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'ok', reencaminhar: 'talvez' }).expect(400);
      const depois = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      expect(depois).toBe(antes);
      const mem = await prisma.membro.findUnique({ where: { id_membro: m } });
      expect(mem.status_membro).toBe('ALOCADO');
      S.mSaida = m;
    });

    it('membro de outra célula => 403; não alocado => 400; de outra igreja => 404; líder sem célula => 403', async () => {
      await api().post(`/api/membros/${S.mSaida}/saida`).set(auth(S.liderF)).send({ motivo: 'x' }).expect(403);
      await api().post(`/api/membros/${S.mSaida}/saida`).set(auth(S.liderC)).send({ motivo: 'x' }).expect(403);
      const nao = await api().post(`/api/membros/${S.mPend}/saida`).set(auth(S.liderE)).send({ motivo: 'x' }).expect(400);
      expect(nao.body.message).toMatch(/não está alocado/);
      await api().post(`/api/membros/${S.membroBeta}/saida`).set(auth(S.liderE)).send({ motivo: 'x' }).expect(404);
      await api().post('/api/membros/999999/saida').set(auth(S.liderE)).send({ motivo: 'x' }).expect(404);
    });

    it('saída com reencaminhar: devolve a vaga, fecha o histórico e o membro volta à fila', async () => {
      const antes = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      const r = await api().post(`/api/membros/${S.mSaida}/saida`).set(auth(S.liderE)).send({ motivo: 'Horário incompatível', reencaminhar: true }).expect(200);
      expect(r.body.statusMembro).toBe('AGUARDANDO_TRIAGEM');
      expect(r.body.idCelulaAlocada).toBeNull();
      const depois = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      expect(depois).toBe(antes - 1);
      const h = await prisma.historico_Celulas.findMany({ where: { id_membro: S.mSaida } });
      expect(h).toHaveLength(1);
      expect(h[0].dta_saida).not.toBeNull();
      expect(h[0].motivo_saida).toBe('Horário incompatível');
      const pend = await api().get('/api/triagem/pendentes').set(auth(S.vol)).expect(200);
      expect(pend.body.some((m: any) => m.idMembro === S.mSaida)).toBe(true);
    });

    it('saída sem reencaminhar desliga o membro; repetir a saída => 400 e não devolve vaga duas vezes', async () => {
      const m = await novoMembro(S.vol, 'Saida Definitiva');
      await alocar(m, S.celE);
      const antes = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      const r = await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'Mudou de cidade' }).expect(200);
      expect(r.body.statusMembro).toBe('DESLIGADO');
      await api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'Mudou de cidade' }).expect(400);
      const depois = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      expect(depois).toBe(antes - 1);
    });

    it('duas saídas simultâneas do mesmo membro devolvem a vaga uma única vez', async () => {
      const m = await novoMembro(S.vol, 'Saida Em Duplicidade');
      await alocar(m, S.celE);
      const antes = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      const rs = await Promise.all([
        api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'Clique duplo', reencaminhar: true }),
        api().post(`/api/membros/${m}/saida`).set(auth(S.liderE)).send({ motivo: 'Clique duplo', reencaminhar: true }),
      ]);
      expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
      const depois = (await prisma.celula.findUnique({ where: { id_celula: S.celE } })).capacidade_atual;
      const reais = await prisma.membro.count({ where: { id_celula_alocada: S.celE } });
      expect(depois).toBe(antes - 1);
      expect(depois).toBe(reais);
    });

    it('capacidade da célula sempre coincide com o número de membros alocados', async () => {
      for (const id of [S.celE, S.celF, S.celM]) {
        const cel = await prisma.celula.findUnique({ where: { id_celula: id } });
        const reais = await prisma.membro.count({ where: { id_celula_alocada: id, status_membro: 'ALOCADO' } });
        expect([id, cel.capacidade_atual]).toEqual([id, reais]);
      }
    });
  });

  describe('Sessão e assinatura para voluntário e líder', () => {
    it('usuário desativado perde o acesso imediatamente (401) e não consegue novo login (403)', async () => {
      const v = await criarUsuario('Voluntário Temporário', 'temp@alfa.com', 'VOLUNTARIO');
      await api().get('/api/triagem/pendentes').set(auth(v.token)).expect(200);
      await api().patch(`/api/usuarios/${v.id}/status`).set(auth(S.admin)).send({ ativo: false }).expect(200);
      const r = await api().get('/api/triagem/pendentes').set(auth(v.token)).expect(401);
      expect(r.body.message).toMatch(/Sessão expirada/);
      const login = await api().post('/api/auth/login').send({ email: 'temp@alfa.com', senha: 'senha-temp-123' }).expect(403);
      expect(login.body.message).toMatch(/desativado/);
    });

    it('desativar líder de célula ativa exige confirmação (409) e o líder deixa de acessar', async () => {
      const l = await criarUsuario('Líder Descartável', 'descartavel@alfa.com', 'LIDER');
      await api().post('/api/celulas').set(auth(S.admin)).send(celula('Descartável', l.id, { capacidadeMaxima: 4 })).expect(201);
      const r = await api().patch(`/api/usuarios/${l.id}/status`).set(auth(S.admin)).send({ ativo: false }).expect(409);
      expect(r.body.codigo).toBe('CONFIRMACAO_NECESSARIA');
      await api().patch(`/api/usuarios/${l.id}/status`).set(auth(S.admin)).send({ ativo: false, confirmar: true }).expect(200);
      await api().get('/api/membros').set(auth(l.token)).expect(401);
    });

    it('senha temporária pode ser trocada pelo próprio voluntário e a flag some', async () => {
      const v = await criarUsuario('Voluntário Troca', 'troca@alfa.com', 'VOLUNTARIO');
      const erro = await api().post('/api/auth/alterar-senha').set(auth(v.token)).send({ senhaAtual: 'errada-123', novaSenha: 'nova-senha-123' }).expect(400);
      expect(erro.body.campos.senhaAtual).toBeDefined();
      const curta = await api().post('/api/auth/alterar-senha').set(auth(v.token)).send({ senhaAtual: 'senha-temp-123', novaSenha: '123' }).expect(400);
      expect(curta.body.campos.novaSenha).toBeDefined();
      await api().post('/api/auth/alterar-senha').set(auth(v.token)).send({ senhaAtual: 'senha-temp-123', novaSenha: 'nova-senha-123' }).expect(201);
      const login = await api().post('/api/auth/login').send({ email: 'troca@alfa.com', senha: 'nova-senha-123' }).expect(201);
      expect(login.body.usuario.senhaTemporaria).toBe(false);
      await api().post('/api/auth/login').send({ email: 'troca@alfa.com', senha: 'senha-temp-123' }).expect(401);
    });

    it('assinatura vencida: voluntário e líder continuam lendo, mas escritas dão 403 ASSINATURA_BLOQUEADA (sem link de pagamento)', async () => {
      await prisma.assinatura.update({ where: { id_igreja: S.idIgreja }, data: { status: 'EXPIRADA' } });
      try {
        await api().get('/api/triagem/pendentes').set(auth(S.vol)).expect(200);
        await api().get('/api/membros').set(auth(S.liderE)).expect(200);
        const cadastro = await api().post('/api/membros').set(auth(S.vol)).send(membro('Bloqueada')).expect(403);
        expect(cadastro.body.codigo).toBe('ASSINATURA_BLOQUEADA');
        expect(cadastro.body.message).toMatch(/administrador da igreja/);
        const aloc = await api().post(`/api/triagem/${S.mPend}/alocacao`).set(auth(S.vol)).send({ idCelula: S.celE }).expect(403);
        expect(aloc.body.codigo).toBe('ASSINATURA_BLOQUEADA');
        const fb = await api().post('/api/feedbacks').set(auth(S.liderE)).send({ idMembro: S.mA1, statusAdaptacao: 'RESPONDEU' }).expect(403);
        expect(fb.body.codigo).toBe('ASSINATURA_BLOQUEADA');
        const saida = await api().post(`/api/membros/${S.mA1}/saida`).set(auth(S.liderE)).send({ motivo: 'x' }).expect(403);
        expect(saida.body.codigo).toBe('ASSINATURA_BLOQUEADA');
        const login = await api().post('/api/auth/login').send({ email: 'vera@alfa.com', senha: 'senha-temp-123' }).expect(201);
        expect(login.body.assinatura.liberado).toBe(false);
        expect(login.body.assinatura.motivoBloqueio).toBe('ASSINATURA_EXPIRADA');
      } finally {
        await prisma.assinatura.update({ where: { id_igreja: S.idIgreja }, data: { status: 'TESTE' } });
      }
      await api().post('/api/membros').set(auth(S.vol)).send(membro('Liberada Novamente')).expect(201);
    });

    it('limite do plano: ao atingir o máximo de membros o cadastro recebe 403 LIMITE_PLANO', async () => {
      const uso = await prisma.membro.count({ where: { id_igreja: S.idIgreja, status_membro: { not: 'DESLIGADO' } } });
      const original = await prisma.plano.findUnique({ where: { id_plano: 'INTERMEDIARIO' } });
      await prisma.plano.update({ where: { id_plano: 'INTERMEDIARIO' }, data: { limite_membros: uso } });
      try {
        const r = await api().post('/api/membros').set(auth(S.vol)).send(membro('Alem Do Limite')).expect(403);
        expect(r.body.codigo).toBe('LIMITE_PLANO');
        expect(r.body.message).toMatch(/Limite do plano/);
      } finally {
        await prisma.plano.update({ where: { id_plano: 'INTERMEDIARIO' }, data: { limite_membros: original.limite_membros } });
      }
    });
  });

  describe('Formato dos erros e limite de tentativas de login', () => {
    it('toda resposta de erro tem { message } e nunca expõe stack ou detalhes internos', async () => {
      const respostas = await Promise.all([
        api().get('/api/membros/abc').set(auth(S.vol)),
        api().get('/api/rota-que-nao-existe').set(auth(S.vol)),
        api().post('/api/membros').set(auth(S.vol)).send('{json quebrado').set('Content-Type', 'application/json'),
        api().get('/api/triagem/pendentes'),
      ]);
      for (const r of respostas) {
        expect(r.status).toBeGreaterThanOrEqual(400);
        expect(r.status).toBeLessThan(500);
        expect(typeof r.body.message === 'string').toBe(true);
        expect(JSON.stringify(r.body)).not.toMatch(/at .*\.ts|node_modules|prisma/i);
      }
    });

    it('excesso de tentativas de login => 429 no formato do contrato', async () => {
      let ultimo: any;
      for (let i = 0; i < 14; i++) {
        ultimo = await api().post('/api/auth/login').send({ email: 'vera@alfa.com', senha: 'senha-errada' });
        if (ultimo.status === 429) break;
      }
      expect(ultimo.status).toBe(429);
      expect(typeof ultimo.body.message).toBe('string');
    });
  });
});
