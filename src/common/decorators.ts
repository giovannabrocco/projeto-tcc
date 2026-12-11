import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Perfil } from '../../generated/prisma/client';
import { RequisicaoAutenticada, UsuarioAutenticado } from './types';

export const IS_PUBLIC = 'isPublic';
export const PERFIS_KEY = 'perfis';
export const SEM_BLOQUEIO = 'semBloqueio';

export const Public = () => SetMetadata(IS_PUBLIC, true);
export const Perfis = (...perfis: Perfil[]) => SetMetadata(PERFIS_KEY, perfis);
export const SemBloqueio = () => SetMetadata(SEM_BLOQUEIO, true);

export const UsuarioAtual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioAutenticado =>
    ctx.switchToHttp().getRequest<RequisicaoAutenticada>().usuario,
);
