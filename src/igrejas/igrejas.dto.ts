import { Type } from 'class-transformer';
import { IsDefined, IsEmail, IsNotEmpty, IsObject, IsOptional, IsString, Length, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class DadosIgrejaDto {
  @IsString() @IsNotEmpty({ message: 'Informe o nome da igreja.' }) @MaxLength(120)
  nomeIgreja: string;

  @IsOptional() @IsString() @MaxLength(80)
  denominacao?: string;

  @IsString() @IsNotEmpty({ message: 'Informe a cidade.' }) @MaxLength(80)
  cidade: string;

  @IsString() @Length(2, 2, { message: 'Use a sigla do estado (ex.: SP).' })
  estado: string;

  @IsOptional() @IsString() @MaxLength(20)
  telefone?: string;

  @IsString({ message: 'Escolha um plano.' }) @IsNotEmpty({ message: 'Escolha um plano.' })
  plano: string;
}

export class DadosAdminDto {
  @IsString() @IsNotEmpty({ message: 'Informe seu nome.' }) @MinLength(3, { message: 'Mínimo de 3 caracteres.' }) @MaxLength(80)
  nome: string;

  @IsEmail({}, { message: 'E-mail inválido.' }) @MaxLength(100)
  email: string;

  @IsString() @MinLength(8, { message: 'Mínimo de 8 caracteres.' }) @MaxLength(100)
  senha: string;

  @IsOptional() @IsString() @MaxLength(20)
  telefone?: string;
}

export class CriarIgrejaDto {
  @IsDefined({ message: 'Informe os dados da igreja.' }) @IsObject({ message: 'Informe os dados da igreja.' })
  @ValidateNested() @Type(() => DadosIgrejaDto)
  igreja: DadosIgrejaDto;

  @IsDefined({ message: 'Informe os dados do administrador.' }) @IsObject({ message: 'Informe os dados do administrador.' })
  @ValidateNested() @Type(() => DadosAdminDto)
  administrador: DadosAdminDto;
}

export class AtualizarIgrejaDto {
  @IsString() @IsNotEmpty({ message: 'Informe o nome da igreja.' }) @MaxLength(120)
  nomeIgreja: string;

  @IsOptional() @IsString() @MaxLength(80)
  denominacao?: string;

  @IsString() @IsNotEmpty({ message: 'Informe a cidade.' }) @MaxLength(80)
  cidade: string;

  @IsString() @Length(2, 2, { message: 'Use a sigla do estado (ex.: SP).' })
  estado: string;

  @IsOptional() @IsString() @MaxLength(20)
  telefone?: string;

  @IsOptional() @IsString()
  plano?: string;
}
