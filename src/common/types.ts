import type { Request } from 'express';
import { Perfil } from '../../generated/prisma/client';

export interface UsuarioAutenticado {
  idUsuario: number;
  nome: string;
  email: string;
  perfil: Perfil;
  idIgreja: number;
}

export type RequisicaoAutenticada = Request & { usuario?: UsuarioAutenticado };
